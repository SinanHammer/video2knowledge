export interface TaskSummary {
  id: string;
  bvid: string;
  currentStage: string;
  createdAt: string;
}

export interface TaskDetail {
  stages: Array<{ name: string; status: string }>;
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
  getTask(
    taskId: string,
  ): Promise<{ ok: true; task: TaskDetail } | { ok: false; code: string }>;
}

export function renderTaskPanel(container: HTMLElement, api: TaskApi): void {
  const tasks: TaskSummary[] = [];
  let skipped: Array<{ path: string; reason: string }> = [];
  container.innerHTML = '';

  const form = document.createElement('form');
  form.dataset.testid = 'task-form';
  form.className = 'task-form';
  const input = document.createElement('input');
  input.dataset.testid = 'source-input';
  input.placeholder = 'BV 号或 B 站视频 URL';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'primary';
  submit.textContent = '创建任务';
  form.append(input, submit);

  const errorRegion = document.createElement('p');
  errorRegion.dataset.testid = 'task-error';
  errorRegion.className = 'task-error';
  errorRegion.setAttribute('role', 'alert');

  const list = document.createElement('ul');
  list.dataset.testid = 'task-list';
  list.className = 'task-list';
  const skippedList = document.createElement('ul');
  skippedList.dataset.testid = 'skipped-task-list';
  skippedList.className = 'skipped-list';
  const detail = document.createElement('section');
  detail.dataset.testid = 'task-detail';
  detail.className = 'task-detail';

  function renderSkipped(): void {
    skippedList.innerHTML = '';
    for (const item of skipped) {
      const entry = document.createElement('li');
      entry.dataset.testid = 'skipped-task-item';
      entry.className = 'skipped-task-item';
      const label =
        item.reason === 'future-version'
          ? '需升级应用查看该任务记录'
          : '任务记录损坏，已跳过且不修改原文件';
      entry.textContent = `${label}: ${item.path}`;
      skippedList.append(entry);
    }
  }

  function openTask(taskId: string): void {
    void api
      .getTask(taskId)
      .then((result) => {
        if (!result.ok) {
          errorRegion.textContent = `打开任务失败: ${result.code}`;
          return;
        }
        detail.innerHTML = '';
        const heading = document.createElement('h2');
        heading.textContent = '任务阶段';
        const stages = document.createElement('ul');
        stages.className = 'stage-list';
        for (const stage of result.task.stages) {
          const item = document.createElement('li');
          item.className = 'stage-item';
          item.dataset.status = stage.status;
          const name = document.createElement('span');
          name.textContent = stage.name;
          const status = document.createElement('span');
          status.className = 'stage-status';
          status.textContent = stage.status;
          item.append(name, status);
          stages.append(item);
        }
        detail.append(heading, stages);
      })
      .catch((error) => {
        errorRegion.textContent = `打开任务失败: ${(error as Error).message}`;
      });
  }

  function renderTasks(): void {
    list.innerHTML = '';
    for (const task of tasks) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.dataset.testid = 'task-item';
      button.className = 'task-item';
      button.textContent = `${task.bvid}（${task.currentStage}）`;
      button.addEventListener('click', () => openTask(task.id));
      item.append(button);
      list.append(item);
    }
    renderSkipped();
  }

  async function refreshList(): Promise<void> {
    try {
      const result = await api.listTasks();
      const existing = [...tasks];
      const listedIds = new Set(result.tasks.map((task) => task.id));
      tasks.length = 0;
      tasks.push(...result.tasks);
      for (const task of existing) {
        if (!listedIds.has(task.id)) {
          tasks.push(task);
        }
      }
      skipped = result.skipped;
      renderTasks();
    } catch (error) {
      errorRegion.textContent = `加载任务失败: ${(error as Error).message}`;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    errorRegion.textContent = '';
    void api
      .createTask(input.value)
      .then((result) => {
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? '无法创建任务'}`;
          renderTasks();
          return;
        }

        if (result.created) {
          tasks.unshift(result.task);
        }
        renderTasks();
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `创建任务失败: ${(error as Error).message}`;
      });
  });

  container.append(form, errorRegion, list, skippedList, detail);
  void refreshList();
}
