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
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  list.replaceChildren(...tasks.map(renderTask));
  if (focused) {
    $$('.rail-task', list).find(row => row.dataset.id === focused)?.focus({ preventScroll: true });
  }
  $('#empty-state').hidden = !!allTasks.length;
  $('.rail-search').hidden = !allTasks.length;
  $('#task-search-empty').hidden = !allTasks.length || !!tasks.length;
  $('#task-summary').textContent = allTasks.length || '';
  $('#add-task').hidden = !allTasks.length;
  if (!stageTask()) {
    state.stageTaskId = allTasks[0]?.id || null;
    state.stageView = taskMode(stageTask()) || 'empty';
  }
  syncTaskSelection();
  renderStage();
}

function taskMode(task) {
  if (!task) return null;
  if (task.status === 'READY') return 'choose';
  return task.practice_mode === 'duration' ? 'duration' : 'practice';
}

function taskStatusLabel(task) {
  return (STATUS[task.status] || { label: task.status || '未知' }).label;
}

function removeLocalTask(id) {
  state.tasks.delete(id);
  state.pendingRemember.delete(id);
  state.pendingMode.delete(id);
  if (state.activeTaskId === id && $('#manage-dialog').open) $('#manage-dialog').close();
  renderTasks();
}

function syncTaskSelection() {
  for (const row of $$('.rail-task')) {
    const selected = state.stageTaskId === row.dataset.id;
    row.classList.toggle('is-active', selected);
    row.setAttribute('aria-pressed', String(selected));
  }
}

function renderTask(task) {
  const row = el('button', 'rail-task');
  row.type = 'button';
  row.dataset.status = task.status;
  row.dataset.id = task.id;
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

const MODES = [
  { mode: 'practice', title: '刷正确率', text: '完成必修练习，或从目录自选题目' },
  { mode: 'duration', title: '刷时长', text: '多项练习并行计时，累计学习时长' },
];

function renderModePicker(task, box) {
  box.replaceChildren();
  for (const { mode, title, text } of MODES) {
    const node = button(null, task ? 'mode-option' : 'quick-mode', () => {
      if (task) runTaskAction(task.id, mode);
      else openAddDialog(mode);
    });
    node.dataset.mode = mode;
    if (task) node.dataset.id = task.id;
    const icon = el('img');
    icon.src = '/static/' + mode + '.svg';
    icon.alt = '';
    const copy = el('span', 'mode-copy');
    copy.append(el('strong', null, title), el('span', null, text));
    node.append(icon, copy, el('span', 'mode-arrow'));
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
      removeLocalTask(task.id);
    } catch (error) {
      toast(error.message, 'error');
    }
    return;
  }
  await runTaskAction(task.id, action);
}
