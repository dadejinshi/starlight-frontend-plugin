/* 星夜掌机 · 显示/音频纯逻辑（5.9 模块化）：方向解析/画布变换/滤镜定义/音量钳制。
   不读 settings/localStorage/emu；app.js 负责 DOM 与 emu.setVolume 下发。见 docs/26。 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.XYDisplay = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var LOGICAL = { portrait: { w: 412, h: 915 }, landscape: { w: 915, h: 412 } };

  /* setting: portrait/landscape/auto；auto 按视口宽高，非法一律回竖屏 */
  function resolveOrientation(setting, vw, vh) {
    if (setting === 'portrait' || setting === 'landscape') return setting;
    if (setting === 'auto') return (+vw > +vh) ? 'landscape' : 'portrait';
    return 'portrait';
  }
  /* 画布变换：逻辑尺寸单系数缩放居中；强制方向与视口不一致时 rotate 满尺寸，auto 不旋转 */
  function canvasTransform(orient, vw, vh, setting) {
    var o = orient === 'landscape' ? 'landscape' : 'portrait';
    var size = LOGICAL[o];
    vw = +vw || size.w; vh = +vh || size.h;
    var viewportOrient = vw > vh ? 'landscape' : 'portrait';
    var rotate = 0;
    if ((setting === 'portrait' || setting === 'landscape') && viewportOrient !== o)
      rotate = o === 'landscape' ? 90 : -90;
    var scale = rotate
      ? Math.min(vw / size.h, vh / size.w)
      : Math.min(vw / size.w, vh / size.h);
    return {
      orient: o, w: size.w, h: size.h, scale: scale, rotate: rotate,
      transform: 'translate(-50%,-50%)' + (rotate ? ' rotate(' + rotate + 'deg)' : '') + ' scale(' + scale + ')'
    };
  }

  var FILTERS = {
    nearest: { label: '锐利', imageRendering: 'pixelated', cssFilter: '' },
    smooth: { label: '柔和', imageRendering: 'auto', cssFilter: '' },
    retro: { label: '复古', imageRendering: 'pixelated', cssFilter: 'contrast(1.08) saturate(1.15) sepia(0.18)', scanlines: true }
  };
  function sanitizeFilter(v) { return FILTERS[v] ? v : 'nearest'; }
  function clampBrightness(v) {
    var n = +v;
    if (!isFinite(n)) return 100;
    return Math.max(70, Math.min(130, Math.round(n)));
  }
  /* 有效音量 0-100（emu.setVolume 的 percent 口径）；静音为 0 但保留滑杆值 */
  function effectiveVolume(volume, muted) {
    if (muted === true || muted === '1' || muted === 1) return 0;
    var n = +volume;
    if (!isFinite(n)) return 100;
    return Math.max(0, Math.min(100, Math.round(n)));
  }
  return {
    LOGICAL: LOGICAL, resolveOrientation: resolveOrientation, canvasTransform: canvasTransform,
    FILTERS: FILTERS, sanitizeFilter: sanitizeFilter, clampBrightness: clampBrightness,
    effectiveVolume: effectiveVolume
  };
});
