import { MakerZIP } from '@electron-forge/maker-zip';
import { VitePlugin } from '@electron-forge/plugin-vite';

const DISPLAY_NAME = 'video2knowledge · 视频知识速览';

// @electron/packager copies only the entries whose ignore predicate returns
// false. Whitelist root entries: `.vite/` build output, the root manifest and
// production `node_modules`; every other root file or directory (tests, docs,
// sources, logs, user data, config files, ...) is excluded.
const WHITELIST = /^\/(?:\.vite(?:\/|$)|package\.json$|node_modules(?:\/|$))/;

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
    extraResource: ['resources/processing-rules', 'resources/icon.ico'],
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
