/* ==========================================================================
   番茄钟 · 计时状态机与设置（窗口 02）
   本文件负责：计时推进（基于截止时间，切后台不漂移）、阶段循环、
   设置面板与范围校验，并把状态变化同步到窗口 01 的渲染组件。
   任务管理、本地持久化与今日统计属于窗口 03；提示音/通知属于窗口 04。
   ========================================================================== */

(function () {
  'use strict';

  /* ---------- 设置定义 ---------- */

  var SETTING_LIMITS = {
    focus:      { min: 1, max: 90, unit: '分钟', label: '专注时长' },
    shortBreak: { min: 1, max: 30, unit: '分钟', label: '短休息时长' },
    longBreak:  { min: 5, max: 60, unit: '分钟', label: '长休息时长' },
    interval:   { min: 2, max: 8,  unit: '个',   label: '长休息间隔' }
  };

  var DEFAULT_SETTINGS = {
    focus: 25,
    shortBreak: 5,
    longBreak: 15,
    interval: 4,
    autoStart: false
  };

  var PHASE_KEY = {
    'focus': 'focus',
    'short-break': 'shortBreak',
    'long-break': 'longBreak'
  };

  var PHASE_LABEL = {
    'focus': '专注',
    'short-break': '短休息',
    'long-break': '长休息'
  };

  /* ---------- 状态 ---------- */

  var settings = copySettings(DEFAULT_SETTINGS);

  var state = {
    phase: 'focus',     // focus | short-break | long-break
    status: 'idle',     // idle | running | paused
    total: 0,           // 当前阶段总秒数
    remaining: 0,       // 剩余秒数
    focusDone: 0        // 已完成的专注数，决定短/长休息与轮次
  };

  var deadline = 0;     // 运行中的结束时间戳（毫秒）
  var ticker = null;
  var listeners = {};

  function copySettings(source) {
    return {
      focus: source.focus,
      shortBreak: source.shortBreak,
      longBreak: source.longBreak,
      interval: source.interval,
      autoStart: !!source.autoStart
    };
  }

  function phaseSeconds(phase) {
    return Math.round(settings[PHASE_KEY[phase]] * 60);
  }

  function emit(type, payload) {
    (listeners[type] || []).forEach(function (fn) { fn(payload); });
  }

  function on(type, handler) {
    (listeners[type] = listeners[type] || []).push(handler);
  }

  function stopTicker() {
    if (ticker !== null) {
      clearInterval(ticker);
      ticker = null;
    }
  }

  function startTicker() {
    stopTicker();
    ticker = setInterval(tick, 200);
  }

  function tick() {
    var left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    if (left !== state.remaining) {
      state.remaining = left;
      emit('tick');
    }
    if (Date.now() >= deadline) {
      finishPhase(true);
    }
  }

  function enterPhase(phase) {
    state.phase = phase;
    state.total = phaseSeconds(phase);
    state.remaining = state.total;

    if (settings.autoStart) {
      state.status = 'running';
      deadline = Date.now() + state.total * 1000;
      startTicker();
    } else {
      state.status = 'idle';
      stopTicker();
    }

    emit('phase', { phase: state.phase });
  }

  /* natural = 计时自然走完；false 表示用户跳过 */
  function finishPhase(natural) {
    stopTicker();
    var finished = state.phase;

    if (finished === 'focus') {
      state.focusDone += 1;
      emit('focus-finished', { natural: natural, focusDone: state.focusDone });

      var isLongBreak = state.focusDone % settings.interval === 0;
      enterPhase(isLongBreak ? 'long-break' : 'short-break');
    } else {
      enterPhase('focus');
    }

    emit('tick');
  }

  /* ---------- 控制 ---------- */

  function start() {
    if (state.status === 'running') return;
    if (state.remaining <= 0) state.remaining = state.total;
    state.status = 'running';
    deadline = Date.now() + state.remaining * 1000;
    startTicker();
    emit('status');
    emit('tick');
  }

  function pause() {
    if (state.status !== 'running') return;
    state.remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    state.status = 'paused';
    stopTicker();
    emit('status');
    emit('tick');
  }

  function reset() {
    stopTicker();
    state.status = 'idle';
    state.total = phaseSeconds(state.phase);
    state.remaining = state.total;
    emit('status');
    emit('tick');
  }

  function skip() {
    finishPhase(false);
  }

  /* ---------- 设置 ---------- */

  function validateSettings(raw) {
    var errors = [];

    Object.keys(SETTING_LIMITS).forEach(function (key) {
      var limits = SETTING_LIMITS[key];
      var value = raw[key];
      var text = (value === null || value === undefined) ? '' : String(value).trim();

      if (text === '') {
        errors.push(limits.label + '不能为空');
        return;
      }
      if (!/^-?\d+$/.test(text)) {
        errors.push(limits.label + '必须是整数');
        return;
      }
      var number = Number(text);
      if (number < limits.min || number > limits.max) {
        errors.push(limits.label + '需在 ' + limits.min + '–' + limits.max + ' ' + limits.unit + '之间');
      }
    });

    return errors;
  }

  function setSettings(raw) {
    var errors = validateSettings(raw);
    if (errors.length) return { ok: false, errors: errors };

    settings.focus = Number(raw.focus);
    settings.shortBreak = Number(raw.shortBreak);
    settings.longBreak = Number(raw.longBreak);
    settings.interval = Number(raw.interval);
    settings.autoStart = !!raw.autoStart;

    // 当前阶段尚未开始时，按新时长重置显示；运行/暂停中保留正在走的倒计时
    state.total = phaseSeconds(state.phase);
    if (state.status === 'idle') {
      state.remaining = state.total;
    } else if (state.remaining > state.total) {
      state.remaining = state.total;
      if (state.status === 'running') deadline = Date.now() + state.remaining * 1000;
    }

    emit('settings', copySettings(settings));
    emit('tick');
    return { ok: true, errors: [] };
  }

  /* ---------- 渲染同步 ---------- */

  function statusText() {
    if (state.status === 'running') return '计时中';
    if (state.status === 'paused') return '已暂停';
    return state.phase === 'focus' ? '准备开始' : '开始休息';
  }

  function updateControls() {
    var startBtn = TimerPage.element('start');
    var pauseBtn = TimerPage.element('pause');

    if (startBtn) {
      startBtn.textContent = state.status === 'running'
        ? '计时中'
        : (state.status === 'paused' ? '继续' : '开始');
      startBtn.disabled = state.status === 'running';
    }
    if (pauseBtn) {
      pauseBtn.disabled = state.status !== 'running';
    }
  }

  function render() {
    TimerPage.setPhase(state.phase);
    TimerPage.setStatus(state.status, statusText());
    TimerPage.setRemaining(state.remaining, state.total);

    var interval = settings.interval;
    var round = Math.floor(state.focusDone / interval) + 1;
    var untilLongBreak = interval - (state.focusDone % interval);
    TimerPage.setRound(round, untilLongBreak);

    updateControls();

    document.title = state.status === 'running'
      ? TimerPage.formatTime(state.remaining) + ' · ' + PHASE_LABEL[state.phase]
      : '番茄钟 · 专注计时';
  }

  on('tick', render);
  on('status', render);
  on('phase', render);
  on('settings', render);

  /* ---------- 设置面板 ---------- */

  var dialog = document.getElementById('settings');
  var form = dialog ? dialog.querySelector('[data-role="settings-form"]') : null;
  var errorBox = dialog ? dialog.querySelector('[data-role="settings-error"]') : null;

  function showError(message) {
    if (!errorBox) return;
    if (!message) {
      errorBox.hidden = true;
      errorBox.textContent = '';
      return;
    }
    errorBox.hidden = false;
    errorBox.textContent = message;
  }

  function fillForm(values) {
    if (!form) return;
    form.elements.focus.value = values.focus;
    form.elements.shortBreak.value = values.shortBreak;
    form.elements.longBreak.value = values.longBreak;
    form.elements.interval.value = values.interval;
    form.elements.autoStart.checked = !!values.autoStart;
  }

  function readForm() {
    return {
      focus: form.elements.focus.value,
      shortBreak: form.elements.shortBreak.value,
      longBreak: form.elements.longBreak.value,
      interval: form.elements.interval.value,
      autoStart: form.elements.autoStart.checked
    };
  }

  function openSettings() {
    if (!dialog) return;
    fillForm(settings);
    showError('');
    dialog.showModal();
  }

  function closeSettings() {
    if (dialog && dialog.open) dialog.close();
  }

  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var result = setSettings(readForm());
      if (!result.ok) {
        showError(result.errors.join('；'));
        return;
      }
      showError('');
      closeSettings();
    });
  }

  TimerPage.on('start', start);
  TimerPage.on('pause', pause);
  TimerPage.on('reset', reset);
  TimerPage.on('skip', skip);
  TimerPage.on('open-settings', openSettings);
  TimerPage.on('close-settings', closeSettings);
  TimerPage.on('reset-settings', function () {
    setSettings(DEFAULT_SETTINGS);
    fillForm(settings);
    showError('');
  });

  /* ---------- 初始化 ---------- */

  state.total = phaseSeconds('focus');
  state.remaining = state.total;
  render();

  window.PomodoroTimer = {
    start: start,
    pause: pause,
    reset: reset,
    skip: skip,
    on: on,
    getState: function () {
      return {
        phase: state.phase,
        status: state.status,
        remaining: state.remaining,
        total: state.total,
        focusDone: state.focusDone
      };
    },
    getSettings: function () { return copySettings(settings); },
    setSettings: setSettings,
    validateSettings: validateSettings,
    resetSettings: function () { setSettings(DEFAULT_SETTINGS); }
  };
})();
