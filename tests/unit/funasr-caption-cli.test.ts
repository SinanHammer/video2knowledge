import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const CLI = path.join(ROOT, 'scripts', 'asr_caption.py');
const SETUP = path.join(ROOT, 'scripts', 'setup_models.sh');
const GIT_BASH = 'D:\\Git\\bin\\sh.exe';

function runPython(args: string[], env?: NodeJS.ProcessEnv) {
  return spawnSync('python', [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', ...env },
  });
}

describe('FunASR caption CLI and installer script', () => {
  let directory: string;
  let video: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'v2k-asr-cli-'));
    video = path.join(directory, 'sample.mp4');
    await writeFile(video, Buffer.from('fake-video'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('validates backend, language and missing video with exit code 2', () => {
    expect(runPython(['--help']).status).toBe(0);

    const badBackend = runPython([
      '--video',
      video,
      '--out-dir',
      directory,
      '--asr-backend',
      'whisper',
    ]);
    expect(badBackend.status).toBe(2);
    expect(badBackend.stderr).toContain('Unsupported ASR backend');

    const badLanguage = runPython([
      '--video',
      video,
      '--out-dir',
      directory,
      '--language',
      'fr',
    ]);
    expect(badLanguage.status).toBe(2);

    const missing = runPython([
      '--video',
      path.join(directory, 'missing.mp4'),
      '--out-dir',
      directory,
    ]);
    expect(missing.status).toBe(2);
  });

  it('writes parseable UTF-8 subtitles.srt via an injected backend module', async () => {
    const stub = `
class AutoModel:
    def __init__(self, model):
        self.model = model
    def generate(self, video, **kwargs):
        return [
            {"start": 0.0, "end": 1.25, "text": "你好，世界"},
            {"start": 61.0, "end": 62.5, "text": "第二句字幕"},
        ]
`;
    await writeFile(path.join(directory, 'fake_funasr.py'), stub, 'utf8');
    const outDir = path.join(directory, 'output');
    const result = runPython(
      [
        '--video',
        video,
        '--out-dir',
        outDir,
        '--language',
        'zh',
        '--asr-backend',
        'funasr',
        '--model',
        'SenseVoiceSmall',
        '--backend-module',
        'fake_funasr',
      ],
      { PYTHONPATH: directory },
    );
    expect(result.status).toBe(0);
    const { readFile } = await import('node:fs/promises');
    const srt = await readFile(path.join(outDir, 'subtitles.srt'), 'utf8');
    expect(srt).toContain('1\n00:00:00,000 --> 00:00:01,250\n你好，世界');
    expect(srt).toContain('2\n00:01:01,000 --> 00:01:02,500\n第二句字幕');
  });

  it('fails cleanly when the backend produces no cues', async () => {
    const stub = `
class AutoModel:
    def __init__(self, model): pass
    def generate(self, video, **kwargs): return []
`;
    await writeFile(path.join(directory, 'empty_funasr.py'), stub, 'utf8');
    const outDir = path.join(directory, 'empty-output');
    const result = runPython(
      [
        '--video',
        video,
        '--out-dir',
        outDir,
        '--backend-module',
        'empty_funasr',
      ],
      { PYTHONPATH: directory },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain(directory);
    const { readFile } = await import('node:fs/promises');
    await expect(
      readFile(path.join(outDir, 'subtitles.srt'), 'utf8'),
    ).rejects.toThrow();
  });

  it('installer --help exits 0 without installing anything', () => {
    const result = spawnSync(
      GIT_BASH,
      ['-c', `bash '${SETUP.replace(/\\/g, '/')}' --help`],
      {
        cwd: ROOT,
        encoding: 'utf8',
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('--with-funasr');
  });
});
