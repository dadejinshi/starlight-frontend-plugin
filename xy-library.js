/* 星夜掌机 · 游戏库纯逻辑（5.9 模块化）：不读 settings/localStorage/emu，只吃参数吐结果。
   维修地图见 docs/26-模块边界与维修地图.md */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.XYLibrary = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var SORTS = ['recent', 'name', 'added'];
  var collator = null;
  try { collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' }); } catch (e) {}

  function normalize(s) {
    return String(s == null ? '' : s).normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
  }
  function tokens(query) {
    var q = normalize(query);
    return q ? q.split(' ') : [];
  }
  /* 多词 AND：每个词都要在 displayName+fileName 里出现 */
  function matches(entry, query) {
    var ts = tokens(query);
    if (!ts.length) return true;
    var hay = normalize((entry && entry.displayName || '') + ' ' + (entry && entry.fileName || ''));
    return ts.every(function (t) { return hay.indexOf(t) >= 0; });
  }
  function nameCmp(a, b) {
    var an = String(a && a.displayName || ''), bn = String(b && b.displayName || '');
    var c = collator ? collator.compare(an, bn) : (an < bn ? -1 : an > bn ? 1 : 0);
    if (c) return c;
    var ai = String(a && a.id || ''), bi = String(b && b.id || '');
    return ai < bi ? -1 : ai > bi ? 1 : 0;
  }
  /* 收藏分区（favPin 开时收藏在前）→ 排序档位 → 中文名 → id 兜底，保证全序稳定 */
  function compare(a, b, prefs) {
    var p = sanitizePrefs(prefs);
    if (p.favPin) {
      var fa = a && a.favorite ? 0 : 1, fb = b && b.favorite ? 0 : 1;
      if (fa !== fb) return fa - fb;
    }
    var c = 0;
    if (p.sort === 'recent') c = (+(b && b.lastPlayedAt) || 0) - (+(a && a.lastPlayedAt) || 0);
    else if (p.sort === 'added') c = (+(b && b.addedAt) || 0) - (+(a && a.addedAt) || 0);
    if (c) return c;
    return nameCmp(a, b);
  }
  /* 白名单校验：只认 sort/favPin/favOnly，非法回默认（最近游玩/收藏置顶开/只看收藏关） */
  function sanitizePrefs(raw) {
    var o = raw;
    if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { o = null; } }
    if (!o || typeof o !== 'object') o = {};
    return {
      sort: SORTS.indexOf(o.sort) >= 0 ? o.sort : 'recent',
      favPin: o.favPin === undefined ? true : !!o.favPin,
      favOnly: !!o.favOnly
    };
  }
  /* 条目形状清洗：存储被写坏/旧版残留时过滤坏条目防渲染白屏。
     只留已知字段的新对象；id/fileName 必须是非空字符串（id 数字转字符串），
     displayName 缺失按文件名去扩展名补，数值字段非法回 0，favorite 转布尔；
     id 或 fileName 重复只留首条（收藏/删除/逐游戏档案都靠它俩定位）。 */
  function sanitizeEntries(raw) {
    if (!Array.isArray(raw)) return [];
    var seenId = new Set(), seenFile = new Set(), out = [];
    raw.forEach(function (e) {
      if (!e || typeof e !== 'object' || Array.isArray(e)) return;
      var id = (typeof e.id === 'string' || typeof e.id === 'number') ? String(e.id).trim() : '';
      var fileName = typeof e.fileName === 'string' ? e.fileName.trim() : '';
      if (!id || !fileName || seenId.has(id) || seenFile.has(fileName)) return;
      seenId.add(id); seenFile.add(fileName);
      var num = function (v) { v = +v; return isFinite(v) && v > 0 ? v : 0; };
      var displayName = typeof e.displayName === 'string' && e.displayName.trim()
        ? e.displayName : fileName.replace(/\.[^.]+$/, '');
      out.push({
        id: id, fileName: fileName, displayName: displayName,
        sizeBytes: num(e.sizeBytes), addedAt: num(e.addedAt),
        lastPlayedAt: num(e.lastPlayedAt), favorite: !!e.favorite
      });
    });
    return out;
  }
  /* 视图：过滤+排序出新数组，不改存储顺序、不改条目 */
  function visible(entries, prefs, query) {
    var p = sanitizePrefs(prefs);
    var list = (Array.isArray(entries) ? entries : []).filter(function (e) {
      if (p.favOnly && !(e && e.favorite)) return false;
      return matches(e, query);
    });
    list.sort(function (a, b) { return compare(a, b, p); });
    return list;
  }
  return { SORTS: SORTS, normalize: normalize, matches: matches, compare: compare, visible: visible, sanitizePrefs: sanitizePrefs, sanitizeEntries: sanitizeEntries };
});
