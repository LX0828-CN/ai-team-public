/* ==========================================================================
   番茄钟 · 本地存储与今日统计（窗口 03）
   本文件只做数据：localStorage 读写、任务集合、按本地日期归档的今日统计。
   不碰 DOM，不依赖计时器；界面接线在 tasks.js，计时推进在 timer.js。
   ========================================================================== */

(function () {
  'use strict';

  var KEY = 'pomodoro.v1';
  var BACKUP_KEY = 'pomodoro.v1.bak';
  var SCHEMA = 1;
  var HISTORY_LIMIT = 30;
  var TITLE_MAX = 80;
  var GOAL = 8;

  var DEFAULT_SETTINGS = {
    focus: 25,
    shortBreak: 5,
    longBreak: 15,
    interval: 4,
    autoStart: false,
    sound: true,
    notify: false
  };

  var data = null;
  var storageOk = true;
  var memoryText = null;      // localStorage 不可用时，数据只留在当前页面内存里
  var listeners = [];

  /* ---------- 基础工具 ---------- */

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /* 本地日期键，例如 2026-12-08；用本地时间而不是 UTC，避免时区把「今天」算错 */
  function todayKey(when) {
    var d = when instanceof Date ? when : new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function copySettings(value) {
    return {
      focus: value.focus,
      shortBreak: value.shortBreak,
      longBreak: value.longBreak,
      interval: value.interval,
      autoStart: !!value.autoStart,
      sound: !!value.sound,
      notify: !!value.notify
    };
  }

  function copyTask(task) {
    return {
      id: task.id,
      title: task.title,
      tomatoes: task.tomatoes,
      done: task.done,
      doneAt: task.doneAt,
      createdAt: task.createdAt
    };
  }

  function newId() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function rawGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (err) {
      storageOk = false;
      return null;
    }
  }

  function rawSet(key, text) {
    try {
      window.localStorage.setItem(key, text);
      storageOk = true;
      memoryText = text;
      return true;
    } catch (err) {
      storageOk = false;
      memoryText = text;
      return false;
    }
  }

  function emptyState() {
    return {
      v: SCHEMA,
      settings: copySettings(DEFAULT_SETTINGS),
      tasks: [],
      currentTaskId: null,
      stats: { date: todayKey(), tomatoes: 0, focusSeconds: 0, goal: GOAL },
      history: []
    };
  }

  /* ---------- 反序列化：任何脏数据都退化成可用状态 ---------- */

  function normalizeSettings(raw) {
    var out = copySettings(DEFAULT_SETTINGS);
    if (!raw || typeof raw !== 'object') return out;

    ['focus', 'shortBreak', 'longBreak', 'interval'].forEach(function (key) {
      var n = Number(raw[key]);
      // 只校验「是正整数」，具体范围由 timer.js 的 validateSettings 负责，避免两处规则打架
      if (isFinite(n) && n === Math.floor(n) && n > 0) out[key] = n;
    });
    out.autoStart = !!raw.autoStart;
    // 老数据没有这两个字段时按默认值补齐：有提示音，不主动开通知
    out.sound = raw.sound === undefined ? DEFAULT_SETTINGS.sound : !!raw.sound;
    out.notify = raw.notify === undefined ? DEFAULT_SETTINGS.notify : !!raw.notify;
    return out;
  }

  function normalizeTasks(raw) {
    var out = [];
    var seen = {};
    if (!Array.isArray(raw)) return out;

    raw.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var title = String(item.title == null ? '' : item.title).trim();
      if (!title) return;

      var id = String(item.id || '');
      if (!id || seen[id]) id = newId();
      seen[id] = true;

      out.push({
        id: id,
        title: title.slice(0, TITLE_MAX),
        tomatoes: Math.max(0, Math.floor(Number(item.tomatoes) || 0)),
        done: !!item.done,
        doneAt: typeof item.doneAt === 'string' ? item.doneAt : null,
        createdAt: Number(item.createdAt) || Date.now()
      });
    });

    return out;
  }

  function normalizeStats(raw) {
    if (!raw || typeof raw !== 'object') {
      return { date: todayKey(), tomatoes: 0, focusSeconds: 0, goal: GOAL };
    }
    var date = String(raw.date || '');
    return {
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayKey(),
      tomatoes: Math.max(0, Math.floor(Number(raw.tomatoes) || 0)),
      focusSeconds: Math.max(0, Math.round(Number(raw.focusSeconds) || 0)),
      goal: Math.max(1, Math.floor(Number(raw.goal) || GOAL))
    };
  }

  function normalizeHistory(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(function (row) {
        return row && typeof row === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(String(row.date));
      })
      .map(function (row) {
        return {
          date: String(row.date),
          tomatoes: Math.max(0, Math.floor(Number(row.tomatoes) || 0)),
          focusSeconds: Math.max(0, Math.round(Number(row.focusSeconds) || 0)),
          doneTasks: Math.max(0, Math.floor(Number(row.doneTasks) || 0))
        };
      })
      .slice(0, HISTORY_LIMIT);
  }

  function mergeState(raw) {
    var tasks = normalizeTasks(raw.tasks);
    var currentId = raw.currentTaskId ? String(raw.currentTaskId) : null;
    var valid = tasks.some(function (task) {
      return task.id === currentId && !task.done;
    });

    return {
      v: SCHEMA,
      settings: normalizeSettings(raw.settings),
      tasks: tasks,
      currentTaskId: valid ? currentId : null,
      stats: normalizeStats(raw.stats),
      history: normalizeHistory(raw.history)
    };
  }

  /* ---------- 读 / 写 ---------- */

  function persist() {
    rawSet(KEY, JSON.stringify(data));
    return storageOk;
  }

  function notify() {
    listeners.slice().forEach(function (fn) {
      try {
        fn();
      } catch (err) {
        if (window.console) window.console.error(err);
      }
    });
  }

  function ensureLoaded() {
    if (!data) load();
  }

  function load() {
    var text = rawGet(KEY);
    if (!text) text = memoryText;

    var result = { restored: false, corrupt: false };

    if (!text) {
      data = emptyState();
      persist();
      return result;
    }

    var parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      parsed = null;
    }

    if (!parsed || typeof parsed !== 'object' || parsed.v !== SCHEMA) {
      // 先备份原始内容再回默认，避免静默丢用户数据
      rawSet(BACKUP_KEY, text);
      data = emptyState();
      persist();
      result.corrupt = true;
      return result;
    }

    data = mergeState(parsed);
    if (!data.currentTaskId) data.currentTaskId = pickNextIncomplete(null);
    ensureDate();
    persist();
    result.restored = true;
    return result;
  }

  /* ---------- 今日统计 ---------- */

  function countDoneOn(date) {
    return data.tasks.filter(function (task) {
      return task.done && task.doneAt === date;
    }).length;
  }

  /* 跨日滚动：把前一天的数据归档到 history，今天的计数归零 */
  function ensureDate() {
    ensureLoaded();
    var key = todayKey();
    if (data.stats.date === key) return false;

    var old = data.stats;
    data.history.unshift({
      date: old.date,
      tomatoes: old.tomatoes || 0,
      focusSeconds: old.focusSeconds || 0,
      doneTasks: countDoneOn(old.date)
    });
    data.history = data.history.slice(0, HISTORY_LIMIT);

    data.stats = { date: key, tomatoes: 0, focusSeconds: 0, goal: old.goal || GOAL };
    persist();
    return true;
  }

  function getToday() {
    ensureLoaded();
    var key = todayKey();
    var same = data.stats.date === key;
    var seconds = same ? data.stats.focusSeconds : 0;

    return {
      date: key,
      tomatoes: same ? data.stats.tomatoes : 0,
      seconds: seconds,
      minutes: Math.round(seconds / 60),
      doneTasks: countDoneOn(key),
      goal: data.stats.goal || GOAL
    };
  }

  /* 只在专注自然完成时调用；休息阶段不经过这里，所以不计入专注时长 */
  function recordFocus(seconds) {
    ensureLoaded();
    ensureDate();

    var secs = Math.max(0, Math.round(Number(seconds) || 0));
    data.stats.tomatoes += 1;
    data.stats.focusSeconds += secs;

    var current = data.tasks.filter(function (task) {
      return task.id === data.currentTaskId;
    })[0];
    if (current) current.tomatoes = (current.tomatoes || 0) + 1;

    persist();
    notify();
    return getToday();
  }

  /* ---------- 任务 ---------- */

  function cleanTitle(raw) {
    return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  }

  function validateTitle(raw) {
    var title = cleanTitle(raw);
    if (!title) return { ok: false, title: title, error: '任务名称不能为空' };
    if (title.length > TITLE_MAX) {
      return { ok: false, title: title.slice(0, TITLE_MAX), error: '任务名称最多 ' + TITLE_MAX + ' 个字符' };
    }
    return { ok: true, title: title, error: '' };
  }

  function findTask(id) {
    var key = String(id || '');
    return data.tasks.filter(function (task) {
      return task.id === key;
    })[0] || null;
  }

  function pickNextIncomplete(excludeId) {
    for (var i = 0; i < data.tasks.length; i++) {
      var task = data.tasks[i];
      if (task.done || task.id === excludeId) continue;
      return task.id;
    }
    return null;
  }

  function getTasks() {
    ensureLoaded();
    return data.tasks.map(copyTask);
  }

  function getCurrentTaskId() {
    ensureLoaded();
    return data.currentTaskId;
  }

  function getCurrentTask() {
    ensureLoaded();
    var task = findTask(data.currentTaskId);
    return task && !task.done ? copyTask(task) : null;
  }

  function addTask(title) {
    ensureLoaded();
    var checked = validateTitle(title);
    if (!checked.ok) return { ok: false, error: checked.error };

    var task = {
      id: newId(),
      title: checked.title,
      tomatoes: 0,
      done: false,
      doneAt: null,
      createdAt: Date.now()
    };
    data.tasks.push(task);
    if (!data.currentTaskId) data.currentTaskId = task.id;

    persist();
    notify();
    return { ok: true, task: copyTask(task) };
  }

  function renameTask(id, title) {
    ensureLoaded();
    var task = findTask(id);
    if (!task) return { ok: false, error: '任务不存在' };

    var checked = validateTitle(title);
    if (!checked.ok) return { ok: false, error: checked.error };

    task.title = checked.title;
    persist();
    notify();
    return { ok: true, task: copyTask(task) };
  }

  function deleteTask(id) {
    ensureLoaded();
    var task = findTask(id);
    if (!task) return { ok: false, error: '任务不存在' };

    data.tasks = data.tasks.filter(function (item) {
      return item.id !== task.id;
    });
    if (data.currentTaskId === task.id) data.currentTaskId = pickNextIncomplete(task.id);

    persist();
    notify();
    return { ok: true };
  }

  function selectTask(id) {
    ensureLoaded();
    var task = findTask(id);
    if (!task) return { ok: false, error: '任务不存在' };
    if (task.done) return { ok: false, error: '已完成的任务不能再选为当前' };

    data.currentTaskId = task.id;
    persist();
    notify();
    return { ok: true };
  }

  function setTaskDone(id, done) {
    ensureLoaded();
    ensureDate();

    var task = findTask(id);
    if (!task) return { ok: false, error: '任务不存在' };

    task.done = !!done;
    task.doneAt = task.done ? todayKey() : null;

    // 当前任务被勾选完成时，自动切到下一个未完成的任务，避免计时器停在已完成项上
    if (task.done && data.currentTaskId === task.id) {
      data.currentTaskId = pickNextIncomplete(task.id);
    }

    persist();
    notify();
    return { ok: true, task: copyTask(task) };
  }

  /* ---------- 设置 ---------- */

  function getSettings() {
    ensureLoaded();
    return copySettings(data.settings);
  }

  function setSettings(values) {
    ensureLoaded();
    data.settings = normalizeSettings(values);
    persist();
    notify();
    return getSettings();
  }

  /* ---------- 对外接口 ---------- */

  window.PomodoroStore = {
    load: load,
    subscribe: function (fn) {
      listeners.push(fn);
    },
    todayKey: todayKey,
    ensureDate: ensureDate,
    getToday: getToday,
    getHistory: function () {
      ensureLoaded();
      return data.history.map(function (row) { return {
        date: row.date,
        tomatoes: row.tomatoes,
        focusSeconds: row.focusSeconds,
        doneTasks: row.doneTasks
      }; });
    },
    recordFocus: recordFocus,
    getTasks: getTasks,
    getCurrentTask: getCurrentTask,
    getCurrentTaskId: getCurrentTaskId,
    addTask: addTask,
    renameTask: renameTask,
    deleteTask: deleteTask,
    selectTask: selectTask,
    setTaskDone: setTaskDone,
    getSettings: getSettings,
    setSettings: setSettings,
    isStorageAvailable: function () {
      ensureLoaded();
      return storageOk;
    }
  };
})();
