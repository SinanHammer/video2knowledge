import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FunAsrCaptionClient,
  resolveFunAsrCaptionClientOptions,
} from '../../src/pipeline/funasr-caption-client.js';

describe('FunAsrCaptionClient', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'v2k-asr-client-'));
    await mkdir(path.join(directory, '.venv-funasr', 'Scripts'), {
      recursive: true,
    });
    await writeFile(
      path.join(directory, '.venv-funasr', 'Scripts', 'python.exe'),
      'fake',
    );
    await mkdir(path.join(directory, '.venv-funasr', 'bin'), {
      recursive: true,
    });
    await writeFile(
      path.join(directory, '.venv-funasr', 'bin', 'python'),
      'fake',
    );
    await mkdir(path.join(directory, 'scripts'), { recursive: true });
    await writeFile(path.join(directory, 'scripts', 'asr_caption.py'), 'pass');
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('resolves default and custom Python paths with non-empty fallback', () => {
    const client = new FunAsrCaptionClient({ projectRoot: directory });
    const defaultPython =
      process.platform === 'win32'
        ? path.join(directory, '.venv-funasr', 'Scripts', 'python.exe')
        : path.join(directory, '.venv-funasr', 'bin', 'python');
    expect(client.resolvePythonPath({ asrPythonPath: '' })).toBe(defaultPython);
    expect(client.resolvePythonPath({ asrPythonPath: '  ' })).toBe(
      defaultPython,
    );
    expect(
      client.resolvePythonPath({ asrPythonPath: 'D:\\py\\python.exe' }),
    ).toBe('D:\\py\\python.exe');
  });

  it('returns ASR_ENV_MISSING when the Python executable does not exist', async () => {
    await rm(path.join(directory, '.venv-funasr'), {
      recursive: true,
      force: true,
    });
    const client = new FunAsrCaptionClient({ projectRoot: directory });
    const probed = await client.probeEnvironment({ asrPythonPath: '' });
    expect(probed.ok).toBe(false);
    if (!probed.ok) {
      expect(probed.error.code).toBe('ASR_ENV_MISSING');
      expect(probed.error.retryAction).toContain('setup_models.sh');
      expect(JSON.stringify(probed.error)).not.toContain(directory);
    }
  });

  it('returns ASR_ENV_MISSING when the caption script is missing', async () => {
    await rm(path.join(directory, 'scripts', 'asr_caption.py'), {
      force: true,
    });
    const client = new FunAsrCaptionClient({ projectRoot: directory });
    const probed = await client.probeEnvironment({ asrPythonPath: '' });
    expect(probed).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'ASR_ENV_MISSING' }),
    });
  });

  it('returns ASR_ENV_MISSING when the Python path is a directory', async () => {
    const pythonDir = path.join(directory, 'python-dir');
    await mkdir(pythonDir, { recursive: true });
    const client = new FunAsrCaptionClient({ projectRoot: directory });
    expect(await client.probeEnvironment({ asrPythonPath: pythonDir })).toEqual(
      {
        ok: false,
        error: expect.objectContaining({ code: 'ASR_ENV_MISSING' }),
      },
    );
  });

  it('returns ASR_ENV_MISSING when the caption script path is not a file', async () => {
    const scriptDir = path.join(directory, 'script-dir');
    await mkdir(scriptDir, { recursive: true });
    const client = new FunAsrCaptionClient({
      projectRoot: directory,
      scriptPath: scriptDir,
    });
    expect(await client.probeEnvironment({})).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'ASR_ENV_MISSING' }),
    });
  });

  it('resolves development and packaged script and environment roots', () => {
    expect(
      resolveFunAsrCaptionClientOptions({
        isPackaged: false,
        resourcesPath: path.join(directory, 'unused-resources'),
        appPath: directory,
      }),
    ).toEqual({
      projectRoot: path.resolve(directory),
      scriptPath: path.join(directory, 'scripts', 'asr_caption.py'),
    });

    const resourcesPath = path.join(directory, 'resources');
    const packaged = resolveFunAsrCaptionClientOptions({
      isPackaged: true,
      resourcesPath,
      appPath: path.join(resourcesPath, 'app.asar'),
    });
    expect(packaged).toEqual({
      projectRoot: directory,
      scriptPath: path.join(resourcesPath, 'asr_caption.py'),
    });
  });

  it('probes the packaged resources script and portable root virtual environment', async () => {
    const resourcesPath = path.join(directory, 'resources');
    await mkdir(resourcesPath, { recursive: true });
    await writeFile(path.join(resourcesPath, 'asr_caption.py'), 'pass');
    const client = new FunAsrCaptionClient(
      resolveFunAsrCaptionClientOptions({
        isPackaged: true,
        resourcesPath,
        appPath: path.join(resourcesPath, 'app.asar'),
      }),
    );
    expect(client.scriptPath).toBe(path.join(resourcesPath, 'asr_caption.py'));
    expect(await client.probeEnvironment({})).toEqual({
      ok: true,
      pythonPath:
        process.platform === 'win32'
          ? path.join(directory, '.venv-funasr', 'Scripts', 'python.exe')
          : path.join(directory, '.venv-funasr', 'bin', 'python'),
    });
  });

  it('returns sanitized ASR_ENV_MISSING when the packaged environment is absent', async () => {
    const resourcesPath = path.join(directory, 'resources');
    await mkdir(resourcesPath, { recursive: true });
    await writeFile(path.join(resourcesPath, 'asr_caption.py'), 'pass');
    await rm(path.join(directory, '.venv-funasr'), {
      recursive: true,
      force: true,
    });
    const client = new FunAsrCaptionClient(
      resolveFunAsrCaptionClientOptions({
        isPackaged: true,
        resourcesPath,
        appPath: path.join(resourcesPath, 'app.asar'),
      }),
    );
    const probed = await client.probeEnvironment({ asrPythonPath: '' });
    expect(probed.ok).toBe(false);
    if (!probed.ok) {
      expect(probed.error.code).toBe('ASR_ENV_MISSING');
      expect(JSON.stringify(probed.error)).not.toContain(directory);
    }
  });

  it('returns sanitized ASR_ENV_MISSING when the packaged script is absent', async () => {
    const resourcesPath = path.join(directory, 'resources');
    const client = new FunAsrCaptionClient(
      resolveFunAsrCaptionClientOptions({
        isPackaged: true,
        resourcesPath,
        appPath: path.join(resourcesPath, 'app.asar'),
      }),
    );
    const probed = await client.probeEnvironment({ asrPythonPath: '' });
    expect(probed.ok).toBe(false);
    if (!probed.ok) {
      expect(probed.error.code).toBe('ASR_ENV_MISSING');
      expect(JSON.stringify(probed.error)).not.toContain(directory);
    }
  });

  it.skipIf(process.platform === 'win32')(
    'requires the configured Python executable bit on POSIX',
    async () => {
      const { chmod } = await import('node:fs/promises');
      const customPython = path.join(directory, 'custom-python');
      await writeFile(customPython, '#!/bin/sh\n');
      await chmod(customPython, 0o644);
      const client = new FunAsrCaptionClient({ projectRoot: directory });
      expect(
        await client.probeEnvironment({ asrPythonPath: customPython }),
      ).toEqual({
        ok: false,
        error: expect.objectContaining({ code: 'ASR_ENV_MISSING' }),
      });
      await chmod(customPython, 0o755);
      expect(
        await client.probeEnvironment({ asrPythonPath: customPython }),
      ).toEqual({ ok: true, pythonPath: customPython });
    },
  );

  it('probes the configured Python executable and exposes the script path', async () => {
    const customPython = path.join(directory, 'custom-python.exe');
    await writeFile(customPython, 'fake');
    const client = new FunAsrCaptionClient({ projectRoot: directory });
    expect(client.scriptPath).toBe(
      path.join(directory, 'scripts', 'asr_caption.py'),
    );
    const probed = await client.probeEnvironment({
      asrPythonPath: `  ${customPython}  `,
    });
    expect(probed).toEqual({ ok: true, pythonPath: customPython });
  });

  it('honours an explicit scriptPath override', async () => {
    const scriptPath = path.join(directory, 'custom-caption.py');
    await writeFile(scriptPath, 'pass');
    const client = new FunAsrCaptionClient({
      projectRoot: directory,
      scriptPath,
    });
    expect(client.scriptPath).toBe(scriptPath);
    expect(await client.probeEnvironment({})).toEqual({
      ok: true,
      pythonPath:
        process.platform === 'win32'
          ? path.join(directory, '.venv-funasr', 'Scripts', 'python.exe')
          : path.join(directory, '.venv-funasr', 'bin', 'python'),
    });
  });
});
