import fs from 'node:fs/promises';
import path from 'node:path';
import {
  PACKAGE_RULES_MIRROR,
  PACKAGE_RULES_VERSION,
  PACKAGE_SKILL_FILES,
  canonicalJson,
  escapeCueText,
  getEvidenceError,
  packageFileList,
  sha256Hex,
} from '../shared/evidence-contracts.js';
import { formatTimestamp } from './subtitle-processor.js';
import type {
  EvidenceChunk,
  EvidenceJson,
  PackageManifestEntry,
  PackageSourceJson,
  StageErrorInfo,
  SubtitleCue,
  SubtitleSelection,
} from '../shared/evidence-contracts.js';
import type { TaskRecord } from '../shared/task-schema.js';

export interface BuildPackageInput {
  taskDir: string;
  stagingDir: string;
  task: TaskRecord;
  selection: SubtitleSelection;
  cues: SubtitleCue[];
  chunks: EvidenceChunk[];
  evidenceSha256: string;
  packageRevision: number;
  generatedAt: string;
  skillResourcesDir?: string;
}

export const PROCESSING_RULES_DIR_ENV = 'VIDEO2KNOWLEDGE_PROCESSING_RULES_DIR';

/**
 * Resolves the processing-rules directory used when the caller does not pass
 * `skillResourcesDir`. The main process passes its `resolveProcessingRulesDir`
 * result through `PROCESSING_RULES_DIR_ENV`; packaged workers fall back to
 * `<resourcesPath>/processing-rules` and direct/test calls to the repository
 * copy. No existsSync probe or silent fallback to another directory happens
 * when a configured directory is missing its skill files.
 */
export function resolveDefaultSkillResourcesDir(): string {
  const configured = process.env[PROCESSING_RULES_DIR_ENV];
  if (typeof configured === 'string' && configured.trim() !== '') {
    return configured;
  }
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string })
    .resourcesPath;
  if (typeof resourcesPath === 'string' && resourcesPath.length > 0) {
    return path.join(resourcesPath, 'processing-rules');
  }
  return path.join(process.cwd(), 'resources', 'processing-rules');
}

export type PackageResult<T> =
  { ok: true; value: T } | { ok: false; error: StageErrorInfo };

export interface BuiltPackage {
  files: PackageManifestEntry[];
  evidenceSha256: string;
}

export function computeEvidenceFingerprint(input: {
  rulesVersion?: string;
  task: TaskRecord;
  selection: SubtitleSelection;
  cues: SubtitleCue[];
  chunks: EvidenceChunk[];
}): string {
  const task = input.task;
  const candidate = input.selection.candidate;
  return sha256Hex(
    canonicalJson({
      rulesVersion: input.rulesVersion ?? PACKAGE_RULES_VERSION,
      bvid: task.source.bvid,
      episodeNumber: task.source.episodeNumber,
      title: task.source.title,
      uploader: task.source.uploader,
      durationSeconds: task.source.durationSeconds,
      subtitlePath: candidate.relativePath,
      subtitleType: candidate.subtitleType,
      language: candidate.language,
      cues: input.cues,
      chunks: input.chunks,
    }),
  );
}

