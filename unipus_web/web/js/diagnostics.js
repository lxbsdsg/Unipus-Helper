'use strict';

/* ------------------------------------------------------------ 日志面板 */

function isErrorLog(record) {
  return record.level === 'ERROR' || record.level === 'CRITICAL';
}

function setDiagnostics(logs, network) {
  state.logs = logs;
  state.network = network;
  state.logErrors = logs.filter(isErrorLog).length;
  setNavCount('log', state.logErrors);
  setNavCount('net', network.length);
}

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
  row.record = record;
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
  if (!$('#debug-drawer').open) return;
  const filtered = state.logs.filter(logMatches).slice(-1500);
  box.replaceChildren(...filtered.map(logRow));
  if ($('#log-autoscroll').checked) box.scrollTop = box.scrollHeight;
}

function appendLog(record) {
  state.logs.push(record);
  if (isErrorLog(record)) state.logErrors++;
  const removed = state.logs.length > 5000 ? state.logs.shift() : null;
  if (removed && isErrorLog(removed)) state.logErrors--;
  setNavCount('log', state.logErrors);
  if (!$('#debug-drawer').open || $('#panel-logs').hidden) return;
  const box = $('#log-list');
  if (removed && box.firstElementChild?.record === removed) box.firstElementChild.remove();
  if (logMatches(record)) {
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
  details.record = record;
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
  if (!$('#debug-drawer').open) return;
  const filtered = state.network.filter(netMatches);
  box.replaceChildren(...filtered.slice(-600).reverse().map(networkRow));
  updateNetworkCount(filtered.length);
}

function updateNetworkCount(count) {
  state.filteredNetworkCount = count;
  $('#net-count').textContent = count + ' 条';
}

function appendNetwork(record) {
  state.network.push(record);
  const removed = state.network.length > 2000 ? state.network.shift() : null;
  setNavCount('net', state.network.length);
  if (!$('#debug-drawer').open || $('#panel-network').hidden) return;
  const box = $('#network-list');
  if (removed && box.lastElementChild?.record === removed) {
    box.lastElementChild.remove();
  }
  if (netMatches(record)) {
    box.prepend(networkRow(record));
    while (box.childElementCount > 600) box.lastElementChild.remove();
  }
  const delta = Number(netMatches(record)) - Number(!!removed && netMatches(removed));
  if (delta) updateNetworkCount(state.filteredNetworkCount + delta);
}

function exportLogs() {
  const lines = state.logs
    .filter(logMatches)
    .map((record) => `${new Date(record.ts).toISOString()} [${record.level}] [${record.task_id || '-'}] ${record.message}`);
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  downloadBlob(blob, `unipus_logs_${Date.now()}.log`);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadReport() {
  try {
    const response = await fetch('/api/report', { method: 'POST' });
    if (!response.ok) throw new Error('报告生成失败');
    downloadBlob(await response.blob(), `unipus_report_${Date.now()}.zip`);
    $('#report-modal').close();
    toast('报告已下载', 'success');
  } catch (error) {
    toast(error.message, 'error');
  }
}
