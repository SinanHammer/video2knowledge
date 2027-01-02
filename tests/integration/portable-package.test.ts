import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const packagingEnabled = process.env.VIDEO2KNOWLEDGE_PACKAGING === '1';
const zipPath = join(
  projectRoot,
  'out',
  'make',
  'zip',
  'win32',
  'x64',
  'video2knowledge-win32-x64-0.1.3.zip',
);
const extractedDir = join(projectRoot, 'out', 'video2knowledge-win32-x64');
const extractedAsarPath = join(extractedDir, 'resources', 'app.asar');

function runElectronForge(command: 'package' | 'make'): void {
  const result = spawnSync(process.execPath, ['scripts/forge.mjs', command], {
    cwd: projectRoot,
    encoding: 'utf8',
    timeout: 10 * 60 * 1000,
  });
  if (result.status !== 0) {
    throw new Error(
      `scripts/forge.mjs ${command} failed (status ${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
}

function readZipEntryNames(file: string): string[] {
  const script = [
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    `$zip = [System.IO.Compression.ZipFile]::OpenRead('${file.replace(/'/g, "''")}')`,
    '$zip.Entries | ForEach-Object { $_.FullName }',
    '$zip.Dispose()',
  ].join('; ');
  const result = spawnSync('powershell', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`zip read failed: ${result.stderr}`);
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/\\/g, '/'));
}

function readAsarEntries(asarPath: string): {
  entries: string[];
  pkg: Record<string, unknown>;
} {
  const nodeScript = [
    "const asar = require('@electron/asar');",
    "const toPosix = (value) => value.replace(/\\\\/g, '/').replace(/^\\/+/, '');",
    'console.log(JSON.stringify({',
    '  entries: asar.listPackage(process.argv[1]).map(toPosix),',
    "  pkg: JSON.parse(asar.extractFile(process.argv[1], 'package.json').toString()),",
    '}));',
  ].join(' ');
  const result = spawnSync(process.execPath, ['-e', nodeScript, asarPath], {
    cwd: projectRoot,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`asar read failed: ${result.stderr}`);
  }
  return JSON.parse(result.stdout.trim().split(/\r?\n/).pop() ?? '{}') as {
    entries: string[];
    pkg: Record<string, unknown>;
  };
}

// `app.asar` ships only Vite build output plus the pruned manifest. The Vite
// renderer bundle keeps its entry at `.vite/renderer/main_window/src/renderer/index.html`
// (a build-input path, not the repository `src/` tree). Directory entries are
// listed by `listPackage` as well, so each allowed file path also admits its
// parent directories.
const asarAllowedEntry =
  /^(?:package\.json|\.vite|\.vite\/build|\.vite\/build\/(?:main|preload|worker|login-worker|rolldown-runtime-[A-Za-z0-9_-]+|login-contracts-[A-Za-z0-9_-]+|evidence-package-[A-Za-z0-9_-]+|bili23-login-worker-[A-Za-z0-9_-]+|bili-login-client-[A-Za-z0-9_-]+)\.cjs|\.vite\/renderer|\.vite\/renderer\/main_window|\.vite\/renderer\/main_window\/assets|\.vite\/renderer\/main_window\/assets\/(?:index-[A-Za-z0-9_-]+\.(?:js|css)|logo-[A-Za-z0-9_-]+\.png)|\.vite\/renderer\/main_window\/src|\.vite\/renderer\/main_window\/src\/renderer|\.vite\/renderer\/main_window\/src\/renderer\/index\.html)$/;

