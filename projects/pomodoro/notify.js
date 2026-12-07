/* ==========================================================================
   番茄钟 · 提醒（窗口 04）
   提示音用 WebAudio 现场合成，不引入音频文件；桌面通知只在用户主动打开开关
   并授权后才发，且只在页面切到后台时发。任何一步失败都只是「没有提醒」，
   never 影响计时——本文件不改计时状态，也不做任何写入。
   ========================================================================== */

(function () {
  'use strict';

  var Timer = window.PomodoroTimer;
  if (!Timer) return;

  var PHASE_LABEL = {
    'focus': '专注',
    'short-break': '短休息',
    'long-break': '长休息'
  };

  var AudioCtor = window.AudioContext || window.webkitAudioContext;
  var audioCtx = null;

  /* ---------- 提示音 ---------- */

  function getAudio() {
    if (!AudioCtor) return null;
    if (audioCtx) return audioCtx;
    try {
      audioCtx = new AudioCtor();
    } catch (err) {
      audioCtx = null;
    }
    return audioCtx;
  }

  /* 浏览器要求音频上下文由用户操作唤醒，否则会是 suspended 状态 */
  function unlockAudio() {
    var ctx = getAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        var pending = ctx.resume();
        if (pending && typeof pending.catch === 'function') pending.catch(function () {});
      } catch (err) { /* 自动播放策略拦截：静音即可，不影响计时 */ }
    }
  }

  function tone(ctx, frequency, startAt, duration) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.14, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.03);
  }

  /* 专注结束 → 两声下行（该歇了）；休息结束 → 两声上行（回来干活） */
  function playChime(toFocus) {
    var ctx = getAudio();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume();
      var now = ctx.currentTime + 0.02;
      if (toFocus) {
        tone(ctx, 587.33, now, 0.16);
        tone(ctx, 880.00, now + 0.18, 0.22);
      } else {
        tone(ctx, 880.00, now, 0.16);
        tone(ctx, 587.33, now + 0.18, 0.24);
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- 桌面通知 ---------- */

  function hasNotification() {
    return 'Notification' in window && window.Notification;
  }

  function permissionState() {
    if (!hasNotification()) return 'unsupported';
    try {
      return window.Notification.permission || 'default';
    } catch (err) {
      return 'denied';
    }
  }

  function sendNotification(title, body) {
    if (permissionState() !== 'granted') return false;
    try {
      var notice = new window.Notification(title, {
        body: body,
        tag: 'pomodoro-phase',   // 同一个 tag 只留最新一条，避免堆叠
        silent: true             // 声音由本文件的提示音负责，不重复响
      });
      notice.onclick = function () {
        try {
          window.focus();
          notice.close();
        } catch (err) { /* 关不掉也无所谓 */ }
      };
      window.setTimeout(function () {
        try { notice.close(); } catch (err) {}
      }, 8000);
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- 设置面板里的「桌面通知」开关 ---------- */

  var settingsDialog = document.getElementById('settings');
  var notifyInput = settingsDialog
    ? settingsDialog.querySelector('input[name="notify"]')
    : null;
  var hint = settingsDialog
    ? settingsDialog.querySelector('[data-role="notify-hint"]')
    : null;
  var defaultHint = hint ? hint.textContent : '';

  function setHint(text) {
    if (!hint) return;
    hint.textContent = text || defaultHint;
  }

  function afterPermission(state) {
    if (!notifyInput) return;
    if (state === 'granted') {
      notifyInput.checked = true;
      setHint('已获得通知权限；页面在后台时才会弹出');
      return;
    }
    // 拒绝授权时把开关退回关闭，并在旁边说明原因；计时逻辑不受影响
    notifyInput.checked = false;
    setHint(state === 'denied'
      ? '通知权限被拒绝，提醒不会弹出；可在地址栏的网站权限里重新开启'
      : '没有拿到通知权限，通知开关已关闭；计时照常');
  }

  function requestPermission() {
    if (!hasNotification()) return;
    if (permissionState() === 'granted') {
      setHint('已获得通知权限；页面在后台时才会弹出');
      return;
    }

    var settled = false;
    function settle(state) {
      if (settled) return;
      settled = true;
      afterPermission(state);
    }

    // 新版浏览器返回 Promise；老版 Safari 只支持回调，先试 Promise 再退回调，
    // 避免同一处权限请求被调用两次
    var promise = null;
    try {
      promise = window.Notification.requestPermission();
    } catch (err) {
      promise = null;
    }

    if (promise && typeof promise.then === 'function') {
      promise.then(
        function (state) { settle(state || permissionState()); },
        function () { settle('denied'); }
      );
      return;
    }

    try {
      window.Notification.requestPermission(function (state) {
        settle(state || permissionState());
      });
    } catch (err) {
      settle(permissionState());
    }
  }

  function setupSwitch() {
    if (!notifyInput) return;

    if (!hasNotification()) {
      notifyInput.checked = false;
      notifyInput.disabled = true;
      setHint('当前浏览器不支持桌面通知，计时与任务不受影响');
      return;
    }

    if (permissionState() === 'denied') {
      setHint('通知权限已被拒绝，可在地址栏的网站权限里重新开启');
    }

    notifyInput.addEventListener('change', function () {
      if (!notifyInput.checked) {
        setHint('');
        return;
      }
      // 权限请求必须发生在用户操作里，所以放在 change 而不是保存时
      requestPermission();
    });
  }

  /* ---------- 阶段结束：按设置提醒 ---------- */

  Timer.on('phase-finished', function (payload) {
    if (!payload || !payload.natural) return;   // 手动跳过不打扰

    var settings = Timer.getSettings();
    var toFocus = payload.next === 'focus';

    if (settings.sound) playChime(toFocus);

    if (settings.notify && document.hidden) {
      var minutes = Math.round((payload.nextSeconds || 0) / 60);
      sendNotification(
        toFocus ? '休息结束，继续专注' : '专注结束，休息一下',
        '接下来是' + PHASE_LABEL[payload.next] + (minutes > 0 ? ' ' + minutes + ' 分钟' : '')
      );
    }
  });

  /* ---------- 初始化 ---------- */

  document.addEventListener('pointerdown', unlockAudio, true);
  document.addEventListener('keydown', unlockAudio, true);

  setupSwitch();

  window.PomodoroNotify = {
    playChime: playChime,
    notify: sendNotification,
    permissionState: permissionState,
    requestPermission: requestPermission
  };
})();
