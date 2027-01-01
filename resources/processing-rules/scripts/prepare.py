#!/usr/bin/env python3
"""Offline video evidence preparation. No network, no downloads, no model installation."""
import argparse, json, math, re, shutil, subprocess, sys, html
from pathlib import Path

def run(args, timeout=180):
    r=subprocess.run([str(x) for x in args], stdin=subprocess.DEVNULL, capture_output=True, text=True, errors='replace',timeout=timeout)
    if r.returncode: raise RuntimeError(r.stderr[-1600:])
    return r.stdout,r.stderr

def dump(p, obj):
    p.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

def ts(s):
    return f'{int(s//3600):02}:{int(s%3600//60):02}:{s%60:06.3f}'

def sec(t):
    n=[float(x) for x in t.replace(',','.').split(':')]; return sum(x*60**i for i,x in enumerate(reversed(n)))

def read_sub(p, duration):
    raw=p.read_text(encoding='utf-8-sig').replace('\r\n','\n'); rows=[]
    stamp=r'(?:\d+:)?\d{2}:\d{2}[,.]\d{3}'
    for block in re.split(r'\n\s*\n',raw.strip()):
        lines=block.splitlines()
        for i,line in enumerate(lines):
            m=re.match(rf'^\s*({stamp})\s*-->\s*({stamp})(?:\s|$)',line)
            if m:
                a,b=map(sec,m.groups()); txt=html.unescape(re.sub(r'<[^>]+>','',' '.join(lines[i+1:]))).strip()
                if txt and 0<=a<min(b,duration): rows.append(dict(start=a,end=min(b,duration),text=txt))
                break
    rows.sort(key=lambda r:(r['start'],r['end']))
    for i,r in enumerate(rows,1):r['id']=f'T{i:05d}'
    return rows

