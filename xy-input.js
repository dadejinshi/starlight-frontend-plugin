/* 星夜掌机 · 输入纯逻辑（5.9 模块化）：多来源引用计数/连发相位/键盘/手柄映射。
   不读 settings/localStorage/emu；app.js 负责事件绑定与唯一 emuKey 出口。见 docs/26。 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.XYInput = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var KEYS = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'B', 'L', 'R', 'SELECT', 'START'];

  /* 多来源引用计数：source 形如 touch:<pointerId> / kbd:<code> / pad:<index>:<key>。
     同一键多个来源按住只算一次意图，全部松开才算抬起，防多指/键盘手柄互相误抬。 */
  function createState() { return { bySource: new Map(), counts: new Map() }; }
  function isPressed(state, key) { return (state.counts.get(key) || 0) > 0; }
  function intentKeys(state) { return KEYS.filter(function (k) { return isPressed(state, k); }); }
  function press(state, source, key) {
    if (KEYS.indexOf(key) < 0) return false;
    var set = state.bySource.get(source);
    if (!set) { set = new Set(); state.bySource.set(source, set); }
    if (set.has(key)) return false;
    set.add(key);
    state.counts.set(key, (state.counts.get(key) || 0) + 1);
    return true;
  }
  function release(state, source, key) {
    var set = state.bySource.get(source);
    if (!set || !set.has(key)) return false;
    set.delete(key);
    if (!set.size) state.bySource.delete(source);
    var n = (state.counts.get(key) || 0) - 1;
    if (n <= 0) state.counts.delete(key); else state.counts.set(key, n);
    return true;
  }
  function releaseSource(state, source) {
    var set = state.bySource.get(source);
    if (!set) return [];
    var keys = Array.from(set);
    keys.forEach(function (k) { release(state, source, k); });
    return keys;
  }
  function releasePrefix(state, prefix) {
    var keys = [];
    Array.from(state.bySource.keys()).forEach(function (src) {
      if (src.indexOf(prefix) === 0) releaseSource(state, src).forEach(function (k) {
        if (keys.indexOf(k) < 0) keys.push(k);
      });
    });
    return keys;
  }
  function clear(state) {
    var keys = intentKeys(state);
    state.bySource.clear(); state.counts.clear();
    return keys;
  }

  /* 连发：周期档位 10/6/4「帧」，占空 50%，按下立即通。
     真实时间相位 turboPhaseMs：周期 = 帧数*16.67ms，按墙钟算，120Hz 屏不翻倍；
     turboPhase(frame) 保留帧数口径（60Hz 等价）供对照/旧测。 */
  var TURBO_PERIODS = [10, 6, 4];
  var TURBO_FRAME_MS = 16.67;
  function sanitizeTurboPeriod(p) { p = +p; return TURBO_PERIODS.indexOf(p) >= 0 ? p : 6; }
  function turboPhase(frame, period) {
    var per = sanitizeTurboPeriod(period);
    var f = Math.max(0, Math.floor(+frame) || 0);
    return (f % per) < per / 2;
  }
  function turboPhaseMs(elapsedMs, period) {
    var perMs = sanitizeTurboPeriod(period) * TURBO_FRAME_MS;
    var t = Math.max(0, +elapsedMs || 0);
    return (t % perMs) < perMs / 2;
  }

  /* 键盘 e.code 映射（Escape 由 app.js 处理菜单/微调，不进游戏键） */
  var KEYBOARD_MAP = {
    ArrowUp: 'UP', KeyW: 'UP', ArrowDown: 'DOWN', KeyS: 'DOWN',
    ArrowLeft: 'LEFT', KeyA: 'LEFT', ArrowRight: 'RIGHT', KeyD: 'RIGHT',
    KeyX: 'A', KeyK: 'A', KeyZ: 'B', KeyJ: 'B',
    KeyQ: 'L', KeyE: 'R', Enter: 'START', ShiftLeft: 'SELECT', ShiftRight: 'SELECT'
  };
  function keyboardKey(code) { return KEYBOARD_MAP[code] || null; }

  /* 手柄标准映射：十字 12-15、0/3=A、1/2=B、4/6=L、5/7=R、8/9=Select/Start。
     扳机 6/7 只认模拟量 value>0.5、忽略 pressed（部分手柄轻触即 pressed=true，认它会误触 L/R） */
  var GAMEPAD_BUTTONS = { 12: 'UP', 13: 'DOWN', 14: 'LEFT', 15: 'RIGHT', 0: 'A', 3: 'A', 1: 'B', 2: 'B', 4: 'L', 6: 'L', 5: 'R', 7: 'R', 8: 'SELECT', 9: 'START' };
  var GAMEPAD_TRIGGERS = { 6: true, 7: true };
  /* 左摇杆迟滞：>0.50 触发、<0.35 释放，中间保持上次状态防抖 */
  function axisKeys(prev, x, y) {
    var out = new Set();
    function axis(val, neg, pos) {
      if (val > 0.50) out.add(pos);
      else if (val < -0.50) out.add(neg);
      else if (Math.abs(val) >= 0.35 && prev) {
        if (prev.has(pos) && val > 0) out.add(pos);
        if (prev.has(neg) && val < 0) out.add(neg);
      }
    }
    axis(+x || 0, 'LEFT', 'RIGHT');
    axis(+y || 0, 'UP', 'DOWN');
    return out;
  }
  function gamepadSnapshot(pad, prevAxis) {
    var keys = new Set();
    var buttons = (pad && pad.buttons) || [];
    Object.keys(GAMEPAD_BUTTONS).forEach(function (i) {
      var b = buttons[+i];
      if (!b) return;
      var down = GAMEPAD_TRIGGERS[i] ? (+b.value || 0) > 0.5
        : (b.pressed || (+b.value || 0) > 0.5);
      if (down) keys.add(GAMEPAD_BUTTONS[i]);
    });
    var axes = (pad && pad.axes) || [];
    var axis = axisKeys(prevAxis, axes[0], axes[1]);
    axis.forEach(function (k) { keys.add(k); });
    return { keys: keys, axis: axis };
  }

  return {
    KEYS: KEYS, createState: createState, isPressed: isPressed, intentKeys: intentKeys,
    press: press, release: release, releaseSource: releaseSource, releasePrefix: releasePrefix, clear: clear,
    TURBO_PERIODS: TURBO_PERIODS, TURBO_FRAME_MS: TURBO_FRAME_MS,
    sanitizeTurboPeriod: sanitizeTurboPeriod, turboPhase: turboPhase, turboPhaseMs: turboPhaseMs,
    KEYBOARD_MAP: KEYBOARD_MAP, keyboardKey: keyboardKey,
    GAMEPAD_BUTTONS: GAMEPAD_BUTTONS, GAMEPAD_TRIGGERS: GAMEPAD_TRIGGERS,
    axisKeys: axisKeys, gamepadSnapshot: gamepadSnapshot
  };
});
