import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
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

const child = spawn(process.execPath, [forgeCli, command, ...args], {
  stdio: 'inherit',
  env: environment,
});

child.on('exit', (code, signal) => {
  process.exit(signal ? 1 : (code ?? 0));
});
