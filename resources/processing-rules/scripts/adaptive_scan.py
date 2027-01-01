#!/usr/bin/env python3
"""Offline adaptive ROI evidence scanner with bounded, resumable windows."""
import argparse, hashlib, json, math, os, subprocess, tempfile, shutil
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter
from subtitle_scan import probe, fingerprint, sheets

VERSION = "0.4.0"
def dump(path, data):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    os.replace(tmp,path)
def load(path): return json.loads(path.read_text(encoding="utf-8"))
def digest(path): return fingerprint(path)
def feature(im):
    return im.convert("L").filter(ImageFilter.FIND_EDGES)
def distance(a,b):
    h=ImageChops.difference(a,b).histogram()
    return sum(h[24:])/ (a.width*a.height)
def text_backend():
    """Optional, offline CV dependency. Never download or silently change mode."""
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        raise RuntimeError("text mode requires locally installed opencv-python and numpy; use --feature-mode edge if unavailable") from exc
    return cv2, np

def text_feature(im):
    """Heuristic for bright, neutral glyphs with dark outlines; not OCR."""
    cv2, np = text_backend()
    if im.height > 30:
        im = im.resize((max(1, round(im.width*30/im.height)),30), Image.Resampling.LANCZOS)
    a=np.asarray(im.convert("RGB"))
    g=cv2.cvtColor(a,cv2.COLOR_RGB2GRAY)
    lo=cv2.erode(g,np.ones((5,5),np.uint8))
    hi=(g>=170)&((a.max(2).astype("int16")-a.min(2))<=55)&(lo<=85)&((g.astype("int16")-lo)>=100)
    n,labels,stats,_=cv2.connectedComponentsWithStats(hi.astype("uint8"),8)
    keep=np.zeros(n,dtype=bool)
    for j,(_,_,w,h,area) in enumerate(stats[1:],1):
        if 2<=area<=300 and h>=2 and w<=45 and h<=28:
            keep[j]=True
    return keep[labels]

def text_distance(a,b):
    _,np=text_backend()
    # Compare foreground rather than the whole moving image; damp tiny noise.
    return float(np.count_nonzero(a!=b)/max(np.count_nonzero(a|b),40))

def select_frames(frames, step, threshold, max_hold, mode="edge", times=None, decisions=None):
    """Compare last retained ROI; preserve first/last and periodic safeguards.
    Optional timestamps support replay of sparse archived evidence.
    """
    if mode not in ("edge","text"):raise ValueError("Invalid feature mode")
    feat,dist=(text_feature,text_distance) if mode=="text" else (feature,distance)
    if times is None:times=[i*step for i in range(len(frames))]
    if len(times)!=len(frames) or any(b<=a for a,b in zip(times,times[1:])):
        raise ValueError("Sample times must be strictly increasing and match frames")
    kept=[]; prev=None; last=-1
    for i,im in enumerate(frames):
        f=feat(im)
        delta=1.0 if prev is None else dist(prev,f)
        reason="first" if prev is None else ("change" if delta>=threshold else ("periodic" if times[i]-times[last]>=max_hold-1e-9 else ("last" if i==len(frames)-1 else None)))
        if reason:
            kept.append((i,im,reason,delta));prev=f;last=i
        if decisions is not None:
            decisions.append({"index":i,"time":round(times[i],6),"retained":reason is not None,
                              "reason":reason or "similar_to_last_retained","change_score":round(delta,6),
                              "foreground_pixels":int(f.sum()) if mode=="text" else None})
    return kept
def config_for(src,a):
    mode=getattr(a,"feature_mode","edge")
    if mode=="text":text_backend()
    threshold=a.threshold if a.threshold is not None else (.25 if mode=="text" else .012)
    info=probe(src)
    v=next((s for s in info["streams"] if s["codec_type"]=="video" and not s.get("disposition",{}).get("attached_pic")),None)
    if not v:raise ValueError("No video stream")
    d=float(info["format"]["duration"])
    if not math.isfinite(d) or d<=0:raise ValueError("Invalid duration")
    w,h=int(v["width"]),int(v["height"])
    x0,y0,x1,y1=a.roi
    x,y=int(w*x0)//2*2,int(h*y0)//2*2
    cw,ch=int(w*(x1-x0))//2*2,int(h*(y1-y0))//2*2
    if min(cw,ch)<2:raise ValueError("ROI too small")
    return {"version":VERSION,"source":src.name,"source_sha256":digest(src),"duration":d,"stream":v["index"],
            "roi":list(a.roi),"crop":[x,y,cw,ch],"step":a.step,"window":a.window,"threshold":threshold,"max_hold":a.max_hold,"feature_mode":mode}
