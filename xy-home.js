/* 星夜掌机 · 首页插件目录纯逻辑（6.2）：真插件目录 + 与空壳状态合并 + 搜索 + 最近排序 + 入口映射。
   红线：不读 settings/localStorage/emu/DOM，只吃参数吐结果，Node 可单测（evidence/test_plugin62_home.mjs）。
   目录只收已做出的真插件；没做出的（如小说阅读器）不放占位卡，做出后再加一行。 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.XYHome = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* 真插件目录：id/name/description/versionName 与各插件 manifest/目录条目一致；
     entry 是点卡去向（pick=本插件选游戏页，plugins=插件管理页，不假装能直开别的插件）；
     icon 是字形（不引图片素材）。顺序即未用过时的默认序。 */
  var CATALOG = [
    { id: 'gba-frontend', name: 'GBA 前端', description: '横竖屏掌机前端 · 1989 造型',
      versionName: '6.3', entry: 'pick', icon: '✦' },
    { id: 'gba-accel', name: 'GBA 加速版', description: '竖屏掌机前端 · 自写加速版：画面快进，音乐补偿开时保持1倍、关时直通随速',
      versionName: '加速版1.1', entry: 'plugins', icon: '»' },
    { id: 'tvbox-compat', name: 'TVBox兼容', description: '导入自备TVBox配置：采集站分类/详情/搜索+直播，不内置源，爬虫站不执行',
      versionName: 'TVBox兼容1.0', entry: 'plugins', icon: '▣' }
  ];

  function catalog() { /* 回副本，外面改了不污染目录 */
    return CATALOG.map(function (p) {
      return { id: p.id, name: p.name, description: p.description,
               versionName: p.versionName, entry: p.entry, icon: p.icon };
    });
  }

  function boolOr(v, d) { return typeof v === 'boolean' ? v : d; }

  /* 合并：目录打底，空壳 Shell.listPlugins() 的状态覆盖
     installed/enabled/current/hasUpdate/versionName（给了才覆盖）；
     目录外的真插件（空壳报的）也保留，入口一律去插件管理页。
     无空壳信息时：本插件视为已装/启用/当前，其余视为未装（不假装已装）。 */
  function mergePlugins(shellList) {
    var shell = Array.isArray(shellList) ? shellList : [];
    var byId = {};
    shell.forEach(function (p) { if (p && p.id) byId[String(p.id)] = p; });
    var out = catalog().map(function (p) {
      var s = byId[p.id];
      var self = p.id === 'gba-frontend';
      p.installed = s ? boolOr(s.installed, self) : self;
      p.enabled = s ? boolOr(s.enabled, self) : self;
      p.current = s ? boolOr(s.current, self) : self;
      p.hasUpdate = s ? boolOr(s.hasUpdate, false) : false;
      if (s && s.versionName) p.versionName = String(s.versionName);
      p.fromShell = !!s;
      return p;
    });
    shell.forEach(function (p) {
      if (!p || !p.id || CATALOG.some(function (c) { return c.id === String(p.id); })) return;
      out.push({
        id: String(p.id),
        name: String(p.name || p.id),
        description: String(p.description || ''),
        versionName: p.versionName ? String(p.versionName) : '-',
        entry: 'plugins',
        icon: '✦',
        installed: boolOr(p.installed, true),
        enabled: boolOr(p.enabled, true),
        current: boolOr(p.current, false),
        hasUpdate: boolOr(p.hasUpdate, false),
        fromShell: true
      });
    });
    return out;
  }

  function normalize(s) {
    return String(s == null ? '' : s).normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
  }

  /* 搜索过滤：名/id/简介任一含关键词（多词 AND）；空词回全表。不改原数组。 */
  function filterPlugins(list, query) {
    var q = normalize(query);
    var arr = Array.isArray(list) ? list.slice() : [];
    if (!q) return arr;
    var tokens = q.split(' ');
    return arr.filter(function (p) {
      var hay = normalize((p.name || '') + ' ' + (p.id || '') + ' ' + (p.description || ''));
      return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
    });
  }

  /* 最近使用映射清洗：只留有限正数时间戳，坏值丢弃（防坏存档把排序弄乱）。 */
  function sanitizeLastUsed(map) {
    var out = {};
    if (!map || typeof map !== 'object' || Array.isArray(map)) return out;
    Object.keys(map).forEach(function (k) {
      var v = +map[k];
      if (isFinite(v) && v > 0) out[k] = v;
    });
    return out;
  }

  /* 最近排序：用过的按时间新→旧在前，没用过的保持传入（目录）序跟在后面。稳定、不改原数组。 */
  function sortRecent(list, lastUsed) {
    var used = sanitizeLastUsed(lastUsed);
    return (Array.isArray(list) ? list.slice() : [])
      .map(function (p, i) { return { p: p, i: i, t: used[p.id] || 0 }; })
      .sort(function (a, b) { return (b.t - a.t) || (a.i - b.i); })
      .map(function (x) { return x.p; });
  }

  /* 入口映射：只有本插件能直进选游戏页，其余一律去插件管理页看状态/装卸，不假装能直开。 */
  function entryFor(pluginOrId) {
    var id = pluginOrId && typeof pluginOrId === 'object' ? pluginOrId.id : pluginOrId;
    return id === 'gba-frontend' ? 'pick' : 'plugins';
  }

  /* 点卡记最近使用：回新映射（不改传入的），时间由调用方给（模块不读时钟也行，缺省用现在）。 */
  function touchLastUsed(map, id, ts) {
    var out = sanitizeLastUsed(map);
    if (id) out[String(id)] = +ts > 0 ? +ts : Date.now();
    return out;
  }

  /* 首页一站式：合并 → 搜索过滤 → 最近排序。 */
  function homeList(shellList, query, lastUsed) {
    return sortRecent(filterPlugins(mergePlugins(shellList), query), lastUsed);
  }

  return {
    catalog: catalog,
    mergePlugins: mergePlugins,
    filterPlugins: filterPlugins,
    sortRecent: sortRecent,
    sanitizeLastUsed: sanitizeLastUsed,
    touchLastUsed: touchLastUsed,
    entryFor: entryFor,
    homeList: homeList
  };
});
