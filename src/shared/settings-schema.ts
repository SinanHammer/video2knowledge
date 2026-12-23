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
  [key: string]: unknown;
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
