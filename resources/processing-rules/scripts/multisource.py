#!/usr/bin/env python3
"""Offline multi-source ingestion; semantic analysis is performed by the host agent."""
import argparse, collections, hashlib, html, json, math, re, shutil, subprocess, sys
from pathlib import Path
import xml.etree.ElementTree as ET

def dump(path,obj):
    tmp=path.with_name(path.name+'.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    tmp.replace(path)

def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()

def stamp(s):
    v=0
    for x in s.strip().replace(',','.').split(':'):v=v*60+float(x)
    return v

def clean(s,ass=False):
    s=str(s)
    if ass:s=re.sub(r'\{[^}]*\}','',s).replace(r'\N',' ').replace(r'\n',' ').replace(r'\h',' ')
    else:s=html.unescape(re.sub(r'</?(?:i|b|u|font|c|v)(?:[ .][^>]*)?>','',s,flags=re.I))
    return ' '.join(s.split())

def parse(path,role):
    raw=path.read_text(encoding='utf-8-sig')
    ext=path.suffix.lower(); rows=[]; warnings=[]; rejected=0
    def add(a,b,t):
        nonlocal rejected
        try:
            a=None if a is None else float(a); b=None if b is None else float(b)
            t=clean(t,ext=='.ass')
            if not t or (a is not None and (not math.isfinite(a) or a<0)) or (b is not None and (a is None or not math.isfinite(b) or b<a)):raise ValueError()
            rows.append({'start':a,'end':b,'text':t})
        except (ValueError,TypeError):rejected+=1
    if role=='subtitle' and ext in ('.srt','.vtt'):
        st=r'(?:\d+:)?\d{2}:\d{2}[,.]\d{3}'
        for block in re.split(r'\n\s*\n',raw.strip()):
            lines=block.splitlines()
            if lines and lines[0].startswith(('NOTE','STYLE','REGION')):continue
            if lines and lines[0].startswith('WEBVTT'):
                lines=lines[1:]
                if not any('-->' in x for x in lines):continue
            for i,line in enumerate(lines):
                m=re.match(rf'^\s*({st})\s*-->\s*({st})(?:\s|$)',line)
                if m:add(stamp(m[1]),stamp(m[2]),' '.join(lines[i+1:]));break
            else:rejected+=1
    elif role=='subtitle' and ext=='.lrc':
        offset=re.search(r'\[offset:([+-]?\d+)\]',raw,re.I)
        shift=int(offset[1])/1000 if offset else 0
        for line in raw.splitlines():
            tags=list(re.finditer(r'\[(\d+:\d{2}(?:[.:]\d+)?)\]',line))
            if tags:
                for m in tags:
                    a=m[1]
                    if a.count(':')==2:a=a.rsplit(':',1)[0]+'.'+a.rsplit(':',1)[1]
                    add(stamp(a)+shift,None,line[tags[-1].end():])
            elif line.strip() and not re.match(r'^\[[a-zA-Z]+:',line):rejected+=1
        warnings.append('LRC only provides start times; no inferred end times.')
    elif role=='subtitle' and ext=='.txt':
        for line in raw.splitlines():
            if line.strip():add(None,None,line)
        warnings.append('TXT has no trusted timestamps; line order only.')
    elif ext in ('.ass','.ssa'):
        fields=None; events=False
        for line in raw.splitlines():
            line=line.strip()
            if line.startswith('['):events=line.lower()=='[events]';continue
            if not events:continue
            if line.lower().startswith('format:'):fields=[x.strip().lower() for x in line.split(':',1)[1].split(',')]
            elif line.lower().startswith('dialogue:'):
                try:
                    f=fields or 'layer,start,end,style,name,marginl,marginr,marginv,effect,text'.split(',')
                    values=line.split(':',1)[1].split(',',len(f)-1)
                    item=dict(zip(f,values))
                    add(stamp(item['start']),None if role=='danmaku' else stamp(item['end']),item['text'])
                except (KeyError,ValueError,IndexError):rejected+=1
    elif role=='danmaku' and ext=='.xml':
        if re.search(r'<!\s*(DOCTYPE|ENTITY)',raw,re.I):raise ValueError('XML DTD/entity declarations not allowed')
        for node in ET.fromstring(raw).iter('d'):
            try:add(float(node.attrib['p'].split(',')[0]),None,''.join(node.itertext()))
            except (KeyError,ValueError):rejected+=1
    elif ext=='.json':
        obj=json.loads(raw)
        if isinstance(obj,dict):
            if isinstance(obj.get('data'),(dict,list)):obj=obj['data']
            if isinstance(obj,dict):
                obj=next((obj[k] for k in ('body','segments','elems','danmaku','comments','items','data') if isinstance(obj.get(k),list)),None)
        if not isinstance(obj,list):raise ValueError('Unsupported JSON structure: expected array or body/segments/elems/danmaku/comments/items array')
        for item in obj:
            if not isinstance(item,dict):rejected+=1;continue
            t=next((item[k] for k in ('content','text','message','m') if isinstance(item.get(k),str)),'')
            if role=='subtitle':
                a=item.get('from',item.get('start')); b=item.get('to',item.get('end'))
                try:
                    if 'start_ms' in item:a=float(item['start_ms'])/1000
                    if 'end_ms' in item:b=float(item['end_ms'])/1000
                except (TypeError,ValueError):rejected+=1;continue
                if a is None or b is None:rejected+=1;continue
                add(a,b,t)
            else:
                a=item.get('time',item.get('start'))
                try:
                    if 'progress' in item:a=float(item['progress'])/1000
                    elif 'time_ms' in item:a=float(item['time_ms'])/1000
                    elif 'p' in item:a=float(str(item['p']).split(',')[0])
                    if a is None:raise ValueError()
                    add(a,None,t)
                except (TypeError,ValueError):rejected+=1
    else:raise ValueError(f'Unsupported {role} format: {ext}')
    if rejected:warnings.append(f'{rejected} invalid/unrecognized entries; inspect source if unexpected.')
    if rows and all(r['start'] is not None for r in rows):rows.sort(key=lambda r:r['start'])
    return rows,warnings,rejected

def probe(path):
    if not shutil.which('ffprobe'):return {'error':'ffprobe unavailable'}
    try:
        r=subprocess.run(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(path)],capture_output=True,text=True,timeout=40,check=True)
        obj=json.loads(r.stdout); duration=float(obj['format']['duration'])
        if not math.isfinite(duration) or duration<=0:raise ValueError('invalid duration')
        return {'duration':duration,'streams':[{'index':x['index'],'type':x['codec_type'],'codec':x.get('codec_name'),'language':x.get('tags',{}).get('language'),'attached_pic':bool(x.get('disposition',{}).get('attached_pic'))} for x in obj['streams']]}
    except Exception as e:return {'error':str(e)}

