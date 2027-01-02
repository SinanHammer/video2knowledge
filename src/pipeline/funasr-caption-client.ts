import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getEvidenceError,
  type StageErrorInfo,
} from '../shared/evidence-contracts.js';

export interface FunAsrSettings {
  asrPythonPath?: string;
  asrModel?: string;
  asrLanguage?: string;
}

export type FunAsrProbeResult =
  { ok: true; pythonPath: string } | { ok: false; error: StageErrorInfo };

export interface FunAsrCaptionClientOptions {
  projectRoot?: string;
  scriptPath?: string;
}

export interface FunAsrCaptionClientLocation {
  isPackaged: boolean;
  resourcesPath: string;
  appPath: string;
}

export function resolveFunAsrCaptionClientOptions({
  isPackaged,
  resourcesPath,
  appPath,
}: FunAsrCaptionClientLocation): FunAsrCaptionClientOptions {
  if (isPackaged) {
    // Forge copies the FunASR scripts to `<resourcesPath>`; the portable root
    // (where `setup_models.sh` creates `.venv-funasr`) is its parent directory.
    return {
      projectRoot: path.dirname(resourcesPath),
      scriptPath: path.join(resourcesPath, 'asr_caption.py'),
    };
  }
  return {
    projectRoot: path.resolve(appPath),
    scriptPath: path.resolve(appPath, 'scripts', 'asr_caption.py'),
  };
}

export function resolveDefaultProjectRoot(): string {
  // Source/dev runs resolve the repository root here. Packaged builds pass
  // explicit options from `resolveFunAsrCaptionClientOptions` because the
  // scripts live under `process.resourcesPath` rather than `app.asar`.
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
}

function nonEmpty(value: string | undefined, fallback: string): string {
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : fallback;
}

export class FunAsrCaptionClient {
  readonly projectRoot: string;
  readonly scriptPath: string;

  constructor(options: FunAsrCaptionClientOptions = {}) {
    this.projectRoot = options.projectRoot ?? resolveDefaultProjectRoot();
    this.scriptPath =
      options.scriptPath ??
      path.join(this.projectRoot, 'scripts', 'asr_caption.py');
  }

  /** Install script ships next to `asr_caption.py` in both source and packaged layouts. */
  get setupScriptPath(): string {
    return path.join(path.dirname(this.scriptPath), 'setup_funasr.py');
  }

  /** Isolated venv location at the project or portable root. */
  get venvDir(): string {
    return path.join(this.projectRoot, '.venv-funasr');
  }

  resolvePythonPath(settings: FunAsrSettings): string {
    const configured = nonEmpty(settings.asrPythonPath, '');
    if (configured !== '') {
      return configured;
    }
    const venvDir = this.venvDir;
    if (process.platform === 'win32') {
      return path.join(venvDir, 'Scripts', 'python.exe');
    }
    return path.join(venvDir, 'bin', 'python');
  }

  async probeEnvironment(settings: FunAsrSettings): Promise<FunAsrProbeResult> {
    const pythonPath = this.resolvePythonPath(settings);
    try {
      const pythonStat = await fs.stat(pythonPath);
      if (!pythonStat.isFile()) {
        return { ok: false, error: getEvidenceError('ASR_ENV_MISSING')! };
      }
      if (process.platform !== 'win32') {
        await fs.access(pythonPath, fsConstants.X_OK);
      }
      const scriptStat = await fs.stat(this.scriptPath);
      if (!scriptStat.isFile()) {
        return { ok: false, error: getEvidenceError('ASR_ENV_MISSING')! };
      }
    } catch {
      return { ok: false, error: getEvidenceError('ASR_ENV_MISSING')! };
    }
    return { ok: true, pythonPath };
  }
}
