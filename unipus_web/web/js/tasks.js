'use strict';

/* ------------------------------------------------------------ 任务渲染 */

function renderTasks() {
  const allTasks = [...state.tasks.values()].sort((a, b) => a.id.localeCompare(b.id));
  const query = state.taskQuery.trim().toLowerCase();
  const tasks = query
    ? allTasks.filter((task) =>
        [task.name, task.username, task.user_name, task.school_name, task.description, task.id]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      )
    : allTasks;
  const list = $('#task-list');
  list.textContent = '';

  for (const task of tasks) {
    list.append(renderTask(task));
  }

  const hasTasks = allTasks.length > 0;
  $('#empty-state').hidden = hasTasks;
  $('#task-search-empty').hidden = !hasTasks || tasks.length > 0;

  const running = allTasks.filter((task) => task.status === 'RUNNING').length;
  const attention = allTasks.filter((task) =>
    ['NEED_OPERATION', 'ERROR'].includes(task.status)
  ).length;
  const completed = allTasks.filter((task) => task.status === 'COMPLETED').length;
  const taskValue = (id, value) => {
    const node = $(id);
    if (node) node.textContent = String(value);
  };
  taskValue('#context-task-count', allTasks.length);
  $('#task-summary').textContent = hasTasks
    ? `${allTasks.length} 个任务 · ${running} 个运行中`
    : '0 个任务';
  renderStage();
  renderContext(allTasks);
}

function taskMode(task) {
  if (!task) return null;
  if (task.status === 'READY') return 'choose';
  return task.practice_mode === 'duration' ? 'duration' : 'practice';
}

function taskStatusLabel(task) {
  return (STATUS[task.status] || { label: task.status || '未知' }).label;
}

function taskProgressText(task) {
  if (!task) return '0 / 0';
  return task.practice_mode === 'duration'
    ? `${progressValue(task, task.completed)} / ${progressValue(task, task.total)}`
    : `${task.completed || 0} / ${task.total || 0}`;
}

function setStage(taskId, view) {
  state.stageTaskId = taskId || null;
  if (taskId) state.activeTaskId = taskId;
  const task = taskId ? state.tasks.get(taskId) : null;
  state.stageView = view || (task ? taskMode(task) : 'empty');
  renderStage();
}

// 进入某个设置步骤：挂载表单并让左侧模式/步骤栏保持同步（不重绘中间工作区）。
function enterStage(taskId, view, formId, host = null, options = {}) {
  state.stageTaskId = taskId;
  state.activeTaskId = taskId;
  state.stageView = view;
  const form = mountStageForm(formId, host, options);
  const task = taskId ? state.tasks.get(taskId) : null;
  if (task) {
    $('#stage-kicker').textContent = '当前进度';
    $('#stage-title').textContent = task.name || task.username || task.id;
    $('#stage-subtitle').textContent = [task.user_name, task.school_name, task.id]
      .filter(Boolean)
      .join(' · ');
    renderStageActions(task);
    renderStageProgress(task);
    renderRailModes(task);
  }
  return form;
}

function stageViewForTask(task) {
  if (!task) return 'empty';
  if (task.status === 'READY') {
    return state.stageView === 'practice' || state.stageView === 'duration'
      ? state.stageView
      : 'modes';
  }
  if (task.status === 'NEED_OPERATION') {
    if (task.user_operation === 'CHOOSE_PRACTICE') return 'catalog';
    if (task.user_operation === 'CHOOSE_DURATION') return 'duration-target';
    return 'course';
  }
  return task.practice_mode === 'duration' ? 'running-duration' : 'running-practice';
}

function stageTask() {
  return state.stageTaskId ? state.tasks.get(state.stageTaskId) || null : null;
}

function renderStage() {
  const task = stageTask();
  const content = $('#stage-content');
  const empty = $('#workbench-empty');
  if (!task) {
    content.hidden = true;
    empty.hidden = false;
    const modeOptions = $('#mode-options');
    if (modeOptions) modeOptions.textContent = '';
    return;
  }
  content.hidden = false;
  empty.hidden = true;
  // 先按任务状态归一化步骤，再渲染左侧栏，避免读到上一次流程的 stageView。
  state.stageView = stageViewForTask(task);
  renderRailModes(task);
  $('#stage-kicker').textContent = task.status === 'READY' ? '选择模式' : '当前进度';
  $('#stage-title').textContent = task.name || task.username || task.id;
  $('#stage-subtitle').textContent = [task.user_name, task.school_name, task.id]
    .filter(Boolean)
    .join(' · ');
  renderStageActions(task);
  renderStageProgress(task);
  renderStageBody(task);
}

