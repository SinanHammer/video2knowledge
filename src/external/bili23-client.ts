import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import {
  bili23ExitCodeToError,
  classifyArtifactFileName,
  getDownloadError,
  type Bili23WorkerEvent,
  type DownloadArtifactManifestEntry,
  type DownloadErrorInfo,
  type DownloadStageName,
} from '../shared/download-contracts.js';
import { extractBilibiliVideoBvid } from './bilibili-video-url.js';
import {
  fetchWbiKeys as fetchWbiKeysFromNav,
  type WbiKeys,
} from './bili-wbi-client.js';

export interface Bili23ClientOptions {
  command?: string;
  argsPrefix?: string[];
  spawnEnv?: NodeJS.ProcessEnv;
  fileExists?: (target: string) => Promise<boolean>;
  listDir?: (dir: string) => Promise<string[]>;
  listDirRecursive?: (dir: string) => Promise<string[]>;
  hashFile?: (target: string) => Promise<{ sha256: string; sizeBytes: number }>;
  fetchWbiKeys?: () => Promise<WbiKeys | null>;
}

export type Bili23Failure = {
  ok: false;
  error: DownloadErrorInfo;
  diagnostic: string | null;
};

export type ProbeEnvironmentOutcome =
  { ok: true; version: string; cookieConfigured: boolean } | Bili23Failure;

export type ParseLinkOutcome =
  | {
      ok: true;
      title: string;
      uploader: string;
      durationSeconds: number | null;
      bvid: string;
      episodeNumber: number;
    }
  | Bili23Failure;

export type VerifyArtifactsOutcome =
  | { ok: true; files: DownloadArtifactManifestEntry[] }
  | {
      ok: false;
      error: DownloadErrorInfo;
      files: DownloadArtifactManifestEntry[];
    };

interface RunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  spawnErrno: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const VERSION_PATTERN = /bili23\s+(\d+\.\d+\.\d+)/;
const DIAGNOSTIC_MAX_LENGTH = 200;

export async function defaultHashFile(
  target: string,
): Promise<{ sha256: string; sizeBytes: number }> {
  const stat = await fsPromises.stat(target);
  const hash = createHash('sha256');
  const stream: Readable = (await import('node:fs')).createReadStream(target);
  await new Promise<void>((resolve, reject) => {
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return { sha256: hash.digest('hex'), sizeBytes: stat.size };
}

function decodeOutput(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('gbk').decode(buffer);
  }
}

function isWindows(): boolean {
  return process.platform === 'win32';
}

function quoteWindowsArg(arg: string): string {
  if (!/[\s&|<>^%!"]/.test(arg)) {
    return arg;
  }
  return `"${arg.replace(/"/g, '""')}"`;
}

function quoteWindowsCommandLine(command: string, args: string[]): string {
  return [command, ...args].map(quoteWindowsArg).join(' ');
}

export function sanitizeDiagnostic(stderr: string): string | null {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) =>
      // 控制字符清洗是 D9 的明确要求（脱敏），并非误用。
      // eslint-disable-next-line no-control-regex
      line.replace(/[\x00-\x1f\x7f]/g, ''),
    )
    .filter(
      (line) =>
        line.trim().length > 0 &&
        !/cookie|credential|[A-Za-z]:[\\/]|\\\\[A-Za-z0-9._-]+\\/i.test(line),
    );
  if (lines.length === 0) {
    return null;
  }
  const last = lines[lines.length - 1];
  if (last === undefined) {
    return null;
  }
  return last.length > DIAGNOSTIC_MAX_LENGTH
    ? last.slice(0, DIAGNOSTIC_MAX_LENGTH)
    : last;
}

