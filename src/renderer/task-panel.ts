export interface TaskSummary {
  id: string;
  bvid: string;
  currentStage: string;
  createdAt: string;
  title?: string;
  episodeNumber?: number;
}

export interface TaskStageView {
  name: string;
  status: string;
  attempt?: number;
  startedAt?: string | null;
  finishedAt?: string | null;
  code?: string | null;
  message?: string | null;
  retryAction?: string | null;
}

export interface TaskDetail {
  stages: TaskStageView[];
  source?: {
    bvid: string;
    episodeNumber: number;
    durationSeconds: number | null;
  };
  subtitle?: {
    path: string | null;
    language: string | null;
    subtitleType: string | null;
    cueCount: number;
    coveredSeconds: number;
  };
  package?: {
    revision: number;
    evidenceSha256: string | null;
    generatedAt: string | null;
  };
  paths?: {
    package?: string | null;
    subtitle?: string | null;
    video?: string | null;
    result?: string | null;
    finalNote?: string | null;
  };
  result?: {
    status?: 'empty' | 'awaiting_result' | 'invalid' | 'validated';
    userResultPath?: string | null;
    validation?: Record<string, unknown> | null;
  };
  artifacts?: Array<{
    path: string;
    kind: string;
    sizeBytes?: number;
    sha256?: string;
    lifecycle?: string;
  }>;
}

export interface RetryOptions {
  subtitleLanguage?: string;
}

