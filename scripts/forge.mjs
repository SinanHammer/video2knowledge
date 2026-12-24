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

/**
 * Locates a cached Electron zip for the project's exact Electron version
 * under `<cacheRoot>/<hash>/electron-v<ver>-win32-x64.zip`.
 * Returns the containing directory, or undefined when nothing matches.
 */
export function findElectronZipDir({
  cacheRoot = path.join(
    process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'),
    'electron',
    'Cache',
  ),
  version,
  platform = process.platform,
} = {}) {
  if (platform !== 'win32') {
    return undefined;
  }
  const targetVersion =
    version ??
    JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'))
      .devDependencies?.electron;
  if (typeof targetVersion !== 'string' || targetVersion === '') {
    return undefined;
  }
  let entries;
  try {
    entries = fs.readdirSync(cacheRoot, { withFileTypes: true });
  } catch {
    return undefined;
  }
  const zipName = `electron-v${targetVersion}-win32-x64.zip`;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(cacheRoot, entry.name);
    if (fs.existsSync(path.join(candidate, zipName))) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Forge parses the npm version from `npm_config_user_agent`; a malformed or
 * inherited `npm/undefined` value makes packaging exit before building. Keep a
 * concrete version whenever the user agent is absent or unusable.
 */
export function normalizeUserAgent(environment) {
  const userAgent = environment.npm_config_user_agent ?? '';
  if (/^npm\/\d+(?:\.\d+)*(?:\s|$)/.test(userAgent)) {
    return userAgent;
  }
  const npmVersion =
    environment.npm_config_npm_version &&
    /\d/.test(environment.npm_config_npm_version)
      ? environment.npm_config_npm_version
      : '10.9.9';
  return [
    `npm/${npmVersion}`,
    `node/${process.versions.node}`,
    process.platform,
    process.arch,
  ].join(' ');
}

function main() {
  const [command, ...args] = process.argv.slice(2);

  if (!command) {
    console.error('Usage: node scripts/forge.mjs <forge-command> [args...]');
    process.exit(1);
  }

  const environment = { ...process.env };
  environment.npm_config_user_agent = normalizeUserAgent(environment);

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
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
