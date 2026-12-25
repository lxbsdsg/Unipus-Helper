'use strict';

/* ------------------------------------------------------------ WebSocket */

function setConnection(stateName) {
  const node = $('#conn-status');
  node.dataset.state = stateName;
  $('#conn-label').textContent =
    { online: '已连接', offline: '已断开', connecting: '连接中' }[stateName] || stateName;
}

function connectWebSocket() {
  setConnection('connecting');
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${protocol}://${location.host}/ws`);
  state.ws = socket;

  socket.addEventListener('open', () => {
    state.reconnectDelay = 1000;
    setConnection('online');
  });

  socket.addEventListener('message', (event) => {
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    handleEvent(payload);
  });

  socket.addEventListener('close', () => {
    setConnection('offline');
    state.ws = null;
    setTimeout(connectWebSocket, state.reconnectDelay);
    state.reconnectDelay = Math.min(state.reconnectDelay * 2, 10000);
  });

  socket.addEventListener('error', () => socket.close());
}

function handleEvent(event) {
  switch (event.type) {
    case 'snapshot': {
      const tasks = Array.isArray(event.data) ? event.data : [];
      state.tasks = new Map(tasks.map((task) => [task.id, task]));
      if (!state.stageTaskId || !state.tasks.has(state.stageTaskId)) {
        const first = tasks[0];
        state.stageTaskId = first ? first.id : null;
        state.stageView = first ? taskMode(first) : 'empty';
      }
      renderTasks();
      break;
    }
    case 'task.added':
    case 'task.updated': {
      const task = event.data;
      if (!task || !task.id) return;
      state.tasks.set(task.id, task);
      if (!state.stageTaskId) state.stageTaskId = task.id;
      renderTasks();
      maybeRemember(task);
      // 关键状态变化（进入/离开 NEED_OPERATION、READY）后主动重绘工作台，
      // 不依赖调用方先刷新快照，避免 WS 路径下表单迟迟不出现。
      if (state.stageTaskId === task.id && stageViewForTask(task) !== state.stageView) {
        renderStage();
      }
      if (task.status === 'ERROR') {
        state.pendingRemember.delete(task.id);
        toast(`${task.name || task.username || task.id}：${task.error || task.description}`, 'error');
      }
      if ($('#manage-dialog').open && state.activeTaskId === task.id) renderManage(task);
      break;
    }
    case 'task.removed': {
      const id = event.data && event.data.id;
      if (!id) return;
      state.tasks.delete(id);
      renderTasks();
      // 当前工作台任务被删除时立即清空 stage，避免继续渲染幽灵任务。
      if (state.stageTaskId === id) setStage(null);
      if (state.activeTaskId === id && $('#manage-dialog').open) $('#manage-dialog').close();
      break;
    }
    case 'task.warning':
      toast(event.data.message, 'warning');
      break;
    case 'task.error':
      toast(event.data.message, 'error');
      break;
    case 'log.append':
      appendLog(event.data);
      break;
    case 'network.append':
      appendNetwork(event.data);
      break;
    default:
      break;
  }
}

/* ------------------------------------------------------------ 日志面板 */

