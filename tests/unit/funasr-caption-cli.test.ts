import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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

interface CommandSpec {
  command: string;
  prefix: string[];
}

function commandWorks(spec: CommandSpec, args: string[]): boolean {
  const result = spawnSync(spec.command, [...spec.prefix, ...args], {
    encoding: 'utf8',
    timeout: 10_000,
  });
  return !result.error && result.status === 0;
}

function detectPython():
  | (CommandSpec & {
      version: [number, number];
      executable: string;
    })
  | null {
  const candidates: CommandSpec[] = [
    { command: 'python', prefix: [] },
    { command: 'python3', prefix: [] },
    { command: 'py', prefix: ['-3'] },
  ];
  for (const candidate of candidates) {
    const probe = spawnSync(
      candidate.command,
      [
        ...candidate.prefix,
        '-c',
        'import sys; print(sys.version_info[0], sys.version_info[1]); print(sys.executable)',
      ],
      { encoding: 'utf8', timeout: 10_000 },
    );
    if (probe.error || probe.status !== 0) continue;
    const [versionLine, executableLine] = probe.stdout.trim().split(/\r?\n/);
    const [major, minor] = (versionLine ?? '').split(/\s+/).map(Number);
    if (major === 3 && Number.isFinite(minor) && executableLine) {
      return {
        ...candidate,
        version: [major, minor!],
        executable: executableLine.trim(),
      };
    }
  }
  return null;
}

function detectBash(): CommandSpec | null {
  const candidates: string[] = [];
  if (process.env.BASH) candidates.push(process.env.BASH);
  const gitExec = spawnSync('git', ['--exec-path'], { encoding: 'utf8' });
  if (!gitExec.error && gitExec.status === 0) {
    const gitRoot = path.resolve(gitExec.stdout.trim(), '..', '..', '..');
    candidates.push(
      path.join(gitRoot, 'bin', 'bash.exe'),
      path.join(gitRoot, 'usr', 'bin', 'bash.exe'),
      path.join(gitRoot, 'bin', 'sh.exe'),
    );
  }
  for (const base of [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA,
  ]) {
    if (base) {
      candidates.push(
        path.join(base, 'Git', 'bin', 'bash.exe'),
        path.join(base, 'Programs', 'Git', 'bin', 'bash.exe'),
      );
    }
  }
  candidates.push('bash', 'sh');
  for (const candidate of candidates) {
    if (commandWorks({ command: candidate, prefix: [] }, ['-c', 'exit 0'])) {
      return { command: candidate, prefix: [] };
    }
  }
  return null;
}

const python = detectPython();
const bash = detectBash();

function runPython(args: string[], env?: NodeJS.ProcessEnv) {
  if (!python) throw new Error('python 3 interpreter unavailable');
  return spawnSync(python.command, [...python.prefix, CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', ...env },
  });
}

function runSetup(args: string[], env?: NodeJS.ProcessEnv) {
  if (!bash) throw new Error('bash unavailable');
  return spawnSync(
    bash.command,
    [...bash.prefix, SETUP.replace(/\\/g, '/'), ...args],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, ...env },
    },
  );
}