export function renderChunkMarkdown(
  chunk: EvidenceChunk,
  cues: SubtitleCue[],
): string {
  const byId = new Map(cues.map((cue) => [cue.id, cue]));
  const lines = [`# ${chunk.id}`, ''];
  for (const cueId of chunk.cueIds) {
    const cue = byId.get(cueId);
    if (!cue) {
      continue;
    }
    const escaped = escapeCueText(cue.text);
    lines.push(
      `- [${cue.id}] ${formatTimestamp(cue.startSeconds)} --> ${formatTimestamp(cue.endSeconds)} ${escaped}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export async function buildPackage(
  input: BuildPackageInput,
): Promise<PackageResult<BuiltPackage>> {
  const { taskDir, stagingDir, task, selection, cues, chunks } = input;
  if (
    path.dirname(path.resolve(stagingDir)) !== path.resolve(taskDir) ||
    !/^package-next-/.test(path.basename(stagingDir))
  ) {
    return { ok: false, error: getEvidenceError('PACKAGE_WRITE_FAILED')! };
  }
  const candidate = selection.candidate;
  const source: PackageSourceJson = {
    bvid: task.source.bvid,
    episodeNumber: task.source.episodeNumber,
    title: task.source.title,
    ...(typeof task.source.videoTitle === 'string' &&
    task.source.videoTitle.trim().length > 0
      ? { videoTitle: task.source.videoTitle }
      : {}),
    uploader: task.source.uploader,
    durationSeconds: task.source.durationSeconds,
    subtitlePath: candidate.relativePath,
    subtitleType: candidate.subtitleType,
    language: candidate.language,
    generatedAt: input.generatedAt,
    packageRevision: input.packageRevision,
    evidenceSha256: input.evidenceSha256,
    rulesVersion: PACKAGE_RULES_VERSION,
  };
  const evidence: EvidenceJson = {
    schemaVersion: 1,
    cues,
    chunks,
  };
  const fileContents = new Map<string, string | Buffer>([
    ['README.md', PACKAGE_RULES_MIRROR['README.md']!],
    ['instructions.md', PACKAGE_RULES_MIRROR['instructions.md']!],
    ['output-template.md', PACKAGE_RULES_MIRROR['output-template.md']!],
    ['checklist.md', PACKAGE_RULES_MIRROR['checklist.md']!],
    ['source.json', `${JSON.stringify(source, null, 2)}\n`],
    ['evidence.json', `${JSON.stringify(evidence, null, 2)}\n`],
  ]);
  for (const chunk of chunks) {
    fileContents.set(
      `evidence/${chunk.id}.md`,
      renderChunkMarkdown(chunk, cues),
    );
  }

  const skillRoot =
    input.skillResourcesDir ?? resolveDefaultSkillResourcesDir();
  try {
    for (const relativePath of PACKAGE_SKILL_FILES) {
      const data = await fs.readFile(
        path.join(skillRoot, ...relativePath.split('/')),
      );
      fileContents.set(relativePath, data);
    }
    await fs.rm(stagingDir, { recursive: true, force: true });
    await fs.mkdir(path.join(stagingDir, 'evidence'), { recursive: true });
    const expected = packageFileList(chunks);
    const files: PackageManifestEntry[] = [];
    for (const fileName of expected) {
      const content = fileContents.get(fileName);
      if (content === undefined) {
        return { ok: false, error: getEvidenceError('PACKAGE_WRITE_FAILED')! };
      }
      const target = path.resolve(stagingDir, fileName);
      if (!target.startsWith(path.resolve(stagingDir) + path.sep)) {
        return { ok: false, error: getEvidenceError('PACKAGE_WRITE_FAILED')! };
      }
      await fs.mkdir(path.dirname(target), { recursive: true });
      if (typeof content === 'string') {
        await fs.writeFile(target, content, 'utf8');
      } else {
        await fs.writeFile(target, content);
      }
      files.push({
        fileName,
        sizeBytes:
          typeof content === 'string'
            ? Buffer.byteLength(content, 'utf8')
            : content.length,
        sha256: sha256Hex(content),
      });
    }
    return { ok: true, value: { files, evidenceSha256: input.evidenceSha256 } };
  } catch {
    return { ok: false, error: getEvidenceError('PACKAGE_WRITE_FAILED')! };
  }
}

export async function verifyPackage(
  packageDir: string,
  expectedChunks?: EvidenceChunk[],
  expectedFiles?: PackageManifestEntry[],
): Promise<PackageResult<PackageManifestEntry[]>> {
  const base = path.resolve(packageDir);
  try {
    const evidenceData = JSON.parse(
      await fs.readFile(path.join(base, 'evidence.json'), 'utf8'),
    ) as EvidenceJson;
    if (
      evidenceData.schemaVersion !== 1 ||
      !Array.isArray(evidenceData.chunks)
    ) {
      return { ok: false, error: getEvidenceError('PACKAGE_VERIFY_FAILED')! };
    }
    const chunks = expectedChunks ?? evidenceData.chunks;
    const expected = packageFileList(chunks);
    if (expectedFiles) {
      const expectedByName = new Map(
        expectedFiles.map((entry) => [entry.fileName, entry]),
      );
      if (
        expectedFiles.length !== expected.length ||
        expected.some((name) => !expectedByName.has(name))
      ) {
        return { ok: false, error: getEvidenceError('PACKAGE_VERIFY_FAILED')! };
      }
    }
    const topLevel = await fs.readdir(base, { withFileTypes: true });
    const expectedTop = new Set(expected.map((name) => name.split('/')[0]!));
    if (topLevel.some((entry) => !expectedTop.has(entry.name))) {
      return { ok: false, error: getEvidenceError('PACKAGE_VERIFY_FAILED')! };
    }
    const expectedSubdirs = new Map<string, Set<string>>();
    for (const fileName of expected) {
      const segments = fileName.split('/');
      if (segments.length < 2) {
        continue;
      }
      const directory = segments[0]!;
      const names = expectedSubdirs.get(directory) ?? new Set<string>();
      names.add(segments.slice(1).join('/'));
      expectedSubdirs.set(directory, names);
    }
    for (const [directory, expectedNames] of expectedSubdirs) {
      const entries = await fs.readdir(path.join(base, directory), {
        withFileTypes: true,
      });
      if (
        entries.some(
          (entry) => entry.isDirectory() || !expectedNames.has(entry.name),
        )
      ) {
        return { ok: false, error: getEvidenceError('PACKAGE_VERIFY_FAILED')! };
      }
    }
    const files: PackageManifestEntry[] = [];
    for (const fileName of expected) {
      const target = path.resolve(base, fileName);
      if (!target.startsWith(base + path.sep)) {
        return { ok: false, error: getEvidenceError('PACKAGE_VERIFY_FAILED')! };
      }
      const data = await fs.readFile(target);
      const entry: PackageManifestEntry = {
        fileName,
        sizeBytes: data.length,
        sha256: sha256Hex(data),
      };
      const reference = expectedFiles?.find(
        (expectedEntry) => expectedEntry.fileName === fileName,
      );
      if (
        reference &&
        (reference.sizeBytes !== entry.sizeBytes ||
          reference.sha256 !== entry.sha256)
      ) {
        return { ok: false, error: getEvidenceError('PACKAGE_VERIFY_FAILED')! };
      }
      files.push(entry);
    }
    return { ok: true, value: files };
  } catch {
    return { ok: false, error: getEvidenceError('PACKAGE_VERIFY_FAILED')! };
  }
}
