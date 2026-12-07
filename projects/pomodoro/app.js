/* ==========================================================================
   番茄钟 · 页面组件脚本（窗口 01）
   本文件只负责「把状态渲染成界面」和「把按钮点击转成 action 事件」。
   计时状态机、阶段循环、设置面板、任务持久化与统计属于后续窗口，
   因此这里不含任何计时推进逻辑；窗口 02 只需调用 TimerPage 的方法。
   ========================================================================== */

(function () {
  'use strict';

  var PHASES = {
    'focus':        { label: '专注' },
    'short-break':  { label: '短休息' },
    'long-break':   { label: '长休息' }
  };

  // 窗口 01 仅用于验证多任务列表在窄屏下的换行与截断表现；
  // 窗口 03 接入真实任务数据后应删除这段示例。
  var SAMPLE_TASKS = [
    { id: 'demo-1', title: '写项目周报', tomatoes: 2, done: false, current: true },
    { id: 'demo-2', title: '重构计时器状态机', tomatoes: 0, done: false, current: false },
    { id: 'demo-3', title: '整理会议记录并同步给团队', tomatoes: 1, done: true, current: false }
  ];

  var handlers = {};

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
      return new Intl.DateTimeFormat('zh-CN', {
        month: 'long',
        day: 'numeric',
        weekday: 'short'
      }).format(new Date());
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
        if (task.current) item.className += ' task-item--current';
        if (task.done) item.className += ' task-item--done';

        var checkHit = document.createElement('label');
        checkHit.className = 'task-item__check-hit';

        var check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'task-item__check';
        check.checked = !!task.done;
        check.setAttribute('data-task-id', task.id);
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

        var pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'task-item__pick';
        pick.textContent = task.current ? '进行中' : '选为当前';
        pick.disabled = !!task.current;
        pick.setAttribute('data-action', 'select-task');
        pick.setAttribute('data-task-id', task.id);
        pick.setAttribute('aria-label', (task.current ? '当前任务：' : '选为当前任务：') + task.title);

        foot.appendChild(meta);
        foot.appendChild(pick);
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
      if (bar) bar.setAttribute('aria-valuenow', String(Math.min(tomatoes, goal)));
      document.documentElement.style.setProperty(
        '--goal-progress', String(Math.min(1, goal > 0 ? tomatoes / goal : 0))
      );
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

  document.documentElement.style.setProperty('--ring-progress', String(1));

  // 初始渲染：默认 25 分钟专注阶段（真实计时的推进由窗口 02 实现）
  TimerPage.setPhase('focus');
  TimerPage.setStatus('idle');
  TimerPage.setRemaining(25 * 60, 25 * 60);
  TimerPage.setRound(1, 4);
  TimerPage.setCurrentTask(null);
  TimerPage.setTasks(SAMPLE_TASKS);
  TimerPage.setToday({ tomatoes: 0, minutes: 0, doneTasks: 0, goal: 8 });

  window.TimerPage = TimerPage;
})();
