/* ==========================================================================
   番茄钟 · 页面组件脚本（窗口 01，窗口 03 补齐任务行操作）
   本文件只负责「把状态渲染成界面」和「把点击/勾选转成 action 事件」。
   计时状态机在 timer.js，数据与统计在 store.js，任务交互在 tasks.js。
   ========================================================================== */

(function () {
  'use strict';

  var PHASES = {
    'focus':        { label: '专注' },
    'short-break':  { label: '短休息' },
    'long-break':   { label: '长休息' }
  };

  var handlers = {};

  /* 任务行内的图标按钮：静态 SVG，不含任何用户数据 */
  var ICONS = {
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
          '<path d="M4.5 19.5h4L19 9a2.1 2.1 0 0 0-3-3L4.5 17.5v2z" fill="none" ' +
          'stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />' +
          '<path d="M14.8 7.2l2 2" fill="none" stroke="currentColor" stroke-width="1.7" />' +
          '</svg>',
    remove: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
            '<path d="M5.5 7h13M9.5 7V5.2h5V7M7.2 7l.8 11.3a1.6 1.6 0 0 0 1.6 1.5h4.8a1.6 1.6 0 0 0 1.6-1.5L16.8 7" ' +
            'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />' +
            '</svg>'
  };

  function role(name) {
    return document.querySelector('[data-role="' + name + '"]');
  }

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatTime(totalSeconds) {
    var s = Math.max(0, Math.round(totalSeconds));
    var hours = Math.floor(s / 3600);
    var minutes = Math.floor((s % 3600) / 60);
    var seconds = s % 60;
    if (hours > 0) {
      return hours + ':' + pad(minutes) + ':' + pad(seconds);
    }
    return pad(minutes) + ':' + pad(seconds);
  }

  function formatToday() {
    try {
      var now = new Date();
      var day = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(now);
      var week = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(now);
      return day + ' ' + week;
    } catch (err) {
      return '';
    }
  }

  var TimerPage = {
    /* 阶段：focus | short-break | long-break —— 同时切换整页主题色 */
    setPhase: function (phase) {
      var conf = PHASES[phase] || PHASES.focus;
      document.body.setAttribute('data-phase', phase);
      var badge = role('phase-name');
      if (badge) badge.textContent = conf.label;
    },

    /* 状态：idle | running | paused —— 决定表盘透明度与状态标签 */
    setStatus: function (status, text) {
      var map = {
        idle: '准备开始',
        running: '计时中',
        paused: '已暂停'
      };
      document.body.setAttribute('data-status', status);
      var label = role('status-label');
      if (label) label.textContent = text || map[status] || map.idle;
    },

    /* 剩余时间与进度环 */
    setRemaining: function (remainingSeconds, totalSeconds) {
      var time = role('time');
      if (time) time.textContent = formatTime(remainingSeconds);

      var total = totalSeconds > 0 ? totalSeconds : 1;
      var ratio = Math.min(1, Math.max(0, remainingSeconds / total));
      document.documentElement.style.setProperty('--ring-progress', String(ratio));

      // 满环或空环时改用平头端点：圆头在同一位置首尾相接会叠出一处凸起
      var ring = document.querySelector('.dial__progress');
      if (ring) ring.classList.toggle('dial__progress--seamless', ratio >= 0.999 || ratio <= 0.001);
    },

    /* 轮次提示，例如「第 2 轮 · 距长休息 2 个番茄」 */
    setRound: function (round, untilLongBreak) {
      var hint = role('round');
      if (!hint) return;
      if (typeof untilLongBreak === 'number' && untilLongBreak > 0) {
        hint.textContent = '第 ' + round + ' 轮 · 距长休息 ' + untilLongBreak + ' 个番茄';
      } else {
        hint.textContent = '第 ' + round + ' 轮';
      }
    },

    setCurrentTask: function (title) {
      var node = role('current-task');
      if (node) node.textContent = title || '未选择任务';
    },

    /* 任务列表渲染（纯展示，不负责增删改） */
    setTasks: function (tasks) {
      var list = role('task-list');
      var empty = role('task-empty');
      var count = role('task-count');
      if (!list) return;

      list.textContent = '';
      (tasks || []).forEach(function (task) {
        var item = document.createElement('li');
        item.className = 'task-item';
        item.setAttribute('data-task-id', task.id);
        if (task.current) item.className += ' task-item--current';
        if (task.done) item.className += ' task-item--done';

        var checkHit = document.createElement('label');
        checkHit.className = 'task-item__check-hit';

        var check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'task-item__check';
        check.checked = !!task.done;
        check.setAttribute('data-task-id', task.id);
        check.setAttribute('data-task-toggle', '');
        check.setAttribute('aria-label', '完成任务：' + task.title);
        checkHit.appendChild(check);

        var body = document.createElement('div');
        body.className = 'task-item__body';

        var title = document.createElement('span');
        title.className = 'task-item__title';
        title.textContent = task.title;

        var foot = document.createElement('div');
        foot.className = 'task-item__foot';

        var meta = document.createElement('span');
        meta.className = 'task-item__meta';
        meta.textContent = (task.tomatoes || 0) + ' 个番茄';

        var actions = document.createElement('div');
        actions.className = 'task-item__actions';

        var pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'task-item__pick';
        pick.textContent = task.current ? '进行中' : (task.done ? '已完成' : '选为当前');
        pick.disabled = !!task.current || !!task.done;
        pick.setAttribute('data-action', 'select-task');
        pick.setAttribute('data-task-id', task.id);
        pick.setAttribute('aria-label', (task.current ? '当前任务：' : '选为当前任务：') + task.title);

        var edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'icon-btn icon-btn--sm';
        edit.innerHTML = ICONS.edit;
        edit.setAttribute('data-action', 'edit-task');
        edit.setAttribute('data-task-id', task.id);
        edit.setAttribute('aria-label', '编辑任务：' + task.title);
        edit.title = '编辑';

        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'icon-btn icon-btn--sm icon-btn--sm-danger';
        remove.innerHTML = ICONS.remove;
        remove.setAttribute('data-action', 'delete-task');
        remove.setAttribute('data-task-id', task.id);
        remove.setAttribute('aria-label', '删除任务：' + task.title);
        remove.title = '删除';

        actions.appendChild(pick);
        actions.appendChild(edit);
        actions.appendChild(remove);

        foot.appendChild(meta);
        foot.appendChild(actions);
        body.appendChild(title);
        body.appendChild(foot);

        item.appendChild(checkHit);
        item.appendChild(body);
        list.appendChild(item);
      });

      var len = (tasks || []).length;
      if (count) count.textContent = len + ' 项';
      if (empty) empty.hidden = len > 0;
    },

    /* 今日统计：tomatoes / minutes / doneTasks / goal */
    setToday: function (data) {
      var d = data || {};
      var tomatoes = d.tomatoes || 0;
      var goal = d.goal || 8;

      if (role('topbar-tomatoes')) role('topbar-tomatoes').textContent = String(tomatoes);
      if (role('stat-tomatoes')) role('stat-tomatoes').textContent = String(tomatoes);

      var minutes = role('stat-minutes');
      if (minutes) {
        minutes.textContent = String(d.minutes || 0);
        if (!minutes.querySelector('.stat__unit')) {
          var unit = document.createElement('span');
          unit.className = 'stat__unit';
          unit.textContent = '分钟';
          minutes.appendChild(unit);
        }
      }

      if (role('stat-done')) role('stat-done').textContent = String(d.doneTasks || 0);
      if (role('today-date')) role('today-date').textContent = d.date || formatToday();
      if (role('goal-count')) role('goal-count').textContent = tomatoes + ' / ' + goal;

      var bar = role('goal-bar');
      if (bar) {
        bar.setAttribute('aria-valuemax', String(goal));
        bar.setAttribute('aria-valuenow', String(Math.min(tomatoes, goal)));
        bar.setAttribute('aria-valuetext', '已完成 ' + tomatoes + ' 个番茄，目标 ' + goal + ' 个');
      }
      document.documentElement.style.setProperty(
        '--goal-progress', String(Math.min(1, goal > 0 ? tomatoes / goal : 0))
      );
    },

    /* 读屏播报：只播报状态变化（开始/暂停/换阶段），不播报每秒倒计时。
       先清空再写入，保证连续两次相同文案也会被重新朗读。 */
    announce: function (text) {
      var node = role('sr-status');
      if (!node || !text) return;
      node.textContent = '';
      window.setTimeout(function () {
        node.textContent = text;
      }, 40);
    },

    /* 注册交互回调：window 02 起用 TimerPage.on('start', fn) 接管逻辑 */
    on: function (action, handler) {
      handlers[action] = handler;
    },

    /* 供后续窗口直接拿到某个 action 对应的元素 */
    element: function (action) {
      return document.querySelector('[data-action="' + action + '"]');
    },

    /* 时间格式化，计时器与页面标题共用一套规则 */
    formatTime: formatTime
  };

  /* 事件委托：把 data-action 点击转成回调，避免后续窗口反复改 DOM 绑定 */
  document.addEventListener('click', function (event) {
    var trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    var action = trigger.getAttribute('data-action');
    var handler = handlers[action];
    if (handler) handler(trigger, event);
  });

  document.addEventListener('submit', function (event) {
    var form = event.target.closest('[data-role="add-task-form"]');
    if (!form) return;
    event.preventDefault();
    var handler = handlers['add-task'];
    if (handler) handler(form, event);
  });

  /* 任务勾选走 change 而不是 click：键盘空格、label 点击都能覆盖 */
  document.addEventListener('change', function (event) {
    var box = event.target.closest('[data-task-toggle]');
    if (!box) return;
    var handler = handlers['toggle-task'];
    if (handler) handler(box, event);
  });

  document.documentElement.style.setProperty('--ring-progress', String(1));

  // 初始渲染：默认 25 分钟专注阶段；真实任务与统计由 store.js / tasks.js 载入后覆盖
  TimerPage.setPhase('focus');
  TimerPage.setStatus('idle');
  TimerPage.setRemaining(25 * 60, 25 * 60);
  TimerPage.setRound(1, 4);
  TimerPage.setCurrentTask(null);
  TimerPage.setTasks([]);
  TimerPage.setToday({ tomatoes: 0, minutes: 0, doneTasks: 0, goal: 8 });

  window.TimerPage = TimerPage;
})();
