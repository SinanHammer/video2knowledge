import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  type AppSettings,
  type SettingsLoadResult,
} from '../shared/settings-schema.js';
import type { BrowserEntry } from '../shared/settings-schema.js';
import { parseHttpsUrl } from '../shared/browser-schema.js';
import { getDownloadError } from '../shared/download-contracts.js';

export const DEFAULT_BROWSER_ENTRIES: readonly BrowserEntry[] = [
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

export type BrowserEntrySaveResult =
  | { ok: true; entry: BrowserEntry; entries: BrowserEntry[] }
  | { ok: false; code: string; message: string };

export type BrowserEntryDeleteResult =
  | { ok: true; entries: BrowserEntry[] }
  | { ok: false; code: string; message: string };

export type LastOpenedSaveResult =
  { ok: true } | { ok: false; code: string; message: string };

function timestampSuffix(): string {
  return new Date().toISOString().replaceAll(/[:.]/g, '-');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hostnameOfUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const parsed = parseHttpsUrl(value);
  return parsed.ok ? parsed.hostname : null;
}

/**
 * The single write-path invariant for `browserEntries`: always the two
 * immutable defaults (in their canonical form) followed by valid custom
 * entries, deduplicated by id and hostname. Any input — including arrays
 * missing defaults, unknown orders, or invalid/duplicated custom entries —
 * is normalised to this shape; callers that need the raw file untouched
 * (e.g. `load()`) only read the result and never write it back.
 */
export function sanitizeBrowserEntries(value: unknown): BrowserEntry[] {
  const result: BrowserEntry[] = structuredClone([...DEFAULT_BROWSER_ENTRIES]);
  const seenIds = new Set(result.map((entry) => entry.id));
  const seenHostnames = new Set(
    result
      .map((entry) => hostnameOfUrl(entry.url))
      .filter((host): host is string => host !== null),
  );

  if (!Array.isArray(value)) {
    return result;
  }

  for (const candidate of value) {
    if (
      !isRecord(candidate) ||
      typeof candidate.id !== 'string' ||
      typeof candidate.label !== 'string' ||
      typeof candidate.url !== 'string'
    ) {
      continue;
    }
    const id = candidate.id.trim();
    const label = candidate.label.trim();
    if (id === '' || label === '' || seenIds.has(id)) {
      continue;
    }
    const parsed = parseHttpsUrl(candidate.url);
    if (!parsed.ok) {
      continue;
    }
    if (seenHostnames.has(parsed.hostname)) {
      continue;
    }
    seenIds.add(id);
    seenHostnames.add(parsed.hostname);
    result.push({ id, label, url: parsed.url });
  }

  return result;
}

export function entryHostname(entry: BrowserEntry): string | null {
  return hostnameOfUrl(entry.url);
}

export function buildCustomEntry(
  input: { url: string; label?: string },
  existing: BrowserEntry[],
):
  | { ok: true; entry: BrowserEntry }
  | { ok: false; code: string; message: string } {
  const parsed = parseHttpsUrl(input.url);
  if (!parsed.ok) {
    return { ok: false, code: parsed.code, message: parsed.message };
  }

  const existingByHostname = existing.find(
    (entry) => hostnameOfUrl(entry.url) === parsed.hostname,
  );
  if (existingByHostname) {
    return { ok: true, entry: existingByHostname };
  }

  const label =
    typeof input.label === 'string' && input.label.trim() !== ''
      ? input.label.trim()
      : parsed.hostname;
  const baseId = `custom-${parsed.hostname.replaceAll(/[^a-z0-9.-]/g, '-')}`;
  const existingIds = new Set(existing.map((entry) => entry.id));
  let id = baseId;
  let suffix = 2;
  while (existingIds.has(id)) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }

  const urlWithoutFragment = new URL(parsed.url);
  urlWithoutFragment.hash = '';
  return {
    ok: true,
    entry: { id, label, url: urlWithoutFragment.toString() },
  };
}

