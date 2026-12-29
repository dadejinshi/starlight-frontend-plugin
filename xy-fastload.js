/* 星夜掌机 · 快速载入模块（6.1）：内核预编译缓存 + 已选游戏本地缓存 + 并行分片读。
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
      var req = global.indexedDB.open('xy-fastload', 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('roms')) db.createObjectStore('roms', { keyPath: 'key' });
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

/* ===== 已选游戏缓存：只存用户手动选的字节（Blob），可清除 ===== */
function romCachePut(name, size, blob) {
  if (!name || !blob || !size) return Promise.resolve(false);
  var key = cacheKey(name, size);
  return idb('roms', 'readwrite', function (s) {
    return s.put({ key: key, name: name, size: size, lastUsed: Date.now(), blob: blob });
  }).then(function (r) {
    if (r === null) return false;
    return idb('roms', 'readonly', function (s) { return s.getAll(); }).then(function (all) {
      var metas = (all || []).map(function (e) { return { key: e.key, size: e.size, lastUsed: e.lastUsed }; });
      var evict = planEvict(metas, key);
      return Promise.all(evict.map(function (k) {
        return idb('roms', 'readwrite', function (s) { return s.delete(k); });
      })).then(function () { return true; });
    });
  }).catch(function () { return false; });
}
function romCacheGet(name, size) { /* size 可为 0：按名字找（空壳只回名字时） */
  return idb('roms', 'readonly', function (s) { return s.getAll(); }).then(function (all) {
    var hit = (all || []).filter(function (e) {
      return e.name === name && (!size || e.size === size) && e.blob;
    }).sort(function (a, b) { return (b.lastUsed || 0) - (a.lastUsed || 0); })[0];
    if (!hit) return null;
    hit.lastUsed = Date.now();
    idb('roms', 'readwrite', function (s) { return s.put(hit); }); /* 刷新最近使用，不等 */
    return hit;
  }).catch(function () { return null; });
}
function romCacheInfo() {
  return idb('roms', 'readonly', function (s) { return s.getAll(); }).then(function (all) {
    var list = all || [];
    return {
      count: list.length,
      bytes: list.reduce(function (s, e) { return s + (e.size || 0); }, 0),
      names: list.map(function (e) { return e.name; })
    };
  }).catch(function () { return { count: 0, bytes: 0, names: [] }; });
}
function romCacheClear() {
  return idb('roms', 'readwrite', function (s) { return s.clear(); })
    .then(function (r) { return r !== null; }).catch(function () { return false; });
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
