/* ==========================================================================
   番茄钟 · 任务管理与统计接线（窗口 03）
   本文件把 store.js 的数据接到窗口 01 的渲染层上：
   添加 / 重命名 / 删除 / 选为当前 / 勾选完成，专注完成时写入今日统计。
   不自己保存状态，所有写入都经过 store.js，保证每次变更都会落盘。
   ========================================================================== */

(function () {
  'use strict';

  var store = window.PomodoroStore;
  var TimerPage = window.TimerPage;
  var Timer = window.PomodoroTimer;

  var editingId = null;
  var pendingDeleteId = null;

  function formatDate(key) {
    var parts = String(key || '').split('-');
    if (parts.length !== 3) return key || '';
    try {
      var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      // 分开取「月日」和「星期」，合并成「12月8日 周二」，比连续输出更好读
      var day = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(date);
      var week = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(date);
      return day + ' ' + week;
    } catch (err) {
      return key;
    }
  }

  /* ---------- 渲染 ---------- */

  var notice = document.querySelector('[data-role="storage-notice"]');
  var addError = document.querySelector('[data-role="task-error"]');

  function renderTasks() {
    var currentId = store.getCurrentTaskId();
    var tasks = store.getTasks().map(function (task) {
      return {
        id: task.id,
        title: task.title,
        tomatoes: task.tomatoes,
        done: task.done,
        current: task.id === currentId
      };
    });
    TimerPage.setTasks(tasks);

    var current = store.getCurrentTask();
    TimerPage.setCurrentTask(current ? current.title : null);
  }

  function renderToday() {
    var today = store.getToday();
    TimerPage.setToday({
      tomatoes: today.tomatoes,
      minutes: today.minutes,
      doneTasks: today.doneTasks,
      goal: today.goal,
      date: formatDate(today.date)
    });
  }

  function renderNotice() {
    if (notice) notice.hidden = store.isStorageAvailable();
  }

  function renderAll() {
    renderTasks();
    renderToday();
    renderNotice();
  }

  store.subscribe(renderAll);

  /* ---------- 添加任务 ---------- */

  var addForm = document.querySelector('[data-role="add-task-form"]');
  var addInput = addForm ? addForm.elements.title : null;

  function showAddError(message) {
    if (!addError) return;
    addError.textContent = message || '';
    addError.hidden = !message;
  }

  TimerPage.on('add-task', function () {
    var result = store.addTask(addInput ? addInput.value : '');
    if (!result.ok) {
      showAddError(result.error);
      if (addInput) addInput.focus();
      return;
    }

    showAddError('');
    if (addInput) {
      addInput.value = '';
      addInput.focus();
    }
  });

  /* ---------- 选择 / 勾选 ---------- */

  TimerPage.on('select-task', function (trigger) {
    store.selectTask(trigger.getAttribute('data-task-id'));
  });

  TimerPage.on('toggle-task', function (box) {
    var result = store.setTaskDone(box.getAttribute('data-task-id'), box.checked);
    if (!result.ok) box.checked = !box.checked;
  });

  /* ---------- 重命名 ---------- */

  var editDialog = document.getElementById('task-edit');
  var editForm = editDialog ? editDialog.querySelector('[data-role="task-edit-form"]') : null;
  var editError = editDialog ? editDialog.querySelector('[data-role="task-edit-error"]') : null;

  function showEditError(message) {
    if (!editError) return;
    editError.textContent = message || '';
    editError.hidden = !message;
  }

  function closeEdit() {
    editingId = null;
    if (editDialog && editDialog.open) editDialog.close();
  }

  TimerPage.on('edit-task', function (trigger) {
    var id = trigger.getAttribute('data-task-id');
    var task = store.getTasks().filter(function (item) { return item.id === id; })[0];
    if (!task || !editDialog || !editForm) return;

    editingId = id;
    editForm.elements.title.value = task.title;
    showEditError('');
    editDialog.showModal();
    editForm.elements.title.focus();
    editForm.elements.title.select();
  });

  TimerPage.on('cancel-task-edit', closeEdit);

  // 按 Esc 关闭对话框时也要把内部状态清干净
  if (editDialog) {
    editDialog.addEventListener('close', function () {
      editingId = null;
      showEditError('');
    });
  }

  if (editForm) {
    editForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!editingId) {
        closeEdit();
        return;
      }
      var id = editingId;
      var result = store.renameTask(id, editForm.elements.title.value);
      if (!result.ok) {
        showEditError(result.error);
        return;
      }
      closeEdit();

      // 列表已整体重渲染，原按钮被替换；关掉对话框后再把焦点送回这一行
      var sameRowButton = document.querySelector(
        '.task-item[data-task-id="' + id + '"] [data-action="edit-task"]'
      );
      if (sameRowButton) sameRowButton.focus();
    });
  }

  /* ---------- 删除（带确认） ---------- */

  var deleteDialog = document.getElementById('confirm-delete');
  var deleteForm = deleteDialog ? deleteDialog.querySelector('[data-role="confirm-delete-form"]') : null;
  var deleteText = deleteDialog ? deleteDialog.querySelector('[data-role="confirm-delete-text"]') : null;

  function closeDelete() {
    pendingDeleteId = null;
    if (deleteDialog && deleteDialog.open) deleteDialog.close();
  }

  TimerPage.on('delete-task', function (trigger) {
    var id = trigger.getAttribute('data-task-id');
    var task = store.getTasks().filter(function (item) { return item.id === id; })[0];
    if (!task || !deleteDialog) return;

    pendingDeleteId = id;
    if (deleteText) {
      deleteText.textContent = '「' + task.title + '」将从任务清单中移除，它累计的 ' +
        (task.tomatoes || 0) + ' 个番茄记录也会一起删除。今日统计不会回退。';
    }
    deleteDialog.showModal();
  });

  TimerPage.on('cancel-delete', closeDelete);

  if (deleteDialog) {
    deleteDialog.addEventListener('close', function () {
      pendingDeleteId = null;
    });
  }

  if (deleteForm) {
    deleteForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!pendingDeleteId) {
        closeDelete();
        return;
      }
      store.deleteTask(pendingDeleteId);
      closeDelete();

      // 这一行已经从列表里移除，焦点回到添加输入框
      var addInputEl = document.getElementById('new-task');
      if (addInputEl) addInputEl.focus();
    });
  }

  /* ---------- 顶栏的今日统计入口 ---------- */

  // 手机上今日进度在下面，点顶栏的番茄数就滚过去并把焦点交给小标题
  TimerPage.on('open-stats', function () {
    var panel = document.querySelector('[data-role="today-panel"]');
    if (!panel) return;

    var reduceMotion = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });

    var heading = panel.querySelector('.panel__title');
    if (heading) heading.focus({ preventScroll: true });
  });

  /* ---------- 计时器联动 ---------- */

  // 只有自然走完的专注才计入统计；跳过不计番茄，也不计专注时长
  Timer.on('focus-finished', function (payload) {
    if (!payload || !payload.natural) return;
    store.recordFocus(payload.seconds);
  });

  // 跨日滚动：页面开着过零点时，第二天自动从零开始
  Timer.on('tick', function () {
    if (store.ensureDate()) renderAll();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && store.ensureDate()) renderAll();
  });

  /* ---------- 初始化 ---------- */

  var loaded = store.load();
  if (loaded.corrupt && window.console) {
    window.console.warn('[番茄钟] 本地数据无法解析，已备份到 pomodoro.v1.bak 并回到默认数据。');
  }

  // 恢复设置：范围仍由 timer.js 的 validateSettings 说了算，非法则整体回默认
  var applied = Timer.setSettings(store.getSettings());
  if (!applied.ok) Timer.resetSettings();

  Timer.on('settings', function (values) {
    store.setSettings(values);
  });

  renderAll();
})();