export class Bili23Client {
  private readonly command: string;
  private readonly argsPrefix: string[];
  private readonly spawnEnv: NodeJS.ProcessEnv | undefined;
  private readonly fileExists: (target: string) => Promise<boolean>;
  private readonly listDir: (dir: string) => Promise<string[]>;
  private readonly listDirRecursive: (dir: string) => Promise<string[]>;
  private readonly hashFile: (target: string) => Promise<{
    sha256: string;
    sizeBytes: number;
  }>;
  private readonly fetchWbiKeys: () => Promise<WbiKeys | null>;
  private configPath: string | null = null;
  private activeChild: { kill(): void } | null = null;

  constructor(options: Bili23ClientOptions = {}) {
    this.command = options.command ?? 'bili23';
    this.argsPrefix = options.argsPrefix ?? [];
    this.spawnEnv = options.spawnEnv;
    this.fileExists = options.fileExists ?? defaultFileExists;
    this.listDir = options.listDir ?? defaultListDir;
    this.listDirRecursive = options.listDirRecursive ?? defaultListDirRecursive;
    this.hashFile = options.hashFile ?? defaultHashFile;
    this.fetchWbiKeys =
      options.fetchWbiKeys ??
      (() => fetchWbiKeysFromNav(this.spawnEnv ? { env: this.spawnEnv } : {}));
  }

  async probeEnvironment(): Promise<ProbeEnvironmentOutcome> {
    const versionRun = await this.run(['--version']);
    const notFound = this.notFoundFrom(versionRun);
    if (notFound) {
      return notFound;
    }
    if (versionRun.exitCode !== 0) {
      return this.failureFrom(versionRun);
    }
    const versionMatch = VERSION_PATTERN.exec(versionRun.stdout);
    if (!versionMatch) {
      return this.wrap(getDownloadError('BILI23_VERSION_UNKNOWN')!, versionRun);
    }

    const configRun = await this.run(['--no-color', 'config', 'path']);
    const configNotFound = this.notFoundFrom(configRun);
    if (configNotFound) {
      return configNotFound;
    }
    if (configRun.exitCode !== 0) {
      return this.failureFrom(configRun);
    }
    const configPath = configRun.stdout.trim();
    if (configPath.length === 0) {
      return this.wrap(getDownloadError('CONFIG_ERROR')!, configRun);
    }
    this.configPath = configPath;
    let configConfigured = await this.fileExists(configPath);
    if (!configConfigured) {
      // bili23 keeps defaults in memory until a config value is saved; saving a
      // default value makes it persist config.json using its own schema.
      const initRun = await this.run([
        '--no-color',
        'config',
        'set',
        'video_quality_id',
        '80',
      ]);
      const initNotFound = this.notFoundFrom(initRun);
      if (initNotFound) {
        return initNotFound;
      }
      if (initRun.exitCode !== 0) {
        return this.wrap(getDownloadError('CONFIG_ERROR')!, initRun);
      }
      configConfigured = await this.fileExists(configPath);
      if (!configConfigured) {
        return this.wrap(getDownloadError('CONFIG_ERROR')!, initRun);
      }
    }
    const cookiePath = path.join(path.dirname(configPath), 'cookie.json');
    const cookieConfigured = await this.fileExists(cookiePath);
    return {
      ok: true,
      version: versionMatch[1]!,
      cookieConfigured,
    };
  }

