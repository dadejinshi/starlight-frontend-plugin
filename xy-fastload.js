/* 星夜掌机 · 快速载入模块（7.7）：内核预编译缓存 + 已选游戏本地缓存 + 并行分片读。
   7.7 内存铁律：禁止 getAll() 读全部 ROM Blob（上限 3 个/128MB，峰值会杀 WebView）；
   ROM 按 key 单读，元数据走独立 romMeta 仓（只存 key/name/size/lastUsed），淘汰/统计只读 meta。
   红线：只缓存用户手动选过的文件（不扫手机、不联网）；缓存可清除、占用明示（app.js 选游戏页）；
   本模块任何失败都静默降级为原路径，绝不挡住进游戏。纯逻辑（分片/淘汰/键/格式化）可单测。 */
(function (global) {
'use strict';
var CHUNK = 8 * 1024 * 1024;              /* 32MB 只分 4 片并行读，少往返 */
var ROM_MAX_COUNT = 3, ROM_MAX_BYTES = 128 * 1024 * 1024; /* 本地缓存上限，超了按最久没玩淘汰 */

function chunkPlan(total, chunkSize) {
  var size = chunkSize || CHUNK, plan = [], off = 0;
  if (!(total > 0)) return plan;
  while (off < total) { var end = Math.min(off + size, total); plan.push([off, end]); off = end; }
  return plan;
}
function cacheKey(name, size) { return String(name || '') + '|' + (size || 0); }
function fmtBytes(n) {
  if (!n) return '0MB';
  if (n < 1048576) return Math.max(1, Math.round(n / 1024)) + 'KB';
  return (Math.round(n / 1048576 * 10) / 10) + 'MB';
}
/* entries:[{key,size,lastUsed}] → 要淘汰的 key 列表（保留 keepKey，按最久没用先删） */
function planEvict(entries, keepKey, maxCount, maxBytes) {
  var list = (entries || []).slice().sort(function (a, b) { return (a.lastUsed || 0) - (b.lastUsed || 0); });
  var total = list.reduce(function (s, e) { return s + (e.size || 0); }, 0), out = [];
  for (var i = 0; i < list.length && (list.length - out.length > (maxCount || ROM_MAX_COUNT) || total > (maxBytes || ROM_MAX_BYTES)); i++) {
    if (list[i].key === keepKey) continue;
    out.push(list[i].key); total -= list[i].size || 0;
  }
  return out;
}
/* 并行分片读：source={size,slice(a,b)->{arrayBuffer()}} 或 Uint8Array；返回按序 Uint8Array[] */
function readChunksParallel(source, chunkSize) {
  if (source instanceof Uint8Array) {
    return Promise.resolve(chunkPlan(source.length, chunkSize).map(function (p) { return source.subarray(p[0], p[1]); }));
  }
  var plan = chunkPlan(source.size, chunkSize);
  return Promise.all(plan.map(function (p) {
    return source.slice(p[0], p[1]).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }));
}

/* ===== IndexedDB（失败一律降级，不抛给游戏流程） ===== */
var dbPromise = null;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise(function (resolve) {
    try {
      if (!global.indexedDB) return resolve(null);
      var req = global.indexedDB.open('xy-fastload', 2);
      req.onupgradeneeded = function () {
        var db = req.result, tx = req.transaction;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('roms')) db.createObjectStore('roms', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('romMeta')) db.createObjectStore('romMeta', { keyPath: 'key' });
        /* 老库迁移：游标逐条把元数据抄进 romMeta（一次只碰一个 Blob，峰值不叠加） */
        try {
          var meta = tx.objectStore('romMeta'), cur = tx.objectStore('roms').openCursor();
          cur.onsuccess = function () {
            var c = cur.result;
            if (!c) return;
            var e = c.value || {};
            if (e.key) meta.put({ key: e.key, name: e.name, size: e.size, lastUsed: e.lastUsed || 0 });
            c.continue();
          };
        } catch (e) {}
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { resolve(null); };
      req.onblocked = function () { resolve(null); };
    } catch (e) { resolve(null); }
  });
  return dbPromise;
}
function idb(store, mode, fn) {
  return openDb().then(function (db) {
    if (!db) return null;
    return new Promise(function (resolve) {
      try {
        var tx = db.transaction(store, mode), req = fn(tx.objectStore(store));
        if (!req) { tx.oncomplete = function () { resolve(true); }; tx.onerror = function () { resolve(null); }; return; }
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }).catch(function () { return null; });
}

function idbTx(stores, mode, fn) { /* 跨仓事务（roms+romMeta 同步增删）；fn 抛错/失败一律降级 null */
  return openDb().then(function (db) {
    if (!db) return null;
    return new Promise(function (resolve) {
      try {
        var tx = db.transaction(stores, mode), done = false;
        function fin(v) { if (!done) { done = true; resolve(v); } }
        tx.oncomplete = function () { fin(true); };
        tx.onerror = function () { fin(null); };
        tx.onabort = function () { fin(null); };
        fn(tx);
      } catch (e) { resolve(null); }
    });
  }).catch(function () { return null; });
}
function metaAll() { /* 只读元数据仓（无 Blob），淘汰/统计/按名查找都走这里 */
  return idb('romMeta', 'readonly', function (s) { return s.getAll(); })
    .then(function (all) { return all || []; }).catch(function () { return []; });
}
function rebuildMetaIfNeeded() { /* meta 空但 roms 有货（迁移异常兜底）：游标逐条重建，一次一个 Blob */
  return metaAll().then(function (metas) {
    if (metas.length) return metas;
    return idb('roms', 'readonly', function (s) { return s.count(); }).then(function (n) {
      if (!n) return metas;
      return idbTx(['roms', 'romMeta'], 'readwrite', function (tx) {
        var meta = tx.objectStore('romMeta'), cur = tx.objectStore('roms').openCursor();
        cur.onsuccess = function () {
          var c = cur.result;
          if (!c) return;
          var e = c.value || {};
          if (e.key) meta.put({ key: e.key, name: e.name, size: e.size, lastUsed: e.lastUsed || 0 });
          c.continue();
        };
      }).then(function () { return metaAll(); });
    });
  }).catch(function () { return []; });
}

/* ===== 已选游戏缓存：只存用户手动选的字节（Blob），可清除 ===== */
function romCachePut(name, size, blob) {
  if (!name || !blob || !size) return Promise.resolve(false);
  var key = cacheKey(name, size), now = Date.now();
  return idbTx(['roms', 'romMeta'], 'readwrite', function (tx) {
    tx.objectStore('roms').put({ key: key, name: name, size: size, lastUsed: now, blob: blob });
    tx.objectStore('romMeta').put({ key: key, name: name, size: size, lastUsed: now });
  }).then(function (r) {
    if (r === null) return false;
    return metaAll().then(function (metas) { /* 淘汰只读 meta，不碰任何 Blob */
      var evict = planEvict(metas, key);
      if (!evict.length) return true;
      return idbTx(['roms', 'romMeta'], 'readwrite', function (tx) {
        evict.forEach(function (k) {
          tx.objectStore('roms').delete(k);
          tx.objectStore('romMeta').delete(k);
        });
      }).then(function () { return true; });
    });
  }).catch(function () { return false; });
}
function romCacheGet(name, size) { /* size 可为 0：按名字找（空壳只回名字时）。全程最多读 1 个 Blob */
  function touchMeta(m) { /* 刷新最近使用只写 meta，绝不重写 ROM Blob */
    if (m) idb('romMeta', 'readwrite', function (s) {
      return s.put({ key: m.key, name: m.name, size: m.size, lastUsed: Date.now() });
    });
  }
  function byKey(key, metaHint) {
    return idb('roms', 'readonly', function (s) { return s.get(key); }).then(function (hit) {
      if (!hit || !hit.blob || hit.name !== name) return null;
      touchMeta(metaHint || hit);
      return hit;
    });
  }
  var direct = size ? byKey(cacheKey(name, size), null) : Promise.resolve(null);
  return direct.then(function (hit) {
    if (hit) return hit;
    /* 按名找（zip 存的是解出字节、大小与 zip 不同，也走这里）：先查 meta 定位 key，再按 key 单读 */
    return rebuildMetaIfNeeded().then(function (metas) {
      var m = metas.filter(function (e) { return e.name === name; })
        .sort(function (a, b) { return (b.lastUsed || 0) - (a.lastUsed || 0); })[0];
      return m ? byKey(m.key, m) : null;
    });
  }).catch(function () { return null; });
}
function romCacheInfo() { /* 只读 meta 统计，不读 Blob */
  return rebuildMetaIfNeeded().then(function (list) {
    return {
      count: list.length,
      bytes: list.reduce(function (s, e) { return s + (e.size || 0); }, 0),
      names: list.map(function (e) { return e.name; })
    };
  }).catch(function () { return { count: 0, bytes: 0, names: [] }; });
}
function romCacheClear() {
  return idbTx(['roms', 'romMeta'], 'readwrite', function (tx) {
    tx.objectStore('roms').clear();
    tx.objectStore('romMeta').clear();
  }).then(function (r) { return r !== null; }).catch(function () { return false; });
}

/* ===== 内核预编译缓存：编译好的 WebAssembly.Module 存 IDB，下次直接实例化 =====
   存不下 Module 的 WebView 退存 wasm 字节（仍省网络/文件读）；全失败退原 streaming 路径。 */
function wasmInstantiate(url, versionKey) {
  return function (imports, successCallback) {
    var key = 'wasmModule:' + versionKey;
    function done(instance) { successCallback(instance); }
    function fromBytes(bytes, tag) {
      global.__xyWasmCache = tag;
      return global.WebAssembly.compile(bytes).then(function (mod) {
        idb('kv', 'readwrite', function (s) { return s.put(mod, key); }).then(function (r) {
          if (r === null) idb('kv', 'readwrite', function (s) { return s.put({ bytes: bytes }, key); });
        });
        return global.WebAssembly.instantiate(mod, imports);
      }).then(done);
    }
    idb('kv', 'readonly', function (s) { return s.get(key); }).then(function (hit) {
      if (hit && typeof WebAssembly !== 'undefined' && hit instanceof WebAssembly.Module) {
        global.__xyWasmCache = 'hit-module';
        return WebAssembly.instantiate(hit, imports).then(done);
      }
      if (hit && hit.bytes) return fromBytes(hit.bytes, 'hit-bytes');
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error('wasm fetch ' + r.status);
        return r.arrayBuffer();
      }).then(function (bytes) { return fromBytes(bytes, 'miss-compile'); });
    }).catch(function () {
      /* 兜底原路径：streaming 实例化；再失败交给上层启动超时+重试，不静默黑屏 */
      global.__xyWasmCache = 'fallback-streaming';
      if (global.WebAssembly && WebAssembly.instantiateStreaming) {
        WebAssembly.instantiateStreaming(fetch(url), imports)
          .then(function (r) { done(r.instance); })
          .catch(function () {
            fetch(url).then(function (r) { return r.arrayBuffer(); })
              .then(function (b) { return WebAssembly.instantiate(b, imports); })
              .then(function (r) { done(r.instance); }).catch(function () {});
          });
      }
    });
    return {}; /* Emscripten 约定：导出稍后经 successCallback 填入 */
  };
}

global.XYFastLoad = {
  CHUNK: CHUNK, ROM_MAX_COUNT: ROM_MAX_COUNT, ROM_MAX_BYTES: ROM_MAX_BYTES,
  chunkPlan: chunkPlan, cacheKey: cacheKey, fmtBytes: fmtBytes, planEvict: planEvict,
  readChunksParallel: readChunksParallel,
  romCachePut: romCachePut, romCacheGet: romCacheGet, romCacheInfo: romCacheInfo, romCacheClear: romCacheClear,
  wasmInstantiate: wasmInstantiate
};
})(typeof window !== 'undefined' ? window : globalThis);