describe.skipIf(!packagingEnabled)(
  'portable package integration (VIDEO2KNOWLEDGE_PACKAGING=1)',
  () => {
    beforeAll(
      () => {
        runElectronForge('make');
      },
      12 * 60 * 1000,
    );

    it('lists only runtime files and static resources in the zip', () => {
      expect(existsSync(zipPath)).toBe(true);
      expect(statSync(zipPath).size).toBeGreaterThan(50_000_000);

      const zipEntries = readZipEntryNames(zipPath);
      const requiredFiles = [
        'video2knowledge.exe',
        'resources/app.asar',
        'resources/icon.ico',
        'resources/asr_caption.py',
        'resources/setup_models.sh',
        'resources/setup_funasr.py',
        'resources/processing-rules/README.md',
        'resources/processing-rules/instructions.md',
        'resources/processing-rules/output-template.md',
        'resources/processing-rules/checklist.md',
        'resources/processing-rules/SKILL.md',
        'resources/processing-rules/references/knowledge-compilation.md',
        'resources/processing-rules/references/legacy-video.md',
        'resources/processing-rules/references/output-template.md',
        'resources/processing-rules/references/report-profiles.md',
        'resources/processing-rules/scripts/adaptive_scan.py',
        'resources/processing-rules/scripts/audit_scan.py',
        'resources/processing-rules/scripts/check_delivery.py',
        'resources/processing-rules/scripts/env_check.py',
        'resources/processing-rules/scripts/multisource.py',
        'resources/processing-rules/scripts/prepare.py',
        'resources/processing-rules/scripts/render_evidence.py',
        'resources/processing-rules/scripts/replay_benchmark.py',
        'resources/processing-rules/scripts/subtitle_scan.py',
      ];
      for (const required of requiredFiles) {
        expect(zipEntries, required).toContain(required);
      }

      const allowedSkillScript =
        /^resources\/processing-rules\/scripts\/[^/]+\.py$/;
      const forbiddenPattern =
        /(^|\/)(tests|docs|\.viberigor|\.agents|tools|scripts|src|out|dist|coverage|node_modules)(\/|$)|\.log$|(^|\/)(settings\.json|cookie\.json)$/;
      for (const entry of zipEntries) {
        if (!allowedSkillScript.test(entry)) {
          expect(entry, entry).not.toMatch(forbiddenPattern);
        }
        expect(entry, entry).not.toMatch(/(^|\/)\.venv-funasr(\/|$)/);
        expect(entry, entry).not.toMatch(
          /(^|\/)(?:iic|SenseVoiceSmall|fsmn-vad|modelscope)(\/|$)/i,
        );
        expect(entry, entry).not.toMatch(
          /\.(?:pt|pth|onnx|safetensors|ckpt)$/i,
        );
      }

      // Only the extraResource entries live under resources/.
      expect(
        zipEntries.filter((entry) => entry.startsWith('resources/')).sort(),
      ).toEqual([...requiredFiles.slice(1)].sort());
    });

    it('keeps the asar to Vite build output and a pruned manifest', () => {
      expect(existsSync(extractedAsarPath)).toBe(true);
      const asar = readAsarEntries(extractedAsarPath);
      const topLevel = [
        ...new Set(asar.entries.map((entry) => entry.split('/')[0])),
      ].sort();
      expect(topLevel).toEqual(['.vite', 'package.json']);
      expect(asar.entries).toContain('.vite/build/main.cjs');
      expect(asar.entries).toContain('.vite/build/preload.cjs');
      expect(asar.entries).toContain('.vite/build/worker.cjs');
      expect(asar.entries).toContain(
        '.vite/renderer/main_window/src/renderer/index.html',
      );
      for (const entry of asar.entries) {
        expect(entry, entry).toMatch(asarAllowedEntry);
      }
      expect(asar.pkg.main).toBe('.vite/build/main.cjs');
      expect(asar.pkg.devDependencies).toBeUndefined();
      expect(
        (asar.pkg.config as { forge?: unknown } | undefined)?.forge,
      ).toBeUndefined();
    });

    it(
      'extracts the zip to a temp directory and boots the executable for a smoke check',
      async () => {
        expect(existsSync(zipPath)).toBe(true);
        const target = await mkdtemp(join(tmpdir(), 'v2k-portable-'));
        try {
          const result = spawnSync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${target.replace(/'/g, "''")}' -Force`,
            ],
            { encoding: 'utf8', timeout: 2 * 60 * 1000 },
          );
          expect(result.status, result.stderr).toBe(0);

          const exe = join(target, 'video2knowledge.exe');
          expect(existsSync(exe)).toBe(true);
          const rulesDir = join(target, 'resources', 'processing-rules');
          expect(readdirSync(rulesDir).sort()).toEqual([
            'README.md',
            'SKILL.md',
            'checklist.md',
            'instructions.md',
            'output-template.md',
            'references',
            'scripts',
          ]);
          expect(readdirSync(join(rulesDir, 'references')).sort()).toEqual([
            'knowledge-compilation.md',
            'legacy-video.md',
            'output-template.md',
            'report-profiles.md',
          ]);
          expect(readdirSync(join(rulesDir, 'scripts')).sort()).toEqual([
            'adaptive_scan.py',
            'audit_scan.py',
            'check_delivery.py',
            'env_check.py',
            'multisource.py',
            'prepare.py',
            'render_evidence.py',
            'replay_benchmark.py',
            'subtitle_scan.py',
          ]);
          expect(
            readFileSync(join(target, 'resources', 'icon.ico')).subarray(0, 4),
          ).toEqual(Buffer.from([0, 0, 1, 0]));
          for (const fileName of [
            'asr_caption.py',
            'setup_models.sh',
            'setup_funasr.py',
          ]) {
            expect(
              readFileSync(join(target, 'resources', fileName)).equals(
                readFileSync(join(projectRoot, 'scripts', fileName)),
              ),
              fileName,
            ).toBe(true);
          }
          expect(existsSync(join(target, '.venv-funasr'))).toBe(false);
          expect(existsSync(join(target, 'resources', '.venv-funasr'))).toBe(
            false,
          );
          expect(existsSync(join(target, 'scripts'))).toBe(false);

          // The Windows version resource stores the product display name as
          // UTF-16 code units; verify the executable metadata carries it.
          const versionInfo = spawnSync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              `$v = (Get-Item -LiteralPath '${exe.replace(/'/g, "''")}').VersionInfo; Write-Output ($v.ProductName + '|' + $v.FileDescription)`,
            ],
            { encoding: 'utf8', timeout: 30 * 1000 },
          );
          expect(versionInfo.status, versionInfo.stderr).toBe(0);
          expect(versionInfo.stdout.trim().startsWith('video2knowledge ')).toBe(
            true,
          );
          const exeBytes = readFileSync(exe);
          const productNameMarker = exeBytes.lastIndexOf(
            Buffer.from('ProductName', 'utf16le'),
          );
          expect(productNameMarker).toBeGreaterThan(0);
          expect(
            exeBytes
              .subarray(productNameMarker + 22, productNameMarker + 22 + 80)
              .includes(
                Buffer.from('video2knowledge \u00B7 视频知识速览', 'utf16le'),
              ),
          ).toBe(true);
          const fileDescriptionMarker = exeBytes.lastIndexOf(
            Buffer.from('FileDescription', 'utf16le'),
          );
          expect(fileDescriptionMarker).toBeGreaterThan(0);
          expect(
            exeBytes
              .subarray(
                fileDescriptionMarker + 32,
                fileDescriptionMarker + 32 + 80,
              )
              .includes(
                Buffer.from('video2knowledge \u00B7 视频知识速览', 'utf16le'),
              ),
          ).toBe(true);

          const smokeScript = [
            `$p = Start-Process -FilePath '${exe.replace(/'/g, "''")}' -PassThru`,
            'Start-Sleep -Seconds 4',
            'if ($p.HasExited) { Write-Output "EXITED $($p.ExitCode)"; exit 1 }',
            'Write-Output "ALIVE $($p.Id)"',
            '& taskkill /PID $p.Id /T /F | Out-Null',
            'exit 0',
          ].join('; ');
          const smoke = spawnSync(
            'powershell',
            ['-NoProfile', '-Command', smokeScript],
            { encoding: 'utf8', timeout: 60 * 1000 },
          );
          expect(smoke.status, smoke.stderr).toBe(0);
          expect(smoke.stdout).toMatch(/ALIVE \d+/);
        } finally {
          for (let attempt = 0; attempt < 10; attempt += 1) {
            try {
              await rm(target, { recursive: true, force: true });
              break;
            } catch {
              await new Promise((resolve) => setTimeout(resolve, 500));
            }
          }
        }
      },
      3 * 60 * 1000,
    );
  },
);

describe.skipIf(packagingEnabled)(
  'portable package integration is gated behind VIDEO2KNOWLEDGE_PACKAGING=1',
  () => {
    it('does not run the expensive packaging assertions by default', () => {
      expect(packagingEnabled).toBe(false);
    });
  },
);