// 左侧栏：待开始任务给出模式入口，进行中的任务展示当前处于哪一步。
function renderRailModes(task) {
  const modeOptions = $('#mode-options');
  if (!modeOptions) return;
  modeOptions.textContent = '';
  // 用户已显式选择模式后，左侧改为展示该模式的流程步骤，不再重复弹出模式按钮。
  const chosenMode = state.stageView === 'practice' || state.stageView === 'duration'
    || state.stageView === 'catalog' || state.stageView === 'course'
    || state.stageView === 'duration-target';
  if (task.status === 'READY' && !chosenMode) {
    renderModePicker(task, modeOptions);
    return;
  }
  // 任务已记录 practice_mode 时以它为准；仅用户刚点选、尚未落库时才用 stageView。
  const mode = task.practice_mode === 'duration' || state.stageView === 'duration'
    ? 'duration'
    : task.practice_mode === 'catalog' || state.stageView === 'catalog'
      ? 'catalog'
      : 'practice';
  const steps = mode === 'duration'
    ? ['选择课程与教程', '选择计时内容', '设置每项时长', '后台累计时长']
    : mode === 'catalog'
      ? ['选择刷题范围', '选择课程与教程', '勾选练习题目', '后台完成题目']
      : ['选择刷题范围', '选择课程与教程', '后台完成必修'];
  // 注意：时长模式的步骤列表里没有“选择刷题范围”，下标整体比刷题模式小 1。
  const needOperationStep =
    mode === 'duration'
      ? task.user_operation === 'CHOOSE_DURATION' ? 1 : 0
      : task.user_operation === 'CHOOSE_PRACTICE' ? 2 : 1;
  const currentStep =
    task.status === 'READY'
      ? 0
      : task.status === 'NEED_OPERATION'
      ? needOperationStep
      : task.status === 'RUNNING'
        ? mode === 'duration'
          // 读取目录时仍停在“选择计时内容”，避免进度条跳到已完成的最后一步。
          ? ((task.selected_duration_targets || []).length ? steps.length - 1 : 1)
          : steps.length - 1
        : steps.length - 1;
  for (const [index, label] of steps.entries()) {
    const node = el('div', 'rail-step', label);
    node.classList.toggle('is-active', index === currentStep);
    node.classList.toggle('is-done', index < currentStep);
    modeOptions.append(node);
  }
}

function renderStageActions(task) {
  const box = $('#stage-actions');
  box.textContent = '';
  if (task.status === 'NEED_OPERATION' && task.user_operation === 'CHOOSE_DURATION') {
    const back = button('返回课程', 'btn btn-ghost btn-sm', () => backToCourseSelection(task.id));
    back.dataset.action = 'back-course';
    back.dataset.id = task.id;
    box.append(back);
  }
  const add = (label, action, className = 'btn btn-ghost btn-sm') => {
    const node = button(label, className, () => runTaskAction(task.id, action));
    node.dataset.action = action;
    node.dataset.id = task.id;
    box.append(node);
  };
  if (task.status === 'RUNNING' || task.status === 'WAITING') {
    add('暂停', 'pause');
    add('停止', 'stop');
  } else if (task.status === 'PAUSED') {
    add('恢复', 'resume', 'btn btn-primary btn-sm');
    add('停止', 'stop');
  } else if (task.status === 'ERROR' || task.status === 'COMPLETED') {
    add('重试', 'restart', 'btn btn-primary btn-sm');
  } else if (task.status === 'NEED_OPERATION') {
    add('暂停', 'pause');
  }
  if (task.status === 'READY' && state.stageView === 'practice') {
    const back = button('重选模式', 'btn btn-ghost btn-sm', () => setStage(task.id, 'modes'));
    back.dataset.action = 'remode';
    back.dataset.id = task.id;
    box.append(back);
  }
  add('管理', 'manage', 'btn-link');
}