function normalizeSettings(raw: Record<string, unknown>): AppSettings {
  const {
    schemaVersion: _schemaVersion,
    taskRootPath,
    browserEntries,
    lastOpened,
    autoDeleteVideo,
    autoDeleteSubtitles,
    autoDeletePackage,
    autoDeleteFinalNote,
    videoQualityId,
    defaultSubtitleLanguage,
    proxy,
    ffmpegPath,
    bili23Command,
    stageTimeoutMs,
    customUserAgent,
    asrPythonPath,
    asrModel,
    asrLanguage,
    persistUiState,
    sidebarCollapsed,
    windowBounds,
  } = raw;
  const safeLastOpened = isRecord(lastOpened) ? lastOpened : {};

  const parsedVideoQualityId =
    typeof videoQualityId === 'number' ? videoQualityId : 80;
  const parsedDefaultSubtitleLanguage: 'auto' | 'zh' | 'en' | 'ja' | 'ko' =
    typeof defaultSubtitleLanguage === 'string' &&
    ['auto', 'zh', 'en', 'ja', 'ko'].includes(defaultSubtitleLanguage)
      ? (defaultSubtitleLanguage as 'auto' | 'zh' | 'en' | 'ja' | 'ko')
      : 'auto';
  const parsedProxy = typeof proxy === 'string' ? proxy : '';
  const parsedFfmpegPath = typeof ffmpegPath === 'string' ? ffmpegPath : '';
  const parsedBili23Command =
    typeof bili23Command === 'string' ? bili23Command : '';
  const parsedStageTimeoutMs =
    typeof stageTimeoutMs === 'number' && stageTimeoutMs >= 5000
      ? stageTimeoutMs
      : undefined;
  const parsedCustomUserAgent =
    typeof customUserAgent === 'string' ? customUserAgent : '';
  const parsedAsrPythonPath =
    typeof asrPythonPath === 'string' ? asrPythonPath : '';
  const parsedAsrModel = typeof asrModel === 'string' ? asrModel : '';
  const parsedAsrLanguage = typeof asrLanguage === 'string' ? asrLanguage : '';
  const parsedPersistUiState =
    typeof persistUiState === 'boolean' ? persistUiState : true;
  const parsedSidebarCollapsed =
    typeof sidebarCollapsed === 'boolean' ? sidebarCollapsed : false;
  const parsedWindowBounds =
    windowBounds !== null &&
    typeof windowBounds === 'object' &&
    typeof (windowBounds as Record<string, unknown>).x === 'number' &&
    typeof (windowBounds as Record<string, unknown>).y === 'number' &&
    typeof (windowBounds as Record<string, unknown>).width === 'number' &&
    typeof (windowBounds as Record<string, unknown>).height === 'number'
      ? (windowBounds as {
          x: number;
          y: number;
          width: number;
          height: number;
        })
      : null;

  return {
    schemaVersion: 1,
    taskRootPath: typeof taskRootPath === 'string' ? taskRootPath : '',
    browserEntries: sanitizeBrowserEntries(browserEntries),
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
    autoDeleteVideo:
      typeof autoDeleteVideo === 'boolean' ? autoDeleteVideo : false,
    autoDeleteSubtitles:
      typeof autoDeleteSubtitles === 'boolean' ? autoDeleteSubtitles : false,
    autoDeletePackage:
      typeof autoDeletePackage === 'boolean' ? autoDeletePackage : false,
    autoDeleteFinalNote:
      typeof autoDeleteFinalNote === 'boolean' ? autoDeleteFinalNote : false,
    videoQualityId: parsedVideoQualityId,
    defaultSubtitleLanguage: parsedDefaultSubtitleLanguage,
    proxy: parsedProxy,
    ffmpegPath: parsedFfmpegPath,
    bili23Command: parsedBili23Command,
    stageTimeoutMs: parsedStageTimeoutMs,
    customUserAgent: parsedCustomUserAgent,
    asrPythonPath: parsedAsrPythonPath,
    asrModel: parsedAsrModel,
    asrLanguage: parsedAsrLanguage,
    persistUiState: parsedPersistUiState,
    sidebarCollapsed: parsedSidebarCollapsed,
    windowBounds: parsedWindowBounds,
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
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(private readonly settingsPath: string) {}

  private enqueueWrite<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(operation, operation);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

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
        message: getDownloadError('ROOT_UNAVAILABLE')!.message,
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
      browserEntries: sanitizeBrowserEntries(existing?.browserEntries),
      lastOpened: {
        entryId: existing?.lastOpened.entryId ?? null,
        openedAt: existing?.lastOpened.openedAt ?? null,
      },
      autoDeleteVideo: existing?.autoDeleteVideo ?? false,
      autoDeleteSubtitles: existing?.autoDeleteSubtitles ?? false,
      autoDeletePackage: existing?.autoDeletePackage ?? false,
      autoDeleteFinalNote: existing?.autoDeleteFinalNote ?? false,
      videoQualityId: existing?.videoQualityId ?? 80,
      defaultSubtitleLanguage: existing?.defaultSubtitleLanguage ?? 'auto',
      proxy: existing?.proxy ?? '',
      ffmpegPath: existing?.ffmpegPath ?? '',
      bili23Command: existing?.bili23Command ?? '',
      stageTimeoutMs: existing?.stageTimeoutMs ?? undefined,
      customUserAgent: existing?.customUserAgent ?? '',
      asrPythonPath: existing?.asrPythonPath ?? '',
      asrModel: existing?.asrModel ?? '',
      asrLanguage: existing?.asrLanguage ?? '',
      persistUiState: existing?.persistUiState ?? true,
      sidebarCollapsed: existing?.sidebarCollapsed ?? false,
      windowBounds: existing?.windowBounds ?? null,
    };

    await writeAtomic(this.settingsPath, settings);
    return { ok: true, value: settings };
  }

  /**
   * Reads the raw settings object when it is a loadable schemaVersion 1
   * document. Returns a stable error code for corrupt / future-version files
   * so callers never overwrite them.
   */
  private async readWritableSettings(): Promise<
    | { ok: true; raw: Record<string, unknown>; settings: AppSettings }
    | {
        ok: false;
        code:
          | 'SETTINGS_CORRUPT'
          | 'SETTINGS_TOO_NEW'
          | 'SETTINGS_MISSING'
          | 'ROOT_UNAVAILABLE';
        message: string;
      }
  > {
    const current = await this.load();
    if (!current.ok) {
      if (current.status === 'corrupt') {
        return {
          ok: false,
          code: 'SETTINGS_CORRUPT',
          message: current.message,
        };
      }
      if (current.status === 'future-version') {
        return {
          ok: false,
          code: 'SETTINGS_TOO_NEW',
          message: current.message,
        };
      }
      return {
        ok: false,
        code:
          current.status === 'root-unavailable'
            ? 'ROOT_UNAVAILABLE'
            : 'SETTINGS_MISSING',
        message: current.message,
      };
    }

    const parsed = await readJsonObject(this.settingsPath);
    if (parsed.status !== 'valid' || !isRecord(parsed.value)) {
      return {
        ok: false,
        code: 'SETTINGS_CORRUPT',
        message: '设置文件无法解析；原文件已保留。',
      };
    }
    return { ok: true, raw: parsed.value, settings: current.value };
  }

  async updateSettings(
    partial: Partial<AppSettings>,
  ): Promise<SettingsSaveResult> {
    return this.enqueueWrite(async () => {
      const readable = await this.readWritableSettings();
      if (!readable.ok) {
        return { ok: false, code: readable.code, message: readable.message };
      }

      // Validate partial fields
      if (
        partial.videoQualityId !== undefined &&
        typeof partial.videoQualityId !== 'number'
      ) {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: 'videoQualityId must be a number',
        };
      }
      if (partial.defaultSubtitleLanguage !== undefined) {
        const val = partial.defaultSubtitleLanguage;
        if (
          typeof val !== 'string' ||
          !['auto', 'zh', 'en', 'ja', 'ko'].includes(val)
        ) {
          return {
            ok: false,
            code: 'INVALID_SETTING_VALUE',
            message: 'defaultSubtitleLanguage must be auto|zh|en|ja|ko',
          };
        }
      }
      if (partial.proxy !== undefined && typeof partial.proxy !== 'string') {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: 'proxy must be a string',
        };
      }
      if (
        partial.ffmpegPath !== undefined &&
        typeof partial.ffmpegPath !== 'string'
      ) {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: 'ffmpegPath must be a string',
        };
      }
      if (
        partial.bili23Command !== undefined &&
        typeof partial.bili23Command !== 'string'
      ) {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: 'bili23Command must be a string',
        };
      }
      if (partial.stageTimeoutMs !== undefined) {
        if (
          typeof partial.stageTimeoutMs !== 'number' ||
          partial.stageTimeoutMs < 5000
        ) {
          return {
            ok: false,
            code: 'INVALID_SETTING_VALUE',
            message: 'stageTimeoutMs must be a number >= 5000',
          };
        }
      }
      if (
        partial.customUserAgent !== undefined &&
        typeof partial.customUserAgent !== 'string'
      ) {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: 'customUserAgent must be a string',
        };
      }
      for (const key of ['asrPythonPath', 'asrModel', 'asrLanguage'] as const) {
        if (partial[key] !== undefined && typeof partial[key] !== 'string') {
          return {
            ok: false,
            code: 'INVALID_SETTING_VALUE',
            message: `${key} must be a string`,
          };
        }
      }
      if (
        partial.persistUiState !== undefined &&
        typeof partial.persistUiState !== 'boolean'
      ) {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: 'persistUiState must be a boolean',
        };
      }
      if (
        partial.sidebarCollapsed !== undefined &&
        typeof partial.sidebarCollapsed !== 'boolean'
      ) {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: 'sidebarCollapsed must be a boolean',
        };
      }
      if (partial.windowBounds !== undefined) {
        if (
          partial.windowBounds !== null &&
          (typeof partial.windowBounds !== 'object' ||
            typeof partial.windowBounds.x !== 'number' ||
            typeof partial.windowBounds.y !== 'number' ||
            typeof partial.windowBounds.width !== 'number' ||
            typeof partial.windowBounds.height !== 'number')
        ) {
          return {
            ok: false,
            code: 'INVALID_SETTING_VALUE',
            message: 'windowBounds must be {x,y,width,height} or null',
          };
        }
      }
      // Reject unknown keys so unsupported settings cannot be persisted.
      const allowedKeys = new Set([
        'videoQualityId',
        'defaultSubtitleLanguage',
        'proxy',
        'ffmpegPath',
        'bili23Command',
        'stageTimeoutMs',
        'customUserAgent',
        'asrPythonPath',
        'asrModel',
        'asrLanguage',
        'persistUiState',
        'sidebarCollapsed',
        'windowBounds',
      ]);
      for (const key of Object.keys(partial)) {
        if (!allowedKeys.has(key)) {
          return {
            ok: false,
            code: 'INVALID_SETTING_VALUE',
            message: `Unsupported setting: ${key}`,
          };
        }
      }
      // taskRootPath, browserEntries, lastOpened, autoDelete* are validated by their dedicated methods
      if (
        partial.taskRootPath !== undefined ||
        partial.browserEntries !== undefined ||
        partial.lastOpened !== undefined ||
        partial.autoDeleteVideo !== undefined ||
        partial.autoDeleteSubtitles !== undefined ||
        partial.autoDeletePackage !== undefined ||
        partial.autoDeleteFinalNote !== undefined
      ) {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message:
            'Use dedicated methods for taskRootPath, browserEntries, lastOpened, autoDelete*',
        };
      }

      const settings: AppSettings = {
        ...readable.settings,
        ...partial,
      };

      await writeAtomic(this.settingsPath, settings);
      return { ok: true, value: settings };
    });
  }

  async upsertBrowserEntry(candidate: {
    id?: string;
    label?: string;
    url: string;
  }): Promise<BrowserEntrySaveResult> {
    const readable = await this.readWritableSettings();
    if (!readable.ok) {
      return { ok: false, code: readable.code, message: readable.message };
    }

    const built = buildCustomEntry(
      {
        url: candidate.url,
        ...(candidate.label !== undefined ? { label: candidate.label } : {}),
      },
      readable.settings.browserEntries,
    );
    if (!built.ok) {
      return { ok: false, code: built.code, message: built.message };
    }

    const entries = sanitizeBrowserEntries([
      ...readable.settings.browserEntries,
      built.entry,
    ]);
    const settings: AppSettings = {
      ...readable.settings,
      browserEntries: entries,
    };
    await writeAtomic(this.settingsPath, settings);
    return { ok: true, entry: built.entry, entries };
  }

  async removeBrowserEntry(entryId: string): Promise<BrowserEntryDeleteResult> {
    const readable = await this.readWritableSettings();
    if (!readable.ok) {
      return { ok: false, code: readable.code, message: readable.message };
    }
    const isDefault = DEFAULT_BROWSER_ENTRIES.some(
      (entry) => entry.id === entryId,
    );
    if (isDefault) {
      return {
        ok: false,
        code: 'DEFAULT_ENTRY_IMMUTABLE',
        message: '预设站点不可删除。',
      };
    }
    const existing = readable.settings.browserEntries.some(
      (entry) => entry.id === entryId,
    );
    if (!existing) {
      return {
        ok: false,
        code: 'UNKNOWN_ENTRY',
        message: '未知的浏览器入口。',
      };
    }
    const entries = sanitizeBrowserEntries(
      readable.settings.browserEntries.filter((entry) => entry.id !== entryId),
    );
    const settings: AppSettings = {
      ...readable.settings,
      browserEntries: entries,
      ...(readable.settings.lastOpened.entryId === entryId
        ? { lastOpened: { entryId: null, openedAt: null } }
        : {}),
    };
    await writeAtomic(this.settingsPath, settings);
    return { ok: true, entries };
  }

  async updateLastOpened(
    entryId: string | null,
    openedAt: string,
  ): Promise<LastOpenedSaveResult> {
    const readable = await this.readWritableSettings();
    if (!readable.ok) {
      return { ok: false, code: readable.code, message: readable.message };
    }

    const settings: AppSettings = {
      ...readable.settings,
      browserEntries: sanitizeBrowserEntries(readable.settings.browserEntries),
      lastOpened: { entryId, openedAt },
    };
    await writeAtomic(this.settingsPath, settings);
    return { ok: true };
  }

  async setAutoDeleteVideo(enabled: boolean): Promise<SettingsSaveResult> {
    const readable = await this.readWritableSettings();
    if (!readable.ok) {
      return { ok: false, code: readable.code, message: readable.message };
    }

    if (readable.settings.autoDeleteVideo === enabled) {
      return { ok: true, value: readable.settings };
    }

    const settings: AppSettings = {
      ...readable.settings,
      browserEntries: sanitizeBrowserEntries(readable.settings.browserEntries),
      lastOpened: { ...readable.settings.lastOpened },
      autoDeleteVideo: enabled,
    };
    await writeAtomic(this.settingsPath, settings);
    return { ok: true, value: settings };
  }

  async setAutoDeleteSettings(
    partial: Partial<{
      autoDeleteVideo: boolean;
      autoDeleteSubtitles: boolean;
      autoDeletePackage: boolean;
      autoDeleteFinalNote: boolean;
    }>,
  ): Promise<SettingsSaveResult> {
    const readable = await this.readWritableSettings();
    if (!readable.ok) {
      return { ok: false, code: readable.code, message: readable.message };
    }

    // Validate each provided field is boolean
    const keys: Array<
      | 'autoDeleteVideo'
      | 'autoDeleteSubtitles'
      | 'autoDeletePackage'
      | 'autoDeleteFinalNote'
    > = [
      'autoDeleteVideo',
      'autoDeleteSubtitles',
      'autoDeletePackage',
      'autoDeleteFinalNote',
    ];
    for (const key of keys) {
      if (key in partial && typeof partial[key] !== 'boolean') {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: '自动删除设置取值无效。',
        };
      }
    }

    // Skip if no change
    let changed = false;
    for (const key of keys) {
      if (key in partial && readable.settings[key] !== partial[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) {
      return { ok: true, value: readable.settings };
    }

    const settings: AppSettings = {
      ...readable.settings,
      browserEntries: sanitizeBrowserEntries(readable.settings.browserEntries),
      lastOpened: { ...readable.settings.lastOpened },
      ...(partial.autoDeleteVideo !== undefined && {
        autoDeleteVideo: partial.autoDeleteVideo,
      }),
      ...(partial.autoDeleteSubtitles !== undefined && {
        autoDeleteSubtitles: partial.autoDeleteSubtitles,
      }),
      ...(partial.autoDeletePackage !== undefined && {
        autoDeletePackage: partial.autoDeletePackage,
      }),
      ...(partial.autoDeleteFinalNote !== undefined && {
        autoDeleteFinalNote: partial.autoDeleteFinalNote,
      }),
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
