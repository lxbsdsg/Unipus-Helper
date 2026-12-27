'use strict';

/* ------------------------------------------------------------ 全目录刷题 */

async function startCatalog(taskId) {
  try {
    await api(`/api/tasks/${encodeURIComponent(taskId)}/catalog`, { method: 'POST' });
    await refreshTaskSnapshot(taskId);
    toast('正在加载题目目录，完成后会提示选择题目', 'info');
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function openCatalog(taskId, options = {}) {
  const requestId = ++state.catalogRequestId;
  state.catalogTaskId = taskId;
  state.catalog = null;
  state.catalogLeavesById = new Map();
  state.catalogSelection = new Set();
  state.catalogNodeByKey = new Map();
  state.catalogParentByKey = new Map();
  state.catalogCurrentKey = null;
  state.catalogQuery = '';
  state.catalogFilter = 'all';
  state.catalogCollapsed = false;
  state.catalogGroupsOpen = new Map();
  $('#catalog-collapse').setAttribute('aria-label', '收起全部目录');
  $('#catalog-collapse').title = '收起全部目录';
  $('#catalog-error').hidden = true;
  $('#catalog-tree').textContent = '';
  $('#catalog-summary').textContent = '正在加载…';
  $('#catalog-search').value = '';
  $('#catalog-filter').value = 'all';
  $('#catalog-start').disabled = true;
  renderCatalogContext();
  enterStage(taskId, 'catalog', 'catalog-form', options.host || null);

  let tree;
  try {
    tree = await api(`/api/tasks/${encodeURIComponent(taskId)}/catalog`);
  } catch (error) {
    if (requestId !== state.catalogRequestId) return;
    const treeBox = $('#catalog-tree');
    if (treeBox) {
      treeBox.textContent = '';
      const wrap = el('div', 'load-error');
      wrap.append(el('span', null, `目录加载失败：${error.message}`));
      wrap.append(button('重试', 'btn btn-ghost btn-sm', () => openCatalog(taskId, { mounted: true })));
      treeBox.append(wrap);
    }
    $('#catalog-summary').textContent = '目录加载失败';
    $('#catalog-start').disabled = true;
    toast(error.message, 'error');
    return;
  }
  // 并发的重复请求只渲染最后一次，避免覆盖已勾选内容
  if (requestId !== state.catalogRequestId) return;

  state.catalog = tree;
  renderCatalogTree(tree);
}

function catalogLabel(node) {
  return node.caption || node.name || node.id || '未命名';
}

let catalogKeySeq = 0;

function catalogNodeKey(node) {
  if (!node._key) node._key = node.id || `node-${++catalogKeySeq}`;
  return node._key;
}

function indexCatalog(node, parentKey = null) {
  const leaves = [];
  const children = node.children || [];
  const key = catalogNodeKey(node);
  state.catalogNodeByKey.set(key, node);
  state.catalogParentByKey.set(key, parentKey);
  if (children.length) {
    for (const child of children) leaves.push(...indexCatalog(child, key));
  } else if (node.selectable) {
    leaves.push(node.id);
  }
  state.catalogLeavesById.set(key, leaves);
  return leaves;
}

function renderCatalogTree(tree) {
  state.catalogLeavesById = new Map();
  state.catalogSelection = new Set();
  state.catalogNodeByKey = new Map();
  state.catalogParentByKey = new Map();
  state.catalogCurrentKey = null;

  const units = (tree && tree.units) || [];
  $('#catalog-unit-count').textContent = `${units.length} 个单元`;
  renderCatalogContext();
  if (!units.length) {
    const box = $('#catalog-tree');
    box.textContent = '';
    box.append(el('div', 'saved-empty', '这个教程没有可用的题目目录'));
    renderCatalogItems();
    syncCatalogChecks();
    return;
  }

  for (const unit of units) indexCatalog(unit);
  state.catalogCurrentKey = catalogNodeKey(units[0]);
  renderCatalogNavigation(true);
  syncCatalogChecks();
}

function catalogIsLeaf(node) {
  return !(node.children || []).length;
}

function catalogStatus(node) {
  const finish = Number(node.finish_progress || 0);
  if (finish >= 100) return 'done';
  if (node.selectable) return 'open';
  if (!node.status_known) return 'unknown';
  return 'blocked';
}

function catalogMatches(node) {
  if (catalogIsLeaf(node)) {
    const filter = state.catalogFilter;
    const filterMatch =
      filter === 'all' ||
      catalogStatus(node) === filter ||
      (filter === 'open' && catalogStatus(node) === 'unknown');
    if (!filterMatch) return false;
  }
  const query = state.catalogQuery.trim().toLowerCase();
  return !query || catalogLabel(node).toLowerCase().includes(query);
}

function catalogChecked(key) {
  const leaves = state.catalogLeavesById.get(key) || [];
  const selected = leaves.filter((id) => state.catalogSelection.has(id)).length;
  return {
    leaves,
    selected,
    checked: leaves.length > 0 && selected === leaves.length,
    indeterminate: selected > 0 && selected < leaves.length,
  };
}

function catalogNodeCheckbox(node, onChange) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'catalog-check';
  checkbox.dataset.nodeId = catalogNodeKey(node);
  checkbox.setAttribute('aria-label', catalogIsLeaf(node)
    ? `选择题目：${catalogLabel(node)}` : `选择 ${catalogLabel(node)} 中符合筛选的可练习题目`);
  checkbox.disabled = !(state.catalogLeavesById.get(checkbox.dataset.nodeId) || []).length;
  checkbox.addEventListener('click', (event) => event.stopPropagation());
  checkbox.addEventListener('change', () => {
    onChange(checkbox.checked);
    syncCatalogChecks();
  });
  return checkbox;
}

function setCatalogGroupSelection(node, checked) {
  const leafIds = new Set(state.catalogLeavesById.get(catalogNodeKey(node)) || []);
  const visibleLeaves = catalogDescendantLeaves(node)
    .filter((leaf) => catalogMatches(leaf))
    .map((leaf) => leaf.id)
    .filter((leafId) => leafIds.has(leafId));
  for (const leafId of visibleLeaves) {
    if (checked) state.catalogSelection.add(leafId);
    else state.catalogSelection.delete(leafId);
  }
}

function renderCatalogNavigation(preserveSelection = false) {
  const box = $('#catalog-tree');
  box.textContent = '';
  const units = (state.catalog && state.catalog.units) || [];
  const visibleUnits = units.filter(catalogMatches);
  $('#catalog-nav-empty').hidden = visibleUnits.length > 0;
  $('#catalog-unit-count').textContent = `${visibleUnits.length} 个单元`;
  if (!visibleUnits.length) {
    renderCatalogItems();
    return;
  }
  for (const unit of visibleUnits) box.append(renderCatalogNode(unit, 0));
  renderCatalogItems();
  syncCatalogChecks();
}

function renderCatalogNode(node, depth) {
  const children = node.children || [];
  const row = el(children.length ? 'div' : 'label', 'catalog-row');
  const nodeKey = catalogNodeKey(node);

  if (children.length) {
    row.classList.add('catalog-group-row');
    const leaves = state.catalogLeavesById.get(nodeKey) || [];
    const details = document.createElement('details');
    details.className = 'catalog-group';
    details.dataset.nodeKey = nodeKey;
    // 收起状态必须优先于搜索/筛选的强制展开，否则“收起全部目录”在
    // 有查询条件下会变成只改标签的空操作。
    if (state.catalogCollapsed) {
      details.open = Boolean(state.catalogGroupsOpen.get(nodeKey));
    } else {
      details.open = Boolean(
        state.catalogQuery.trim() || state.catalogFilter !== 'all' ||
        state.catalogGroupsOpen.get(nodeKey) || state.catalogCurrentKey === nodeKey ||
        isCatalogAncestor(nodeKey, state.catalogCurrentKey) || depth === 0
      );
    }

    const summary = document.createElement('summary');
    summary.style.setProperty('--depth', String(depth));
    summary.classList.toggle('is-current', state.catalogCurrentKey === nodeKey);
    const checkbox = catalogNodeCheckbox(node, (checked) =>
      setCatalogGroupSelection(node, checked)
    );
    const checkTarget = el('label', 'catalog-check-target');
    checkTarget.append(checkbox);
    checkTarget.addEventListener('click', (event) => event.stopPropagation());
    summary.append(checkTarget, el('span', 'catalog-name', catalogLabel(node)));
    summary.append(el('span', 'catalog-count', `${leaves.length} 题`));
    summary.addEventListener('click', (event) => {
      if (event.target.closest('.catalog-check')) return;
      event.preventDefault();
      details.open = true;
      state.catalogGroupsOpen.set(nodeKey, true);
      for (let ancestor = state.catalogParentByKey.get(nodeKey); ancestor;
        ancestor = state.catalogParentByKey.get(ancestor)) {
        state.catalogGroupsOpen.set(ancestor, true);
      }
      selectCatalogNode(nodeKey, false);
    });

    details.append(summary);
    const childBox = el('div', 'catalog-children');
    for (const child of children) {
      if (catalogMatches(child)) childBox.append(renderCatalogNode(child, depth + 1));
    }
    details.append(childBox);
    row.append(details);
    return row;
  }

  const selectable = Boolean(node.selectable);
  const finish = Number(node.finish_progress || 0);
  row.classList.add('catalog-leaf-row');
  row.classList.toggle('is-complete', finish >= 100);
  row.classList.toggle('is-unsupported', !selectable && finish < 100);
  row.style.setProperty('--depth', String(depth));
  const checkbox = catalogNodeCheckbox(node, (checked) => {
    if (checked) state.catalogSelection.add(node.id);
    else state.catalogSelection.delete(node.id);
  });

  row.append(checkbox, el('span', 'catalog-name', catalogLabel(node)));
  row.append(el('span', 'catalog-meta', node.status_known && finish >= 100 ? '已完成' : ''));
  return row;
}

function isCatalogAncestor(ancestorKey, nodeKey) {
  let current = nodeKey;
  while (current) {
    if (current === ancestorKey) return true;
    current = state.catalogParentByKey.get(current);
  }
  return false;
}

function selectCatalogNode(key, shouldScroll = true) {
  const node = state.catalogNodeByKey.get(key);
  if (!node) return;
  state.catalogCurrentKey = key;
  renderCatalogNavigation();
  renderCatalogItems();
  if (shouldScroll) {
    const summary = [...$$('.catalog-group > summary', $('#catalog-tree'))]
      .find((item) => item.parentElement.dataset.nodeKey === key);
    if (summary) summary.scrollIntoView({ block: 'nearest' });
  }
}

function renderCatalogContext() {
  const task = state.tasks.get(state.catalogTaskId);
  const name = task ? task.name || task.course_name || task.username || task.id : '当前任务';
  $('#catalog-context').textContent = name;
}

function catalogPathKeys(key) {
  const keys = [];
  let current = key;
  while (current) {
    keys.unshift(current);
    current = state.catalogParentByKey.get(current);
  }
  return keys;
}

function catalogDescendantLeaves(node, leaves = []) {
  const children = node.children || [];
  if (!children.length) {
    leaves.push(node);
    return leaves;
  }
  for (const child of children) catalogDescendantLeaves(child, leaves);
  return leaves;
}

function renderCatalogPath() {
  const box = $('#catalog-path');
  box.textContent = '';
  const keys = catalogPathKeys(state.catalogCurrentKey);
  keys.forEach((key, index) => {
    if (index) box.append(el('span', 'catalog-path-separator', '/'));
    const node = state.catalogNodeByKey.get(key);
    if (!node) return;
    const crumb = button(catalogLabel(node), null, () => selectCatalogNode(key, false));
    crumb.setAttribute('aria-current', index === keys.length - 1 ? 'location' : 'false');
    box.append(crumb);
  });
}

function catalogLeafParts(node) {
  const parts = [];
  const types = (node.bases || []).map((raw) => TYPE_LABEL[raw] || raw).join('、');
  if (types) parts.push(types);
  if (node.question_num > 1) parts.push(`${node.question_num} 小题`);
  return parts;
}

function renderCatalogItems() {
  const box = $('#catalog-items');
  box.textContent = '';
  const current = state.catalogNodeByKey.get(state.catalogCurrentKey);
  renderCatalogPath();
  const leaves = current ? catalogDescendantLeaves(current) : [];
  const visible = leaves.filter(catalogMatches);
  $('#catalog-item-count').textContent = `${visible.length} 道题目`;
  $('#catalog-items-empty').hidden = visible.length > 0;

  for (const child of visible) {
    const row = el('label', 'catalog-leaf-row');
    row.classList.toggle('is-complete', catalogStatus(child) === 'done');
    row.classList.toggle('is-unsupported', !child.selectable && catalogStatus(child) !== 'done');
    const checkbox = catalogNodeCheckbox(child, (checked) => {
      if (checked) state.catalogSelection.add(child.id);
      else state.catalogSelection.delete(child.id);
    });
    const details = el('span', 'catalog-item-details');
    details.append(el('span', 'catalog-name', catalogLabel(child)));
    const path = catalogPathKeys(catalogNodeKey(child)).slice(0, -1).map((key) => {
      const ancestor = state.catalogNodeByKey.get(key);
      return ancestor ? catalogLabel(ancestor) : '';
    }).filter(Boolean).join(' / ');
    const facts = catalogLeafParts(child);
    facts.unshift(path);
    details.append(el('span', 'catalog-item-types', facts.filter(Boolean).join(' · ')));

    const meta = el('span', 'catalog-meta');
    const status = el('span', 'catalog-status');
    const statusKey = catalogStatus(child);
    status.dataset.status = statusKey;
    status.textContent = {
      open: '可练习',
      done: '已完成',
      blocked: '不可练习',
      unknown: '状态未知',
    }[statusKey];
    meta.append(status);
    if (!child.selectable) {
      const reason = child.select_reason || child.reason || child.skip_reason;
      if (reason) meta.append(el('span', 'catalog-block-reason', String(reason)));
    }
    row.append(checkbox, details, meta);
    box.append(row);
  }
  syncCatalogChecks();
}

function syncCatalogChecks() {
  $$('.catalog-check', $('#catalog-tree')).forEach((checkbox) => {
    const key = checkbox.dataset.nodeId;
    const node = state.catalogNodeByKey.get(key);
    const visibleLeaves = node ? catalogDescendantLeaves(node)
      .filter((leaf) => leaf.selectable && catalogMatches(leaf)) : [];
    const visibleResult = {
      leaves: visibleLeaves,
      selected: visibleLeaves.filter((leaf) => state.catalogSelection.has(leaf.id)).length,
    };
    visibleResult.checked =
      visibleResult.leaves.length > 0 && visibleResult.selected === visibleResult.leaves.length;
    visibleResult.indeterminate = visibleResult.selected > 0 &&
      visibleResult.selected < visibleResult.leaves.length;
    const result = visibleResult;
    const leaves = result.leaves;
    checkbox.disabled = !leaves.length;
    checkbox.checked = result.checked;
    checkbox.indeterminate = result.indeterminate;
  });

  $$('.catalog-check', $('#catalog-items')).forEach((checkbox) => {
    const result = catalogChecked(checkbox.dataset.nodeId);
    checkbox.checked = result.checked;
    checkbox.indeterminate = result.indeterminate;
    checkbox.disabled = result.leaves.length === 0;
  });

  const current = state.catalogNodeByKey.get(state.catalogCurrentKey);
  if (current) {
    const selectCurrent = $('#catalog-select-current');
    const selectableLeaves = catalogDescendantLeaves(current).filter((leaf) => leaf.selectable).length;
    const filteredLeaves = catalogDescendantLeaves(current).filter(catalogMatches);
    const selectable = filteredLeaves.filter((leaf) => leaf.selectable);
    const selected = selectable.filter((leaf) => state.catalogSelection.has(leaf.id)).length;
    selectCurrent.checked = selectable.length > 0 && selected === selectable.length;
    selectCurrent.indeterminate = selected > 0 && selected < selectable.length;
    selectCurrent.disabled = selectable.length === 0;
    $('#catalog-current-total').textContent =
      `${filteredLeaves.length} 道符合筛选 · 共 ${selectableLeaves} 道可练习`;
  }

  const count = state.catalogSelection.size;
  $('#catalog-summary').textContent = `已选 ${count} 道题`;
  $('#catalog-start').disabled = count === 0;
  $('#catalog-start').textContent = count ? `开始刷题（${count} 道）` : '请先选择题目';
}

function selectAllCatalog() {
  for (const node of state.catalogNodeByKey.values()) {
    if (catalogIsLeaf(node) && node.selectable && catalogMatches(node)) {
      state.catalogSelection.add(node.id);
    }
  }
  syncCatalogChecks();
}

function toggleCatalogCurrent(checked) {
  const current = state.catalogNodeByKey.get(state.catalogCurrentKey);
  if (current) {
    // 只影响当前过滤视图内可见的题目，保留其它筛选条件下已勾选的题目
    for (const leaf of catalogDescendantLeaves(current).filter(catalogMatches)) {
      if (!leaf.selectable) continue;
      if (checked) state.catalogSelection.add(leaf.id);
      else state.catalogSelection.delete(leaf.id);
    }
  }
  syncCatalogChecks();
}

function collapseCatalog() {
  state.catalogCollapsed = !state.catalogCollapsed;
  if (state.catalogCollapsed) {
    // 收起时清掉手动展开记录，让 renderCatalogNode 的单一推导结果为准，
    // 否则 catalogGroupsOpen 会让刚刚收起的分组立即重新展开。
    state.catalogGroupsOpen.clear();
  } else {
    // 展开必须恢复“整棵树都展开”的语义：仅靠 renderCatalogNode 的
    // depth===0 推导会让嵌套分组保持关闭。
    for (const key of state.catalogNodeByKey.keys()) {
      state.catalogGroupsOpen.set(key, true);
    }
  }
  // 展开/收起状态只由 renderCatalogNode 根据 catalogCollapsed 推导，
  // 这里统一重渲染，避免 DOM 与状态两处真相漂移。
  renderCatalogNavigation(true);
  $('#catalog-collapse').setAttribute(
    'aria-label',
    state.catalogCollapsed ? '展开全部目录' : '收起全部目录'
  );
  $('#catalog-collapse').title = state.catalogCollapsed ? '展开全部目录' : '收起全部目录';
}

async function submitCatalogForm(event) {
  event.preventDefault();
  if (state.catalogSubmitting) return;
  const errorBox = $('#catalog-error');
  errorBox.hidden = true;
  const ids = [...state.catalogSelection];
  if (!ids.length) {
    errorBox.textContent = '至少选择一道题目';
    errorBox.hidden = false;
    return;
  }

  const submit = $('#catalog-start');
  state.catalogSubmitting = true;
  submit.disabled = true;
  try {
    const taskId = state.catalogTaskId;
    await api(`/api/tasks/${encodeURIComponent(taskId)}/catalog/choose`, {
      method: 'POST',
      body: { task_ids: ids },
    });
    await refreshTaskSnapshot(taskId);
    toast(`已选择 ${ids.length} 道题，开始刷题`, 'success');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    state.catalogSubmitting = false;
    syncCatalogChecks();
  }
}
