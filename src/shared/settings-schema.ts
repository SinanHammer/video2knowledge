export interface BrowserEntry {
  id: string;
  label: string;
  url: string;
}

export interface AppSettings {
  schemaVersion: 1;
  taskRootPath: string;
  browserEntries: BrowserEntry[];
  lastOpened: {
    entryId: string | null;
    openedAt: string | null;
  };
  autoDeleteVideo: boolean;
  autoDeleteSubtitles: boolean;
  autoDeletePackage: boolean;
  autoDeleteFinalNote: boolean;
  videoQualityId: number;
  defaultSubtitleLanguage: 'auto' | 'zh' | 'en' | 'ja' | 'ko';
  proxy: string;
  ffmpegPath: string;
  bili23Command: string;
  stageTimeoutMs: number | undefined;
  customUserAgent: string;
  asrPythonPath: string;
  asrModel: string;
  asrLanguage: string;
  persistUiState: boolean;
  sidebarCollapsed: boolean;
  windowBounds: { x: number; y: number; width: number; height: number } | null;
}

export type SettingsLoadResult =
  | { ok: true; value: AppSettings }
  | {
      ok: false;
      status: 'missing';
      path: string;
      message: string;
    }
  | {
      ok: false;
      status: 'corrupt';
      path: string;
      message: string;
    }
  | {
      ok: false;
      status: 'future-version';
      path: string;
      schemaVersion: number;
      message: string;
    }
  | {
      ok: false;
      status: 'root-unavailable';
      path: string;
      taskRootPath: string;
      message: string;
    };
