'use strict';

/* ------------------------------------------------------------ 任务设置 */

function openPracticeSetup(taskId, options = {}) {
  state.practiceTaskId = taskId;
  const task = state.tasks.get(taskId);
  const form = enterStage(taskId, 'practice', 'practice-form', options.host || null);
  if (form) {
    form.reset();
    $('#practice-score').value = task?.score_param || '1';
  }
  $('#practice-error').hidden = true;
  updatePracticeHint();
}

function updatePracticeHint() {
  if (stageTask()) renderSteps(stageTask());
  const catalog = $('input[name="practice-mode"]:checked').value === 'catalog';
  $('#practice-submit').textContent = catalog ? '加载课程与目录' : '开始必修任务';
  $('#practice-hint').textContent = catalog
    ? '先选择课程和教程，再勾选题目；确认题目后才开始刷题。'
    : '只有一门课程和教程时，将直接开始必修任务。';
}

async function submitPracticeForm(event) {
  event.preventDefault();
  const taskId = state.practiceTaskId;
  const chosen = $('input[name="practice-mode"]:checked').value;
  const score = String($('#practice-score').value || '').trim();
  const action = chosen === 'catalog'
    ? 'catalog' : 'start';
  const submit = $('#practice-submit');
  $('#practice-error').hidden = true;
  submit.disabled = true;
  try {
    const result = await api(`/api/tasks/${encodeURIComponent(taskId)}/${action}`, {
      method: 'POST',
      body: { score },
    });
    if (result?.ok === false) throw new Error('任务当前无法启动，请稍后重试');
    // 立即在本地记录模式，课程选择页的按钮文案与后续提示才不会退回“必修”。
    patchTaskMode(taskId, chosen === 'catalog' ? 'catalog' : 'practice');
    patchTaskScore(taskId, score);
    await refreshTaskSnapshot(taskId);
    toast(action === 'catalog' ? '正在加载目录，完成后请选择题目' : '任务已启动，请留意课程选择提示', 'success');
  } catch (error) {
    $('#practice-error').textContent = error.message;
    $('#practice-error').hidden = false;
  } finally {
    submit.disabled = false;
  }
}

async function startDuration(taskId) {
  // 先进入时长模式加载课程列表，随后按“选课程 → 选时长内容 → 设置时长”顺序进行
  state.durationTaskId = taskId;
  // 立即进入课程步骤并显示加载态，避免等待后端响应时界面像“没反应”。
  state.courseTaskId = taskId;
  state.courseSelection = { course: null, resource: null, courses: [], expandedCourseId: null, loaded: false };
  state.courseLoading = false;
  const loadingForm = enterStage(taskId, 'course', 'course-form', null);
  if (loadingForm) {
    $('#course-search').value = '';
    $('#course-error').hidden = true;
    const box = $('#course-options');
    box.textContent = '';
    box.append(el('div', 'course-loading', '正在启动任务并读取课程列表，请稍候…'));
    updateCourseSelection();
  }
  try {
    const result = await api(`/api/tasks/${encodeURIComponent(state.durationTaskId)}/duration`, {
      method: 'POST',
      body: {},
    });
    if (result?.ok === false) throw new Error('任务当前无法开始刷时长');
    patchTaskMode(taskId, 'duration');
    await refreshTaskSnapshot(taskId);
    toast('正在读取课程列表，完成后自动进入选择', 'success');
    pollDurationCourseList(taskId);
  } catch (error) {
    renderCourseLoadError(error, () => startDuration(taskId));
    toast(error.message, 'error');
  }
}

// POST /duration 立即返回，课程列表由任务线程异步加载。WebSocket 推送
// NEED_OPERATION 后 renderStage 会打开课程选择；这里轮询快照作为 WS
// 延迟/断线时的兜底，避免“启动成功但课程永远不出来”。
async function pollDurationCourseList(taskId) {
  const token = ++state.durationCoursePoll;
  for (let attempt = 0; attempt < UI_TIMING.durationCoursePollAttempts; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, UI_TIMING.durationCoursePollIntervalMs));
    if (token !== state.durationCoursePoll || state.durationTaskId !== taskId) return;
    const current = state.tasks.get(taskId);
    if (!current || current.status !== 'RUNNING') return;
    await refreshTaskSnapshot(taskId);
    const updated = state.tasks.get(taskId);
    if (updated && updated.status === 'NEED_OPERATION') return;
  }
  // 超时后不能让“正在读取课程列表”永远挂着：给出可重试的明确状态。
  if (
    token === state.durationCoursePoll &&
    state.durationTaskId === taskId &&
    state.stageTaskId === taskId
  ) {
    renderDurationCourseTimeout(taskId);
  }
}

