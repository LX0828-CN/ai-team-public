/* ==========================================================================
   番茄钟 · 计时状态机与设置（窗口 02，窗口 04 补提醒设置与读屏播报）
   本文件负责：计时推进（基于截止时间，切后台不漂移）、阶段循环、
   设置面板与范围校验，并把状态变化同步到窗口 01 的渲染组件。
   任务管理、本地持久化与今日统计属于窗口 03；提示音/通知由 notify.js 消费
   本文件发出的 phase-finished 事件。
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
    autoStart: false,
    sound: true,      // 提示音默认开：不依赖权限，静音设备上也不会出错
    notify: false     // 通知默认关：必须先由用户在设置里打开并授权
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
      autoStart: !!source.autoStart,
      sound: !!source.sound,
      notify: !!source.notify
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

  /* ---------- 读屏文案 ---------- */

  /* 85 → 「1 分 25 秒」，1500 → 「25 分钟」 */
  function durationText(seconds) {
    var total = Math.max(0, Math.round(seconds));
    var minutes = Math.floor(total / 60);
    var rest = total % 60;
    if (minutes === 0) return rest + ' 秒';
    if (rest === 0) return minutes + ' 分钟';
    return minutes + ' 分 ' + rest + ' 秒';
  }

  function minutesText(minutes) {
    return Math.max(0, Math.round(minutes)) + ' 分钟';
  }

  /* 只在状态变化时播报；每秒倒计时不播报，避免读屏被刷屏 */
  function announce(text) {
    if (window.TimerPage && TimerPage.announce) {
      TimerPage.announce(text);
      return;
    }
    var node = document.querySelector('[data-role="sr-status"]');
    if (node) node.textContent = text;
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
    var finishedSeconds = state.total;

    if (finished === 'focus') {
      state.focusDone += 1;
      // 带上本阶段实际秒数，统计按真实时长累加，而不是事后反推
      emit('focus-finished', {
        natural: natural,
        focusDone: state.focusDone,
        seconds: finishedSeconds
      });
    }

    var isLongBreak = finished === 'focus' && state.focusDone % settings.interval === 0;
    var next = finished === 'focus'
      ? (isLongBreak ? 'long-break' : 'short-break')
      : 'focus';

    enterPhase(next);

    // 阶段切换的统一出口：通知与提示音只响应自然结束，跳过不打扰
    emit('phase-finished', {
      finished: finished,
      next: next,
      natural: natural,
      seconds: finishedSeconds,
      nextSeconds: state.total,
      focusDone: state.focusDone
    });

    announce((natural ? PHASE_LABEL[finished] + '结束，' : '已跳过' + PHASE_LABEL[finished] + '，') +
      '接下来是' + PHASE_LABEL[next] + ' ' + minutesText(state.total / 60));

    emit('tick');
  }

  /* ---------- 控制 ---------- */

  function start() {
    if (state.status === 'running') return;
    var resuming = state.status === 'paused';
    if (state.remaining <= 0) state.remaining = state.total;
    state.status = 'running';
    deadline = Date.now() + state.remaining * 1000;
    startTicker();
    emit('status');
    emit('tick');
    announce((resuming ? '继续' : '开始') + PHASE_LABEL[state.phase] +
      '，剩余 ' + durationText(state.remaining));
  }

  function pause() {
    if (state.status !== 'running') return;
    state.remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    state.status = 'paused';
    stopTicker();
    emit('status');
    emit('tick');
    announce('已暂停，剩余 ' + durationText(state.remaining));
  }

  function reset() {
    stopTicker();
    state.status = 'idle';
    state.total = phaseSeconds(state.phase);
    state.remaining = state.total;
    emit('status');
    emit('tick');
    announce('已重置为' + PHASE_LABEL[state.phase] + ' ' + minutesText(state.total / 60));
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
    settings.sound = !!raw.sound;
    settings.notify = !!raw.notify;

    // 只在未开始时立即套用新时长；运行/暂停中保持当前阶段的总时长不变，
    // 新时长从下一阶段生效。这样进度环比例和统计记录的秒数都对应真实走过的一段。
    if (state.status === 'idle') {
      state.total = phaseSeconds(state.phase);
      state.remaining = state.total;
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
    form.elements.sound.checked = !!values.sound;
    form.elements.notify.checked = !!values.notify;
  }

  function readForm() {
    return {
      focus: form.elements.focus.value,
      shortBreak: form.elements.shortBreak.value,
      longBreak: form.elements.longBreak.value,
      interval: form.elements.interval.value,
      autoStart: form.elements.autoStart.checked,
      sound: form.elements.sound.checked,
      notify: form.elements.notify.checked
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