def scheduled_count(start,end,step):
    return max(1,math.floor((end-start)/step+1e-9))

def decode(src,c,start,end,timeout):
    x,y,w,h=c["crop"]
    # Schedule complete sampling intervals; report fractional tail separately.
    n=scheduled_count(start,end,c["step"])
    # Bounded memory: decode only the subtitle ROI; no full-frame video buffer.
    if n*w*h*3>128*1024**2:raise ValueError("ROI decode exceeds 128 MiB; shorten window or increase step")
    vf=f'fps=1/{c["step"]}:start_time=0:round=near,crop={w}:{h}:{x}:{y}'
    cmd=["ffmpeg","-nostdin","-v","error","-xerror","-ss",str(start),"-i",str(src),"-t",str(end-start),
         "-map",f'0:{c["stream"]}',"-an","-vf",vf,"-threads","1","-pix_fmt","rgb24","-f","rawvideo","-frames:v",str(n),"pipe:1"]
    proc=subprocess.run(cmd,capture_output=True,timeout=timeout)
    if proc.returncode:raise RuntimeError(proc.stderr.decode(errors="replace")[-1000:])
    size=w*h*3
    if len(proc.stdout)%size:raise RuntimeError("Incomplete raw frame")
    count=len(proc.stdout)//size
    if count==0:raise RuntimeError("No decoded samples")
    return [Image.frombytes("RGB",(w,h),proc.stdout[i*size:(i+1)*size]) for i in range(count)],n
def scan_window(src,c,start,end,folder,timeout):
    frames,n=decode(src,c,start,end,timeout)
    if len(frames)!=n:
        raise RuntimeError(f"Incomplete window: decoded {len(frames)}/{n}; not committed, retry or adjust scan parameters")
    decisions=[]
    kept=select_frames(frames,c["step"],c["threshold"],c["max_hold"],c.get("feature_mode","edge"),
                       times=[start+i*c["step"] for i in range(len(frames))],decisions=decisions)
    folder.mkdir();(folder/"strips").mkdir()
    rows=[]
    for i,im,reason,delta in kept:
        t=round(start+i*c["step"],6)
        path=f"strips/{i:06d}.png"
        # Preserve native-resolution lossless evidence; upscale only on contact sheets.
        im.save(folder/path)
        rows.append({"id":f"B{round(t*1000):010d}","time":t,"path":path,"reason":reason,"change_score":round(delta,6),"time_kind":"nominal_sample","review_status":"not_reviewed"})
    sheets(rows,folder,upscale=3)
    dump(folder/"samples.json",rows)
    dump(folder/"decisions.json",decisions)
    dump(folder/"review-template.json",[{"id":r["id"],"status":"unreviewed","text":""} for r in rows])
    m={"status":"evidence_ready","mode":"adaptive","source":c["source"],"source_sha256":c["source_sha256"],
       "duration":c["duration"],"window":[start,end],"step":c["step"],"roi":c["roi"],
       "sample_count":len(rows),"expected_samples":len(rows),"decoded_samples":len(frames),"scheduled_samples":n,
       "decode_complete":len(frames)==n,"unscheduled_tail_seconds":max(0,end-start-n*c["step"]),"retention_fraction":len(rows)/len(frames),
       "config":c,"speech_transcript_coverage":None,
       "warnings":["Nominal frame times, not original PTS or cue boundaries. Fractional intervals are not scheduled; no claim of tail coverage.","Unretained samples may contain missed subtitles. Review does not establish speech coverage.",
                   "Text mode is a white/neutral outlined glyph heuristic, not OCR; colored, small, low-contrast, or atypical captions may be missed. Use edge/fixed scan for unsuitable styles."]}
    m["artifacts"]={str(q.relative_to(folder)):digest(q) for q in sorted(folder.rglob("*")) if q.is_file()}
    dump(folder/"scan_manifest.json",m)
    return m