function logMatches(record) {
  const filter = state.logFilter;
  if (filter.level) {
    const rank = LEVEL_RANK[record.level] || 0;
    if (rank < (LEVEL_RANK[filter.level] || 0)) return false;
  }
  if (filter.query) {
    const query = filter.query.toLowerCase();
    const haystack = `${record.message || ''} ${record.task_id || ''}`.toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return true;
}

function logRow(record) {
  const row = el('div', 'log-row');
  row.append(el('span', 'log-time', formatTime(record.ts)));

  const level = el('span', 'log-level', String(record.level || '').toLowerCase());
  level.dataset.level = record.level;
  row.append(level);

  const message = el('span', 'log-message');
  if (record.task_id) message.append(el('span', 'log-task', `[${record.task_id}]`));
  message.append(document.createTextNode(record.message || ''));
  row.append(message);
  return row;
}

function renderLogs() {
  const box = $('#log-list');
  if (!box) return;
  box.textContent = '';
  const filtered = state.logs.filter(logMatches).slice(-1500);
  for (const record of filtered) box.append(logRow(record));
  if ($('#log-autoscroll').checked) box.scrollTop = box.scrollHeight;
  renderSidebarCounts();
}

function appendLog(record) {
  state.logs.push(record);
  if (state.logs.length > 5000) state.logs.splice(0, state.logs.length - 5000);
  $('#context-log-count').textContent = `${state.logs.length} 条`;
  renderSidebarCounts();
  if ($('#debug-drawer').classList.contains('is-open') && !$('#panel-logs').hidden && logMatches(record)) {
    const box = $('#log-list');
    box.append(logRow(record));
    while (box.childElementCount > 1500) box.firstElementChild.remove();
    if ($('#log-autoscroll').checked) box.scrollTop = box.scrollHeight;
  }
}

/* ------------------------------------------------------------ 网络面板 */

function netMatches(record) {
  if (state.netFilter.method && record.method !== state.netFilter.method) return false;
  const status = state.netFilter.status;
  if (status === 'error' && !record.error) return false;
  if (status === '2xx' && !(record.status_code >= 200 && record.status_code < 300)) return false;
  if (status === '4xx' && !(record.status_code >= 400 && record.status_code < 500)) return false;
  if (status === '5xx' && !(record.status_code >= 500)) return false;
  return true;
}

function buildNetworkDetail(record) {
  const wrap = el('div', 'net-detail');
  const sections = [
    ['请求头', record.request_headers],
    ['响应头', record.response_headers],
    ['请求体', record.request_payload],
    ['响应体', record.response_body],
  ];
  for (const [title, value] of sections) {
    const section = el('div', 'net-section');
    section.append(el('h4', null, title));
    const pre = el('pre', null, typeof value === 'string' ? value.slice(0, 4000) : JSON.stringify(value || {}, null, 2));
    section.append(pre);
    wrap.append(section);
  }
  if (record.error) {
    const section = el('div', 'net-section');
    section.append(el('h4', null, '错误'), el('pre', null, record.error));
    wrap.append(section);
  }
  return wrap;
}

function networkRow(record) {
  const details = el('details', 'net-row');
  const summary = document.createElement('summary');
  summary.append(el('span', 'net-method', record.method || 'GET'));

  const url = el('span', 'net-url', shortUrl(record.url || ''));
  url.title = record.url || '';
  summary.append(url);

  const status = el('span', 'net-status', record.error ? 'ERR' : String(record.status_code ?? '—'));
  if (record.error) status.classList.add('is-bad');
  else if (record.status_code >= 500) status.classList.add('is-bad');
  else if (record.status_code >= 400) status.classList.add('is-warn');
  else status.classList.add('is-ok');
  summary.append(status);

  summary.append(el('span', 'net-duration', `${record.duration_ms ?? 0} ms`));
  details.append(summary);
  details.addEventListener('toggle', () => {
    if (details.open && !details.dataset.built) {
      details.append(buildNetworkDetail(record));
      details.dataset.built = '1';
    }
  });
  return details;
}

function renderNetwork() {
  const box = $('#network-list');
  if (!box) return;
  box.textContent = '';
  const filtered = state.network.filter(netMatches).slice(-600).reverse();
  for (const record of filtered) box.append(networkRow(record));
  updateNetworkCount();
}

function updateNetworkCount() {
  const count = state.network.filter(netMatches).length;
  const node = $('#net-count');
  if (node) node.textContent = `${count} 条`;
  renderSidebarCounts();
}

function appendNetwork(record) {
  state.network.push(record);
  if (state.network.length > 2000) state.network.splice(0, state.network.length - 2000);
  updateNetworkCount();
  if (
    $('#debug-drawer').classList.contains('is-open') &&
    !$('#panel-network').hidden &&
    netMatches(record)
  ) {
    const box = $('#network-list');
    box.prepend(networkRow(record));
    while (box.childElementCount > 600) box.lastElementChild.remove();
  }
}
