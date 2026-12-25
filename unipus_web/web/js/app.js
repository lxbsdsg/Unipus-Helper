'use strict';

/* ------------------------------------------------------------ 事件绑定 */

function openAddDialog() {
  setAddMode('new');
  $('#add-error').hidden = true;
  $('#add-task-dialog').showModal();
}

async function submitCatalogForm(event) {
  event.preventDefault();
  if (state.catalogSubmitting) return;
  const errorBox = $('#catalog-error');
  errorBox.hidden = true;
  const ids = [...state.catalogSelection];
  if (!ids.length) {
    errorBox.textContent = '至少选择一道题目';
    errorBox.hidden = false;
    return;
  }

  const submit = $('#catalog-start');
  state.catalogSubmitting = true;
  submit.disabled = true;
  try {
    const taskId = state.catalogTaskId;
    await api(`/api/tasks/${encodeURIComponent(taskId)}/catalog/choose`, {
      method: 'POST',
      body: { task_ids: ids },
    });
    await refreshTaskSnapshot(taskId);
    toast(`已选择 ${ids.length} 道题，开始刷题`, 'success');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    state.catalogSubmitting = false;
    syncCatalogChecks();
  }
}

async function submitCourseForm(event) {
  event.preventDefault();
  if (state.courseSubmitting) return;
  const selection = state.courseSelection;
  const errorBox = $('#course-error');
  if (!selection.course || !selection.resource) {
    errorBox.textContent = '请选择课程和教程';
    errorBox.hidden = false;
    return;
  }
  const submit = $('#course-submit');
  state.courseSubmitting = true;
  submit.disabled = true;
  try {
    await api(`/api/tasks/${encodeURIComponent(state.courseTaskId)}/choose`, {
      method: 'POST',
      body: {
        course_id: selection.course.id,
        resource_id: selection.resource.id,
      },
    });
    await refreshTaskSnapshot(state.courseTaskId);
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    state.courseSubmitting = false;
    updateCourseSelection();
  }
}

async function refreshTaskSnapshot(taskId) {
  if (!taskId) return;
  try {
    const task = await api(`/api/tasks/${encodeURIComponent(taskId)}`);
    if (task && task.id) {
      state.tasks.set(task.id, task);
      renderTasks();
    }
  } catch {
    // WebSocket 仍会推送后续状态；这里是提交后的即时反馈，失败不额外打断流程。
  }
}

