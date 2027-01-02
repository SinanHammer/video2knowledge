import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const scriptPath = path.join(repoRoot, 'scripts', 'setup_funasr.py');
/**
 * 测试不允许真装 funasr/torch（数 GB）。按三条实证可行的路线覆盖分支：
 * 1. 缺 Python：`--python` 指向不存在的程序 → 显式 override 为权威，失败即
 *    FATAL exit 3，不回退 PATH/sys.executable；用例同时收紧 PATH（隔离
 *    env），即使脚本回归为"override 失败后回退 PATH"，也不会命中本机其他
 *    解释器而触发真实安装。
 * 2. 就绪 venv：真实 `python -m venv --without-pip`（任意版本）+ 预置假的
 *    funasr 与 torch 包，脚本只判 `import funasr, torch`，不查 venv 内解释器版本。
 *    `--without-pip` 保证任何分支都不会走真实 pip → 永不触发真实网络下载。
 * 3. 创建/重建 venv：`.bat` 假解释器（`-c` 一律成功，`-m venv` 建目录），
 *    重建后 venv 内没有 python.exe，pip 调用必然失败 → 退出码 1，分支可断言。
 */

/**
 * 把测试解释器解析成绝对路径：让"缺 Python"用例可以收紧 PATH（隔离 env）
 * 而不影响本测试对解释器自身的启动。
 */
function resolveTestPython(): string {
  const name =
    process.env.V2K_TEST_PYTHON ??
    (process.platform === 'win32' ? 'python' : 'python3');
  if (path.isAbsolute(name) || path.extname(name) !== '') return name;
  const probe = spawnSync(name, ['-c', 'import sys; print(sys.executable)'], {
    encoding: 'utf-8',
    timeout: 30_000,
  });
  const exe = (probe.stdout ?? '').trim().split(/\r?\n/).pop()?.trim();
  return exe ? exe : name;
}
const PYTHON = resolveTestPython();

const FATAL_NO_PYTHON =
  '[setup-funasr] FATAL: Python 3.10+ is required. Please install Python first: https://www.python.org/downloads/';
const FATAL_INSTALL_FAILED =
  '[setup-funasr] FATAL: FunASR installation or model warm-up failed. Check network access and try again.';

/**
 * 测试不允许真装 funasr/torch（数 GB）。按三条实证可行的路线覆盖分支：
 * 1. 缺 Python：`--python` 指向不存在的程序 → 显式 override 为权威，失败即
 *    FATAL exit 3，不回退 PATH/sys.executable；用例同时收紧 PATH（隔离
 *    env），即使脚本回归为"override 失败后回退 PATH"，也不会命中本机其他
 *    解释器而触发真实安装。
 * 2. 就绪 venv：真实 `python -m venv --without-pip`（任意版本）+ 预置假的
 *    funasr 与 torch 包，脚本只判 `import funasr, torch`，不查 venv 内解释器版本。
 *    `--without-pip` 保证任何分支都不会走真实 pip → 永不触发真实网络下载。
 * 3. 创建/重建 venv：`.bat` 假解释器（`-c` 一律成功，`-m venv` 建目录），
 *    重建后 venv 内没有 python.exe，pip 调用必然失败 → 退出码 1，分支可断言。
 */

/** 假解释器：`-c <code>` 一律成功；`-m venv <dir>` 只建目录结构；其余命令成功退出。 */
function makeFakePythonBat(tmpRoot: string): string {
  const bat = path.join(tmpRoot, 'fakepython.bat');
  const body = [
    '@echo off',
    'if "%~1"=="-c" exit /b 0',
    'if "%~1"=="-m" goto m',
    'exit /b 0',
    ':m',
    'if "%~2"=="venv" goto v',
    'exit /b 0',
    ':v',
    'if "%~3"=="" exit /b 1',
    'mkdir "%~3\\Scripts" 2>nul',
    'mkdir "%~3\\Lib\\site-packages" 2>nul',
    'exit /b 0',
  ].join('\r\n');
  writeFileSync(bat, body, 'utf-8');
  return bat;
}