export interface TaskApi {
  createTask(
    source: string,
  ): Promise<
    | { ok: true; created: boolean; task: TaskSummary }
    | { ok: false; code: string; message?: string }
  >;
  listTasks(): Promise<
    | {
        ok?: true;
        tasks: TaskSummary[];
        skipped: Array<{ path: string; reason: string }>;
      }
    | { ok: false; code: string; message?: string }
  >;
  chooseTaskRoot?(): Promise<{ ok: boolean; code?: string }>;
  getTask(
    taskId: string,
  ): Promise<
    | { ok: true; task: TaskDetail; userResultText?: string }
    | { ok: false; code: string }
  >;
  cancelStage(
    taskId: string,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
  deleteVideo(
    taskId: string,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
  saveUserResult(
    taskId: string,
    markdown: string,
  ): Promise<
    | { ok: true; task: TaskDetail; userResultText: string }
    | { ok: false; code: string; message?: string }
  >;
  validateAndComplete(
    taskId: string,
    markdown: string,
  ): Promise<
    | {
        ok: true;
        task: TaskDetail;
        userResultText: string;
        validation?: {
          valid: true;
          packageRevision: number;
          anchorCount: number;
        };
      }
    | { ok: false; code: string; message?: string }
  >;
  retryTask(
    taskId: string,
    stageName: string,
    options?: RetryOptions,
  ): Promise<
    | { ok: true; task: TaskDetail }
    | { ok: false; code: string; message?: string }
  >;
}

const STAGE_LABELS: Record<string, string> = {
  environment: '环境检查',
  link: '解析链接',
  material: '下载素材',
  subtitle: '选择字幕',
  package: '生成任务包',
  manual: '浏览器人工处理',
  result: '粘贴结果',
};
const STATUS_LABELS: Record<string, string> = {
  pending: '待执行',
  running: '执行中',
  succeeded: '已完成',
  failed: '失败',
  needs_user: '需处理',
};
const SUBTITLE_LABELS: Record<string, string> = {
  auto: '自动',
  zh: '中文',
  en: '英文',
  ja: '日文',
  ko: '韩文',
};
const CHAIN_ORDER = ['environment', 'link', 'material', 'subtitle', 'package'];
const POLL_INTERVAL_MS = 1000;
const TITLE_MAX_CODE_POINTS = 60;

function taskLabel(task: TaskSummary): string {
  const title = task.title?.trim();
  if (title) {
    const points = [...title];
    return points.length > TITLE_MAX_CODE_POINTS
      ? `${points.slice(0, TITLE_MAX_CODE_POINTS).join('')}…`
      : title;
  }
  return task.episodeNumber
    ? `${task.bvid} · P${task.episodeNumber}`
    : task.bvid;
}

function packageChunkCount(detail: TaskDetail): number {
  return (detail.artifacts ?? [])
    .filter(
      (entry) => entry.kind === 'package' && entry.lifecycle === 'current',
    )
    .filter((entry) => /^package\/evidence\/CHUNK-\d+\.md$/.test(entry.path))
    .length;
}

export function renderTaskPanel(
  container: HTMLElement,
  api: TaskApi,
  hooks?: {
    onActiveTaskChange?: (
      taskId: string | null,
      chunkCount: number | null,
    ) => void;
  },
): void {
  const tasks: TaskSummary[] = [];
  let skipped: Array<{ path: string; reason: string }> = [];
  let activeTaskId: string | null = null;
  let resultEditorTaskId: string | null = null;
  let resultEditor: HTMLTextAreaElement | null = null;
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
  input.placeholder = '输入 BV 号、B 站 URL 或短链';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'primary';
  submit.textContent = '创建任务';
  form.append(input, submit);

  const errorRegion = document.createElement('p');
  errorRegion.dataset.testid = 'task-error';
  errorRegion.className = 'task-error';
  errorRegion.setAttribute('role', 'alert');

  // Renderer-side recovery entry for a lost task root: renders inside the task
  // panel so the last known task list stays visible while the user picks a root.
  const rootRecovery = document.createElement('div');
  rootRecovery.dataset.testid = 'root-unavailable-recovery';
  rootRecovery.className = 'root-recovery';
  rootRecovery.hidden = true;
  const rootRecoveryMessage = document.createElement('p');
  rootRecoveryMessage.dataset.testid = 'root-unavailable-message';
  rootRecoveryMessage.textContent = '任务根目录不可用，请重新选择任务根目录。';
  const rootRecoveryButton = document.createElement('button');
  rootRecoveryButton.type = 'button';
  rootRecoveryButton.dataset.testid = 'root-recovery-choose';
  rootRecoveryButton.textContent = '重新选择任务根目录';
  rootRecoveryButton.addEventListener('click', () => {
    const choose = (): Promise<{ ok: boolean; code?: string }> => {
      if (api.chooseTaskRoot) {
        return api.chooseTaskRoot();
      }
      return Promise.resolve({ ok: false, code: 'ROOT_UNAVAILABLE' });
    };
    void choose()
      .then((result) => {
        if (closed) {
          return;
        }
        if (result.ok) {
          rootRecovery.hidden = true;
          errorRegion.textContent = '';
          void refreshList();
          return;
        }
        rootRecoveryMessage.textContent = `${result.code ?? 'ROOT_UNAVAILABLE'}: 请重新选择任务根目录。`;
      })
      .catch((error) => {
        rootRecoveryMessage.textContent = `选择任务根目录失败: ${(error as Error).message}`;
      });
  });
  rootRecovery.append(rootRecoveryMessage, rootRecoveryButton);

  const showRootUnavailable = (message?: string): void => {
    rootRecovery.hidden = false;
    if (message) {
      rootRecoveryMessage.textContent = message;
    }
    errorRegion.textContent =
      message ?? '任务根目录不可用，请重新选择任务根目录。';
  };
  const hideRootUnavailable = (): void => {
    rootRecovery.hidden = true;
  };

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
        void refreshList();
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

  function renderDetail(
    taskId: string,
    detail: TaskDetail,
    userResultText?: string,
  ): void {
    detailRegion.innerHTML = '';
    if (resultEditorTaskId !== taskId) {
      resultEditor = null;
      resultEditorTaskId = null;
    }
    const heading = document.createElement('h2');
    heading.textContent = '任务阶段';
    const stages = document.createElement('ul');
    stages.className = 'stage-list';
    const chainStart = chainStartIndex(detail.stages);

    detail.stages.forEach((stage, index) => {
      const item = document.createElement('li');
      item.className = 'stage-item';
      item.dataset.status = stage.status;
      item.dataset.testid = `stage-item-${stage.name}`;
      const row = document.createElement('div');
      row.className = 'stage-row';
      const extra = document.createElement('div');
      extra.className = 'stage-extra';

      const indexBadge = document.createElement('span');
      indexBadge.className = 'stage-index';
      indexBadge.textContent = String(index + 1);
      const name = document.createElement('span');
      name.className = 'stage-name';
      name.textContent = STAGE_LABELS[stage.name] ?? stage.name;
      name.dataset.testid = `stage-name-${stage.name}`;
      const status = document.createElement('span');
      status.className = 'stage-status';
      status.dataset.testid = `stage-status-${stage.name}`;
      status.textContent = STATUS_LABELS[stage.status] ?? stage.status;
      row.append(indexBadge, name, status);
      if (stage.status === 'running' && stage.startedAt) {
        const started = document.createElement('span');
        started.className = 'stage-started';
        started.dataset.testid = `stage-started-${stage.name}`;
        started.textContent = `开始于 ${stage.startedAt}`;
        row.append(started);
      }
      if (typeof stage.attempt === 'number' && stage.attempt > 0) {
        const attempt = document.createElement('span');
        attempt.className = 'stage-attempt';
        attempt.dataset.testid = `stage-attempt-${stage.name}`;
        attempt.textContent = `#${stage.attempt}`;
        extra.append(attempt);
      }
      if (stage.status !== 'running') {
        const time = document.createElement('span');
        time.className = 'stage-started';
        time.dataset.testid = `stage-time-${stage.name}`;
        time.textContent = `开始 ${stage.startedAt ?? '—'}`;
        row.append(time);
        const finished = document.createElement('span');
        finished.className = 'stage-finished';
        finished.dataset.testid = `stage-finished-${stage.name}`;
        finished.textContent = `结束 ${stage.finishedAt ?? '—'}`;
        row.append(finished);
      } else {
        const finished = document.createElement('span');
        finished.className = 'stage-finished';
        finished.dataset.testid = `stage-finished-${stage.name}`;
        finished.textContent = '结束 —';
        row.append(finished);
      }

      if (
        stage.status === 'failed' ||
        stage.status === 'needs_user' ||
        stage.status === 'pending'
      ) {
        if (stage.code) {
          const code = document.createElement('span');
          code.className = 'stage-code';
          code.dataset.testid = 'stage-code';
          code.textContent = stage.code;
          extra.append(code);
        }
        if (stage.message) {
          const message = document.createElement('span');
          message.className = 'stage-message';
          message.dataset.testid = 'stage-message';
          message.textContent = stage.message;
          extra.append(message);
        }
        if (stage.retryAction) {
          const action = document.createElement('span');
          action.className = 'stage-action';
          action.dataset.testid = 'stage-action';
          action.textContent = stage.retryAction;
          extra.append(action);
        }
      }

      const retryable =
        CHAIN_ORDER.includes(stage.name) &&
        predecessorsSucceeded(detail.stages, index) &&
        (stage.status === 'failed' ||
          stage.status === 'needs_user' ||
          (stage.status === 'pending' && index === chainStart) ||
          (stage.name === 'package' && stage.status === 'succeeded'));
      if (retryable) {
        const retry = document.createElement('button');
        retry.dataset.testid =
          stage.name === 'package' && stage.status === 'succeeded'
            ? 'package-regenerate'
            : 'stage-retry';
        retry.className = 'stage-retry';
        retry.textContent =
          stage.name === 'package' && stage.status === 'succeeded'
            ? '重新生成任务包'
            : stage.status === 'pending'
              ? '开始处理'
              : '重试';
        retry.addEventListener('click', () => {
          callRetry(taskId, stage.name);
        });
        extra.append(retry);
      }

      if (stage.status === 'running' && CHAIN_ORDER.includes(stage.name)) {
        const cancel = document.createElement('button');
        cancel.dataset.testid = `stage-cancel-${stage.name}`;
        cancel.className = 'stage-retry';
        cancel.textContent = '取消阶段';
        cancel.addEventListener('click', () =>
          callStageAction(taskId, 'cancel'),
        );
        extra.append(cancel);
      }

      if (
        stage.name === 'subtitle' &&
        stage.status === 'needs_user' &&
        stage.code === 'SUBTITLE_NO_AVAILABLE'
      ) {
        const guidance = document.createElement('span');
        guidance.className = 'stage-action';
        guidance.dataset.testid = 'subtitle-guidance';
        guidance.textContent =
          '在当前素材目录手工放入 .srt 字幕后重试，或选择字幕语言后重试；MVP 不执行 ASR 转写。';
        extra.append(guidance);
        const languageRow = document.createElement('span');
        languageRow.className = 'stage-language';
        const select = document.createElement('select');
        select.dataset.testid = 'subtitle-language';
        for (const [value, label] of Object.entries(SUBTITLE_LABELS)) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          select.append(option);
        }
        const languageRetry = document.createElement('button');
        languageRetry.dataset.testid = 'subtitle-language-retry';
        languageRetry.className = 'stage-retry';
        languageRetry.textContent = '选择语言后重试';
        languageRetry.addEventListener('click', () => {
          callRetry(taskId, 'subtitle', {
            subtitleLanguage: select.value,
          });
        });
        languageRow.append(select, languageRetry);
        extra.append(languageRow);
      }

      if (extra.childElementCount > 0) {
        extra.classList.add('stage-extra-filled');
      }

      item.append(row, extra);
      stages.append(item);
    });
    const hasRunning = detail.stages.some(
      (stage) => stage.status === 'running',
    );
    const materialSucceeded = detail.stages.some(
      (stage) => stage.name === 'material' && stage.status === 'succeeded',
    );
    const videoDeleted = detail.paths?.video === null;
    const extraNodes = [
      renderSubtitleDetail(detail),
      renderPackageDetail(detail),
      renderResultDetail(taskId, detail, userResultText),
    ].filter((node): node is HTMLElement => node !== null);
    if (videoDeleted) {
      const deleted = document.createElement('div');
      deleted.dataset.testid = 'video-deleted';
      deleted.className = 'stage-detail';
      deleted.textContent = '视频已删除';
      extraNodes.push(deleted);
    } else if (materialSucceeded && !hasRunning) {
      const deleteButton = document.createElement('button');
      deleteButton.dataset.testid = 'delete-video';
      deleteButton.className = 'stage-retry';
      deleteButton.textContent = '删除视频';
      deleteButton.addEventListener('click', () =>
        callStageAction(taskId, 'delete'),
      );
      extraNodes.push(deleteButton);
    }
    detailRegion.append(heading, stages, ...extraNodes);
    schedulePolling(detail.stages);
  }

  function renderResultDetail(
    taskId: string,
    detail: TaskDetail,
    userResultText?: string,
  ): HTMLElement | null {
    const packageSucceeded = detail.stages.some(
      (stage) => stage.name === 'package' && stage.status === 'succeeded',
    );
    if (!packageSucceeded) {
      return null;
    }
    const block = document.createElement('div');
    block.dataset.testid = 'result-detail';
    block.className = 'stage-detail result-detail';
    const resultStage = detail.stages.find((stage) => stage.name === 'result');
    const status = detail.result?.status;

    const previousTextarea =
      resultEditorTaskId === taskId ? resultEditor : null;
    let textarea = resultEditor;
    if (textarea === null || resultEditorTaskId !== taskId) {
      textarea = document.createElement('textarea');
      textarea.dataset.testid = 'result-input';
      textarea.className = 'result-input';
      textarea.rows = 10;
      textarea.placeholder =
        '粘贴或输入网页 AI 生成的 Markdown 结果（含时间锚点）';
      textarea.value = userResultText ?? '';
      resultEditor = textarea;
      resultEditorTaskId = taskId;
    } else if (previousTextarea !== null) {
      // Keep the user's in-progress text across re-renders for the same task.
      textarea.value = previousTextarea.value;
    }
    block.append(textarea);

    const actions = document.createElement('div');
    actions.className = 'result-actions';
    const save = document.createElement('button');
    save.dataset.testid = 'result-save';
    save.textContent = '保存草稿';
    save.addEventListener('click', () => {
      callResultAction(taskId, 'save', textarea.value);
    });
    const validate = document.createElement('button');
    validate.dataset.testid = 'result-validate';
    validate.className = 'primary';
    validate.textContent = status === 'validated' ? '重新校验' : '校验并完成';
    validate.addEventListener('click', () => {
      callResultAction(taskId, 'validate', textarea.value);
    });
    actions.append(save, validate);
    block.append(actions);

    if (status === 'validated') {
      const done = document.createElement('div');
      done.dataset.testid = 'result-final-note';
      done.textContent = `最终笔记：${detail.paths?.finalNote ?? 'notes/final.md'}`;
      const summary = document.createElement('div');
      summary.dataset.testid = 'result-validation';
      const validation = detail.result?.validation;
      summary.textContent = `校验通过：版本 ${validation?.packageRevision ?? detail.package?.revision ?? '?'} / 锚点 ${validation?.anchorCount ?? '?'}`;
      block.append(done, summary);
    } else if (status === 'invalid' || status === 'awaiting_result') {
      const statusNode = document.createElement('div');
      statusNode.dataset.testid = 'result-status';
      statusNode.textContent =
        status === 'awaiting_result'
          ? '结果草稿已保存，等待校验。'
          : '结果校验未通过。';
      block.append(statusNode);
    }
    if (
      resultStage &&
      (resultStage.status === 'failed' || resultStage.status === 'needs_user')
    ) {
      if (resultStage.code) {
        const code = document.createElement('div');
        code.dataset.testid = 'result-error-code';
        code.textContent = resultStage.code;
        block.append(code);
      }
      if (resultStage.message) {
        const message = document.createElement('div');
        message.dataset.testid = 'result-error-message';
        message.textContent = resultStage.message;
        block.append(message);
      }
      if (resultStage.retryAction) {
        const action = document.createElement('div');
        action.dataset.testid = 'result-retry-action';
        action.textContent = resultStage.retryAction;
        block.append(action);
      }
    }
    return block;
  }

  function callResultAction(
    taskId: string,
    action: 'save' | 'validate',
    markdown: string,
  ): void {
    errorRegion.textContent = '';
    const request =
      action === 'save'
        ? api.saveUserResult(taskId, markdown)
        : api.validateAndComplete(taskId, markdown);
    void request
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          }
          void loadDetail(taskId);
          return;
        }
        if (resultEditorTaskId === taskId && resultEditor) {
          resultEditor.value = result.userResultText;
        }
        void loadDetail(taskId, result.userResultText);
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `结果处理失败: ${(error as Error).message}`;
      });
  }

  function callRetry(
    taskId: string,
    stageName: string,
    options?: { subtitleLanguage?: string },
  ): void {
    errorRegion.textContent = '';
    const request = options
      ? api.retryTask(taskId, stageName, options)
      : api.retryTask(taskId, stageName);
    void request
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          }
          // ARTIFACTS_INVALID resets stages on disk: reload to show the reset
          // chain and the invalid paths from the message.
          void loadDetail(taskId);
          return;
        }
        void loadDetail(taskId);
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `重试失败: ${(error as Error).message}`;
      });
  }

  function callStageAction(taskId: string, action: 'cancel' | 'delete'): void {
    errorRegion.textContent = '';
    const request =
      action === 'cancel' ? api.cancelStage(taskId) : api.deleteVideo(taskId);
    void request
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          errorRegion.textContent = `${result.code}: ${result.message ?? ''}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          }
          void loadDetail(taskId);
          void refreshList();
          return;
        }
        void loadDetail(taskId);
        void refreshList();
      })
      .catch((error) => {
        errorRegion.textContent = `操作失败: ${(error as Error).message}`;
      });
  }

  function renderSubtitleDetail(detail: TaskDetail): HTMLElement | null {
    const subtitle = detail.subtitle;
    if (!subtitle || subtitle.cueCount === 0) {
      return null;
    }
    const block = document.createElement('div');
    block.dataset.testid = 'subtitle-detail';
    block.className = 'stage-detail';
    const type = subtitle.subtitleType ?? '未知';
    const language = subtitle.language
      ? (SUBTITLE_LABELS[subtitle.language] ?? subtitle.language)
      : '未知';
    block.textContent = `字幕：${type} / ${language} / ${subtitle.cueCount} 句段 / 覆盖 ${subtitle.coveredSeconds} 秒 / ${subtitle.path ?? '无路径'}`;
    return block;
  }

  function renderPackageDetail(detail: TaskDetail): HTMLElement | null {
    const info = detail.package;
    if (!info || info.revision <= 0) {
      return null;
    }
    const cueCount = detail.subtitle?.cueCount ?? 0;
    const chunkCount = packageChunkCount(detail);
    const block = document.createElement('div');
    block.dataset.testid = 'package-detail';
    block.className = 'stage-detail';
    block.textContent = `任务包：版本 ${info.revision} / ${cueCount} 句段 / ${chunkCount} 分块 / ${detail.paths?.package ?? 'package'}`;
    if (info.evidenceSha256) {
      const hash = document.createElement('span');
      hash.dataset.testid = 'package-evidence-hash';
      hash.textContent = ` / 证据指纹 ${info.evidenceSha256}`;
      block.append(hash);
    }
    return block;
  }

  function loadDetail(taskId: string, knownResultText?: string): Promise<void> {
    return api
      .getTask(taskId)
      .then((result) => {
        if (closed) {
          return;
        }
        if (!result.ok) {
          stopPolling();
          errorRegion.textContent = `打开任务失败: ${result.code}`;
          if (result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable();
          }
          return;
        }
        hideRootUnavailable();
        renderDetail(
          taskId,
          result.task,
          knownResultText ?? result.userResultText,
        );
        hooks?.onActiveTaskChange?.(taskId, packageChunkCount(result.task));
      })
      .catch((error) => {
        stopPolling();
        errorRegion.textContent = `打开任务失败: ${(error as Error).message}`;
      });
  }

  function openTask(taskId: string): void {
    activeTaskId = taskId;
    if (resultEditorTaskId !== taskId) {
      resultEditor = null;
      resultEditorTaskId = null;
    }
    renderTasks();
    hooks?.onActiveTaskChange?.(taskId, null);
    void loadDetail(taskId);
  }

  function renderTasks(): void {
    list.innerHTML = '';
    for (const task of tasks) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.dataset.testid = 'task-item';
      button.className = 'task-item';
      button.textContent = taskLabel(task);
      button.title = task.title?.trim() || taskLabel(task);
      const active = task.id === activeTaskId;
      button.dataset.active = active ? 'true' : 'false';
      if (active) {
        button.setAttribute('aria-current', 'true');
      }
      button.addEventListener('click', () => openTask(task.id));
      item.append(button);
      list.append(item);
    }
    renderSkipped();
  }

  async function refreshList(): Promise<void> {
    try {
      const result = await api.listTasks();
      if (
        !result.ok &&
        'code' in result &&
        result.code === 'ROOT_UNAVAILABLE'
      ) {
        // Root lost: surface the recovery state but keep already-loaded tasks.
        showRootUnavailable(result.message);
        return;
      }
      if (!('tasks' in result)) {
        return;
      }
      hideRootUnavailable();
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
      if ((error as Error).message.includes('根目录不可用')) {
        showRootUnavailable((error as Error).message);
      }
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
          // A lost task root shows the recovery state; do not refetch or
          // rebuild the root from the renderer.
          if ('ok' in result && result.code === 'ROOT_UNAVAILABLE') {
            showRootUnavailable(result.message);
          } else {
            void refreshList();
          }
          return;
        }
        if (closed) {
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

  container.append(
    form,
    errorRegion,
    rootRecovery,
    list,
    skippedList,
    detailRegion,
  );
  void refreshList();
}
