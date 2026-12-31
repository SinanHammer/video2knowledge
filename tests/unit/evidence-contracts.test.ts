import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PACKAGE_RULES_MIRROR,
  PACKAGE_RULES_VERSION,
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
    expect(PACKAGE_RULES_VERSION).toBe('1.1.0');
    for (const [fileName, content] of Object.entries(PACKAGE_RULES_MIRROR)) {
      const disk = await fs.readFile(
        path.join('resources', 'processing-rules', fileName),
        'utf8',
      );
      expect(disk.replace(/\r\n/g, '\n')).toBe(content);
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
    ];
    for (const code of codes) {
      const info = getEvidenceError(code);
      expect(info).not.toBeNull();
      expect(info?.code).toBe(code);
      expect(info?.message.length).toBeGreaterThan(0);
      expect(info?.retryAction.length).toBeGreaterThan(0);
      expect(info?.message).not.toMatch(/[A-Z]:\\|\\\\/);
      expect(info?.retryAction).not.toMatch(/[A-Z]:\\|\\\\/);
    }
    expect(getEvidenceError('SUBTITLE_NO_AVAILABLE')?.needsUser).toBe(true);
    expect(getEvidenceError('SUBTITLE_NO_TRACKS')?.needsUser).toBe(true);
    expect(getEvidenceError('SUBTITLE_INVALID_FORMAT')?.needsUser).toBe(false);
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
      'evidence/CHUNK-001.md',
    ]);
    expect(SUBTITLE_LANGUAGES).toEqual(['auto', 'zh', 'en', 'ja', 'ko']);
    expect(isSubtitleLanguage('zh')).toBe(true);
    expect(isSubtitleLanguage('fr')).toBe(false);
    expect(isSubtitleLanguage(42)).toBe(false);
  });
});