def validate(folder,c,start,end):
    m=load(folder/"scan_manifest.json")
    if m.get("status")!="evidence_ready" or m.get("config")!=c or m.get("window")!=[start,end]:raise ValueError("Checkpoint config/window mismatch")
    if not m.get("decode_complete") or m.get("decoded_samples") != m.get("scheduled_samples"):
        raise ValueError("Incomplete committed window; move it aside and retry")
    for name,h in m["artifacts"].items():
        if not (folder/name).is_file() or digest(folder/name)!=h:raise ValueError("Checkpoint artifact corrupted: "+name)
    return m
def run(src,out,a):
    c=config_for(src,a)
    out.mkdir(parents=True,exist_ok=True)
    cp=out/"checkpoint.json"
    if cp.exists():
        if load(cp)["config"]!=c:raise ValueError("Source or settings changed; choose new output")
    elif any(out.iterdir()):raise ValueError("Nonempty output without checkpoint")
    d=c["duration"];w=c["window"]
    windows=[{"id":f"W{i+1:05d}","start":round(i*w,6),"end":min(d,round((i+1)*w,6))} for i in range(math.ceil(d/w))]
    # State rebuilt from immutable completed directories, not trusted checkpoint counters.
    validated={}
    def refresh():
        for item in windows:
            folder=out/item["id"]
            if folder.exists():
                if item["id"] not in validated:
                    validated[item["id"]]=validate(folder,c,item["start"],item["end"])
                m=validated[item["id"]]
                item.update(status="evidence_ready",decoded_samples=m["decoded_samples"],scheduled_samples=m["scheduled_samples"],retained_samples=m["sample_count"],decode_complete=m["decode_complete"])
            else:item["status"]="pending"
        ready=[x for x in windows if x["status"]=="evidence_ready"]
        state={"config":c,"windows":windows,"completed_windows":len(ready),"total_windows":len(windows),
               "scanned_window_fraction":sum(x["end"]-x["start"] for x in ready)/d,
               "decoded_samples":sum(x["decoded_samples"] for x in ready),"scheduled_samples":sum(x["scheduled_samples"] for x in ready),
               "retained_samples":sum(x["retained_samples"] for x in ready),"speech_transcript_coverage":None,
               "status":"all_windows_scanned" if len(ready)==len(windows) and all(x["decode_complete"] for x in ready) else "partial"}
        dump(cp,state);return state
    state=refresh()
    count=0
    for item in windows:
        if item["status"]=="evidence_ready":continue
        if count>=a.max_windows:break
        folder=out/item["id"]
        temp=Path(tempfile.mkdtemp(prefix=".partial-",dir=out))
        try:
            scan_window(src,c,item["start"],item["end"],temp/"window",a.timeout)
            (temp/"window").rename(folder)
        finally:shutil.rmtree(temp,ignore_errors=True)
        count+=1
        state=refresh()
    return state
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("video",type=Path);p.add_argument("--output",required=True,type=Path)
    p.add_argument("--roi",required=True,nargs=4,type=float)
    p.add_argument("--step",type=float,default=.25);p.add_argument("--window",type=float,default=30)
    p.add_argument("--feature-mode",choices=["edge","text"],default="edge");p.add_argument("--threshold",type=float,default=None);p.add_argument("--max-hold",type=float,default=2)
    p.add_argument("--max-windows",type=int,default=4);p.add_argument("--timeout",type=int,default=120)
    a=p.parse_args();x,y,x1,y1=a.roi
    if not all(math.isfinite(x) for x in [*a.roi,a.step,a.window,a.threshold if a.threshold is not None else .25,a.max_hold]) or not (0<=x<x1<=1 and 0<=y<y1<=1 and .1<=a.step<=2 and 1<=a.window<=120 and a.window/a.step<=600 and (a.threshold is None or 0<a.threshold<=1) and a.step<=a.max_hold<=10 and 1<=a.max_windows<=100 and 1<=a.timeout<=600):
        p.error("Invalid ROI or resource limits")
    state=run(a.video.resolve(strict=True),a.output.resolve(),a)
    print(json.dumps({k:v for k,v in state.items() if k not in ("config","windows")},ensure_ascii=False,indent=2))
if __name__=="__main__":main()
