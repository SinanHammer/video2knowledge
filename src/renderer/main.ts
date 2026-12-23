import { renderApplication, type ApplicationApi } from './app.js';

declare global {
  interface Window {
    video2knowledge?: ApplicationApi;
  }
}

const root = document.getElementById('root');
const api = window.video2knowledge;

if (!root) {
  throw new Error('Application root is missing.');
}

if (!api) {
  root.textContent = '本地 IPC API 未加载，请检查 preload 构建。';
} else {
  void renderApplication(root, api);
}
