#!/usr/bin/env python3
"""Bounded, offline burned-in subtitle evidence scanner. No model downloads."""
import argparse, json, math, os, re, shutil, subprocess, sys, hashlib
from pathlib import Path
from collections import defaultdict
from PIL import Image, ImageDraw, ImageFont

def dump(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")

def command(args, timeout=180, env=None):
    p = subprocess.run([str(x) for x in args], capture_output=True, text=True, errors="replace", timeout=timeout, env=env)
    if p.returncode: raise RuntimeError(p.stderr[-1600:])
    return p.stdout

def probe(src):
    return json.loads(command(["ffprobe","-v","error","-show_streams","-show_format","-of","json",src]))

def fingerprint(src):
    h=hashlib.sha256()
    with src.open("rb") as f:
        for block in iter(lambda: f.read(1024*1024),b""):h.update(block)
    return h.hexdigest()

def fmt(t):
    return f"{int(t//3600):02}:{int(t%3600//60):02}:{t%60:06.3f}"

def plan(src, out, window, step):
    duration=float(probe(src)["format"]["duration"])
    windows=[{"id":f"W{i+1:04d}","start":round(i*window,3),"end":round(min(duration,(i+1)*window),3)} for i in range(math.ceil(duration/window))]
    dump(out,{"source":src.name,"duration":duration,"step":step,"windows":windows,"status":"planned_not_scanned"})

def sheets(rows, out, upscale=1):
    folder=out/"sheets"; folder.mkdir()
    for i in range(0,len(rows),8):
        batch=rows[i:i+8]
        images=[]
        for r in batch:
            im=Image.open(out/r["path"]).convert("RGB")
            target=min(1200,im.width*upscale)
            if im.width!=target: im=im.resize((target,round(im.height*target/im.width)),Image.Resampling.LANCZOS)
            images.append(im)
        w=max(im.width for im in images); h=max(im.height for im in images)+28
        try: font=ImageFont.truetype("DejaVuSans.ttf",18)
        except OSError: font=ImageFont.load_default()
        sheet=Image.new("RGB",(w,h*len(batch)),(24,24,24)); draw=ImageDraw.Draw(sheet)
        for k,(im,r) in enumerate(zip(images,batch)):
            draw.text((6,k*h+3),f'{r["id"]} | {fmt(r["time"])}', fill="white",font=font)
            sheet.paste(im,(0,k*h+28))
        sheet.save(folder/f"sheet_{i//8+1:04d}.jpg",quality=94)

def parse_tsv(tsv, rows):
    """One Tesseract batch call returns page-indexed word tokens."""
    words=defaultdict(list)
    for line in tsv.splitlines()[1:]:
        cells=line.split("\t",11)
        if len(cells)!=12 or cells[0]!="5" or not cells[11].strip():continue
        try: page=int(cells[1]); conf=float(cells[10])
        except ValueError: continue
        if 1<=page<=len(rows): words[page].append((cells[11].strip(),conf))
    for i,r in enumerate(rows,1):
        tokens=words[i]
        # Chinese inter-token spaces are artifacts of token segmentation.
        text=" ".join(t for t,_ in tokens)
        text=re.sub(r"(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])","",text)
        r.update(ocr_text=text,ocr_confidence=round(sum(c for _,c in tokens)/len(tokens),1) if tokens else None,
                 review_status="unreviewed" if text else "no_text_detected")

def candidate_groups(rows, step):
    groups=[]
    for r in rows:
        text=r.get("ocr_text","")
        if not text: continue
        key=re.sub(r"\s+","",text)
        if groups and key==groups[-1]["key"] and r["time"]-groups[-1]["last_sample"]<=step*1.1:
            groups[-1]["last_sample"]=r["time"]; groups[-1]["evidence_ids"].append(r["id"])
        else:
            groups.append({"key":key,"text":text,"first_sample":r["time"],"last_sample":r["time"],
                           "evidence_ids":[r["id"]],"review_status":"unreviewed"})
    for g in groups: g.pop("key")
    return groups

def scan(a, src, out):
    info=probe(src); duration=float(info["format"]["duration"])
    video=next((v for v in info["streams"] if v["codec_type"]=="video" and not v.get("disposition",{}).get("attached_pic")),None)
    if not video: raise ValueError("No video stream")
    end=min(duration,a.start+a.duration)
    if not 0<=a.start<end: raise ValueError("Invalid scan window")
    n=math.ceil((end-a.start)/a.step)
    if n>a.max_samples: raise ValueError(f"{n} samples exceed cap {a.max_samples}; split into smaller windows")
    x0,y0,x1,y1=a.roi
    if not (0<=x0<x1<=1 and 0<=y0<y1<=1):raise ValueError("Invalid normalized ROI")
    out.mkdir(parents=True,exist_ok=False)
    folder=out/"strips";folder.mkdir()
    manifest={"source":src.name,"source_sha256":fingerprint(src),"duration":duration,"window":[a.start,end],"step":a.step,"roi":a.roi,
              "expected_samples":n,"status":"running","ocr_status":"not_requested","review_status":"not_reviewed",
              "speech_transcript_status":"not_available","warnings":[]}
    dump(out/"scan_manifest.json",manifest)
    try:
        w,h=int(video["width"]),int(video["height"])
        x=int(w*x0)//2*2;y=int(h*y0)//2*2;cw=max(2,int(w*(x1-x0))//2*2);ch=max(2,int(h*(y1-y0))//2*2)
        vf=f"fps=1/{a.step}:start_time=0:round=near,crop={cw}:{ch}:{x}:{y},scale=iw*3:ih*3:flags=lanczos"
        command(["ffmpeg","-nostdin","-v","error","-ss",a.start,"-i",src,"-t",end-a.start,"-map",f'0:{video["index"]}',"-an","-vf",vf,"-threads","1","-q:v","2","-frames:v",n,folder/"%06d.jpg"],timeout=a.timeout)
        rows=[]
        for i,p in enumerate(sorted(folder.glob("*.jpg"))):
            t=round(a.start+i*a.step,3)
            if t>=end:break
            rows.append({"id":f"B{round(t*1000):010d}","time":t,"path":str(p.relative_to(out)),"time_kind":"nominal_sample","review_status":"not_reviewed"})
        if not rows:raise RuntimeError("No strips generated")
        sheets(rows,out)
        if a.ocr:
            try:
                if not shutil.which("tesseract"):raise RuntimeError("Tesseract not installed")
                langs=command(["tesseract","--list-langs"])
                if any(l not in langs.splitlines() for l in a.ocr_lang.split("+")):raise RuntimeError("Requested OCR language packs missing")
                listing=out/"ocr_inputs.txt"
                listing.write_text("".join(str((out/r["path"]).resolve())+"\n" for r in rows),encoding="utf-8")
                # Single batch invocation; bounded by sample cap and timeout.
                env=dict(os.environ,OMP_THREAD_LIMIT="1")
                raw=command(["tesseract",listing,"stdout","-l",a.ocr_lang,"--psm","7","tsv"],timeout=a.timeout,env=env)
                (out/"ocr_raw.tsv").write_text(raw,encoding="utf-8")
                parse_tsv(raw,rows)
                manifest["ocr_status"]="candidates_unreviewed"
            except Exception as e:
                manifest["ocr_status"]="unavailable_or_failed";manifest["warnings"].append(str(e))
        groups=candidate_groups(rows,a.step)
        dump(out/"samples.json",rows);dump(out/"candidates.json",groups)
        dump(out/"review-template.json",[{"id":r["id"],"status":"unreviewed","text":""} for r in rows])
        (out/"candidates.md").write_text("# Unreviewed OCR candidates (not speech transcript)\n\n"+"".join(f'- {fmt(g["first_sample"])} — {fmt(g["last_sample"])} [{", ".join(g["evidence_ids"])}] {g["text"]}\n' for g in groups),encoding="utf-8")
        manifest.update(status="evidence_ready",sample_count=len(rows),sample_completion=len(rows)/n,ocr_nonempty_samples=sum(bool(r.get("ocr_text")) for r in rows),
                        candidate_groups=len(groups),window_fraction=(end-a.start)/duration,
                        verified_transcript_coverage=None,notes=["Sample times are nominal, not exact cue boundaries.","Window fraction and sample completion are not speech or semantic coverage.","OCR candidates must be checked against strips before citation."])
        manifest["artifacts"]={str(q.relative_to(out)):fingerprint(q) for q in sorted(out.rglob("*")) if q.is_file() and q.name!="scan_manifest.json"}
        dump(out/"scan_manifest.json",manifest)
    except Exception as e:
        manifest.update(status="failed",error=str(e));dump(out/"scan_manifest.json",manifest);raise

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("video");p.add_argument("--output",required=True);p.add_argument("--plan",action="store_true")
    p.add_argument("--window",type=float,default=120);p.add_argument("--start",type=float,default=0);p.add_argument("--duration",type=float,default=30)
    p.add_argument("--step",type=float,default=1);p.add_argument("--roi",type=float,nargs=4,metavar=("X0","Y0","X1","Y1"))
    p.add_argument("--max-samples",type=int,default=120);p.add_argument("--timeout",type=int,default=180)
    p.add_argument("--ocr",action="store_true");p.add_argument("--ocr-lang",default="chi_sim+eng")
    a=p.parse_args();src=Path(a.video).resolve(strict=True);out=Path(a.output).resolve()
    if not all(math.isfinite(x) for x in [a.start,a.duration,a.step,a.window]) or min(a.duration,a.step,a.window)<=0 or not 1<=a.max_samples<=600 or not 1<=a.timeout<=600:p.error("Invalid limits")
    if a.plan:
        if out.exists():p.error("Plan output exists")
        plan(src,out,a.window,a.step)
    else:
        if a.roi is None:p.error("Inspect frame and supply --roi X0 Y0 X1 Y1")
        scan(a,src,out)
if __name__=="__main__":main()
