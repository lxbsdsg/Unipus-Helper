'use strict';

function setStage(taskId, view) {
  state.stageTaskId = taskId || null;
  if (taskId) state.activeTaskId = taskId;
  const task = taskId ? state.tasks.get(taskId) : null;
  state.stageView = view || (task ? taskMode(task) : 'empty');
  syncTaskSelection();
  renderStage();
}

// 进入某个设置步骤：挂载表单并让步骤栏保持同步（不重绘中间工作区）。
function enterStage(taskId, view, formId, host = null, options = {}) {
  state.stageTaskId = taskId;
  state.activeTaskId = taskId;
  state.stageView = view;
  const form = mountStageForm(formId, host, options);
  const task = taskId ? state.tasks.get(taskId) : null;
  if (task) renderStageHeader(task);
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
    recycleStageForms($('#stage-body'));
    $('#stage-body').replaceChildren();
    delete $('#stage-body').dataset.taskId;
    return;
  }
  content.hidden = false;
  empty.hidden = true;
  state.stageView = stageViewForTask(task);
  renderStageHeader(task);
  renderStageBody(task);
}

function renderStageHeader(task) {
  renderSteps(task);
  $('#stage-kicker').textContent = taskStatusLabel(task);
  $('#stage-title').textContent = task.name || task.username || task.id;
  $('#stage-subtitle').textContent = [task.user_name, task.school_name, task.id]
    .filter(Boolean)
    .join(' · ');
  renderStageActions(task);
  renderStageProgress(task);
}

function renderSteps(task) {
  const modeOptions = $('#mode-options');
  modeOptions.replaceChildren();
  modeOptions.hidden = !['practice', 'course', 'duration-target', 'catalog'].includes(state.stageView);
  if (modeOptions.hidden) return;
  const mode = state.stageView === 'practice'
    ? $('input[name="practice-mode"]:checked').value
    : state.stageView === 'course' && task.status === 'READY'
      ? 'duration'
      : task.practice_mode;
  const steps = mode === 'duration'
    ? ['选择课程与教程', '选择内容与时长', '累计学习时长']
    : mode === 'catalog'
      ? ['选择刷题范围', '选择课程与教程', '勾选练习题目', '后台完成题目']
      : ['选择刷题范围', '选择课程与教程', '后台完成必修'];
  // 注意：时长模式的步骤列表里没有“选择刷题范围”，下标整体比刷题模式小 1。
  const needOperationStep =
    mode === 'duration'
      ? task.user_operation === 'CHOOSE_DURATION' ? 1 : 0
      : task.user_operation === 'CHOOSE_PRACTICE' ? 2 : 1;
  const currentStep = task.status === 'NEED_OPERATION' ? needOperationStep : 0;
  for (const [index, label] of steps.entries()) {
    const node = el('div', 'rail-step', label);
    node.dataset.step = index + 1;
    node.classList.toggle('is-active', index === currentStep);
    node.classList.toggle('is-done', index < currentStep);
    if (index === currentStep) node.setAttribute('aria-current', 'step');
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
    add(task.status === 'ERROR' ? '重试' : '重新开始', 'restart', 'btn btn-primary btn-sm');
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
  box.hidden = ['READY', 'INITIALIZING', 'NEED_OPERATION'].includes(task.status);
  if (box.hidden) return;
  box.textContent = '';
  const percent = Math.max(0, Math.min(100, task.progress_percent || 0));
  const duration = task.practice_mode === 'duration';
  const label = duration ? '累计学习时长' : '已完成题目';
  const ring = el('div', 'progress-ring');
  ring.style.setProperty('--percent', percent + '%');
  if (task.status === 'COMPLETED') ring.style.setProperty('--tone', 'var(--running)');
  ring.setAttribute('role', 'progressbar');
  ring.setAttribute('aria-label', label);
  ring.setAttribute('aria-valuenow', String(percent));
  ring.append(el('strong', null, percent + '%'));
  const metric = el('div', 'stage-metric');
  metric.append(el('span', null, label), el('strong', null, taskProgress(task)));
  if (duration && task.duration_param) {
    metric.append(el('span', null, '每项 ' + task.duration_param + ' 秒'));
  }
  box.append(ring, metric);
}

function scrollToStage() {
  if (!matchMedia('(max-width: 820px)').matches) return;
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  requestAnimationFrame(() => $('.stage').scrollIntoView({ behavior, block: 'start' }));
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
    !nextView.startsWith('running-') &&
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
  if (isFormView) scrollToStage();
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
    guide.append(el('h3', null, '选择学习模式'));
    const modes = el('div', 'mode-cards');
    renderModePicker(task, modes);
    guide.append(modes);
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
  const running = task.status === 'RUNNING';
  const heading = running ? '任务运行中' : taskStatusLabel(task);
  const text = task.error || task.description || (running ? mode + '正在后台运行' : '');
  panel.append(el('h3', null, heading));
  if (text && text !== heading) panel.append(el('p', null, text));
  if (waitingDurationTargets) {
    panel.append(el('p', 'hint', '读取完成后会自动进入下一步，无需刷新页面。'));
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
    if (shouldScrollStage) scrollToStage();
  }
  return form;
}