/** 用真实系统 python 建一个真 venv（Scripts\python.exe 可执行）；--without-pip 保证无真实 pip。 */
function createRealVenv(venvDir: string): void {
  const res = spawnSync(PYTHON, ['-m', 'venv', '--without-pip', venvDir], {
    encoding: 'utf-8',
    timeout: 120_000,
  });
  if (res.status !== 0)
    throw new Error(`failed to create real venv: ${res.stderr ?? res.stdout}`);
}

function seedFunasrPackage(
  venvDir: string,
  source = 'V2K_FAKE_FUNASR = 1\n',
): void {
  const sitePackages = path.join(venvDir, 'Lib', 'site-packages', 'funasr');
  mkdirSync(sitePackages, { recursive: true });
  writeFileSync(path.join(sitePackages, '__init__.py'), source, 'utf-8');
}

function seedTorchPackage(venvDir: string): void {
  const sitePackages = path.join(venvDir, 'Lib', 'site-packages', 'torch');
  mkdirSync(sitePackages, { recursive: true });
  writeFileSync(
    path.join(sitePackages, '__init__.py'),
    'V2K_FAKE_TORCH = 1\n',
    'utf-8',
  );
}

function seedFbankPackage(venvDir: string): void {
  const sitePackages = path.join(
    venvDir,
    'Lib',
    'site-packages',
    'kaldi_native_fbank',
  );
  mkdirSync(sitePackages, { recursive: true });
  writeFileSync(
    path.join(sitePackages, '__init__.py'),
    'V2K_FAKE_FBANK = 1\n',
    'utf-8',
  );
}

/** 模型缓存命中：hub 下同时存在 SenseVoiceSmall 与 fsmn-vad 目录。 */
function seedModelCache(cacheDir: string): void {
  for (const name of ['iic\\SenseVoiceSmall', 'iic\\fsmn-vad']) {
    const dir = path.join(cacheDir, 'hub', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'README.md'), 'seed\n', 'utf-8');
  }
}

function runScript(args: string[], env: Record<string, string> = {}) {
  return spawnSync(PYTHON, [scriptPath, ...args], {
    cwd: repoRoot,
    env: { ...process.env, ...env },
    encoding: 'utf-8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: 180_000,
  });
}

function outputOf(res: { stdout?: string; stderr?: string }): string {
  return `${res.stdout ?? ''}${res.stderr ?? ''}`;
}

