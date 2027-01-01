#!/usr/bin/env python3
"""Compare text mode on existing immutable adaptive scan evidence (not full-video recall)."""
import argparse,json
from pathlib import Path
from PIL import Image
from adaptive_scan import load,validate,select_frames,dump

def replay(folder,threshold,max_hold):
    m=load(folder/"scan_manifest.json")
    validate(folder,m["config"],*m["window"])
    rows=load(folder/"samples.json")
    images=[]
    for row in rows:
        with Image.open(folder/row["path"]) as im:images.append(im.convert("RGB"))
    kept=select_frames(images,m["step"],threshold,max_hold,"text",times=[r["time"] for r in rows])
    ids={rows[i]["id"] for i,*_ in kept}
    result={"window":folder.name,"before":len(rows),"after":len(ids),"scheduled":m["scheduled_samples"]}
    if (folder/"review.json").exists():
        reviews={r["id"]:r for r in load(folder/"review.json")}
        groups=[];last=None
        for row in rows:
            r=reviews.get(row["id"],{})
            if r.get("status")!="verified_text" or not r.get("text","").strip():
                last=None;continue
            text=r["text"].strip()
            if last!=text:groups.append({"text":text,"ids":[]})
            groups[-1]["ids"].append(row["id"]);last=text
        missed=[g for g in groups if not ids.intersection(g["ids"])]
        result.update(labeled_runs=len(groups),runs_retained=len(groups)-len(missed),missed=missed)
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("windows",nargs="+",type=Path)
    p.add_argument("--output",required=True,type=Path)
    p.add_argument("--threshold",type=float,default=.25)
    p.add_argument("--max-hold",type=float,default=2)
    a=p.parse_args()
    if not 0<a.threshold<=1 or not 0<a.max_hold<=10:p.error("Invalid thresholds")
    results=[replay(w,a.threshold,a.max_hold) for w in a.windows]
    report={"mode":"archived_evidence_replay","threshold":a.threshold,"max_hold":a.max_hold,
            "windows":results,"before":sum(r["before"] for r in results),"after":sum(r["after"] for r in results),
            "labeled_runs":sum(r.get("labeled_runs",0) for r in results),
            "runs_retained":sum(r.get("runs_retained",0) for r in results),
            "limitations":["Old scanner already discarded samples; cannot estimate full-frame or speech recall.",
                           "Review labels are prior annotations, not independently reverified ground truth."]}
    dump(a.output,report);print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=="__main__":main()
