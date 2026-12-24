import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const forgeCli = path.resolve(
  scriptDirectory,
  '..',
  'node_modules',
  '@electron-forge',
  'cli',
  'dist',
  'electron-forge.js',
);

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error('Usage: node scripts/forge.mjs <forge-command> [args...]');
  process.exit(1);
}

/**
 * Locates a cached Electron zip for the project's exact Electron version
 * under `%LOCALAPPDATA%/electron/Cache/<hash>/electron-v<ver>-win32-x64.zip`.
 * Returns the containing directory, or undefined when nothing matches.
 */
function findElectronZipDir() {
  if (process.platform !== 'win32') {
    return undefined;
  }
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'),
  );
  const version = packageJson.devDependencies?.electron;
  if (typeof version !== 'string' || version === '') {
    return undefined;
  }
  const localAppData =
    process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
  const cacheRoot = path.join(localAppData, 'electron', 'Cache');
  let entries;
  try {
    entries = fs.readdirSync(cacheRoot, { withFileTypes: true });
  } catch {
    return undefined;
  }
  const zipName = `electron-v${version}-win32-x64.zip`;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(cacheRoot, entry.name);
    if (fs.existsSync(path.join(candidate, zipName))) {
      return candidate;
    }
  }
  return undefined;
}

const environment = { ...process.env };
const userAgent = environment.npm_config_user_agent ?? '';

if (!/^npm\/\d/.test(userAgent)) {
  environment.npm_config_user_agent = [
    `npm/${environment.npm_config_npm_version ?? '10.9.9'}`,
    `node/${process.versions.node}`,
    process.platform,
    process.arch,
  ].join(' ');
}

if (
  (command === 'make' || command === 'package') &&
  !environment.VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR &&
  !environment.ELECTRON_MIRROR
) {
  const electronZipDir = findElectronZipDir();
  if (electronZipDir) {
    environment.VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR = electronZipDir;
    console.log(`[forge] using cached Electron zip: ${electronZipDir}`);
  }
}

const child = spawn(process.execPath, [forgeCli, command, ...args], {
  stdio: 'inherit',
  env: environment,
});

child.on('exit', (code, signal) => {
  process.exit(signal ? 1 : (code ?? 0));
});
