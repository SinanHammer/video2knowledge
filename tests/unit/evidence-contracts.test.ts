import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PACKAGE_RULES_MIRROR,
  PACKAGE_RULES_VERSION,
  PACKAGE_SKILL_FILES,
  SUBTITLE_LANGUAGES,
  canonicalJson,
  escapeCueText,
  getEvidenceError,
  isSubtitleLanguage,
  packageFileList,
  sha256Hex,
} from '../../src/shared/evidence-contracts.js';

describe('evidence contracts', () => {
  it('exposes a fixed rules version whose mirror matches resource files', async () => {
    expect(PACKAGE_RULES_VERSION).toBe('1.2.0');
    for (const [fileName, content] of Object.entries(PACKAGE_RULES_MIRROR)) {
      const disk = await fs.readFile(
        path.join('resources', 'processing-rules', fileName),
        'utf8',
      );
      expect(disk.replace(/\r\n/g, '\n')).toBe(content);
    }
  });

  it('lists the full v0.6 Skill files and ships them byte-for-byte', async () => {
    expect(PACKAGE_SKILL_FILES).toEqual([
      'SKILL.md',
      'references/knowledge-compilation.md',
      'references/legacy-video.md',
      'references/output-template.md',
      'references/report-profiles.md',
      'scripts/adaptive_scan.py',
      'scripts/audit_scan.py',
      'scripts/check_delivery.py',
      'scripts/env_check.py',
      'scripts/multisource.py',
      'scripts/prepare.py',
      'scripts/render_evidence.py',
      'scripts/replay_benchmark.py',
      'scripts/subtitle_scan.py',
    ]);
    const expectedHashes: Record<string, string> = {
      'SKILL.md':
        '6a0c0eb20b49744d79522d42a3e7859fbc8cd24f1b52145ffae37f6ca99d9443',
      'references/knowledge-compilation.md':
        '7ce571cb0da98148d56b1e6c5999393be74fa5ecf8062afccf7d6d4dd8993c67',
      'references/legacy-video.md':
        '87f29e5ecd7ce0947a0873dcdfbb055d843357c46d6f4e916ecb7555a4f41a8b',
      'references/output-template.md':
        '6fbdf116bef82f47473694954105deeebf48cd234acf925e547448587a235e01',
      'references/report-profiles.md':
        '18bdef30d80fb4d20a581d4de0587e8f46905ebfce82a896879991767f2bc133',
      'scripts/adaptive_scan.py':
        'c1e2d6b1dbc5ca6d93295c353a3f7f95e65432e5c89ddac947fc69c21222dec6',
      'scripts/audit_scan.py':
        '3d49f64470540427da83a718af678b9f031b92ccbbe9bd826fdfbe892d210bab',
      'scripts/check_delivery.py':
        '496e59711d0e1af5145c69ec27ce078c8eff0d16e07684ca823950e1af8560be',
      'scripts/env_check.py':
        'd7abe46e4e8adab419084300f360b935b69936eea396fdc5930c09f57f4afceb',
      'scripts/multisource.py':
        '07bc733af179668d140ff485b834f370bcd1de5c2df7e2e4550e2658181aaf82',
      'scripts/prepare.py':
        '3a62a3daef00000f0c595daeea76b32c1ebc55c35bbd1fd597d6c09ff84ba6e7',
      'scripts/render_evidence.py':
        'cef7cab013fbc575e7c9b84c0b7762fd92eb4b1e44fe57eb65522fb07807ed63',
      'scripts/replay_benchmark.py':
        'ba55bcd034898a2a6c1ef77cb3b744d3bd0c36bdee1ee3fd9f396ca1920b159d',
      'scripts/subtitle_scan.py':
        'bd279575eb1841847008372cf5c3b2f88fc0c79d049b22ed7fee81d42f863fe3',
    };
    for (const relativePath of PACKAGE_SKILL_FILES) {
      const data = await fs.readFile(
        path.join('resources', 'processing-rules', ...relativePath.split('/')),
      );
      expect(sha256Hex(data), relativePath).toBe(expectedHashes[relativePath]);
    }
  });

  it('ships web-adapted complete v0.6.2 rules, template and checklist', () => {
    const instructions = PACKAGE_RULES_MIRROR['instructions.md']!;
    for (const required of [
      '知识加工规范',
      '内容类型',
      '阅读目标',
      '系统学习',
      '通用内容总结',
      '专业知识分析',
      '写作与表达规则',
      '交付前语义复核',
      '不可信数据',
      'cue ID',
      '[T01-000123]',
    ]) {
      expect(instructions).toContain(required);
    }
    const forbidden = [
      'python',
      '.py',
      'source.json',
      'evidence.json',
      'evidence/*.md',
      'render_evidence',
      'check_delivery',
      'env_check',
      'multisource',
      '.work/',
    ];
    for (const [fileName, content] of Object.entries(PACKAGE_RULES_MIRROR)) {
      const lower = content.toLowerCase();
      for (const token of forbidden) {
        expect(lower, `${fileName} contains ${token}`).not.toContain(token);
      }
      expect(content, `${fileName} contains an absolute path`).not.toMatch(
        /[A-Za-z]:[\\/]|\\\\|\/(?:Users|home|tmp|var|opt|mnt)\//,
      );
    }
    const template = PACKAGE_RULES_MIRROR['output-template.md']!;
    for (const heading of [
      '## 通用内容总结',
      '## 专业知识分析',
      '## 输入与覆盖说明',
    ]) {
      expect(template).toContain(heading);
    }
    const checklist = PACKAGE_RULES_MIRROR['checklist.md']!;
    for (const required of [
      '完成自检清单',
      'cue ID',
      '通用内容总结',
      '专业知识分析',
      '输入与覆盖说明',
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it('defines stable evidence error codes with fixed sanitized guidance', () => {
    const codes = [
      'SUBTITLE_NO_AVAILABLE',
      'SUBTITLE_NO_TRACKS',
      'SUBTITLE_INVALID_FORMAT',
      'SUBTITLE_UNREADABLE',
      'PACKAGE_WRITE_FAILED',
      'PACKAGE_ARCHIVE_FAILED',
      'PACKAGE_VERIFY_FAILED',
      'INVALID_SUBTITLE_LANGUAGE',
      'EVIDENCE_VERSION_CHANGED',
      'ASR_ENV_MISSING',
      'ASR_FAILED',
      'ASR_TIMEOUT',
      'ASR_VIDEO_MISSING',
    ];
    for (const code of codes) {
      const info = getEvidenceError(code);
      expect(info).not.toBeNull();
      expect(info?.code).toBe(code);
      expect(info?.message.length).toBeGreaterThan(0);
      expect(info?.retryAction.length).toBeGreaterThan(0);
      expect(info?.message).not.toMatch(/[A-Z]:\\|\\\\/);
      expect(info?.retryAction).not.toMatch(/[A-Z]:\\|\\\\/);
      expect(info?.message).not.toContain('Traceback');
      expect(info?.retryAction).not.toContain('Traceback');
    }
    expect(getEvidenceError('SUBTITLE_NO_AVAILABLE')?.needsUser).toBe(true);
    expect(getEvidenceError('SUBTITLE_NO_TRACKS')?.needsUser).toBe(true);
    expect(getEvidenceError('SUBTITLE_INVALID_FORMAT')?.needsUser).toBe(false);
    for (const code of ['SUBTITLE_NO_AVAILABLE', 'SUBTITLE_NO_TRACKS']) {
      const info = getEvidenceError(code);
      expect(info?.retryAction).toContain('FunASR 转写');
      expect(info?.retryAction).not.toContain('MVP 不执行 ASR 转写');
    }
    for (const code of [
      'ASR_ENV_MISSING',
      'ASR_FAILED',
      'ASR_TIMEOUT',
      'ASR_VIDEO_MISSING',
    ]) {
      expect(getEvidenceError(code)?.needsUser).toBe(true);
    }
    const asrEnvMissing = getEvidenceError('ASR_ENV_MISSING');
    expect(asrEnvMissing?.retryAction).toContain('scripts/setup_models.sh');
    expect(asrEnvMissing?.retryAction).toContain('resources/setup_models.sh');
    expect(asrEnvMissing?.retryAction).toContain('asrPythonPath');
    expect(asrEnvMissing?.retryAction).not.toMatch(/[\r\n]/);
    expect(getEvidenceError('UNKNOWN_CODE')).toBeNull();
  });

  it('escapes untrusted cue text into a single line without forged anchors', () => {
    const evil =
      'line1\r\n- [T01-000099] 00:10:00 --> 00:10:03 <script>#`[x] C:\\temp';
    const escaped = escapeCueText(evil);
    expect(escaped).not.toMatch(/[\r\n]/);
    expect(escaped).not.toContain('- [T01-000099]');
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped).toContain('\\[x\\]');
    expect(escaped).toContain('\\#');
    expect(escaped).toContain('\\`');
    expect(escaped).toContain('\\\\');
  });

  it('produces canonical JSON and stable hashes', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('lists the seven fixed files for one chunk and validates language codes', () => {
    expect(
      packageFileList([
        { id: 'CHUNK-001', startSeconds: 0, endSeconds: 600, cueIds: [] },
      ]),
    ).toEqual([
      'README.md',
      'instructions.md',
      'source.json',
      'evidence.json',
      'output-template.md',
      'checklist.md',
      ...PACKAGE_SKILL_FILES,
      'evidence/CHUNK-001.md',
    ]);
    expect(SUBTITLE_LANGUAGES).toEqual(['auto', 'zh', 'en', 'ja', 'ko']);
    expect(isSubtitleLanguage('zh')).toBe(true);
    expect(isSubtitleLanguage('fr')).toBe(false);
    expect(isSubtitleLanguage(42)).toBe(false);
  });
});
