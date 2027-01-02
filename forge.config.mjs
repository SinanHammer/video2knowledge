import { MakerZIP } from '@electron-forge/maker-zip';
import { VitePlugin } from '@electron-forge/plugin-vite';

const DISPLAY_NAME = 'video2knowledge · 视频知识速览';

// @electron/packager copies only the entries whose ignore predicate returns
// false. Whitelist root entries: `.vite/` build output and the root manifest.
// The project has no production `dependencies`, so `node_modules` (and every
// other root file or directory: tests, docs, sources, logs, user data, config
// files, ...) can be excluded entirely. `package.json` is rewritten by Forge
// after copying to drop `devDependencies` and the Forge config.
const WHITELIST = /^\/(?:\.vite(?:\/|$)|package\.json$)/;

/** @param {string} file */
function isExcluded(file) {
  if (!file) {
    return false;
  }
  const normalized = file.replaceAll('\\', '/');
  return !WHITELIST.test(normalized);
}

/** @type {import('@electron-forge/shared-types').ForgeConfig} */
const config = {
  packagerConfig: {
    asar: true,
    name: 'video2knowledge',
    icon: 'resources/icon.ico',
    extraResource: [
      'resources/processing-rules',
      'resources/icon.ico',
      'scripts/asr_caption.py',
      'scripts/setup_models.sh',
      'scripts/setup_funasr.py',
    ],
    win32metadata: {
      ProductName: DISPLAY_NAME,
      FileDescription: DISPLAY_NAME,
    },
    ignore: isExcluded,
    ...(process.env.VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR
      ? { electronZipDir: process.env.VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR }
      : {}),
  },
  makers: [new MakerZIP({})],
  plugins: [
    new VitePlugin({
      build: [
        {
          entry: {
            main: 'src/main/index.ts',
            worker: 'src/worker/stage-worker.ts',
            'login-worker': 'src/worker/bili23-login-worker.ts',
          },
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: { preload: 'src/preload/index.ts' },
          config: 'vite.preload.config.mts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.mts',
        },
      ],
    }),
  ],
};

export default config;