function renderDurationCourseTimeout(taskId) {
  const form = enterStage(taskId, 'course', 'course-form', null);
  if (!form) return;
  $('#course-search').value = '';
  $('#course-error').hidden = true;
  const box = $('#course-options');
  box.textContent = '';
  const wrap = el('div', 'load-error');
  wrap.append(el('span', null, '课程列表读取超时，请检查网络后重试'));
  wrap.append(button('重试', 'btn btn-ghost btn-sm', () => retryDurationCourseList(taskId)));
  box.append(wrap);
  updateCourseSelection();
}

async function retryDurationCourseList(taskId) {
  const box = $('#course-options');
  if (box) {
    box.textContent = '';
    box.append(el('div', 'course-loading', '正在重新读取课程列表，请稍候…'));
  }
  await refreshTaskSnapshot(taskId);
  const task = state.tasks.get(taskId);
  if (task && task.status === 'NEED_OPERATION') return; // renderStage 已打开课程选择
  if (task && task.status === 'RUNNING') pollDurationCourseList(taskId);
}

// 后端启动接口只返回 ok，本地任务的 practice_mode 需要立即同步，
// 否则课程选择步骤会误判为“必修模式”。
function patchTaskMode(taskId, mode) {
  const task = state.tasks.get(taskId);
  if (task && task.practice_mode !== mode) {
    task.practice_mode = mode;
    state.tasks.set(taskId, task);
  }
}

function patchTaskScore(taskId, score) {
  const task = state.tasks.get(taskId);
  if (task && task.score_param !== score) {
    task.score_param = score;
    state.tasks.set(taskId, task);
  }
}

function openDurationTarget(taskId, options = {}) {
  const task = state.tasks.get(taskId);
  if (!task) return;
  if (!Array.isArray(task.duration_targets) || task.duration_targets.length === 0) {
    // 后端尚未回传可计时内容时给出可见提示，避免中间区域变成空白。
    const form = enterStage(taskId, 'duration-target', 'duration-target-form', options.host || null);
    if (!form) return;
    $('#duration-target-options').textContent = '';
    $('#duration-target-options').append(
      el('div', 'saved-empty', '暂未获取到可计时内容，请稍候或重新选择课程。')
    );
    $('#duration-target-count').textContent = '0 个';
    resetDurationTargetSelection();
    refreshDurationTargetForm();
    return;
  }
  state.durationTargetTaskId = taskId;
  resetDurationTargetSelection();
  // 后端已自动选中的内容（如单项教程）前端同步勾选，用户只需确认并设时长
  for (const selected of task.selected_duration_targets || []) {
    const match = task.duration_targets.find((t) => t.group_id === selected.group_id);
    if (match) {
      state.durationTargetSelection.add(match);
      state.durationTargetUnitSelection.add(durationTargetUnitKey(match));
    }
  }
  const form = enterStage(taskId, 'duration-target', 'duration-target-form', options.host || null);
  if (!form) return;
  $('#duration-target-count').textContent = `${task.duration_targets.length} 个`;
  $('#duration-target-error').hidden = true;
  $('#duration-per-practice').value = task?.duration_param || '30';
  renderDurationTargets(task.duration_targets);
  refreshDurationTargetForm();
}

function resetDurationTargetSelection() {
  state.durationTargetSelection = new Set();
  state.durationTargetUnitSelection = new Set();
  state.durationTargetExpanded = new Set();
}

function durationTargetUnitLabel(target) {
  if (target.unit_name) return target.unit_name;
  const parts = String(target.path || '').split(' / ').filter(Boolean);
  if (parts[0]) return parts[0];
  if (Number.isInteger(target.unit_index)) return `单元 ${target.unit_index + 1}`;
  return target.unit_id || '单元';
}

