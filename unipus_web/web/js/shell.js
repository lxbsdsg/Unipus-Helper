'use strict';

function setNavigation(tab) {
  for (const node of $$('[data-nav]')) {
    const active = node.dataset.nav === tab;
    node.classList.toggle('is-active', active);
    if (active) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  }
}

function openNavigation(tab) {
  if (tab === 'accounts') {
    setNavigation(tab);
    openAddDialog(null, 'saved');
  } else if (tab === 'tasks') {
    window.scrollTo({ top: 0 });
    $('#main').focus({ preventScroll: true });
  } else {
    $('#debug-drawer').showModal();
    selectTab(tab);
    $('#debug-close').focus();
  }
}

function selectTab(tab) {
  setNavigation(tab);
  for (const node of $$('.tab')) {
    const active = node.dataset.tab === tab;
    node.classList.toggle('is-active', active);
    node.setAttribute('aria-selected', String(active));
  }
  $('#panel-logs').hidden = tab !== 'logs';
  $('#panel-network').hidden = tab !== 'network';
  if (tab === 'logs') renderLogs();
  if (tab === 'network') renderNetwork();
}

function setNavCount(key, total) {
  const node = $('#' + key + '-nav-count');
  node.hidden = !total;
  node.textContent = total > 99 ? '99+' : String(total);
}

function bindTabKeys(group) {
  const tabs = $$('[role="tab"]', group);
  group.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = tabs.indexOf(event.target) + (event.key === 'ArrowRight' ? 1 : -1);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? -1 : next % tabs.length;
    tabs.at(index).focus();
    tabs.at(index).click();
  });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg-grouped').trim();
  $('#theme-toggle').setAttribute(
    'aria-label',
    theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'
  );
}
