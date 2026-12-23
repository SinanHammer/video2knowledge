export interface TaskSummary {
  id: string;
  bvid: string;
  currentStage: string;
  createdAt: string;
}

export interface TaskApi {
  createTask(
    source: string,
  ): Promise<
    | { ok: true; created: boolean; task: TaskSummary }
    | { ok: false; code: string; message?: string }
  >;
  listTasks(): Promise<{
    tasks: TaskSummary[];
    skipped: Array<{ path: string; reason: string }>;
  }>;
}

export function renderTaskPanel(container: HTMLElement, api: TaskApi): void {
  const tasks: TaskSummary[] = [];
  container.innerHTML = '';

  const form = document.createElement('form');
  form.dataset.testid = 'task-form';
  const input = document.createElement('input');
  input.dataset.testid = 'source-input';
  input.placeholder = 'BV 号或 B 站视频 URL';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.textContent = '创建任务';
  form.append(input, submit);

  const errorRegion = document.createElement('p');
  errorRegion.dataset.testid = 'task-error';
  errorRegion.setAttribute('role', 'alert');

  const list = document.createElement('ul');
  list.dataset.testid = 'task-list';

  function renderTasks(): void {
    list.innerHTML = '';
    for (const task of tasks) {
      const item = document.createElement('li');
      item.dataset.testid = 'task-item';
      item.textContent = `${task.bvid}（${task.currentStage}）`;
      list.append(item);
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    errorRegion.textContent = '';
    void api.createTask(input.value).then((result) => {
      if (!result.ok) {
        errorRegion.textContent = `${result.code}: ${result.message ?? '无法创建任务'}`;
        renderTasks();
        return;
      }

      if (result.created) {
        tasks.unshift(result.task);
      }
      renderTasks();
    });
  });

  container.append(form, errorRegion, list);

  void api.listTasks().then((result) => {
    tasks.push(...result.tasks);
    renderTasks();
  });
}
