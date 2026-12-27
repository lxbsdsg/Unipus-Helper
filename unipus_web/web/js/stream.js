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
      renderTasks();
      tasks.forEach(handleLogin);
      break;
    }
    case 'task.added':
    case 'task.updated': {
      const task = event.data;
      if (!task || !task.id) return;
      state.tasks.set(task.id, task);
      if (!state.stageTaskId) state.stageTaskId = task.id;
      renderTasks();
      handleLogin(task);
      if (task.status === 'ERROR') {
        toast(`${task.name || task.username || task.id}：${task.error || task.description}`, 'error');
      }
      if ($('#manage-dialog').open && state.activeTaskId === task.id) renderManage(task);
      break;
    }
    case 'task.removed': {
      const id = event.data && event.data.id;
      if (!id) return;
      removeLocalTask(id);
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
