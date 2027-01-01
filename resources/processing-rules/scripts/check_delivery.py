#!/usr/bin/env python3
"""Structural gate, not a semantic quality oracle. Does not create or summarize content."""
import argparse,json,re,sys
from pathlib import Path
from multisource import sha,dump
from render_evidence import load_index, body_refs, render

def check(output,document):
    work=output/'.work'; m=json.loads((work/'manifest.json').read_text(encoding='utf-8'))
    errors=[]; missing=[]; checked=[]
    if m['status']!='prepared':errors.append('preparation not complete')
    for rel,h in m['artifacts'].items():
        p=work/rel
        if not p.is_file() or sha(p)!=h:errors.append('Missing or changed evidence: '+rel)
    try:
        index=load_index(work,m)
    except (ValueError,OSError,KeyError) as e:
        errors.append(str(e));index={}
    all_ids=set(index)
    warnings=[]
    metrics={}
    for c in m['chunks']:
        note=work/'notes'/(c['id']+'.json')
        if not note.is_file():missing.append(c['id']);continue
        try:
            n=json.loads(note.read_text(encoding='utf-8'))
            ids=set(re.findall(r'^[TD]\d+-\d+', (work/c['path']).read_text(encoding='utf-8'),re.M))
            refs=n['evidence_ids']
            if n['chunk_id']!=c['id'] or n['chunk_sha256']!=m['artifacts'][c['path']] or n['status']!='reviewed' or not isinstance(n['summary'],str) or not n['summary'].strip() or not isinstance(refs,list) or not refs or any(not isinstance(x,str) or x not in ids for x in refs):
                raise ValueError('invalid review or references')
            checked.append(c['id'])
        except Exception as e:errors.append(f"{c['id']}: {e}")
    if missing:errors.append('Missing semantic notes: '+', '.join(missing))
    if not m['chunks']:errors.append('No primary evidence chunks; media fallback or unavailable content must be handled separately.')
    if not document.is_file():errors.append('Final Markdown not found')
    else:
        raw=document.read_text(encoding='utf-8')
        if not raw.strip():errors.append('Empty Markdown')
        refs=body_refs(raw)
        if not refs:errors.append('No evidence references in final Markdown')
        if refs-all_ids:errors.append('Unknown references: '+', '.join(sorted(refs-all_ids)))
        elif render(raw,index)!=raw:errors.append('Missing or stale citation timestamps; run render_evidence.py')
        if document.resolve().parent!=output.resolve():errors.append('Final Markdown must be in output root')
        if len(list(output.glob('*.md')))!=1:errors.append('Expected exactly one Markdown in output root')
        if not re.search(r'^# [^\n]+',raw,re.M):errors.append('Missing document title')
        # Ignore fenced code when finding structural section headings.
        structural=re.sub(r'^ {0,3}(`{3,}|~{3,})[^\n]*\n.*?^ {0,3}\1[ \t]*$', '',raw,flags=re.M|re.S)
        headings=list(re.finditer(r'^##[ \t]+([^\n]+)$',structural,re.M))
        names=[h.group(1).strip() for h in headings]
        general='通用内容总结'; professional='专业知识分析'; coverage='输入与覆盖说明'
        if names.count(general)!=1:
            errors.append('Expected exactly one 通用内容总结 section')
        else:
            i=names.index(general)
            if i!=0:errors.append('通用内容总结 must be the first level-two section')
            end=headings[i+1].start() if i+1<len(headings) else len(structural)
            general_text=structural[headings[i].end():end]
            if not body_refs(general_text):errors.append('通用内容总结 requires its own evidence references')
            general_prose=re.sub(r'^\s*#{1,6}[^\n]*$','',general_text,flags=re.M)
            general_prose=re.sub(r'〔[^〕]*〕|\[[TD]\d+-\d+\]','',general_prose)
            if not re.search(r'[\w]',general_prose):errors.append('Empty 通用内容总结')
        if names.count(professional)>1:errors.append('Duplicate 专业知识分析 section')
        if professional in names and general in names and names.index(professional)<names.index(general):errors.append('专业知识分析 must follow 通用内容总结')
        if coverage not in names:errors.append('Missing 输入与覆盖说明 heading')
        elif names[-1]!=coverage:errors.append('输入与覆盖说明 must be the last level-two section')
        appendix=re.search(r'^## (?:输入与覆盖说明|附录[：: ]+输入与覆盖说明)',raw,re.M)
        metrics={'document_chars':len(raw),'unique_evidence_refs':len(refs),'appendix_char_ratio':round((len(raw)-appendix.start())/max(1,len(raw)),3) if appendix else None}
        if len(raw)>4000 and metrics['appendix_char_ratio'] is not None and metrics['appendix_char_ratio']>0.15:warnings.append('Coverage appendix exceeds 15% of document; review reader relevance (not a hard limit).')
        if m['mode']=='audience_only' and '仅弹幕' not in raw:errors.append('Audience-only output must contain 仅弹幕 limitation')
        if m['mode']=='subtitle_primary' and not any(x.startswith('T') for x in refs):errors.append('No subtitle evidence references')
        if '输入与覆盖说明' not in raw:errors.append('Missing 输入与覆盖说明')
    result={'status':'structure_passed' if not errors else 'incomplete_or_invalid','mode':m['mode'],'planned_chunks':len(m['chunks']),'reviewed_chunk_notes':len(checked),'missing_chunks':missing,'errors':errors,'warnings':warnings,'metrics':metrics,'semantic_accuracy_verified':False}
    dump(work/'delivery-check.json',result);return result

def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--output',required=True,type=Path);a.add_argument('--document',required=True,type=Path);args=a.parse_args()
    result=check(args.output,args.document);print(json.dumps(result,ensure_ascii=False,indent=2));sys.exit(0 if not result['errors'] else 2)
if __name__=='__main__':main()
