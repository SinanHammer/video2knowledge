import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const packageJson = JSON.parse(
  readFileSync(join(projectRoot, 'package.json'), 'utf8'),
) as {
  main: string;
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
};

describe('toolchain contract', () => {
  it('uses Electron, Forge, TypeScript, Vite, and Vitest versions verified for the scaffold', () => {
    expect(packageJson.devDependencies.electron).toBe('45.8.2');
    expect(packageJson.devDependencies['@electron-forge/cli']).toBe('8.1.2');
    expect(packageJson.devDependencies['@electron-forge/plugin-vite']).toBe(
      '8.1.2',
    );
    expect(packageJson.devDependencies['@electron-forge/maker-zip']).toBe(
      '8.1.2',
    );
    expect(packageJson.devDependencies.typescript).toBe('6.0.3');
    expect(packageJson.devDependencies.vite).toBe('8.4.5');
    expect(packageJson.devDependencies.vitest).toBe('5.1.2');
  });

  it('exposes the reproducible scaffold checks', () => {
    expect(packageJson.scripts).toMatchObject({
      start: 'node scripts/forge.mjs start',
      package: 'node scripts/forge.mjs package',
      make: 'node scripts/forge.mjs make',
      test: 'vitest run',
      typecheck: 'tsc --noEmit -p tsconfig.json',
      lint: 'eslint .',
    });
    expect(packageJson.main).toBe('.vite/build/main.cjs');
  });

  it('uses the Forge wrapper so package-manager detection survives a broken npm user agent', () => {
    expect(packageJson.scripts.start).toBe('node scripts/forge.mjs start');
    expect(packageJson.scripts.package).toBe('node scripts/forge.mjs package');
    expect(packageJson.scripts.make).toBe('node scripts/forge.mjs make');
  });

  it('has the source files used by the local application shell', () => {
    const requiredFiles = [
      'forge.config.mjs',
      'tsconfig.json',
      'tsconfig.node.json',
      'vitest.config.ts',
      'eslint.config.mjs',
      '.prettierrc.json',
      'scripts/forge.mjs',
      '.gitignore',
      'src/main/index.ts',
      'src/preload/index.ts',
      'src/renderer/index.html',
      'src/renderer/main.ts',
    ];
    expect(
      requiredFiles.filter((file) => !existsSync(join(projectRoot, file))),
    ).toEqual([]);
  });
});