const made = new Set<string>();
function makeTempDir(name: string): string {
  const dir = path.join(
    tmpdir(),
    `v2k-funasr-setup-${name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  mkdirSync(dir, { recursive: true });
  made.add(dir);
  return dir;
}

afterEach(() => {
  for (const dir of made) {
    rmSync(dir, { recursive: true, force: true });
  }
  made.clear();
});

describe('scripts/setup_funasr.py 集成行为', () => {
  it('--help 输出真实 CLI 且退出码 0', () => {
    const res = runScript(['--help']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('--venv-dir');
    expect(res.stdout).toContain('--python');
    expect(res.stdout).toContain('--model');
  }, 30_000);

  it('缺可用解释器（--python 指向不存在的程序）→ 退出码 3 + 固定文案', () => {
    const root = makeTempDir('no-python');
    const venvDir = path.join(root, 'venv');
    const res = runScript([
      '--venv-dir',
      venvDir,
      '--python',
      path.join(root, 'definitely-missing.exe'),
    ]);
    expect(res.status).toBe(3);
    expect(outputOf(res)).toContain(FATAL_NO_PYTHON);
    const lines = outputOf(res)
      .split(/\r?\n/)
      .filter((line) => line.length > 0);
    for (const line of lines) {
      expect(line.startsWith('[setup-funasr] ')).toBe(true);
    }
  }, 60_000);

  it('venv 已就绪（import funasr 与 torch 通过）+ 模型缓存命中 → 跳过安装与下载，退出码 0', () => {
    const root = makeTempDir('ready');
    const venvDir = path.join(root, 'venv');
    createRealVenv(venvDir);
    seedFunasrPackage(venvDir);
    seedTorchPackage(venvDir);
    seedFbankPackage(venvDir);
    const cache = makeTempDir('cache-ready');
    seedModelCache(cache);
    const res = runScript(['--venv-dir', venvDir], { MODELSCOPE_CACHE: cache });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain(
      '[setup-funasr] Virtual environment ready, skipping install',
    );
    expect(res.stdout).toContain(
      '[setup-funasr] Model cache ready, skipping download',
    );
    expect(res.stdout).toContain('[setup-funasr] Done. Python:');
    expect(res.stdout).not.toContain('Installing');
    expect(res.stdout).not.toContain('Warming model cache');
  }, 120_000);

  it('recognizes the current ModelScope models/<owner>--<model> cache layout as ready', () => {
    const root = makeTempDir('models-layout');
    const venvDir = path.join(root, 'venv');
    createRealVenv(venvDir);
    seedFunasrPackage(venvDir);
    seedTorchPackage(venvDir);
    seedFbankPackage(venvDir);
    const cache = makeTempDir('cache-models-layout');
    for (const name of [
      'iic--SenseVoiceSmall',
      'iic--speech_fsmn_vad_zh-cn-16k-common-pytorch',
    ]) {
      const dir = path.join(cache, 'models', name, 'snapshots', 'master');
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, 'README.md'), 'seed\n', 'utf-8');
    }
    const res = runScript(['--venv-dir', venvDir], { MODELSCOPE_CACHE: cache });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain(
      '[setup-funasr] Model cache ready, skipping download',
    );
    expect(res.stdout).not.toContain('Warming model cache');
  }, 120_000);

  it('venv 已存在但 import funasr 与 pip 均失败 → 检测损坏并 rmtree 重建，pip 失败 → 退出码 1', () => {
    const root = makeTempDir('broken-venv');
    const venvDir = path.join(root, 'venv');
    createRealVenv(venvDir); // 结构完整、无 funasr、无 pip → 走损坏重建分支
    const marker = path.join(venvDir, 'seed-marker.txt');
    writeFileSync(marker, '1\n', 'utf-8');
    const bat = makeFakePythonBat(root);
    const res = runScript(['--venv-dir', venvDir, '--python', bat]);
    expect(res.status).toBe(1);
    expect(res.stdout).toContain(
      '[setup-funasr] Corrupted venv detected, recreating',
    );
    expect(res.stdout).toContain(
      '[setup-funasr] Installing funasr>=1.4.29,<2 ...',
    );
    // rmtree 实证：重建前预置的文件必须已被删除
    expect(existsSync(marker)).toBe(false);
    expect(outputOf(res)).toContain(FATAL_INSTALL_FAILED);
  }, 120_000);

  it('venv 缺失 → 走创建分支；假解释器 pip 失败 → 退出码 1 + 清洗文案', () => {
    const root = makeTempDir('create-venv');
    const venvDir = path.join(root, 'venv');
    const bat = makeFakePythonBat(root);
    const res = runScript(['--venv-dir', venvDir, '--python', bat]);
    expect(res.status).toBe(1);
    expect(res.stdout).toContain('[setup-funasr] Creating virtual environment');
    expect(outputOf(res)).toContain(FATAL_INSTALL_FAILED);
  }, 120_000);

  it('venv 就绪但模型缓存未命中（含无 hub 子目录布局）→ 预热失败，退出码 1', () => {
    const root = makeTempDir('warm-fail');
    const venvDir = path.join(root, 'venv');
    createRealVenv(venvDir);
    // 只声明包名，没有 AutoModel → 预热脚本必然失败
    seedFunasrPackage(venvDir);
    seedTorchPackage(venvDir);
    seedFbankPackage(venvDir);
    const cache = makeTempDir('cache-warm-fail');
    // 只放主模型，缺 fsmn-vad → models_ready 为假
    mkdirSync(path.join(cache, 'iic', 'SenseVoiceSmall'), { recursive: true });
    const res = runScript(['--venv-dir', venvDir], { MODELSCOPE_CACHE: cache });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain('[setup-funasr] Warming model cache');
    expect(outputOf(res)).toContain(FATAL_INSTALL_FAILED);
  }, 120_000);
});
