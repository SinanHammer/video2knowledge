import fs from 'node:fs/promises';
import path from 'node:path';
import { chunkFileName } from '../shared/evidence-contracts.js';
import type { EvidenceChunk } from '../shared/evidence-contracts.js';
import type { PackagePromptResult } from '../shared/package-prompt-contracts.js';

export type { PackagePromptResult } from '../shared/package-prompt-contracts.js';

export interface PackagePromptParts {
  instructions: string;
  template: string;
  checklist: string;
  sourceSummary: string;
  chunkIndex: number;
  chunkCount: number;
  chunkId: string;
  chunkMarkdown: string;
}

export function composePackagePrompt(parts: PackagePromptParts): string {
  return [
    '# 处理规则',
    '',
    parts.instructions.trim(),
    '',
    '# 输出模板（严格按此结构输出 Markdown）',
    '',
    parts.template.trim(),
    '',
    '# 自检清单（输出前逐条检查）',
    '',
    parts.checklist.trim(),
    '',
    '# 视频信息',
    '',
    parts.sourceSummary.trim(),
    '',
    `# 本块字幕证据（第 ${parts.chunkIndex}/${parts.chunkCount} 块：${parts.chunkId}）`,
    '',
    parts.chunkMarkdown.trimEnd(),
    '',
  ].join('\n');
}

function summarizeSource(source: Record<string, unknown>): string {
  const text = (value: unknown): string =>
    typeof value === 'string' ? value : '未知';
  const number = (value: unknown): string =>
    typeof value === 'number' ? String(value) : '未知';
  const lines = [`- 标题：${text(source.title)}`];
  if (typeof source.videoTitle === 'string') {
    const normalized = source.videoTitle.trim();
    const title =
      typeof source.title === 'string' ? source.title.trim() : source.title;
    if (normalized.length > 0 && normalized !== title) {
      lines.push(`- 视频标题：${source.videoTitle}`);
    }
  }
  lines.push(
    `- UP 主：${text(source.uploader)}`,
    `- 分 P：P${number(source.episodeNumber)}（${text(source.bvid)}）`,
    `- 字幕：${text(source.subtitleType)} / ${text(source.language)}`,
    `- 任务包版本：${number(source.packageRevision)}（规则版本 ${text(source.rulesVersion)}）`,
  );
  return lines.join('\n');
}

function isEvidenceChunk(value: unknown): value is EvidenceChunk {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as EvidenceChunk).id === 'string' &&
    Array.isArray((value as EvidenceChunk).cueIds)
  );
}

function invalidPackage(): PackagePromptResult {
  return {
    ok: false,
    code: 'PACKAGE_UNREADABLE',
    message: '任务包缺失或损坏，请重新生成任务包。',
  };
}

export async function loadPackagePrompt(
  packageDir: string,
  chunkIndex: number,
): Promise<PackagePromptResult> {
  let evidence: unknown;
  try {
    evidence = JSON.parse(
      await fs.readFile(path.join(packageDir, 'evidence.json'), 'utf8'),
    );
  } catch {
    return invalidPackage();
  }
  const chunks =
    typeof evidence === 'object' && evidence !== null
      ? (evidence as { chunks?: unknown }).chunks
      : undefined;
  if (
    !Array.isArray(chunks) ||
    chunks.some((chunk) => !isEvidenceChunk(chunk))
  ) {
    return invalidPackage();
  }
  if (chunkIndex < 1 || chunkIndex > chunks.length) {
    return {
      ok: false,
      code: 'CHUNK_OUT_OF_RANGE',
      message: `分块序号超出范围（1-${chunks.length}）。`,
    };
  }
  const chunk = chunks[chunkIndex - 1]!;
  let instructions: string;
  let template: string;
  let checklist: string;
  let chunkMarkdown: string;
  let sourceRaw: string;
  try {
    [instructions, template, checklist, chunkMarkdown, sourceRaw] =
      await Promise.all([
        fs.readFile(path.join(packageDir, 'instructions.md'), 'utf8'),
        fs.readFile(path.join(packageDir, 'output-template.md'), 'utf8'),
        fs.readFile(path.join(packageDir, 'checklist.md'), 'utf8'),
        fs.readFile(path.join(packageDir, chunkFileName(chunk.id)), 'utf8'),
        fs.readFile(path.join(packageDir, 'source.json'), 'utf8'),
      ]);
  } catch {
    return invalidPackage();
  }
  let source: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(sourceRaw);
    if (typeof parsed === 'object' && parsed !== null) {
      source = parsed as Record<string, unknown>;
    }
  } catch {
    return invalidPackage();
  }
  return {
    ok: true,
    prompt: composePackagePrompt({
      instructions,
      template,
      checklist,
      sourceSummary: summarizeSource(source),
      chunkIndex,
      chunkCount: chunks.length,
      chunkId: chunk.id,
      chunkMarkdown,
    }),
    chunkId: chunk.id,
    chunkCount: chunks.length,
  };
}