def prepare(a):
    src=Path(a.video).resolve(strict=True); out=Path(a.output).resolve(); out.mkdir(parents=True,exist_ok=False)
    manifest={'status':'running','source':src.name,'warnings':[],'artifacts':[],'transcript_status':'not_available','analysis_status':'not_generated'}
    mp=out/'manifest.json'; dump(mp,manifest)
    def warn(x):manifest['warnings'].append(x)
    def add(p):manifest['artifacts'].append(str(p.relative_to(out)))
    try:
        if not src.is_file():raise ValueError('Input must be a local file')
        info=json.loads(run(['ffprobe','-v','error','-show_format','-show_streams','-of','json',src])[0]); d=float(info['format']['duration'])
        if not math.isfinite(d) or d<=0:raise ValueError('Invalid duration')
        streams=info['streams']; vid=[s for s in streams if s['codec_type']=='video' and not s.get('disposition',{}).get('attached_pic')]; aud=[s for s in streams if s['codec_type']=='audio']; subs=[s for s in streams if s['codec_type']=='subtitle']
        meta={'duration_seconds':d,'video_streams':vid,'audio_streams':aud,'subtitle_streams':subs}; dump(out/'metadata.json',meta);add(out/'metadata.json')
        rows=[]; origin=None
        if a.subtitle:
            rows=read_sub(Path(a.subtitle),d);origin='external_subtitle';
            if not rows:warn('Provided subtitle contains no valid timed cues.')
        elif subs:
            text_codecs={'subrip','ass','ssa','mov_text','webvtt','text'}; choices=[s for s in subs if s.get('codec_name') in text_codecs]
            if a.subtitle_stream is not None: choices=[s for s in choices if s['index']==a.subtitle_stream]
            else:
                zh=[s for s in choices if s.get('tags',{}).get('language','').lower() in {'chi','zho','zh','cmn','zh-cn','zh-hans'}]
                if len(zh)==1:choices=zh
            if len(choices)==1:
                try:
                    p=out/'embedded.srt';run(['ffmpeg','-nostdin','-v','error','-i',src,'-map',f"0:{choices[0]['index']}",'-c:s','srt',p]);add(p);rows=read_sub(p,d);origin=f"embedded_stream_{choices[0]['index']}"
                except Exception as e:warn('Embedded subtitle extraction failed: '+str(e))
            else:warn('No unique supported text subtitle stream; choose --subtitle-stream or provide SRT/VTT. Bitmap subtitles need separate inspection.')
        if aud and not a.skip_audio:
            try:
                p=out/'audio.wav';run(['ffmpeg','-nostdin','-v','error','-i',src,'-map',f"0:{aud[0]['index']}",'-ac','1','-ar','16000','-c:a','pcm_s16le',p],600);add(p)
                if len(aud)>1:warn('First audio stream extracted; verify language before ASR.')
            except Exception as e:warn('Audio extraction failed: '+str(e))
        if not rows and aud and a.asr_model:
            try:
                from faster_whisper import WhisperModel
                model=Path(a.asr_model).resolve(strict=True)
                if not model.is_dir():raise ValueError('Model must be a local directory')
                segs,_=WhisperModel(str(model),device='cpu',compute_type='int8',local_files_only=True).transcribe(str(out/'audio.wav'),language=a.language,vad_filter=True)
                for seg in segs:
                    if seg.text.strip() and 0<=seg.start<min(d,seg.end):rows.append(dict(start=seg.start,end=min(d,seg.end),text=seg.text.strip()))
                for i,r in enumerate(rows,1):r['id']=f'T{i:05d}'
                origin='local_asr'
            except Exception as e:warn('Offline ASR unavailable: '+str(e))
        if rows:manifest['transcript_status']='available'
        elif aud:warn('No speech transcript. Audio extraction alone is not speech understanding. Output must be labeled visual-only or incomplete.')
        else:manifest['transcript_status']='no_audio_stream';warn('No audio stream; visual and subtitle evidence only.')
        end=total=0
        for r in rows:total+=max(0,r['end']-max(end,r['start']));end=max(end,r['end'])
        dump(out/'transcript.json',{'origin':origin,'time_coverage':total/d,'segments':rows});add(out/'transcript.json')
        (out/'transcript.md').write_text('# Timestamped transcript\n\n'+''.join(f"- [{r['id']}] {ts(r['start'])}–{ts(r['end'])} {r['text']}\n" for r in rows),encoding='utf-8');add(out/'transcript.md')
        frames=[]
        if vid and a.frames:
            v=vid[0]['index']; folder=out/'frames';folder.mkdir(); n=min(a.frames,max(1,math.ceil(d/a.interval))); times=[(d*(i+.5)/n,'uniform') for i in range(n)]
            # Budgeted scene-change supplement. Detection is heuristic, not comprehensive.
            remaining=a.frames-n
            if remaining:
                try:
                    _,err=run(['ffmpeg','-nostdin','-hide_banner','-i',src,'-map',f'0:{v}','-an','-vf',"scale=320:-2,select='gt(scene,0.30)',showinfo",'-f','null','-'],300)
                    candidates=[float(x) for x in re.findall(r'pts_time:([0-9.]+)',err)]
                    for t in candidates:
                        if 0<=t<d and all(abs(t-x)>1 for x,_ in times):times.append((t,'scene_change'));remaining-=1
                        if remaining<=0:break
                except Exception as e:warn('Scene scan unavailable; uniform sampling only: '+str(e))
            for i,(t,reason) in enumerate(sorted(times),1):
                p=folder/f'F{i:04}.jpg'
                try:
                    run(['ffmpeg','-nostdin','-v','error','-ss',str(t),'-i',src,'-map',f'0:{v}','-frames:v','1','-vf','scale=1280:-2','-threads','1','-q:v','3',p]);
                    if not p.is_file() or not p.stat().st_size:raise RuntimeError('Empty frame')
                    add(p);frames.append({'id':p.stem,'time':round(t,3),'reason':reason,'path':str(p.relative_to(out))})
                except Exception as e:warn(f'Frame {t:.3f} failed: {e}')
        dump(out/'frames.json',frames);add(out/'frames.json')
        manifest.update(status='evidence_ready' if rows or frames else 'blocked',evidence_mode='multimodal' if rows and frames else 'transcript_only' if rows else 'visual_only' if frames else 'none',frame_count=len(frames),transcript_count=len(rows))
        dump(mp,manifest);return 0 if rows or frames else 2
    except Exception as e:manifest.update(status='failed',error=str(e));dump(mp,manifest);raise

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('video');p.add_argument('--output',required=True);p.add_argument('--subtitle');p.add_argument('--subtitle-stream',type=int);p.add_argument('--frames',type=int,default=24);p.add_argument('--interval',type=float,default=45);p.add_argument('--skip-audio',action='store_true');p.add_argument('--asr-model');p.add_argument('--language',default='zh');a=p.parse_args()
    if not 0<=a.frames<=200 or not math.isfinite(a.interval) or a.interval<=0:p.error('Invalid sampling parameters')
    if a.subtitle and a.subtitle_stream is not None:p.error('Use only one subtitle source')
    if a.skip_audio and a.asr_model:p.error('--skip-audio conflicts with --asr-model')
    sys.exit(prepare(a))
if __name__=='__main__':main()
