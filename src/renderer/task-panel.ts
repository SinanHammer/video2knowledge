export interface TaskSummary {
  id: string;
  bvid: string;
  currentStage: string;
  createdAt: string;
}

export interface TaskStageView {
  name: string;
  status: string;
  startedAt?: string | null;
  code?: string | null;
  message?: string | null;
  retryAction?: string | null;
}

export interface TaskDetail {
  stages: TaskStageView[];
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
  retryTask(
    taskId: string,
    stageName: string,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
}

const STATUS_LABELS: Record<string, string> = {
  pending: '待执行',
  running: '执行中',
  succeeded: '已完成',
  failed: '失败',
  needs_user: '需处理',
};
const CHAIN_ORDER = ['environment', 'link', 'material'];
const POLL_INTERVAL_MS = 1000;

export function renderTaskPanel(container: HTMLElement, api: TaskApi): void {
  const tasks: TaskSummary[] = [];
  let skipped: Array<{ path: string; reason: string }> = [];
  let activeTaskId: string | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  container.innerHTML = '';

  const holder = window as unknown as {
    __taskPanelCleanup?: () => void;
  };
  holder.__taskPanelCleanup = () => {
    closed = true;
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const form = document.createElement('form');
  form.dataset.testid = 'task-form';
  form.className = 'task-form';
  const input = document.createElement('input');
  input.dataset.testid = 'source-input';
  input.placeholder = 'BV 号、B 站视频 URL 或 b23.tv 短链';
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
  const detailRegion = document.createElement('section');
  detailRegion.dataset.testid = 'task-detail';
  detailRegion.className = 'task-detail';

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

  function stopPolling(): void {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function schedulePolling(stages: TaskStageView[]): void {
    const running = stages.some((stage) => stage.status === 'running');
    if (running && pollTimer === null) {
      pollTimer = setInterval(() => {
        if (activeTaskId) {
          void loadDetail(activeTaskId);
        }
      }, POLL_INTERVAL_MS);
    }
    if (!running) {
      stopPolling();
    }
  }

  function chainStartIndex(stages: TaskStageView[]): number {
    const order = CHAIN_ORDER.filter((name) =>
      stages.some((stage) => stage.name === name),
    );
    for (const name of order) {
      const stage = stages.find((entry) => entry.name === name);
      if (stage && stage.status !== 'succeeded') {
        return stages.indexOf(stage);
      }
    }
    return -1;
  }

  function predecessorsSucceeded(
    stages: TaskStageView[],
    index: number,
  ): boolean {
    for (let i = 0; i < index; i += 1) {
      if (stages[i]?.status !== 'succeeded') {
        return false;
      }
    }
    return true;
  }

  function renderDetail(taskId: string, detail: TaskDetail): void {
    detailRegion.innerHTML = '';
    const heading = document.createElement('h2');
    heading.textContent = '任务阶段';
    const stages = document.createElement('ul');
    stages.className = 'stage-list';
    const chainStart = chainStartIndex(detail.stages);

    detail.stages.forEach((stage, index) => {
      const item = document.createElement('li');
      item.className = 'stage-item';
      item.dataset.status = stage.status;
      const name = document.createElement('span');
      name.textContent = stage.name;
      const status = document.createElement('span');
      status.className = 'stage-status';
      status.dataset.testid = `stage-status-${stage.name}`;
      status.textContent = STATUS_LABELS[stage.status] ?? stage.status;
      item.append(name, status);
      if (stage.status === 'running' && stage.startedAt) {
        const started = document.createElement('span');
        started.className = 'stage-started';
        started.dataset.testid = `stage-started-${stage.name}`;
        started.textContent = `开始于 ${stage.startedAt}`;
        item.append(started);
      }

      if (stage.status === 'failed' || stage.status === 'needs_user') {
        if (stage.code) {
          const code = document.createElement('span');
          code.className = 'stage-code';
          code.dataset.testid = 'stage-code';
          code.textContent = stage.code;
          item.append(code);
        }
        if (stage.message) {
          const message = document.createElement('span');
          message.className = 'stage-message';
          message.dataset.testid = 'stage-message';
          message.textContent = stage.message;
          item.append(message);
        }
        if (stage.retryAction) {
          const action = document.createElement('span');
          action.className = 'stage-action';
          action.dataset.testid = 'stage-action';
          action.textContent = stage.retryAction;
          item.append(action);
        }
      }

      const retryable =
        CHAIN_ORDER.includes(stage.name) &&
        predecessorsSucceeded(detail.stages, index) &&
        (stage.status === 'failed' ||
          stage.status === 'needs_user' ||
          (stage.status === 'pending' && index === chainStart));
      if (retryable) {
        const retry = document.createElement('button');
        retry.dataset.testid = 'stage-retry';
        retry.className = 'stage-retry';
        retry.textContent = stage.status === 'pending' ? '开始处理' : '重试';
        retry.addEventListener('click', () => {
          errorRegion.textContent = '';
          void api
            .retryTask(taskId, stage.name)
            .then((result) => {
              if (closed) {
                return;
              }
              if (!result.ok) {
                errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
                return;
              }
              void loadDetail(taskId);
              void refreshList();
            })
            .catch((error) => {
              errorRegion.textContent = `重试失败: ${(error as Error).message}`;
            });
        });
        item.append(retry);
      }

      stages.append(item);
    });
    detailRegion.append(heading, stages);
    schedulePolling(detail.stages);
  }

  function loadDetail(taskId: string): Promise<void> {
    return api
      .getTask(taskId)
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          stopPolling();
          errorRegion.textContent = `打开任务失败: ${result.code}`;
          return;
        }
        renderDetail(taskId, result.task);
      })
      .catch((error) => {
        stopPolling();
        errorRegion.textContent = `打开任务失败: ${(error as Error).message}`;
      });
  }

  function openTask(taskId: string): void {
    activeTaskId = taskId;
    void loadDetail(taskId);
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
          input.value = '';
        }
        renderTasks();
        if (activeTaskId === null) {
          openTask(result.task.id);
        } else if (activeTaskId === result.task.id) {
          void loadDetail(result.task.id);
        }
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `创建任务失败: ${(error as Error).message}`;
      });
  });

  container.append(form, errorRegion, list, skippedList, detailRegion);
  void refreshList();
}
