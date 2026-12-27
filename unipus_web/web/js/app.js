'use strict';

/* ------------------------------------------------------------ 事件绑定 */

async function refreshTaskSnapshot(taskId) {
  const previous = state.tasks.get(taskId);
  if (!previous) return;
  try {
    const task = await api(`/api/tasks/${encodeURIComponent(taskId)}`);
    if (task?.id === taskId && previous === state.tasks.get(taskId)) {
      state.tasks.set(task.id, task);
      renderTasks();
      handleLogin(task);
    }
  } catch {
    // WebSocket 仍会推送后续状态；这里是提交后的即时反馈，失败不额外打断流程。
  }
}

function bindEvents() {
  for (const node of $$('#add-task, #add-task-empty, #rail-add-task')) {
    node.addEventListener('click', () => openAddDialog());
  }
  $('#add-task-dialog').addEventListener('close', () => {
    $('#add-password').value = '';
    setNavigation('tasks');
  });
  $$('[role="tablist"]').forEach(bindTabKeys);
  $('#add-form').addEventListener('submit', submitAddForm);
  $('#task-search').addEventListener('input', (event) => {
    state.taskQuery = event.target.value;
    renderTasks();
  });
  $$('[data-nav]').forEach((node) => {
    node.addEventListener('click', () => openNavigation(node.dataset.nav));
  });

  $('#practice-form').addEventListener('submit', submitPracticeForm);
  $('#duration-target-form').addEventListener('submit', submitDurationTargetForm);
  $('#catalog-form').addEventListener('submit', submitCatalogForm);
  $('#course-form').addEventListener('submit', submitCourseForm);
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

  const drawer = $('#debug-drawer');
  $('#debug-close').addEventListener('click', () => drawer.close());
  drawer.addEventListener('close', () => setNavigation('tasks'));
  drawer.addEventListener('click', event => {
    if (event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) drawer.close();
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
    setDiagnostics([], state.network);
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
    setDiagnostics(state.logs, []);
    renderNetwork();
  });

  $('#report-open').addEventListener('click', () => $('#report-modal').showModal());
  $('#report-download').addEventListener('click', downloadReport);

  $('#theme-toggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', theme);
    applyTheme(theme);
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

/* ------------------------------------------------------------ 启动 */

async function boot() {
  const savedTheme = localStorage.getItem('theme');
  const system = matchMedia('(prefers-color-scheme: dark)');
  applyTheme(savedTheme || (system.matches ? 'dark' : 'light'));
  system.addEventListener('change', () => {
    if (!localStorage.getItem('theme')) applyTheme(system.matches ? 'dark' : 'light');
  });
  setNavigation('tasks');
  renderModePicker(null, $('#quick-modes'));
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
    setDiagnostics(logs || [], network || []);
  } catch (error) {
    toast(error.message, 'error');
  }

  renderTasks();
  renderCredentials();
  if ($('#debug-drawer').open) {
    if ($('#panel-logs').hidden) renderNetwork();
    else renderLogs();
  }
  connectWebSocket();
}

document.addEventListener('DOMContentLoaded', boot);
