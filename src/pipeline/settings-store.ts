import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  type AppSettings,
  type SettingsLoadResult,
} from '../shared/settings-schema.js';
import type { BrowserEntry } from '../shared/settings-schema.js';

const DEFAULT_BROWSER_ENTRIES: BrowserEntry[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    url: 'https://chat.deepseek.com',
  },
  {
    id: 'yuanbao',
    label: '元宝',
    url: 'https://yuanbao.tencent.com',
  },
];

export type SettingsArchiveResult =
  { ok: true } | { ok: false; code: string; message: string };

export type SettingsSaveResult =
  | { ok: true; value: AppSettings }
  | { ok: false; code: string; message: string };

function timestampSuffix(): string {
  return new Date().toISOString().replaceAll(/[:.]/g, '-');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneBrowserEntries(value: unknown): BrowserEntry[] {
  if (!Array.isArray(value)) {
    return structuredClone(DEFAULT_BROWSER_ENTRIES);
  }

  const entries = value.filter(
    (entry): entry is BrowserEntry =>
      isRecord(entry) &&
      typeof entry.id === 'string' &&
      typeof entry.label === 'string' &&
      typeof entry.url === 'string',
  );
  return entries.length === 2
    ? structuredClone(entries)
    : structuredClone(DEFAULT_BROWSER_ENTRIES);
}

function normalizeSettings(raw: Record<string, unknown>): AppSettings {
  const {
    schemaVersion: _schemaVersion,
    taskRootPath,
    browserEntries,
    lastOpened,
    ...unknown
  } = raw;
  const safeLastOpened = isRecord(lastOpened) ? lastOpened : {};

  return {
    ...unknown,
    schemaVersion: 1,
    taskRootPath: typeof taskRootPath === 'string' ? taskRootPath : '',
    browserEntries: cloneBrowserEntries(browserEntries),
    lastOpened: {
      entryId:
        typeof safeLastOpened.entryId === 'string'
          ? safeLastOpened.entryId
          : null,
      openedAt:
        typeof safeLastOpened.openedAt === 'string'
          ? safeLastOpened.openedAt
          : null,
    },
  };
}

async function readJsonObject(
  filePath: string,
): Promise<
  | { status: 'missing' }
  | { status: 'corrupt' }
  | { status: 'valid'; value: unknown }
> {
  let content: string;
  try {
    content = await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { status: 'missing' };
    }
    throw error;
  }

  try {
    return { status: 'valid', value: JSON.parse(content) };
  } catch {
    return { status: 'corrupt' };
  }
}

async function writeAtomic(filePath: string, value: unknown): Promise<void> {
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  await fs.writeFile(
    temporaryPath,
    `${JSON.stringify(value, null, 2)}\n`,
    'utf8',
  );
  await fs.rename(temporaryPath, filePath);
}

