'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const STATUS = {
  INITIALIZING: { label: '登录中' },
  READY: { label: '待开始' },
  NEED_OPERATION: { label: '需要操作' },
  WAITING: { label: '等待中' },
  RUNNING: { label: '运行中' },
  PAUSED: { label: '已暂停' },
  COMPLETED: { label: '已完成' },
  ERROR: { label: '出错' },
};

const LEVEL_RANK = { DEBUG: 10, INFO: 20, WARNING: 30, ERROR: 40, CRITICAL: 50 };

const TYPE_LABEL = {
  'single-choice': '单选',
  'material-banked-cloze': '选词填空',
  short_answer: '简答',
  translation: '翻译',
  'text-learn': '课文学习',
  discussion: '讨论',
  input: '填空',
  'video-point-read': '视频',
  'rich-text-read': '阅读',
  vocabulary: '生词',
  sequence: '排序',
  'basic-scoop-content': '内容学习',
  'video-popup': '视频弹题',
  writing: '写作',
  __unknown__: '未知题型',
};

const state = {
  tasks: new Map(),
  credentials: [],
  logs: [],
  logErrors: 0,
  network: [],
  filteredNetworkCount: 0,
  logFilter: { level: '', query: '' },
  netFilter: { method: '', status: '' },
  addMode: 'new',
  addIntent: null,
  selectedCredential: null,
  pendingMode: new Map(),
  pendingRemember: new Map(),
  courseTaskId: null,
  practiceTaskId: null,
  durationTaskId: null,
  durationTargetTaskId: null,
  durationTargetSelection: null,
  durationTargetUnitSelection: null,
  durationTargetExpanded: null,
  courseSelection: { course: null, resource: null, courses: [], loaded: false },
  courseLoading: false,
  courseRequestId: 0,
  durationCoursePoll: 0,
  catalogTaskId: null,
  catalogRequestId: 0,
  catalog: null,
  catalogLeavesById: new Map(),
  catalogSelection: new Set(),
  catalogNodeByKey: new Map(),
  catalogParentByKey: new Map(),
  catalogCurrentKey: null,
  catalogQuery: '',
  catalogFilter: 'all',
  catalogCollapsed: false,
  catalogGroupsOpen: new Map(),
  courseQuery: '',
  taskQuery: '',
  activeTaskId: null,
  stageTaskId: null,
  stageView: 'empty',
  courseSubmitting: false,
  catalogSubmitting: false,
  durationGoingBack: false,
  scrollStageOnNextForm: false,
  ws: null,
  reconnectDelay: 1000,
};

// 运行参数保持产品默认值；E2E 通过 window.UNIPUS_UI_TIMING 缩短轮询时间。
const UI_TIMING = Object.assign(
  {
    durationCoursePollIntervalMs: 1000,
    durationCoursePollAttempts: 60,
  },
  window.UNIPUS_UI_TIMING || {},
);



/* ------------------------------------------------------------ 基础工具 */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function button(label, className, onClick) {
  const node = el('button', className, label);
  node.type = 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

function formatTime(ts) {
  const date = new Date(ts);
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function formatDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(value / 60)}分${String(value % 60).padStart(2, '0')}秒`;
}

function progressValue(task, value) {
  return task && task.practice_mode === 'duration' ? formatDuration(value) : String(value || 0);
}

function taskProgress(task) {
  return `${progressValue(task, task.completed)} / ${progressValue(task, task.total)}`;
}

function shortUrl(url) {
  try {
    const parsed = new URL(url, location.origin);
    return parsed.pathname + parsed.search;
  } catch {
    return url;
  }
}

async function api(path, { method = 'GET', body = null } = {}) {
  const options = { method, headers: {} };
  if (body !== null) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error('无法连接到本地服务，请确认程序仍在运行');
  }

  if (!response.ok) {
    let message = `请求失败（${response.status}）`;
    try {
      const data = await response.json();
      if (data && data.error && data.error.message) message = data.error.message;
      else if (data && typeof data.detail === 'string') message = data.detail;
    } catch {
      /* 非 JSON 错误体 */
    }
    throw new Error(message);
  }

  if (response.status === 204) return null;
  return response.json();
}

function toast(message, kind = 'info') {
  const stack = $('#toast-stack');
  const item = el('div', 'toast', message);
  item.dataset.kind = kind;
  stack.append(item);
  setTimeout(() => item.remove(), 6000);
}

// 每次确认框用一份独立的会话对象，close 事件只允许 settle 它自己那一份。
// 这样即便 dialog.close() 的 close 事件（宏任务）延迟派发到下一次弹窗打开
// 之后，也只会误伤已经 settle 过的旧会话，不会清空新 resolver。
let confirmSession = null;
// dialog.close() 之后 dialog.open 立刻是 false，但 close 事件要等一个宏任务。
// 这段时间内重开会让上一次的 close 事件派发到新弹窗上，因此用这个标记把
// 新调用挡到下个宏任务，避免出现“弹窗开着却等不到 resolver”的僵局。
let confirmClosing = false;

function settleConfirm(session, value) {
  if (!session || session.settled) return;
  session.settled = true;
  if (confirmSession === session) confirmSession = null;
  session.resolve(value);
}

function confirmAction(title, message, okLabel) {
  const dialog = $('#confirm-dialog');
  // 已有确认框在等待用户操作、或上一次关闭还没走完 close 事件时，
  // 直接拒绝后到的调用，保证先到的 await 不被覆盖。
  if (confirmSession || confirmClosing) return Promise.resolve(false);
  const session = { resolve: null, settled: false };
  confirmSession = session;
  $('#confirm-title').textContent = title;
  $('#confirm-message').textContent = message;
  $('#confirm-ok').textContent = okLabel || '确认';
  dialog.showModal();
  return new Promise((resolve) => {
    session.resolve = resolve;
  });
}

// 关闭弹窗并把结果交给发起这次确认的会话；重复调用是幂等的。
function resolveConfirm(value) {
  const session = confirmSession;
  const dialog = $('#confirm-dialog');
  if (dialog.open) {
    dialog.close();
    confirmClosing = true;
    // close 事件派发后即可再次打开，语义与用户连续操作一致。
    setTimeout(() => {
      confirmClosing = false;
    }, 0);
  }
  settleConfirm(session, value);
}