function renderStageProgress(task) {
  const box = $('#stage-progress');
  box.textContent = '';
  const percent = Math.max(0, Math.min(100, task.progress_percent || 0));
  const tone = ['RUNNING', 'WAITING', 'NEED_OPERATION'].includes(task.status)
    ? 'running'
    : task.status === 'ERROR'
      ? 'error'
      : task.status === 'COMPLETED'
        ? 'done'
        : 'idle';

  const summary = el('div', 'stage-progress-summary');
  const metric = el('div', 'stage-metric');
  metric.append(el('span', 'stage-metric-label', task.practice_mode === 'duration' ? '学习时长' : '题目进度'));
  metric.append(el('strong', null, taskProgressText(task)));
  metric.append(el('span', 'stage-metric-note',
    task.practice_mode === 'duration'
      ? `每项 ${task.duration_param || '—'} 秒`
      : (task.description || '等待任务更新')));
  summary.append(metric);

  const status = el('div', 'stage-status');
  status.dataset.tone = tone;
  status.append(el('span', 'stage-status-dot'), el('strong', null, taskStatusLabel(task)));
  status.append(el('span', null, task.description || ''));
  summary.append(status);
  box.append(summary);

  const ruler = el('div', 'ruler stage-ruler');
  ruler.setAttribute('role', 'progressbar');
  ruler.setAttribute('aria-valuemin', '0');
  ruler.setAttribute('aria-valuemax', '100');
  ruler.setAttribute('aria-valuenow', String(percent));
  const fill = el('span', 'ruler-fill');
  fill.style.width = `${percent}%`;
  ruler.append(fill);
  const numbers = el('div', 'progress-numbers stage-progress-numbers');
  numbers.append(el('strong', null, `${percent}%`));
  numbers.append(el('span', null, task.practice_mode === 'duration' ? '已累计时长' : '完成题数'));
  numbers.append(el('span', 'pct', task.practice_mode === 'duration'
    ? `目标 ${progressValue(task, task.total)}`
    : `共 ${task.total || 0} 题`));
  box.append(ruler, numbers);
}