async function assertWritableDirectory(directory: string): Promise<void> {
  try {
    await fs.mkdir(directory, { recursive: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EEXIST' && code !== 'ENOTDIR') {
      throw error;
    }
  }

  const stats = await fs.stat(directory);
  if (!stats.isDirectory()) {
    throw new Error('The selected path is not a directory.');
  }
  await fs.access(directory, fs.constants.W_OK);

  const probe = path.join(
    directory,
    `.video2knowledge-write-test-${randomUUID()}`,
  );
  await fs.writeFile(probe, 'ok', 'utf8');
  const content = await fs.readFile(probe, 'utf8');
  await fs.unlink(probe);

  if (content !== 'ok') {
    throw new Error(`Cannot verify writes in ${directory}`);
  }
}

export class SettingsStore {
  constructor(private readonly settingsPath: string) {}

  async load(): Promise<SettingsLoadResult> {
    const parsed = await readJsonObject(this.settingsPath);

    if (parsed.status === 'missing') {
      return {
        ok: false,
        status: 'missing',
        path: this.settingsPath,
        message: '尚未选择任务根目录。',
      };
    }

    if (parsed.status === 'corrupt') {
      return {
        ok: false,
        status: 'corrupt',
        path: this.settingsPath,
        message: '设置文件无法解析；原文件已保留，需要用户显式修复或重设。',
      };
    }

    if (!isRecord(parsed.value)) {
      return {
        ok: false,
        status: 'corrupt',
        path: this.settingsPath,
        message: '设置文件根节点必须是对象；原文件已保留。',
      };
    }

    const schemaVersion = parsed.value.schemaVersion;
    if (typeof schemaVersion === 'number' && schemaVersion > 1) {
      return {
        ok: false,
        status: 'future-version',
        path: this.settingsPath,
        schemaVersion,
        message: '设置文件版本高于当前应用支持范围；原文件已保留。',
      };
    }

    if (schemaVersion !== 1) {
      return {
        ok: false,
        status: 'corrupt',
        path: this.settingsPath,
        message: '设置文件缺少有效的 schemaVersion；原文件已保留。',
      };
    }

    const settings = normalizeSettings(parsed.value);
    if (settings.taskRootPath === '') {
      return {
        ok: false,
        status: 'missing',
        path: this.settingsPath,
        message: '尚未选择任务根目录。',
      };
    }

    try {
      const stats = await fs.stat(settings.taskRootPath);
      if (!stats.isDirectory()) {
        throw new Error('not a directory');
      }
      await fs.access(settings.taskRootPath, fs.constants.W_OK);
    } catch {
      return {
        ok: false,
        status: 'root-unavailable',
        path: this.settingsPath,
        taskRootPath: settings.taskRootPath,
        message: '已配置的任务根目录不存在或不可写，请重选目录。',
      };
    }

    return { ok: true, value: settings };
  }

  async saveTaskRoot(candidatePath: string): Promise<SettingsSaveResult> {
    if (!path.isAbsolute(candidatePath)) {
      return {
        ok: false,
        code: 'INVALID_DIRECTORY',
        message: '任务根目录必须是绝对路径。',
      };
    }

    try {
      await assertWritableDirectory(candidatePath);
    } catch (error) {
      return {
        ok: false,
        code: 'DIRECTORY_NOT_WRITABLE',
        message: `无法写入所选目录：${(error as Error).message}`,
      };
    }

    const current = await this.load();
    if (
      !current.ok &&
      current.status !== 'missing' &&
      current.status !== 'root-unavailable'
    ) {
      return {
        ok: false,
        code:
          current.status === 'corrupt'
            ? 'SETTINGS_CORRUPT'
            : 'SETTINGS_TOO_NEW',
        message: current.message,
      };
    }

    const raw = await readJsonObject(this.settingsPath);
    const existing =
      raw.status === 'valid' &&
      isRecord(raw.value) &&
      raw.value.schemaVersion === 1
        ? normalizeSettings(raw.value)
        : undefined;
    const settings: AppSettings = {
      ...(existing ?? {}),
      schemaVersion: 1,
      taskRootPath: candidatePath,
      browserEntries: cloneBrowserEntries(existing?.browserEntries),
      lastOpened: {
        entryId: existing?.lastOpened.entryId ?? null,
        openedAt: existing?.lastOpened.openedAt ?? null,
      },
    };

    await writeAtomic(this.settingsPath, settings);
    return { ok: true, value: settings };
  }

  async repairCorruptSettings(): Promise<SettingsArchiveResult> {
    const parsed = await readJsonObject(this.settingsPath);

    if (parsed.status === 'missing') {
      return { ok: true };
    }
    if (parsed.status === 'valid' && isRecord(parsed.value)) {
      return {
        ok: false,
        code: 'NO_CORRUPT_SETTINGS',
        message: '当前设置文件可正常解析，无需修复。',
      };
    }

    await fs.rename(
      this.settingsPath,
      `${this.settingsPath}.corrupt-${timestampSuffix()}`,
    );
    return { ok: true };
  }

  async archiveFutureVersion(): Promise<SettingsArchiveResult> {
    const parsed = await readJsonObject(this.settingsPath);
    if (parsed.status !== 'valid' || !isRecord(parsed.value)) {
      return {
        ok: false,
        code: 'NO_FUTURE_SETTINGS',
        message: '当前设置文件不是未来版本，无需归档。',
      };
    }

    const schemaVersion = parsed.value.schemaVersion;
    if (typeof schemaVersion !== 'number' || schemaVersion <= 1) {
      return {
        ok: false,
        code: 'NO_FUTURE_SETTINGS',
        message: '当前设置文件不是未来版本，无需归档。',
      };
    }

    await fs.rename(
      this.settingsPath,
      `${this.settingsPath}.future-version-${timestampSuffix()}`,
    );
    return { ok: true };
  }
}
