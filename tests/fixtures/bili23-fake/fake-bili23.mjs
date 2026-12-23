import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const env = process.env;
const exitCode = Number.parseInt(env.FAKE_EXIT ?? '0', 10);

if (env.FAKE_ARGV_FILE) {
  fs.writeFileSync(env.FAKE_ARGV_FILE, JSON.stringify(argv));
}

function emitStderr(text) {
  if (env.FAKE_STDERR_B64) {
    process.stderr.write(Buffer.from(env.FAKE_STDERR_B64, 'base64'));
    return;
  }
  if (text) {
    process.stderr.write(text);
  }
}

if (argv.includes('--version')) {
  process.stdout.write(env.FAKE_VERSION ?? 'bili23 3.0.0\n');
  emitStderr(env.FAKE_STDERR ?? '');
  process.exit(exitCode);
}

if (argv.includes('config')) {
  process.stdout.write(env.FAKE_CONFIG_PATH ?? '');
  emitStderr(env.FAKE_STDERR ?? '');
  process.exit(exitCode);
}

if (argv.includes('parse')) {
  process.stdout.write(env.FAKE_STDOUT ?? '');
  emitStderr(env.FAKE_STDERR ?? '');
  process.exit(exitCode);
}

if (argv.includes('download')) {
  const outputIndex = argv.indexOf('-o');
  const outputDir = outputIndex >= 0 ? argv[outputIndex + 1] : null;
  if (outputDir && env.FAKE_CREATE_FILES) {
    fs.mkdirSync(outputDir, { recursive: true });
    for (const name of env.FAKE_CREATE_FILES.split(',')) {
      fs.writeFileSync(path.join(outputDir, name), `content-of-${name}`);
    }
  }
  emitStderr(env.FAKE_STDERR ?? '');
  process.exit(exitCode);
}

process.exit(exitCode);
