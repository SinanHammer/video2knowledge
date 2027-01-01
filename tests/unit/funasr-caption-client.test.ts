import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FunAsrCaptionClient } from '../../src/pipeline/funasr-caption-client.js';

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