  async parseLink(
    source: string,
    episodeNumber: number,
  ): Promise<ParseLinkOutcome> {
    await this.syncWbiKeys();
    const run = await this.run(['--no-color', 'parse', source, '--json']);
    const notFound = this.notFoundFrom(run);
    if (notFound) {
      return notFound;
    }
    if (run.exitCode !== 0) {
      return this.failureFrom(run);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(run.stdout);
    } catch {
      return this.wrap(getDownloadError('LINK_PARSE_FAILED')!, run);
    }
    if (!isRecord(parsed)) {
      return this.wrap(getDownloadError('LINK_PARSE_FAILED')!, run);
    }
    const title = parsed.title;
    const uploader = parsed.uploader;
    const episodes = parsed.episodes;
    if (
      typeof title !== 'string' ||
      typeof uploader !== 'string' ||
      !Array.isArray(episodes)
    ) {
      return this.wrap(getDownloadError('LINK_PARSE_FAILED')!, run);
    }
    const distinctBvids = new Set<string>();
    for (const entry of episodes) {
      if (
        isRecord(entry) &&
        typeof entry.bvid === 'string' &&
        entry.bvid.length > 0
      ) {
        distinctBvids.add(entry.bvid);
      }
    }
    const isCollection = distinctBvids.size > 1;
    const inputBvid = extractBilibiliVideoBvid(source);
    let episode: unknown;
    if (inputBvid !== null) {
      const matches = episodes.filter(
        (entry) => isRecord(entry) && entry.bvid === inputBvid,
      );
      if (matches.length === 0) {
        return this.wrap(getDownloadError('LINK_PARSE_FAILED')!, run);
      }
      if (
        !Number.isInteger(episodeNumber) ||
        episodeNumber < 1 ||
        episodeNumber > matches.length
      ) {
        return this.wrap(getDownloadError('EPISODE_NOT_FOUND')!, run);
      }
      episode = matches[episodeNumber - 1];
    } else {
      if (isCollection) {
        return this.wrap(getDownloadError('LINK_PARSE_FAILED')!, run);
      }
      const matches = episodes.filter(
        (entry) => isRecord(entry) && entry.number === episodeNumber,
      );
      if (matches.length === 0) {
        return this.wrap(getDownloadError('EPISODE_NOT_FOUND')!, run);
      }
      episode = matches[0];
    }
    if (
      !isRecord(episode) ||
      typeof episode.title !== 'string' ||
      episode.title.length === 0 ||
      typeof episode.bvid !== 'string' ||
      episode.bvid.length === 0 ||
      typeof episode.duration !== 'number' ||
      !Number.isFinite(episode.duration)
    ) {
      return this.wrap(getDownloadError('LINK_PARSE_FAILED')!, run);
    }
    return {
      ok: true,
      title: isCollection ? episode.title : title,
      uploader,
      durationSeconds: episode.duration,
      bvid: episode.bvid,
      episodeNumber,
    };
  }

  async verifyArtifacts(
    attemptDir: string,
    beforeNames: string[],
  ): Promise<VerifyArtifactsOutcome> {
    const afterNames = await this.listDirRecursive(attemptDir);
    const beforeSet = new Set(beforeNames);
    const newNames = afterNames.filter((name) => !beforeSet.has(name));
    const files: DownloadArtifactManifestEntry[] = [];
    let unreadable = false;
    for (const name of newNames) {
      const kind = classifyArtifactFileName(name);
      if (!kind) {
        continue;
      }
      try {
        const { sha256, sizeBytes } = await this.hashFile(
          path.join(attemptDir, name),
        );
        files.push({ fileName: name, kind, sizeBytes, sha256 });
      } catch {
        unreadable = true;
      }
    }
    if (unreadable) {
      return {
        ok: false,
        error: getDownloadError('ARTIFACT_UNREADABLE')!,
        files: [],
      };
    }
    const hasVideo = files.some((entry) => entry.kind === 'video');
    if (!hasVideo) {
      return {
        ok: false,
        error: getDownloadError('ARTIFACTS_MISSING')!,
        files,
      };
    }
    return { ok: true, files };
  }

  async snapshotAttemptDir(attemptDir: string): Promise<string[]> {
    return this.listDirRecursive(attemptDir);
  }

  async resolveConfigPath(): Promise<string | null> {
    if (this.configPath !== null) {
      return this.configPath;
    }
    const run = await this.run(['--no-color', 'config', 'path']);
    if (run.spawnErrno !== null || run.exitCode !== 0) {
      return null;
    }
    const value = run.stdout.trim();
    if (value.length === 0) {
      return null;
    }
    this.configPath = value;
    return value;
  }

