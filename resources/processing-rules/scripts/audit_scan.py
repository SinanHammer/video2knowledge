#!/usr/bin/env python3
"""Aggregate completed subtitle-scan windows and explicitly reviewed sample text."""
import argparse,json,math,hashlib
from pathlib import Path

def load(p): return json.loads(p.read_text(encoding="utf-8"))
def file_digest(p):
    h=hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    return h.hexdigest()

def evidence_path(folder,name):
    p=(folder/name).resolve()
    if not p.is_relative_to(folder.resolve()):raise ValueError("Evidence path escapes window")
    return p

def union(intervals):
    end=total=0
    for a,b in sorted(intervals):
        total+=max(0,b-max(a,end));end=max(end,b)
    return total

def audit(folders,out):
    all_rows={};windows=[];duration=None;source=None;digest=None
    if not folders:raise ValueError("No windows to audit")
    for folder in folders:
        m=load(folder/"scan_manifest.json")
        if m["status"]!="evidence_ready":raise ValueError(f"Unfinished window: {folder}")
        if source is None:source,duration,digest=m["source"],m["duration"],m.get("source_sha256")
        if not digest or (m["source"],m["duration"],m.get("source_sha256"))!=(source,duration,digest):raise ValueError("Cannot merge different sources")
        a,b=m["window"]
        if not 0<=a<b<=duration:raise ValueError("Invalid window")
        if any(a<w["end"] and b>w["start"] for w in windows):raise ValueError("Overlapping scan windows; select one version of each window")
        hashes=m.get("artifacts")
        if m.get("mode")=="adaptive" and (not hashes or not m.get("decode_complete") or m.get("decoded_samples")!=m.get("scheduled_samples")):
            raise ValueError("Incomplete adaptive window or missing evidence hashes")
        if hashes is not None:
            if "samples.json" not in hashes:raise ValueError("Missing sample index hash")
            for name,h in hashes.items():
                q=evidence_path(folder,name)
                if not q.is_file() or file_digest(q)!=h:raise ValueError("Evidence hash mismatch: "+name)
        rows=load(folder/"samples.json")
        if len(rows)!=m["sample_count"]:raise ValueError("Sample count mismatch")
        reviewed={}
        review=folder/"review.json"
        if review.exists():
            for r in load(review):
                if r["id"] in reviewed:raise ValueError("Duplicate review ID")
                if r["status"] not in {"verified_text","no_visible_text","unreadable","unreviewed"}:raise ValueError("Invalid review status")
                if r["status"]=="verified_text" and not r.get("text","").strip():raise ValueError("Empty verified text")
                reviewed[r["id"]]=r
        ids=set()
        for r in rows:
            key=r["id"];ids.add(key)
            if hashes is not None and r["path"] not in hashes:raise ValueError("Missing evidence hash")
            if not a<=r["time"]<b or not evidence_path(folder,r["path"]).is_file():raise ValueError("Missing or invalid evidence")
            if key in all_rows:raise ValueError("Duplicate sample ID; use nonoverlapping windows")
            rr=reviewed.get(key,{})
            all_rows[key]={"id":key,"time":r["time"],"step":m["step"],"evidence":str((folder/r["path"]).resolve()),
                           "window":str(folder),"mode":m.get("mode","fixed"),"review_status":rr.get("status","unreviewed"),"text":rr.get("text","") if rr.get("status")=="verified_text" else ""}
        if not set(reviewed)<=ids:raise ValueError("Review references unknown sample")
        windows.append({"path":str(folder),"start":a,"end":b,"samples":len(rows),"expected_samples":m["expected_samples"],"mode":m.get("mode","fixed"),"hash_verified":hashes is not None,"unscheduled_tail_seconds":m.get("unscheduled_tail_seconds"),"decoded_samples":m.get("decoded_samples",len(rows)),"scheduled_samples":m.get("scheduled_samples",m["expected_samples"]),"reviewed":sum(r["status"]!="unreviewed" for r in reviewed.values())})
    rows=sorted(all_rows.values(),key=lambda r:r["time"])
    verified=[r for r in rows if r["review_status"]=="verified_text"]
    groups=[]
    previous=None
    for r in rows:
        if r["review_status"]!="verified_text":
            previous=None;continue
        if previous is not None and previous["window"]==r["window"] and groups and r["text"]==groups[-1]["text"] and r["time"]-groups[-1]["last_sample"]<=min(r["step"],groups[-1]["step"])*1.1:
            groups[-1]["last_sample"]=r["time"];groups[-1]["evidence_ids"].append(r["id"])
        else:groups.append({"text":r["text"],"first_sample":r["time"],"last_sample":r["time"],"step":r["step"],"evidence_ids":[r["id"]]})
        previous=r
    result={"source":source,"source_sha256":digest,"duration":duration,"windows":windows,"scanned_window_fraction":union([(w["start"],w["end"]) for w in windows])/duration,
            "sample_completion":sum(w["decoded_samples"] for w in windows)/sum(w["scheduled_samples"] for w in windows),
            "decoded_samples":sum(w["decoded_samples"] for w in windows),"scheduled_samples":sum(w["scheduled_samples"] for w in windows),"retained_samples":len(rows),
            "reviewed_sample_fraction":sum(r["review_status"]!="unreviewed" for r in rows)/len(rows) if rows else 0,
            "verified_text_samples":len(verified),"verified_groups":len(groups),"speech_transcript_coverage":None,
            "status":"reviewed_sample_evidence_only" if verified else "no_verified_text",
            "limitations":["Human/agent review is asserted by review.json, not independently validated by this script.","Sampled subtitle evidence does not establish continuous cue timing or speech coverage."]}
    out.mkdir(parents=True,exist_ok=False)
    (out/"audit.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (out/"reviewed_samples.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (out/"reviewed_groups.json").write_text(json.dumps(groups,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (out/"reviewed_samples.md").write_text("# Verified sampled subtitle text (not continuous transcript)\n\n"+"".join(f'- [{r["id"]}] {r["time"]:.3f}s {r["text"]}\n' for r in verified),encoding="utf-8")
    return result

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("windows",nargs="+",type=Path);p.add_argument("--output",required=True,type=Path)
    a=p.parse_args();print(json.dumps(audit(a.windows,a.output),ensure_ascii=False,indent=2))
