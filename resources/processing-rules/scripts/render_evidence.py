#!/usr/bin/env python3
"""Deterministic reader-facing citation timestamps; no semantic summarization."""
import argparse
import json
import math
import re
from pathlib import Path
from multisource import sha

REF = r'\[([TD]\d+-\d+)\]'
CLUSTER = r'(?:\[[TD]\d+-\d+\])(?:[ \t]*\[[TD]\d+-\d+\])*'
WRAPPER = re.compile(r'〔[^〔〕\n｜]*｜(' + CLUSTER + r')〕')
FENCE = re.compile(r'^\s{0,3}(`{3,}|~{3,})')
INLINE = re.compile(r'(`+)([^`\n]*?)\1')


def load_index(work, manifest, verify=True):
    index = {}
    for src in manifest['sources']:
        if 'path' not in src:
            continue
        rel = src['path']
        path = work / rel
        if verify and (not path.is_file() or sha(path) != manifest['artifacts'].get(rel)):
            raise ValueError('Missing or changed evidence: ' + rel)
        for row in json.loads(path.read_text(encoding='utf-8')):
            if row['id'] in index:
                raise ValueError('Duplicate evidence ID: ' + row['id'])
            index[row['id']] = row
    return index


def prose_map(raw, fn):
    """Skip fenced examples and inline code. Markdown is otherwise preserved."""
    out = []
    fence = None
    for line in raw.splitlines(keepends=True):
        match = FENCE.match(line)
        if fence:
            out.append(line)
            if match and match[1][0] == fence[0] and len(match[1]) >= len(fence) and not line[match.end():].strip():
                fence = None
            continue
        if match:
            fence = match[1]
            out.append(line)
            continue
        start = 0
        for m in INLINE.finditer(line):
            out.append(fn(line[start:m.start()]))
            out.append(m[0])
            start = m.end()
        out.append(fn(line[start:]))
    return ''.join(out)


def body_refs(raw):
    result = set()
    def collect(s):
        result.update(re.findall(REF, s))
        return s
    prose_map(raw, collect)
    return result


def clock(t, upper=False):
    sec = math.ceil(t) if upper else math.floor(t)
    return f'{sec//3600:02d}:{sec//60%60:02d}:{sec%60:02d}'


def label(rows):
    if any(r['start'] is None for r in rows):
        return '无时间戳'
    start = min(r['start'] for r in rows)
    if any(r['end'] is None for r in rows):
        # No inferred end; group only contains a single start-only item.
        return clock(start) + (' 起' if rows[0]['role'] == 'subtitle' else '')
    return clock(start) + '–' + clock(max(r['end'] for r in rows), upper=True)


def annotate_cluster(match, index):
    ids = re.findall(REF, match[0])
    groups = []
    for ref in ids:
        if ref not in index:
            raise ValueError('Unknown reference: ' + ref)
        row = index[ref]
        prev = index[groups[-1][-1]] if groups else None
        # Only merge nearby, ordered, bounded evidence in the same source.
        if (prev and ref.split('-')[0] == prev['id'].split('-')[0]
                and all(r['start'] is not None and r['end'] is not None for r in (prev,row))
                and prev['start'] <= row['start'] <= prev['end'] + 45):
            groups[-1].append(ref)
        else:
            groups.append([ref])
    return ''.join('〔' + label([index[r] for r in group]) + '｜' + ''.join('['+r+']' for r in group) + '〕' for group in groups)


def render(raw, index):
    def transform(s):
        # Remove generated wrappers, recompute from source; keep groups separated
        # by re-forming consecutive wrappers into a single citation cluster.
        s = WRAPPER.sub(r'\1', s)
        return re.sub(CLUSTER, lambda m: annotate_cluster(m, index), s)
    return prose_map(raw, transform)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output', required=True, type=Path)
    p.add_argument('--document', required=True, type=Path)
    a = p.parse_args()
    work = a.output / '.work'
    m = json.loads((work/'manifest.json').read_text(encoding='utf-8'))
    if m['status'] != 'prepared':
        p.error('Preparation not complete')
    if a.document.resolve().parent != a.output.resolve():
        p.error('Document must be in output root')
    index = load_index(work, m)
    raw = a.document.read_text(encoding='utf-8')
    updated = render(raw, index)
    temp = a.document.with_name(a.document.name + '.tmp')
    temp.write_text(updated, encoding='utf-8')
    temp.replace(a.document)
    print(json.dumps({'references':len(body_refs(updated)), 'changed':raw!=updated}, ensure_ascii=False))


if __name__ == '__main__':
    main()