describe.skipIf(!python)('FunASR caption CLI', () => {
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
    expect(badLanguage.stderr).toContain('Unsupported language');

    const missing = runPython([
      '--video',
      path.join(directory, 'missing.mp4'),
      '--out-dir',
      directory,
    ]);
    expect(missing.status).toBe(2);
  });

  it('uses the default model id, offline mode and real sentence_info timestamps', async () => {
    const capture = path.join(directory, 'capture.json');
    const stub = `
import json
import os

class AutoModel:
    def __init__(self, **kwargs):
        self.init_kwargs = kwargs
        self.capture = os.environ["V2K_TEST_CAPTURE"]

    def generate(self, **kwargs):
        with open(self.capture, "w", encoding="utf-8") as handle:
            json.dump({
                "init": self.init_kwargs,
                "generate": kwargs,
                "local_only": os.environ.get("FUNASR_MODELSCOPE_LOCAL_ONLY"),
            }, handle)
        return [
            {
                "sentence_info": [
                    {"start": 0, "end": 1250, "sentence": "<|zh|><|NEUTRAL|><|Speech|>你好，世界"},
                    {"start": 61000, "end": 62500, "text": "<|en|>第二句字幕"},
                ]
            }
        ]
`;
    await writeFile(path.join(directory, 'shape_funasr.py'), stub, 'utf8');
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
        '--backend-module',
        'shape_funasr',
      ],
      { PYTHONPATH: directory, V2K_TEST_CAPTURE: capture },
    );
    expect(result.status, result.stderr).toBe(0);
    const srt = await readFile(path.join(outDir, 'subtitles.srt'), 'utf8');
    expect(srt).toBe(
      '1\n00:00:00,000 --> 00:00:01,250\n你好，世界\n\n2\n00:01:01,000 --> 00:01:02,500\n第二句字幕\n',
    );
    expect(srt).not.toContain('<|');
    const recorded = JSON.parse(await readFile(capture, 'utf8')) as {
      init: Record<string, unknown>;
      generate: Record<string, unknown>;
      local_only: string;
    };
    expect(recorded.init).toMatchObject({
      model: 'iic/SenseVoiceSmall',
      vad_model: 'fsmn-vad',
      disable_update: true,
    });
    expect(recorded.generate).toMatchObject({
      input: video,
      output_timestamp: true,
      sentence_timestamp: true,
      language: 'zh',
    });
    expect(recorded.local_only).toBe('1');
  });

  it('falls back to top-level text with timestamp bounds and accepts yue', async () => {
    const stub = `
import json
import os

class AutoModel:
    def __init__(self, **kwargs):
        pass

    def generate(self, **kwargs):
        with open(os.environ["V2K_TEST_CAPTURE"], "w", encoding="utf-8") as handle:
            json.dump(kwargs, handle)
        return [
            {
                "text": "<|yue|>回退时间戳",
                "timestamp": [[1000, 2250], [2250, 3000]],
            }
        ]
`;
    await writeFile(path.join(directory, 'fallback_funasr.py'), stub, 'utf8');
    const outDir = path.join(directory, 'fallback-output');
    const capture = path.join(directory, 'fallback.json');
    const result = runPython(
      [
        '--video',
        video,
        '--out-dir',
        outDir,
        '--language',
        'yue',
        '--backend-module',
        'fallback_funasr',
      ],
      { PYTHONPATH: directory, V2K_TEST_CAPTURE: capture },
    );
    expect(result.status, result.stderr).toBe(0);
    const srt = await readFile(path.join(outDir, 'subtitles.srt'), 'utf8');
    expect(srt).toBe('1\n00:00:01,000 --> 00:00:03,000\n回退时间戳\n');
    expect(JSON.parse(await readFile(capture, 'utf8'))).toMatchObject({
      language: 'yue',
    });
  });

  it('rejects zero-duration timestamps instead of emitting 0s cues', async () => {
    const stub = `
class AutoModel:
    def __init__(self, **kwargs):
        pass

    def generate(self, **kwargs):
        return [
            {
                "sentence_info": [
                    {"start": 0, "end": 0, "sentence": "零时长"},
                    {"start": 500, "end": 500, "sentence": "同样无效"},
                ]
            }
        ]
`;
    await writeFile(path.join(directory, 'zero_funasr.py'), stub, 'utf8');
    const outDir = path.join(directory, 'zero-output');
    const result = runPython(
      [
        '--video',
        video,
        '--out-dir',
        outDir,
        '--backend-module',
        'zero_funasr',
      ],
      { PYTHONPATH: directory },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain(directory);
    await expect(
      readFile(path.join(outDir, 'subtitles.srt'), 'utf8'),
    ).rejects.toThrow();
  });

  it('fails cleanly when the backend produces no cues', async () => {
    const stub = `
class AutoModel:
    def __init__(self, *args, **kwargs): pass
    def generate(self, *args, **kwargs): return []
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
    await expect(
      readFile(path.join(outDir, 'subtitles.srt'), 'utf8'),
    ).rejects.toThrow();
  });
});

describe.skipIf(!bash || !python)('FunASR installer script', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'v2k-asr-setup-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('--help exits 0 without installing anything', () => {
    const result = runSetup(['--help']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('--with-funasr');
    expect(result.stdout).toContain('iic/SenseVoiceSmall');
    expect(result.stdout).toContain('resources/setup_models.sh --with-funasr');
  });

  it('--dry-run accepts an explicit Python 3.10+ path', () => {
    if (!python || python.version[1] < 10) return;
    const explicitPython = python.executable.replace(/\\/g, '/');
    const result = runSetup([
      '--with-funasr',
      '--dry-run',
      '--python',
      explicitPython,
    ]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Using Python:');
    expect(result.stdout).toContain(explicitPython);
  });

  it('--dry-run resolves the Windows py launcher with its version flag', () => {
    if (process.platform !== 'win32') return;
    const fakeBin = path.join(directory, 'bin');
    const makeFake = spawnSync(
      bash!.command,
      [
        ...bash!.prefix,
        '-c',
        `mkdir -p "$1" && printf '%s\\n' '#!/usr/bin/env bash' 'if [ "$1" = "-3.12" ] && [ "$2" = "-c" ]; then exit 0; fi' 'exit 1' > "$1/py" && chmod +x "$1/py"`,
        '_',
        fakeBin.replace(/\\/g, '/'),
      ],
      { encoding: 'utf8' },
    );
    expect(makeFake.status, makeFake.stderr).toBe(0);
    // Hide Python 3.10+ executables that might shadow the fake launcher.
    const shadowBin = path.join(directory, 'shadow');
    const createShadow = spawnSync(
      bash!.command,
      [
        ...bash!.prefix,
        '-c',
        `mkdir -p "$1" && for name in python3.12 python3.11 python3.10 python3 python; do printf '%s\\n' '#!/usr/bin/env bash' 'exit 1' > "$1/$name"; chmod +x "$1/$name"; done`,
        '_',
        shadowBin.replace(/\\/g, '/'),
      ],
      { encoding: 'utf8' },
    );
    expect(createShadow.status, createShadow.stderr).toBe(0);
    const posixPath = (dir: string) =>
      dir
        .replace(/\\/g, '/')
        .replace(
          /^([A-Za-z]):/,
          (_, drive: string) => `/${drive.toLowerCase()}`,
        );
    const setupPath = SETUP.replace(/\\/g, '/');
    const result = spawnSync(
      bash!.command,
      [
        ...bash!.prefix,
        '-c',
        `PATH="${posixPath(fakeBin)}:${posixPath(shadowBin)}:$PATH" bash "${setupPath}" --with-funasr --dry-run`,
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Using Python: py -3.12');
  });
});
