'use strict';

/* ------------------------------------------------------------ 添加任务 */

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
  renderSidebarCounts();

  if (!state.credentials.length) {
    box.append(el('div', 'saved-empty', '本机还没有保存的账号'));
    return;
  }

  for (const credential of state.credentials) {
    const item = el('div', 'saved-item');
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', 'false');
    item.tabIndex = 0;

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
        node.setAttribute('aria-selected', selected ? 'true' : 'false');
      });
    };

    item.addEventListener('click', select);
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select();
      }
    });

    item.append(mark, label, ident, remove);
    box.append(item);
  }
}

async function submitAddForm(event) {
  event.preventDefault();
  const errorBox = $('#add-error');
  const submit = $('#add-submit');
  errorBox.hidden = true;
  submit.disabled = true;

  try {
    if (state.addMode === 'saved') {
      if (!state.selectedCredential) throw new Error('请选择一个已保存的账号');
      await api('/api/tasks', {
        method: 'POST',
        body: { credential_id: state.selectedCredential },
      });
    } else {
      const username = $('#add-username').value.trim();
      const password = $('#add-password').value;
      if (!username || !password) throw new Error('请填写账号和密码');
      const snapshot = await api('/api/tasks', {
        method: 'POST',
        body: { username, password },
      });
      if ($('#add-remember').checked) {
        state.pendingRemember.set(snapshot.id, { username, password });
      }
    }
    $('#add-task-dialog').close();
    $('#add-form').reset();
    toast('任务已添加，正在登录', 'success');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    submit.disabled = false;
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
    if (!$('#add-saved').hidden) refreshCredentials();
  } catch (error) {
    toast(`保存账号失败：${error.message}`, 'error');
  }
}