def infer(path):
    n=path.name.lower(); ext=path.suffix.lower()
    if ext in ('.mp4','.mkv','.webm','.mov','.avi','.flv'):return 'video'
    if ext in ('.m4a','.mp3','.wav','.aac','.flac','.ogg','.opus'):return 'audio'
    if ext=='.xml' or '弹幕' in n or 'danmaku' in n:return 'danmaku'
    if ext in ('.srt','.vtt','.lrc','.txt') or '字幕' in n or 'subtitle' in n:return 'subtitle'
    raise ValueError(f'Ambiguous input {path.name}; use --subtitle or --danmaku explicitly.')

def stats(rows,duration):
    timed=[r for r in rows if r['start'] is not None]
    ends=[r for r in timed if r['end'] is not None]
    last=None; union=0; gaps=[]
    for r in sorted(ends,key=lambda x:x['start']):
        a,b=r['start'],r['end']
        if duration is not None:a=min(a,duration);b=min(b,duration)
        if last is not None:gaps.append(max(0,a-last))
        union+=max(0,b-max(a,last if last is not None else a));last=max(b,last if last is not None else b)
    first=timed[0]['start'] if timed else None
    final=max((r['end'] if r['end'] is not None else r['start'] for r in timed),default=None)
    return {'count':len(rows),'chars':sum(len(r['text']) for r in rows),'first':first,'last':final,'timed_count':len(timed),'interval_count':len(ends),'max_internal_gap':max(gaps,default=None),'gaps_over_10s':sum(g>10 for g in gaps),'span_ratio':min(1,max(0,(final-first)/duration)) if duration and final is not None else None,'interval_union_ratio':union/duration if duration and ends else None,'out_of_range':sum(r['start']>duration or (r['end'] is not None and r['end']>duration+0.5) for r in timed) if duration else None}