// 分组 key 的单一推导入口：unit_id 为 null/undefined/空串 时回退到显示名。
// renderDurationTargets / durationEffectiveTargets / openDurationTarget 都用它。
function durationTargetUnitKey(target) {
  return String(
    target.unit_id != null && target.unit_id !== '' ? target.unit_id : durationTargetUnitLabel(target),
  );
}

// 与 renderDurationTargets / durationEffectiveTargets / openDurationTarget 的
// 分组 key 推导保持一致：unit_id 为空串时也必须落到 label，不能混入 ""。
function durationUnitKey(group) {
  return String(group.unit_id != null && group.unit_id !== '' ? group.unit_id : group.label);
}

function setDurationUnitSelection(group, checked) {
  // 单元是独立“整包选择”：勾选代表整个单元，不逐个点亮子项。
  const key = durationUnitKey(group);
  if (checked) state.durationTargetUnitSelection.add(key);
  else state.durationTargetUnitSelection.delete(key);
}

// 勾选单元=默认刷整个单元；子项保持不勾。勾小节时单元自动进入半选。
function durationUnitCheckbox(group, targets) {
  const checkbox = el('input', 'option-check');
  checkbox.type = 'checkbox';
  const key = durationUnitKey(group);
  const selectedChildren = group.items.filter((t) => state.durationTargetSelection.has(t)).length;
  const wholeUnit = state.durationTargetUnitSelection.has(key);
  checkbox.checked = wholeUnit || (selectedChildren === group.items.length && group.items.length > 0);
  checkbox.indeterminate = !wholeUnit && selectedChildren > 0 && selectedChildren < group.items.length;
  checkbox.setAttribute('aria-label', `选择整个单元：${group.label}`);
  checkbox.addEventListener('click', (event) => event.stopPropagation());
  checkbox.addEventListener('change', () => {
    setDurationUnitSelection(group, checkbox.checked);
    // 不重建列表（重建会丢失展开状态和滚动位置），只原地更新摘要和计数
    const head = checkbox.closest('.duration-unit-head');
    if (head) {
      const meta = head.querySelector('.duration-unit-meta');
      if (meta) meta.textContent = checkbox.checked ? '整个单元' : `${group.items.length} 项`;
    }
    refreshDurationTargetForm();
  });
  return checkbox;
}

