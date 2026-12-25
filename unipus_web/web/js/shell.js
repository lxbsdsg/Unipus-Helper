'use strict';

/* ------------------------------------------------------------ 抽屉 */

function openDrawer(tab) {
  $$('[data-nav]').forEach((node) => {
    const active = node.dataset.nav === tab;
    node.classList.toggle('is-active', active);
    if (active) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  });
  $('#debug-drawer').classList.add('is-open');
  $('#debug-drawer').setAttribute('aria-hidden', 'false');
  $('#drawer-backdrop').hidden = false;
  selectTab(tab);
  $('#debug-close').focus();
}

function closeDrawer() {
  $('#debug-drawer').classList.remove('is-open');
  $('#debug-drawer').setAttribute('aria-hidden', 'true');
  $('#drawer-backdrop').hidden = true;
  const current = $('[data-nav][aria-current="page"]');
  if (current && current.dataset.nav !== 'tasks') {
    $$('[data-nav]').forEach((node) => {
      const active = node.dataset.nav === 'tasks';
      node.classList.toggle('is-active', active);
      if (active) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    });
  }
  $('#page-label').textContent = '任务总览';
  $('#workspace-title').textContent = '任务总览';
  $('#workspace-description').textContent = '统一管理课程任务与学习进度';
}

function selectTab(tab) {
  $$('.tab').forEach((node) => {
    const active = node.dataset.tab === tab;
    node.classList.toggle('is-active', active);
    node.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $('#panel-logs').hidden = tab !== 'logs';
  $('#panel-network').hidden = tab !== 'network';
  if (tab === 'logs') renderLogs();
  if (tab === 'network') renderNetwork();
}

function openNavigation(tab) {
  $$('[data-nav]').forEach((node) => {
    const active = node.dataset.nav === tab;
    node.classList.toggle('is-active', active);
    if (active) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  });
  if (tab === 'logs' || tab === 'network') {
    openDrawer(tab);
    return;
  }
  if (tab === 'accounts') {
    toggleSidebarAccounts();
    return;
  }
  $('#page-label').textContent = '任务总览';
  $('#workspace-title').textContent = '任务总览';
  $('#workspace-description').textContent = '统一管理课程任务与学习进度';
}

function toggleSidebarAccounts() {
  const box = $('#sidebar-accounts');
  if (!box) return;
  const willOpen = box.hidden;
  box.hidden = !willOpen;
  if (willOpen) renderSidebarAccounts();
}

function renderSidebarAccounts() {
  const box = $('#sidebar-accounts');
  if (!box) return;
  box.textContent = '';
  if (!state.credentials.length) {
    box.append(el('p', 'sidebar-account-empty', '还没有保存的账号'));
    return;
  }
  for (const credential of state.credentials) {
    const row = el('div', 'sidebar-account');
    row.append(el('span', 'sidebar-account-name', credential.label ? `${credential.label} · ${credential.username}` : credential.username));
    const remove = button('×', 'icon-btn sidebar-account-remove', async (event) => {
      event.stopPropagation();
      const confirmed = await confirmAction('删除已保存账号', `将删除 ${credential.username} 的本地凭据。`, '删除');
      if (!confirmed) return;
      try {
        await api(`/api/credentials/${encodeURIComponent(credential.id)}`, { method: 'DELETE' });
        state.credentials = state.credentials.filter((item) => item.id !== credential.id);
        renderSidebarAccounts();
        renderSidebarCounts();
        if (!$('#add-saved').hidden) renderCredentials();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    remove.setAttribute('aria-label', `删除 ${credential.username}`);
    row.append(remove);
    box.append(row);
  }
}

/* ------------------------------------------------------------ 主题 */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('theme', theme);
  $('#theme-toggle').setAttribute(
    'aria-label',
    theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'
  );
}