function bindEvents() {
  $('#add-task').addEventListener('click', openAddDialog);
  $('#add-task-empty').addEventListener('click', openAddDialog);
  $('#rail-add-task').addEventListener('click', openAddDialog);
  $('#add-form').addEventListener('submit', submitAddForm);
  $('#task-search').addEventListener('input', (event) => {
    state.taskQuery = event.target.value;
    renderTasks();
  });
  $$('[data-nav]').forEach((node) => {
    node.addEventListener('click', () => openNavigation(node.dataset.nav));
  });

  document.addEventListener('submit', (event) => {
    if (event.target === $('#practice-form')) {
      event.preventDefault();
      submitPracticeForm(event);
    } else if (event.target === $('#duration-target-form')) {
      event.preventDefault();
      submitDurationTargetForm(event);
    } else if (event.target === $('#catalog-form')) {
      event.preventDefault();
      submitCatalogForm(event);
    } else if (event.target === $('#course-form')) {
      event.preventDefault();
      submitCourseForm(event);
    }
  });
  $$('input[name="practice-mode"]').forEach((node) => node.addEventListener('change', updatePracticeHint));
  $('#duration-per-practice').addEventListener('input', refreshDurationTargetForm);
  $('#catalog-select-all').addEventListener('click', selectAllCatalog);
  $('#catalog-clear').addEventListener('click', () => {
    state.catalogSelection = new Set();
    syncCatalogChecks();
  });
  $('#catalog-select-current').addEventListener('change', (event) => {
    toggleCatalogCurrent(event.target.checked);
  });
  $('#catalog-collapse').addEventListener('click', collapseCatalog);
  $('#catalog-search').addEventListener('input', (event) => {
    state.catalogQuery = event.target.value;
    renderCatalogNavigation();
  });
  $('#catalog-filter').addEventListener('change', (event) => {
    state.catalogFilter = event.target.value;
    renderCatalogNavigation();
  });
  $('#course-search').addEventListener('input', (event) => {
    state.courseQuery = event.target.value;
    renderCourseOptions();
  });

  $$('.seg').forEach((node) => {
    node.addEventListener('click', () => setAddMode(node.dataset.addMode));
  });

  $('#debug-open').addEventListener('click', () => openDrawer('logs'));
  $('#debug-close').addEventListener('click', closeDrawer);
  $('#drawer-backdrop').addEventListener('click', closeDrawer);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && $('#debug-drawer').classList.contains('is-open')) {
      closeDrawer();
    }
  });

  $$('.tab').forEach((node) => {
    node.addEventListener('click', () => selectTab(node.dataset.tab));
  });

  $('#log-level').addEventListener('change', (event) => {
    state.logFilter.level = event.target.value;
    renderLogs();
  });
  $('#log-search').addEventListener('input', (event) => {
    state.logFilter.query = event.target.value.trim();
    renderLogs();
  });
  $('#log-autoscroll').addEventListener('change', () => {
    if ($('#log-autoscroll').checked) {
      const box = $('#log-list');
      box.scrollTop = box.scrollHeight;
    }
  });
  $('#log-clear').addEventListener('click', () => {
    state.logs = [];
    renderLogs();
  });
  $('#log-export').addEventListener('click', exportLogs);

  $('#net-method').addEventListener('change', (event) => {
    state.netFilter.method = event.target.value;
    renderNetwork();
  });
  $('#net-status').addEventListener('change', (event) => {
    state.netFilter.status = event.target.value;
    renderNetwork();
  });
  $('#net-clear').addEventListener('click', () => {
    state.network = [];
    renderNetwork();
  });

  $('#report-open').addEventListener('click', () => $('#report-modal').showModal());
  $('#report-download').addEventListener('click', downloadReport);

  $('#theme-toggle').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  $('#confirm-ok').addEventListener('click', () => resolveConfirm(true));
  $('#confirm-cancel').addEventListener('click', () => resolveConfirm(false));
  // Escape 或点击 backdrop 关闭时走这里，作为兜底（resolveConfirm 幂等）
  $('#confirm-dialog').addEventListener('close', () => {
    if (confirmSession) settleConfirm(confirmSession, false);
  });

  document.addEventListener('click', (event) => {
    const closer = event.target.closest('[data-close]');
    if (closer) {
      const dialog = closer.closest('dialog');
      if (dialog) dialog.close();
    }
  });
}

function exportLogs() {
  const lines = state.logs
    .filter(logMatches)
    .map((record) => `${new Date(record.ts).toISOString()} [${record.level}] [${record.task_id || '-'}] ${record.message}`);
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `unipus_logs_${Date.now()}.log`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadReport() {
  try {
    const response = await fetch('/api/report', { method: 'POST' });
    if (!response.ok) throw new Error('报告生成失败');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `unipus_report_${Date.now()}.zip`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('#report-modal').close();
    toast('报告已下载', 'success');
  } catch (error) {
    toast(error.message, 'error');
  }
}

/* ------------------------------------------------------------ 启动 */

async function boot() {
  const savedTheme = localStorage.getItem('theme');
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(savedTheme || (prefersDark ? 'dark' : 'light'));

  bindEvents();
  renderTasks();

  try {
    const [tasks, credentials, logs, network] = await Promise.all([
      api('/api/tasks'),
      api('/api/credentials'),
      api('/api/logs?limit=2000'),
      api('/api/network?limit=500'),
    ]);
    state.tasks = new Map((tasks || []).map((task) => [task.id, task]));
    state.credentials = credentials || [];
    state.logs = logs || [];
    state.network = network || [];
    // 首次从 REST 载入时默认选中第一条任务，左侧模式区才能立即展开。
    if (!state.stageTaskId || !state.tasks.has(state.stageTaskId)) {
      const first = (tasks || [])[0];
      state.stageTaskId = first ? first.id : null;
      state.stageView = first ? taskMode(first) : 'empty';
    }
  } catch (error) {
    toast(error.message, 'error');
  }

  renderTasks();
  renderCredentials();
  renderLogs();
  renderNetwork();
  connectWebSocket();
}

document.addEventListener('DOMContentLoaded', boot);