// 按单元分组，渲染“单元（点击展开）→ 练习（可勾选）”两级目录。
function renderDurationTargets(targets) {
  const box = $('#duration-target-options');
  box.textContent = '';
  const groups = new Map();
  for (const target of targets) {
    const key = durationTargetUnitKey(target);
    if (!groups.has(key)) groups.set(key, { unit_id: key, label: durationTargetUnitLabel(target), items: [] });
    groups.get(key).items.push(target);
  }
  state.durationTargetExpanded = state.durationTargetExpanded || new Set();

  for (const [key, group] of groups) {
    const expanded = state.durationTargetExpanded.has(key);
    const node = el('div', 'duration-unit');
    node.classList.toggle('is-expanded', expanded);

    // 用原生 <button> 处理展开/收起，复选框独立放旁边，彻底避免事件冒泡问题。
    const toggleExpand = () => {
      if (state.durationTargetExpanded.has(key)) state.durationTargetExpanded.delete(key);
      else state.durationTargetExpanded.add(key);
      renderDurationTargets(targets);
    };
    const head = el('button', 'duration-unit-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    head.addEventListener('click', toggleExpand);
    const chosenInUnit = group.items.filter((t) => state.durationTargetSelection.has(t)).length;
    const wholeUnit = state.durationTargetUnitSelection.has(durationUnitKey(group));
    head.append(
      el('span', 'duration-unit-caret', expanded ? '▾' : '▸'),
      el('span', 'duration-unit-badge', '单元'),
      el('span', 'duration-unit-title', group.label),
      el('span', 'duration-unit-meta',
        wholeUnit ? '整个单元'
          : chosenInUnit ? `已选 ${chosenInUnit} / ${group.items.length}` : `${group.items.length} 项`),
    );
    const checkbox = durationUnitCheckbox(group, targets);
    const headRow = el('div', 'duration-unit-head-row');
    headRow.append(head, checkbox);
    node.append(headRow);

    if (expanded) {
      const children = el('div', 'duration-unit-children');
      for (const target of group.items) {
        const selected = state.durationTargetSelection.has(target);
        const pathParts = String(target.path || '').split(' / ').filter(Boolean);
        const row = courseCheckbox(
          target.name || target.group_id,
          pathParts.slice(1).join(' / ') || target.group_id,
          selected,
          (checked) => {
            if (checked) state.durationTargetSelection.add(target);
            else state.durationTargetSelection.delete(target);
            // 用户细化到小节时取消整单元粗选，避免语义叠加。
            state.durationTargetUnitSelection.delete(durationUnitKey(group));
            // 只刷新勾选状态与摘要，避免重建列表丢失展开状态
            renderDurationTargets(targets);
            refreshDurationTargetForm();
          },
        );
        row.classList.add('duration-item');
        row.dataset.groupId = target.group_id;
        children.append(row);
      }
      node.append(children);
    }
    box.append(node);
  }
}

// 根据已勾选内容与时长输入刷新摘要、校验提示和提交按钮状态
function durationEffectiveTargets(targets) {
  const groups = new Map();
  for (const target of targets) {
    const key = durationTargetUnitKey(target);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(target);
  }
  const chosen = [];
  for (const [key, items] of groups) {
    if (state.durationTargetUnitSelection.has(key)) chosen.push(...items);
    else chosen.push(...items.filter((item) => state.durationTargetSelection.has(item)));
  }
  return chosen;
}

function refreshDurationTargetForm() {
  const chosen = durationEffectiveTargets(
    state.tasks.get(state.durationTargetTaskId)?.duration_targets || [],
  );
  const param = durationParamValue();
  $('#duration-target-summary').textContent = chosen.length
    ? `已选 ${chosen.length} 个练习；勾选单元标题可一次选择整个单元`
    : '勾选单元标题刷整个单元，或展开后勾选具体练习（可多选，同时并行计时）';
  $('#duration-target-submit').disabled = chosen.length === 0 || !param.valid;
  const errorBox = $('#duration-target-error');
  if (param.valid) {
    errorBox.hidden = true;
  } else if ($('#duration-per-practice').value.trim()) {
    // 输入为空时不打扰用户，仅在已有输入但格式错误时提示
    errorBox.textContent = param.error;
    errorBox.hidden = false;
  } else {
    errorBox.hidden = true;
  }
  return { chosen, param };
}

async function backToCourseSelection(taskId) {
  if (!taskId || state.durationGoingBack) return;
  const task = state.tasks.get(taskId);
  if (!task || task.status !== 'NEED_OPERATION' || task.user_operation !== 'CHOOSE_DURATION') return;
  const backButton = $('[data-action="back-course"]');
  if (backButton) backButton.disabled = true;
  state.durationGoingBack = true;
  const finish = () => {
    state.durationGoingBack = false;
    const button = $('[data-action="back-course"]');
    if (button) button.disabled = false;
  };
  let confirmed = false;
  try {
    confirmed = await confirmAction(
      '返回课程选择',
      '返回后需要重新选择课程与教程；当前已勾选的计时内容不会保留。',
      '返回',
    );
    if (!confirmed) return;
    const result = await api(`/api/tasks/${encodeURIComponent(taskId)}/restart`, { method: 'POST' });
    if (result?.ok === false) throw new Error('任务当前无法返回上一级');
    patchTaskMode(taskId, 'duration');
    resetDurationTargetSelection();
    state.durationTargetTaskId = null;
    await refreshTaskSnapshot(taskId);
    state.scrollStageOnNextForm = true;
    toast('已返回课程选择', 'success');
    startDuration(taskId);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    finish();
  }
}

async function submitDurationTargetForm(event) {
  event.preventDefault();
  const { chosen, param } = refreshDurationTargetForm();
  if (chosen.length === 0 || !param.valid) return;
  const errorBox = $('#duration-target-error');
  const submit = $('#duration-target-submit');
  submit.disabled = true;
  try {
    const taskId = state.durationTargetTaskId;
    await api(`/api/tasks/${encodeURIComponent(taskId)}/duration/choose`, {
      method: 'POST',
      body: {
        target_ids: chosen.map((target) => target.group_id),
        duration: param.text,
      },
    });
    await refreshTaskSnapshot(taskId);
    toast(`已选择 ${chosen.length} 个内容，每项 ${param.text} 秒，开始并行累计学习时长`, 'success');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    refreshDurationTargetForm();
  }
}

// 解析每个练习的时长输入："30"（固定秒）或 "10,30"（随机范围）
function durationParamValue() {
  const raw = String($('#duration-per-practice').value || '').trim();
  if (!raw) return { valid: false, error: '请输入每个练习的时长，例如 30 或 10,30' };
  if (raw.includes(',')) {
    const parts = raw.split(',').map((part) => part.trim());
    if (parts.length !== 2) return { valid: false, error: '范围格式为 最小值,最大值，例如 10,30' };
    const lo = Number(parts[0]);
    const hi = Number(parts[1]);
    if (!Number.isInteger(lo) || !Number.isInteger(hi)) {
      return { valid: false, error: '范围必须是整数秒，例如 10,30' };
    }
    if (lo < 1 || hi < 1) return { valid: false, error: '时长至少为 1 秒' };
    if (lo > hi) return { valid: false, error: '范围下限不能大于上限' };
    if (hi > 86400) return { valid: false, error: '时长不能超过 86400 秒' };
    return { valid: true, text: `${lo},${hi}` };
  }
  const value = Number(raw);
  if (!Number.isInteger(value)) return { valid: false, error: '时长必须是整数秒，例如 30 或 10,30' };
  if (value < 1) return { valid: false, error: '时长至少为 1 秒' };
  if (value > 86400) return { valid: false, error: '时长不能超过 86400 秒' };
  return { valid: true, text: String(value) };
}

/* ------------------------------------------------------------ 选择课程 */

async function openCourse(taskId, options = {}) {
  const requestId = ++state.courseRequestId;
  state.courseTaskId = taskId;
  state.courseSelection = { course: null, resource: null, courses: [], expandedCourseId: null, loaded: false };
  state.courseQuery = '';
  state.courseLoading = false;
  const form = enterStage(taskId, 'course', 'course-form', options.host || null, {
    scrollIntoView: options.scrollIntoView === true,
  });
  if (!form) return;
  $('#course-search').value = '';
  $('#course-error').hidden = true;

  state.courseLoading = true;
  let courses;
  try {
    courses = await api(`/api/tasks/${encodeURIComponent(taskId)}/courses`);
  } catch (error) {
    if (requestId === state.courseRequestId) {
      state.courseLoading = false;
      renderCourseLoadError(error, () => openCourse(taskId, { mounted: true, scrollIntoView: true }));
      toast(error.message, 'error');
    }
    return;
  }
  if (requestId !== state.courseRequestId || state.courseTaskId !== taskId) return;

  state.courseSelection.courses = Array.isArray(courses) ? courses : [];
  state.courseSelection.loaded = true;
  state.courseLoading = false;
  renderCourseOptions();
}

function renderCourseLoadError(error, onRetry) {
  const box = $('#course-options');
  if (!box) return;
  box.textContent = '';
  const wrap = el('div', 'load-error');
  wrap.append(el('span', null, `课程加载失败：${error.message}`));
  wrap.append(button('重试', 'btn btn-ghost btn-sm', onRetry));
  box.append(wrap);
  updateCourseSelection();
}

function renderCourseOptions() {
  const selection = state.courseSelection;
  const courseBox = $('#course-options');
  courseBox.textContent = '';
  const query = state.courseQuery.trim().toLowerCase();
  const courses = selection.courses.filter((course) =>
    !query || (course.name || '').toLowerCase().includes(query) ||
    (course.resources || []).some((resource) => (resource.name || '').toLowerCase().includes(query))
  );
  $('#course-option-count').textContent = `${courses.length} 门`;

  if (!selection.courses.length) {
    courseBox.append(el('div', 'saved-empty', '没有可选课程'));
    updateCourseSelection();
    return;
  }
  if (!courses.length) {
    courseBox.append(el('div', 'saved-empty', '没有匹配的课程'));
    updateCourseSelection();
    return;
  }

  for (const course of courses) {
    courseBox.append(courseTreeItem(course));
  }
  updateCourseSelection();
}

// 一级课程行：点击在下方原地展开该课程下的教程（二级目录），让一屏显示更多内容。
function courseTreeItem(course) {
  const selection = state.courseSelection;
  const expanded = selection.expandedCourseId === course.id;
  const group = el('div', 'course-node');
  group.classList.toggle('is-expanded', expanded);

  const resources = course.resources || [];
  const row = el('button', 'course-node-head');
  row.type = 'button';
  row.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  row.append(
    el('span', 'course-node-caret', expanded ? '▾' : '▸'),
    el('span', 'course-node-title', course.name || `课程 ${course.id}`),
    el('span', 'course-node-meta', `${resources.length} 个教程`),
  );
  row.addEventListener('click', (event) => {
    event.stopPropagation();
    selection.course = course;
    if (expanded) {
      // 收起只改变展示，不丢掉已选教程
      selection.expandedCourseId = null;
    } else {
      const resources = course.resources || [];
      const belongsToCourse = selection.resource
        && resources.some((item) => item.id === selection.resource.id);
      // 与旧版两栏选择保持一致：课程下只有一门教程时自动选中
      selection.resource = resources.length === 1
        ? resources[0]
        : (belongsToCourse ? selection.resource : null);
      selection.expandedCourseId = course.id;
    }
    renderCourseOptions();
  });
  group.append(row);

  if (expanded) {
    const sub = el('div', 'course-node-children');
    if (!resources.length) {
      sub.append(el('div', 'course-node-empty', '该课程没有教程'));
    } else {
      for (const resource of resources) {
        const selected = selection.resource?.id === resource.id;
        const item = el('button', 'course-leaf');
        item.type = 'button';
        item.classList.toggle('is-selected', selected);
        item.setAttribute('aria-pressed', selected ? 'true' : 'false');
        item.append(
          el('span', 'course-leaf-title', resource.name || `教程 ${resource.id}`),
          el('span', 'course-leaf-meta',
            `必修 ${resource.finish_point_num ?? 0} / ${resource.total_point_num ?? 0}`),
        );
        item.addEventListener('click', (event) => {
          event.stopPropagation();
          selection.course = course;
          selection.resource = resource;
          renderCourseOptions();
        });
        sub.append(item);
      }
    }
    group.append(sub);
  }
  return group;
}

// 多选版旁白项：用于并行计时内容勾选，onChange 收到布尔值
function courseCheckbox(title, description, checked, onChange) {
  const node = el('label', 'option');
  const box = el('input', 'option-check');
  box.type = 'checkbox';
  box.checked = checked;
  box.addEventListener('change', () => onChange(box.checked));
  const content = el('span', 'option-content');
  content.append(el('strong', null, title), el('small', null, description));
  node.append(box, content, el('span', 'option-selected', '已选'));
  return node;
}

function updateCourseSelection() {
  const { course, resource } = state.courseSelection;
  // 优先用任务上的模式；启动流程尚未落库时回退到当前阶段，避免误显示“必修”。
  const task = state.tasks.get(state.courseTaskId);
  const mode = task?.practice_mode || state.stageView;
  $('#course-selection-summary').textContent = resource
    ? `已选：${course.name || '课程'} / ${resource.name || '教程'}`
    : course ? `已选课程：${course.name || '课程'}，请继续选择教程` : '请选择一门课程，再选择教程';
  $('#course-submit').disabled = !course || !resource;
  $('#course-submit').textContent = mode === 'duration' ? '确认教程，继续选内容'
    : mode === 'catalog' ? '确认教程，继续选题' : '确认并开始必修';
  $('#course-next-hint').textContent = mode === 'duration'
    ? '确认教程后，继续选择要累计时长的学习内容。'
    : mode === 'catalog' ? '选择教程后，继续从目录勾选题目。' : '确认后将开始学习该教程中未完成的必修内容。';
  $('#course-error').hidden = true;
}

async function submitCourseForm(event) {
  event.preventDefault();
  if (state.courseSubmitting) return;
  const taskId = state.courseTaskId;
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
    await api(`/api/tasks/${encodeURIComponent(taskId)}/choose`, {
      method: 'POST',
      body: {
        course_id: selection.course.id,
        resource_id: selection.resource.id,
      },
    });
    await refreshTaskSnapshot(taskId);
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    state.courseSubmitting = false;
    updateCourseSelection();
  }
}