def chunks(rows,seconds,chars):
    out=[];cur=[];size=0
    for r in rows:
        if cur and (size+len(r['text'])>chars or (r['start'] is not None and cur[0]['start'] is not None and r['start']-cur[0]['start']>=seconds)):
            out.append(cur);cur=[];size=0
        cur.append(r);size+=len(r['text'])
    if cur:out.append(cur)
    return out

def clock(t):
    if t is None:return 'untimed'
    return f'{int(t//3600):02}:{int(t%3600//60):02}:{t%60:06.3f}'

def main():
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('inputs',nargs='*',type=Path)
    for r in ('subtitle','danmaku','video','audio'):a.add_argument('--'+r,type=Path,action='append',default=[])
    a.add_argument('--output',required=True,type=Path,help='directory for final output; intermediates go in .work/')
    a.add_argument('--window',type=int,default=600);a.add_argument('--chars',type=int,default=5500)
    a.add_argument('--duration',type=float,help='known source duration in seconds, if no media supplied')
    a.add_argument('--primary-subtitle',type=int,default=1,help='1-based index among subtitle inputs; no automatic cross-language merging')
    args=a.parse_args()
    if args.window<=0 or args.chars<=0 or (args.duration is not None and (not math.isfinite(args.duration) or args.duration<=0)):a.error('invalid window/chars/duration')
    inputs=[(role,path.resolve(strict=True)) for role in ('subtitle','danmaku','video','audio') for path in getattr(args,role)]
    inputs += [(infer(x),x.resolve(strict=True)) for x in args.inputs]
    if not inputs:a.error('no input files')
    if len({x for _,x in inputs})!=len(inputs):a.error('duplicate input paths')
    if any(not x.is_file() for _,x in inputs):a.error('only local files supported')
    for role in ('video','audio'):
        if sum(r==role for r,_ in inputs)>1:a.error('one video group per run; at most one '+role)
    nsub=sum(r=='subtitle' for r,_ in inputs)
    if args.primary_subtitle<1 or (nsub and args.primary_subtitle>nsub):a.error('invalid primary subtitle index')
    output=args.output.resolve(); work=output/'.work'
    spec={'version':'0.5.0','inputs':[{'role':r,'path':str(x),'sha256':sha(x)} for r,x in inputs],'window':args.window,'chars':args.chars,'duration':args.duration,'primary_subtitle':args.primary_subtitle}
    if work.exists():
        old=json.loads((work/'manifest.json').read_text(encoding='utf-8'))
        if old['spec']!=spec:raise ValueError('Inputs or parameters changed; use a new output directory.')
        if old['status']!='prepared':raise ValueError('Incomplete preparation; use a new output directory.')
        for rel,h in old['artifacts'].items():
            if sha(work/rel)!=h:raise ValueError('Cache modified: '+rel)
        print(json.dumps(old,ensure_ascii=False,indent=2));return
    work.mkdir(parents=True)
    m={'spec':spec,'status':'running','warnings':[],'sources':[],'chunks':[],'artifacts':{}}
    dump(work/'manifest.json',m)
    duration=args.duration; media=[]; subs=[]; comments=[]
    for role,path in inputs:
        if role in ('video','audio'):
            info=probe(path);media.append(info)
            m['sources'].append({'role':role,'name':path.name,**info})
            if 'error' in info:m['warnings'].append(f'{role}: {info["error"]}')
    durations=[x['duration'] for x in media if 'duration'in x]
    if duration is None and durations:duration=durations[0]
    if duration is not None and any(abs(x-duration)>max(2,duration*.01) for x in durations):m['warnings'].append('Media durations disagree; verify same video/edition before fusion.')
    m['duration']=duration
    counters=collections.Counter()
    for role,path in inputs:
        if role not in ('subtitle','danmaku'):continue
        counters[role]+=1; idx=counters[role]
        try:rows,warnings,rejected=parse(path,role)
        except Exception as e:rows=[];warnings=[str(e)];rejected=None
        prefix=('T' if role=='subtitle' else 'D')+f'{idx:02d}'
        for i,r in enumerate(rows,1):r.update(id=f'{prefix}-{i:06d}',role=role)
        name=f'{role}-{idx:02d}.json'
        dump(work/name,rows)
        m['sources'].append({'role':role,'name':path.name,'index':idx,'path':name,'stats':stats(rows,duration),'warnings':warnings,'rejected':rejected})
        if role=='subtitle':subs.append(rows)
        else:comments.extend(rows)
    primary=subs[args.primary_subtitle-1] if subs else []
    if len(subs)>1:m['warnings'].append('Multiple subtitles: selected primary only; inspect alternatives, do not concatenate translations.')
    if len(comments) and counters['danmaku']>1:m['warnings'].append('Multiple danmaku files: may overlap; deduplicate exports before quantitative claims.')
    if duration is None:m['warnings'].append('Media duration unknown: cannot independently verify full-video coverage.')
    if len(inputs)>1:m['warnings'].append('Input identity is user-asserted; verify title/edition and timing before fusion.')
    if primary:
        mode='subtitle_primary'; target=primary
        m['next_steps']=['Read all primary chunks and write semantic notes; check gaps and suspect terminology.','Use secondary media only when needed; do not claim unreviewed visual/audio content.']
    elif any(r=='video' for r,_ in inputs) or any(r=='audio' for r,_ in inputs):
        mode='media_fallback_required';target=[]
        m['next_steps']=['Check embedded text subtitles and locally available ASR; use legacy prepare.py on the media input.','If video and ASR unavailable, use legacy visual/subtitle scan with explicit partial coverage.','Do not treat audio extraction or frame sampling as complete transcription.']
    else:
        mode='audience_only' if comments else 'blocked';target=comments
        m['next_steps']=['Only audience feedback may be summarized; source video content is unavailable.']
    if comments and primary:dump(work/'audience.json',sorted(comments,key=lambda r:r['start']))
    folder=work/'chunks';folder.mkdir()
    for i,group in enumerate(chunks(target,args.window,args.chars),1):
        cid=f'C{i:04d}'; name=f'chunks/{cid}.md'
        (work/name).write_text(f'# {cid} | {mode}\n\n'+'\n'.join(f'{r["id"]} | {clock(r["start"])}–{clock(r["end"])} | {r["text"]}' for r in group)+'\n',encoding='utf-8')
        m['chunks'].append({'id':cid,'path':name,'count':len(group),'first_id':group[0]['id'],'last_id':group[-1]['id'],'start':group[0]['start'],'end':group[-1]['end'] if group[-1]['end'] is not None else group[-1]['start']})
    m.update(status='prepared',mode=mode,primary_stats=stats(primary,duration),audience_count=len(comments),analysis_status='not_started')
    m['artifacts']={str(q.relative_to(work)):sha(q) for q in work.rglob('*') if q.is_file() and q.name!='manifest.json'}
    dump(work/'manifest.json',m);print(json.dumps(m,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