function renderStageBody(task) {
  const body = $('#stage-body');
  const nextView = stageViewForTask(task);
  // 同一任务的同一设置步骤只重绘进度，不重建表单，避免实时更新清空用户正在做的选择。
  const courseListPending = nextView === 'course'
    && state.courseTaskId === task.id
    && !state.courseSelection.loaded
    && !state.courseLoading;
  if (
    state.stageView === nextView &&
    body.dataset.view === nextView &&
    body.dataset.taskId === task.id &&
    body.firstElementChild &&
    !courseListPending
  ) {
    return;
  }
  state.stageView = nextView;
  body.dataset.view = nextView;
  body.dataset.taskId = task.id;
  recycleStageForms(body);
  body.textContent = '';
  // 手机端：切换到表单步骤时自动滚到工作台（空状态/运行态不滚动）
  const isFormView = ['practice', 'course', 'duration-target', 'catalog'].includes(nextView);
  if (isFormView && window.matchMedia('(max-width: 820px)').matches) {
    requestAnimationFrame(() => $('.stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  // 表单模板常驻在 #stage-templates，这里只做挂载；加载态交给具体步骤渲染。
  const openForm = (id, loader) => {
    mountStageForm(id, body);
    if (loader) loader();
  };
  if (task.status === 'NEED_OPERATION') {
    if (nextView === 'catalog') {
      openForm('catalog-form');
      openCatalog(task.id);
      return;
    }
    if (nextView === 'duration-target') {
      openDurationTarget(task.id);
      return;
    }
    openCourse(task.id);
    return;
  }
  if (task.status === 'READY') {
    if (nextView === 'practice') {
      openForm('practice-form');
      updatePracticeHint();
      return;
    }
    if (nextView === 'duration') {
      const pending = el('section', 'stage-running');
      pending.append(el('h3', null, '正在准备时长任务'));
      pending.append(el('p', null, '正在加载课程与教程，请稍候。'));
      body.append(pending);
      return;
    }
    const guide = el('section', 'stage-guide');
    guide.append(el('h3', null, '在左侧选择任务模式'));
    guide.append(el('p', null, '刷正确率会完成必修或自选题目；刷时长会累计课程学习时长。'));
    body.append(guide);
    return;
  }
  const mode = task.practice_mode === 'duration' ? '刷时长' : '刷题';
  // 刷时长在选完课程后会短暂进入运行态去读取目录，随后才出现计时内容选择。
  const waitingDurationTargets = task.practice_mode === 'duration'
    && task.status === 'RUNNING'
    && !(task.selected_duration_targets || []).length
    && !(task.selected_duration_target || null);
  const panel = el('section', 'stage-running');
  const heading = task.status === 'ERROR'
    ? '任务中断'
    : waitingDurationTargets
      ? (task.description || '正在读取计时目录')
      : '任务运行中';
  panel.append(el('h3', null, heading));
  if (task.status === 'ERROR') {
    panel.append(el('p', null, task.error || task.description || '任务发生错误'));
  } else if (waitingDurationTargets) {
    const description = task.description || '正在读取课程的可计时内容。';
    if (description !== heading) panel.append(el('p', null, description));
    panel.append(el('p', 'hint', '读取完成后会自动进入下一步，无需刷新页面。'));
  } else {
    panel.append(el('p', null, `${mode}正在后台运行，进度和日志会实时更新。`));
  }
  if (task.practice_mode === 'catalog' && task.status === 'RUNNING') {
    const selected = el('p', 'hint', task.description || '正在处理已选题目');
    panel.append(selected);
  }
  body.append(panel);
}

function recycleStageForms(scope = document) {
  const templates = $('#stage-templates');
  if (!templates) return;
  for (const form of $$('.stage-form', scope)) {
    if (!templates.contains(form)) templates.append(form);
  }
}

function mountStageForm(id, host = null, options = {}) {
  const form = document.getElementById(id);
  if (!form) return null;
  const target = host || $('#stage-body');
  // 表单是常驻模板：切换视图前先放回模板区，绝不能随中间工作区一起被删除。
  recycleStageForms();
  target.textContent = '';
  form.hidden = false;
  target.append(form);
  if (target === $('#stage-body')) {
    target.dataset.view = state.stageView;
    target.dataset.taskId = state.stageTaskId || '';
    const shouldScrollStage = options.scrollIntoView === true || state.scrollStageOnNextForm;
    state.scrollStageOnNextForm = false;
    if (shouldScrollStage && window.matchMedia('(max-width: 820px)').matches) {
      $('.stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  return form;
}

function renderContext(tasks) {
  let task = tasks.find((item) => item.status === 'RUNNING');
  if (!task) task = tasks.find((item) => item.status === 'NEED_OPERATION');
  if (!task) task = tasks.find((item) => item.status === 'ERROR');
  if (!task) task = tasks.find((item) => item.status === 'PAUSED');
  if (!task) task = tasks[0];

  const label = task ? task.name || task.username || task.id : '等待任务';
  const note = task
    ? task.description || [task.user_name, task.school_name].filter(Boolean).join(' · ') || task.id
    : '添加任务后，这里会显示当前学习进度。';
  const status = task ? task.status : 'READY';
  const tones = {
    RUNNING: 'running',
    NEED_OPERATION: 'attention',
    ERROR: 'error',
    COMPLETED: 'done',
  };
  const percent = task ? Math.max(0, Math.min(100, task.progress_percent || 0)) : 0;
  $('#context-state-label').textContent = label;
  $('#context-state-note').textContent = note;
  $('#context-state-dot').dataset.tone = tones[status] || 'idle';
  $('#context-progress').textContent = `${percent}%`;
  $('#context-count').textContent = task ? taskProgress(task) : '0 / 0';
  $('#context-progress-fill').style.width = `${percent}%`;
  $('.context-meter').setAttribute('aria-valuenow', String(percent));
  $('#context-account').textContent = task ? task.username : '未添加';
  $('#context-log-count').textContent = `${state.logs.length} 条`;
  renderSidebarCounts();
}

function renderSidebarCounts() {
  const errors = state.logs.filter((record) =>
    ['ERROR', 'CRITICAL'].includes(record.level)
  ).length;
  $('#log-nav-count').textContent = String(errors);
  $('#net-nav-count').textContent = String(state.network.length);
  $('#credential-nav-count').textContent = String(state.credentials.length);
}

function renderTask(task) {
  const row = el('button', 'rail-task');
  row.type = 'button';
  row.dataset.status = task.status;
  row.dataset.id = task.id;
  row.classList.toggle('is-active', state.stageTaskId === task.id);
  row.setAttribute('aria-pressed', state.stageTaskId === task.id ? 'true' : 'false');
  row.addEventListener('click', () => setStage(task.id));

  const main = el('div', 'rail-task-main');
  const titleRow = el('div', 'task-title-row');
  titleRow.append(el('span', 'task-name', task.name || task.username || task.id));

  const badge = el('span', 'status', (STATUS[task.status] || { label: task.status }).label);
  badge.dataset.tone = task.status;
  titleRow.append(badge);
  main.append(titleRow);

  const meta = [task.user_name, task.school_name].filter(Boolean).join(' · ');
  if (meta) main.append(el('p', 'task-meta', meta));

  const percent = Math.max(0, Math.min(100, task.progress_percent || 0));
  const ruler = el('div', 'ruler');
  ruler.setAttribute('role', 'progressbar');
  ruler.setAttribute('aria-valuemin', '0');
  ruler.setAttribute('aria-valuemax', '100');
  ruler.setAttribute('aria-valuenow', String(percent));
  ruler.setAttribute('aria-label', `${task.name || task.id} 进度`);
  const fill = el('span', 'ruler-fill');
  fill.style.width = `${percent}%`;
  ruler.append(fill);

  const numbers = el('div', 'progress-numbers');
  numbers.append(el('strong', null, task.practice_mode === 'duration'
    ? progressValue(task, task.completed)
    : `${task.completed || 0} / ${task.total || 0}`));
  numbers.append(el('span', 'pct', `${percent}%`));
  row.append(main, ruler, numbers);
  return row;
}

function renderModePicker(task, host = null) {
  const box = host || $('#mode-options');
  box.textContent = '';
  const choices = [
    {
      mode: 'practice',
      title: '刷正确率',
      description: '完成必修题，或从完整目录选择未完成题目。',
      action: 'practice',
    },
    {
      mode: 'duration',
      title: '刷时长',
      description: '选择课程和计时内容，累计学习时长。',
      action: 'duration',
    },
  ];
  for (const choice of choices) {
    const node = button(null, 'mode-option', () => runTaskAction(task.id, choice.action));
    node.dataset.mode = choice.mode;
    node.dataset.id = task.id;
    node.append(el('strong', null, choice.title), el('span', null, choice.description));
    box.append(node);
  }
}

function taskChoices(task, onAction) {
  if (!['READY', 'NEED_OPERATION'].includes(task.status)) return null;
  const section = el('section', 'task-choices');
  section.setAttribute('aria-label', task.status === 'READY' ? '选择任务类型' : '继续设置任务');
  section.append(el('h4', 'choice-heading', task.status === 'READY' ? '选择任务类型' : '下一步'));
  const choices = el('div', 'choice-grid');
  const add = (title, description, next, action) => {
    const card = button(null, 'choice-card', () => onAction(action));
    card.dataset.action = action;
    card.dataset.id = task.id;
    card.append(el('strong', 'choice-title', title), el('span', 'choice-description', description),
      el('span', 'choice-next', `${next} →`));
    choices.append(card);
  };
  if (task.status === 'READY') {
    add('刷正确率', '完成老师布置的必修内容，或从完整目录中自选未完成题目。',
      '展开刷题设置', 'practice');
    add('刷时长', '先选课程，再选计时内容与每个练习时长（固定秒数或随机范围）。',
      '展开时长设置', 'duration');
  } else if (task.user_operation === 'CHOOSE_PRACTICE') {
    add('选择要刷的题目', '按单元或小节勾选题目，查看已选数量后确认开始。', '打开题目选择', 'catalog');
  } else if (task.user_operation === 'CHOOSE_DURATION') {
    add('选择计时内容与时长', `${task.duration_targets?.length || 0} 个学习内容可累计时长。`, '打开内容选择', 'duration-target');
  } else {
    add('选择课程与教程', task.practice_mode === 'duration'
      ? '选择课程和教程后，继续选择计时内容。'
      : task.practice_mode === 'catalog'
        ? '先选课程和教程，再进入目录选择题目。'
        : '先选课程和教程，确认后开始完成未完成的必修内容。', '打开课程选择', 'choose');
  }
  section.append(choices);
  return section;
}

async function runTaskAction(taskId, action) {
  if (action === 'manage') {
    openManage(taskId);
    return;
  }
  if (action === 'choose') {
    state.scrollStageOnNextForm = true;
    openCourse(taskId, { mounted: true, scrollIntoView: true });
    return;
  }
  if (action === 'practice') {
    state.scrollStageOnNextForm = true;
    openPracticeSetup(taskId, { mounted: true });
    return;
  }
  if (action === 'duration') {
    state.scrollStageOnNextForm = true;
    setStage(taskId, 'duration');
    startDuration(taskId);
    return;
  }
  if (action === 'duration-target') {
    state.scrollStageOnNextForm = true;
    openDurationTarget(taskId, { mounted: true });
    return;
  }
  if (action === 'catalog') {
    state.scrollStageOnNextForm = true;
    const task = state.tasks.get(taskId);
    if (task && task.status === 'NEED_OPERATION') {
      openCatalog(taskId, { mounted: true });
    } else {
      startCatalog(taskId);
    }
    return;
  }
  if (action === 'stop') {
    const confirmed = await confirmAction('停止任务', '停止后任务会回到待开始状态，可以再次启动。', '停止');
    if (!confirmed) return;
  }
  try {
    const result = await api(`/api/tasks/${encodeURIComponent(taskId)}/${action}`, {
      method: 'POST',
    });
    if (result && result.ok === false) {
      toast('任务当前无法执行该操作，请稍后再试', 'warning');
    }
    await refreshTaskSnapshot(taskId);
  } catch (error) {
    toast(error.message, 'error');
  }
}

/* ------------------------------------------------------------ 管理弹窗 */

function openManage(taskId) {
  const task = state.tasks.get(taskId);
  if (!task) return;
  state.activeTaskId = taskId;
  renderManage(task);
  $('#manage-dialog').showModal();
}

function renderManage(task) {
  const body = $('#manage-body');
  body.textContent = '';
  const rows = [
    ['任务 ID', task.id],
    ['名称', task.name || '—'],
    ['账号', task.username],
    ['用户', [task.user_name, task.school_name].filter(Boolean).join(' · ') || '—'],
    ['状态', (STATUS[task.status] || { label: task.status }).label],
    ['任务类型', task.practice_mode === 'duration' ? '刷时长' : '刷题'],
    ['正确率比例', task.practice_mode !== 'duration'
      ? (task.score_param
          ? (task.score_param.includes(',')
              ? `随机 ${task.score_param}`
              : `${task.score_param}`)
          : '—')
      : '—'],
    ['每项时长', task.practice_mode === 'duration'
      ? (task.duration_param
          ? (task.duration_param.includes(',')
              ? `随机 ${task.duration_param} 秒`
              : `${task.duration_param} 秒`)
          : '—')
      : '—'],
    ['进度', `${taskProgress(task)}（${task.progress_percent || 0}%）`],
    ['描述', task.description || '—'],
  ];
  for (const [label, value] of rows) {
    const row = el('dl', 'manage-row');
    row.append(el('dt', null, label), el('dd', null, value));
    body.append(row);
  }
  const choices = taskChoices(task, (action) => manageAction(task, action));
  if (choices) body.append(choices);

  const actions = $('#manage-actions');
  actions.textContent = '';
  const add = (label, action, className) =>
    actions.append(button(label, className, () => manageAction(task, action)));

  switch (task.status) {
    case 'READY':
      break;
    case 'RUNNING':
    case 'WAITING':
      add('暂停', 'pause', 'btn btn-ghost btn-sm');
      add('停止', 'stop', 'btn btn-ghost btn-sm');
      break;
    case 'PAUSED':
      add('恢复', 'resume', 'btn btn-primary btn-sm');
      add('停止', 'stop', 'btn btn-ghost btn-sm');
      break;
    case 'NEED_OPERATION': {
      break;
    }
    case 'ERROR':
    case 'COMPLETED':
      add('重新开始', 'restart', 'btn btn-primary btn-sm');
      break;
    default:
      break;
  }
  add('移除', 'remove', 'btn btn-danger btn-sm');
}

async function manageAction(task, action) {
  $('#manage-dialog').close();
  if (action === 'remove') {
    const confirmed = await confirmAction('移除任务', `将停止并移除 ${task.username} 的任务。`, '移除');
    if (!confirmed) return;
    try {
      await api(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' });
    } catch (error) {
      toast(error.message, 'error');
    }
    return;
  }
  await runTaskAction(task.id, action);
}
