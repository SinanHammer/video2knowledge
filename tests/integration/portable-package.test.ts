import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const packagingEnabled = process.env.VIDEO2KNOWLEDGE_PACKAGING === '1';
const zipPath = join(
  projectRoot,
  'out',
  'make',
  'zip',
  'win32',
  'x64',
  'video2knowledge-win32-x64-0.1.0.zip',
);
const extractedZipPath = join(
  projectRoot,
  'out',
  'video2knowledge-win32-x64',
  'resources',
  'app.asar',
);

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
    .filter((line) => line.length > 0);
}

function readAsarEntries(asarPath: string): {
  entries: string[];
  pkg: Record<string, unknown>;
} {
  const nodeScript = `const asar = require('@electron/asar'); console.log(JSON.stringify({ entries: asar.listPackage(process.argv[1]).map(p => p.replace(/\\\\/g, '/').replace(/^\\/+/, '')), pkg: JSON.parse(asar.extractFile(process.argv[1], 'package.json').toString()) }));`;
  const result = spawnSync(process.execPath, ['-e', nodeScript, asarPath], {
    cwd: projectRoot,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`asar read failed: ${result.stderr}`);
  }
  return JSON.parse(result.stdout.trim().split(/\r?\n/).pop() ?? '{}');
}

describe.skipIf(!packagingEnabled)(
  'portable package integration (VIDEO2KNOWLEDGE_PACKAGING=1)',
  () => {
    it(
      'builds the zip offline and asserts the runtime-only contents',
      () => {
        runElectronForge('make');

        expect(existsSync(zipPath)).toBe(true);
        expect(statSync(zipPath).size).toBeGreaterThan(50_000_000);

        const zipEntries = readZipEntryNames(zipPath).map((entry) =>
          entry.replace(/\\/g, '/'),
        );
        const requiredFiles = [
          'video2knowledge.exe',
          'resources/app.asar',
          'resources/icon.ico',
          'resources/processing-rules/README.md',
          'resources/processing-rules/instructions.md',
          'resources/processing-rules/output-template.md',
          'resources/processing-rules/checklist.md',
        ];
        for (const required of requiredFiles) {
          expect(zipEntries, required).toContain(required);
        }

        const forbiddenPattern =
          /(^|\/)(tests|docs|\.viberigor|\.agents|tools|scripts|src|out|dist|coverage|node_modules)(\/|$)|\.log$|(^|\/)(settings\.json|cookie\.json)$/;
        for (const entry of zipEntries) {
          expect(entry, entry).not.toMatch(forbiddenPattern);
        }

        // Only the extraResource entries live under resources/.
        expect(
          zipEntries.filter((entry) => entry.startsWith('resources/')).sort(),
        ).toEqual([...requiredFiles.slice(1)].sort());

        expect(existsSync(extractedZipPath)).toBe(true);
        const asar = readAsarEntries(extractedZipPath);
        const topLevel = [
          ...new Set(asar.entries.map((entry) => entry.split('/')[0])),
        ].sort();
        expect(topLevel).toEqual(['.vite', 'package.json']);
        expect(asar.entries).toContain('.vite/build/main.cjs');
        expect(asar.entries).toContain('.vite/build/preload.cjs');
        expect(asar.entries).toContain(
          '.vite/renderer/main_window/src/renderer/index.html',
        );
        for (const entry of asar.entries) {
          // The Vite renderer output keeps a `src/renderer/index.html` path
          // inside `.vite/renderer/**`; only the repository root `src/` is forbidden.
          if (entry.startsWith('.vite/')) {
            expect(entry, entry).not.toMatch(/\.log$/);
          } else {
            expect(entry, entry).not.toMatch(forbiddenPattern);
          }
        }
        expect(asar.pkg.main).toBe('.vite/build/main.cjs');
        expect(asar.pkg.devDependencies).toBeUndefined();
        expect(
          (asar.pkg.config as { forge?: unknown } | undefined)?.forge,
        ).toBeUndefined();
      },
      12 * 60 * 1000,
    );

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
          expect(
            readdirSync(join(target, 'resources', 'processing-rules')).sort(),
          ).toEqual([
            'README.md',
            'checklist.md',
            'instructions.md',
            'output-template.md',
          ]);
          expect(
            readFileSync(join(target, 'resources', 'icon.ico')).subarray(0, 4),
          ).toEqual(Buffer.from([0, 0, 1, 0]));

          const smokeScript = [
            `$p = Start-Process -FilePath '${exe.replace(/'/g, "''")}' -PassThru`,
            'Start-Sleep -Seconds 4',
            'if ($p.HasExited) { Write-Output "EXITED $($p.ExitCode)"; exit 1 }',
            'Write-Output "ALIVE $($p.Id)"',
            '& taskkill /PID $p.Id /T /F | Out-Null',
          ].join('; ');
          const smoke = spawnSync(
            'powershell',
            ['-NoProfile', '-Command', smokeScript],
            { encoding: 'utf8', timeout: 60 * 1000 },
          );
          expect(smoke.status, smoke.stderr).toBe(0);
          expect(smoke.stdout).toMatch(/ALIVE \d+/);
        } finally {
          await rm(target, { recursive: true, force: true });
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
