'use strict';

/* ------------------------------------------------------------ 添加任务 */

function openAddDialog(mode = null, source = 'new') {
  const choice = MODES.find(item => item.mode === mode);
  state.addIntent = choice?.mode;
  $('#add-title').textContent = choice ? '添加任务 · ' + choice.title : '添加任务';
  setAddMode(source);
  $('#add-task-dialog').showModal();
}

function setAddMode(mode) {
  state.addMode = mode;
  $$('.seg').forEach((node) => {
    const active = node.dataset.addMode === mode;
    node.classList.toggle('is-active', active);
    node.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $('#add-new').hidden = mode !== 'new';
  $('#add-saved').hidden = mode !== 'saved';
  $('#add-error').hidden = true;
  if (mode === 'saved') refreshCredentials();
}

async function refreshCredentials() {
  try {
    state.credentials = await api('/api/credentials');
  } catch (error) {
    toast(error.message, 'error');
    state.credentials = [];
  }
  renderCredentials();
}

function renderCredentials() {
  const box = $('#saved-list');
  box.textContent = '';
  state.selectedCredential = null;
  setNavCount('credential', state.credentials.length);

  if (!state.credentials.length) {
    box.append(el('div', 'saved-empty', '本机还没有保存的账号'));
    return;
  }

  for (const credential of state.credentials) {
    const row = el('div', 'saved-row');
    const item = button(null, 'saved-item');
    item.setAttribute('aria-pressed', 'false');

    const mark = el('span', 'radio-mark');
    mark.setAttribute('aria-hidden', 'true');
    const label = el('span', 'saved-label', credential.label ? `${credential.label} · ${credential.username}` : credential.username);
    const ident = el('span', 'saved-id', credential.id.slice(0, 6));

    const remove = button('×', 'icon-btn saved-remove', async (event) => {
      event.stopPropagation();
      const confirmed = await confirmAction('删除已保存账号', `将删除 ${credential.username} 的本地凭据。`, '删除');
      if (!confirmed) return;
      try {
        await api(`/api/credentials/${encodeURIComponent(credential.id)}`, { method: 'DELETE' });
        state.credentials = state.credentials.filter((item) => item.id !== credential.id);
        renderCredentials();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    remove.setAttribute('aria-label', `删除 ${credential.username}`);

    const select = () => {
      state.selectedCredential = credential.id;
      $$('.saved-item', box).forEach((node) => {
        const selected = node === item;
        node.classList.toggle('is-selected', selected);
        node.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
    };

    item.addEventListener('click', select);
    item.append(mark, label, ident);
    row.append(item, remove);
    box.append(row);
  }
}

async function submitAddForm(event) {
  event.preventDefault();
  const errorBox = $('#add-error');
  const submit = $('#add-submit');
  errorBox.hidden = true;
  if (submit.disabled) return;
  submit.disabled = true;
  const mode = state.addIntent;
  const saved = state.addMode === 'saved';
  const remember = !saved && $('#add-remember').checked;
  const body = saved ? { credential_id: state.selectedCredential } : {
    username: $('#add-username').value.trim(),
    password: $('#add-password').value,
  };
  try {
    if (saved && !body.credential_id) throw new Error('请选择一个已保存的账号');
    if (!saved && (!body.username || !body.password)) throw new Error('请填写账号和密码');
    const snapshot = await api('/api/tasks', { method: 'POST', body });
    const id = snapshot.id;
    if (remember) state.pendingRemember.set(id, body);
    if (mode) state.pendingMode.set(id, mode);
    // WebSocket 可能早于 POST 响应送达，避免用旧快照覆盖登录结果。
    if (!state.tasks.has(id)) state.tasks.set(id, snapshot);
    state.stageTaskId = id;
    state.stageView = 'choose';
    state.taskQuery = $('#task-search').value = '';
    $('#add-task-dialog').close();
    $('#add-form').reset();
    renderTasks();
    handleLogin(state.tasks.get(id));
    if (state.tasks.get(id)?.status === 'INITIALIZING') await refreshTaskSnapshot(id);
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    submit.disabled = false;
  }
}

async function handleLogin(task) {
  if (task.status === 'INITIALIZING') return;
  const mode = state.pendingMode.get(task.id);
  state.pendingMode.delete(task.id);
  if (task.status !== 'READY') {
    state.pendingRemember.delete(task.id);
    return;
  }
  // 保存登录态需要 READY，先完成保存再发起时长模式请求。
  await maybeRemember(task);
  if (mode && task.id === state.stageTaskId && stageTask()?.status === 'READY' && state.stageView === 'modes') {
    runTaskAction(task.id, mode);
  }
}

async function maybeRemember(task) {
  if (task.status !== 'READY') return;
  const pending = state.pendingRemember.get(task.id);
  if (!pending) return;
  state.pendingRemember.delete(task.id);
  try {
    await api('/api/credentials', {
      method: 'POST',
      body: {
        username: pending.username,
        password: pending.password,
        label: '',
        task_id: task.id,
      },
    });
    toast('账号已保存到本机', 'success');
    refreshCredentials();
  } catch (error) {
    toast(`保存账号失败：${error.message}`, 'error');
  }
}
