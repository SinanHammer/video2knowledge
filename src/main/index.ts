import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BaseWindow, WebContentsView } from 'electron';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

function createApplicationShell(): BaseWindow {
  const window = new BaseWindow({ width: 1280, height: 800, show: false });
  const localView = new WebContentsView({
    webPreferences: {
      preload: path.join(currentDirectory, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  window.contentView.addChildView(localView);
  window.contentView.children[0]?.setBounds({
    x: 0,
    y: 0,
    width: 1280,
    height: 800,
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    localView.webContents.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    localView.webContents.loadFile(
      path.join(
        currentDirectory,
        '..',
        'renderer',
        MAIN_WINDOW_VITE_NAME,
        'src',
        'renderer',
        'index.html',
      ),
    );
  }

  localView.webContents.once('did-finish-load', () => window.show());
  return window;
}

app.whenReady().then(() => {
  createApplicationShell();

  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) {
      createApplicationShell();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