  private async syncWbiKeys(): Promise<void> {
    const configPath = await this.resolveConfigPath();
    if (configPath === null) {
      return;
    }
    let raw: string;
    try {
      raw = await fsPromises.readFile(configPath, 'utf8');
    } catch {
      return;
    }
    let config: unknown;
    try {
      config = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isRecord(config)) {
      return;
    }
    let keys: WbiKeys | null;
    try {
      keys = await this.fetchWbiKeys();
    } catch {
      return;
    }
    if (keys === null) {
      return;
    }
    if (config.img_key === keys.imgKey && config.sub_key === keys.subKey) {
      return;
    }
    const next = { ...config, img_key: keys.imgKey, sub_key: keys.subKey };
    const tmpPath = `${configPath}.${process.pid}.tmp`;
    try {
      await fsPromises.writeFile(
        tmpPath,
        JSON.stringify(next, null, 2),
        'utf8',
      );
      await fsPromises.rename(tmpPath, configPath);
    } catch {
      await fsPromises.rm(tmpPath, { force: true }).catch(() => undefined);
    }
  }

  private notFoundFrom(run: RunResult): Bili23Failure | null {
    if (run.spawnErrno === 'ENOENT') {
      return this.wrap(getDownloadError('BILI23_NOT_FOUND')!, run);
    }
    if (run.spawnErrno === 'EDECODE') {
      return this.wrap(getDownloadError('BILI23_OTHER')!, run);
    }
    return null;
  }

  private failureFrom(run: RunResult): Bili23Failure {
    const mapped =
      run.exitCode !== null ? bili23ExitCodeToError(run.exitCode) : null;
    return this.wrap(mapped ?? getDownloadError('DOWNLOAD_FAILED')!, run);
  }

  private wrap(error: DownloadErrorInfo, run: RunResult): Bili23Failure {
    return {
      ok: false,
      error,
      diagnostic: sanitizeDiagnostic(run.stderr),
    };
  }

  killChild(): void {
    this.activeChild?.kill();
  }

  private run(argsInput: string[]): Promise<RunResult> {
    return new Promise((resolve) => {
      const args = [...this.argsPrefix, ...argsInput];
      const useShell = isWindows() && this.command === 'bili23';
      const child = spawn(
        useShell ? quoteWindowsCommandLine(this.command, args) : this.command,
        useShell ? [] : args,
        {
          env: this.spawnEnv,
          windowsHide: true,
          shell: useShell,
          windowsVerbatimArguments: useShell,
        },
      );
      this.activeChild = child;
      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let spawnErrno: string | null = null;
      let settled = false;

      const finish = (exitCode: number | null) => {
        if (settled) {
          return;
        }
        settled = true;
        if (this.activeChild === child) {
          this.activeChild = null;
        }
        let stdout: string;
        let stderr: string;
        try {
          stdout = decodeOutput(Buffer.concat(stdoutChunks));
          stderr = decodeOutput(Buffer.concat(stderrChunks));
        } catch (error) {
          resolve({
            exitCode: null,
            stdout: '',
            stderr: `decode error: ${(error as Error).message}`,
            spawnErrno: 'EDECODE',
          });
          return;
        }
        resolve({ exitCode, stdout, stderr, spawnErrno });
      };

      child.stdout?.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
      child.stderr?.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
      child.on('error', (error: NodeJS.ErrnoException) => {
        spawnErrno = error.code ?? null;
        finish(null);
      });
      child.on('close', (code) => finish(code));
    });
  }
}

async function defaultFileExists(target: string): Promise<boolean> {
  try {
    await fsPromises.access(target);
    return true;
  } catch {
    return false;
  }
}

async function defaultListDir(dir: string): Promise<string[]> {
  try {
    return await fsPromises.readdir(dir);
  } catch {
    return [];
  }
}

async function defaultListDirRecursive(dir: string): Promise<string[]> {
  const results: string[] = [];
  async function walk(current: string, prefix: string): Promise<void> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fsPromises.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(path.join(current, entry.name), relative);
      } else if (entry.isFile()) {
        results.push(relative);
      }
    }
  }
  await walk(dir, '');
  return results;
}

export type { Bili23WorkerEvent, DownloadStageName };
