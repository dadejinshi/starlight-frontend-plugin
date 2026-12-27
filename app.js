(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var hasShell=!!window.Shell;
var DEFAULT_REPO='https://raw.githubusercontent.com/dadejinshi/starlight-frontend-plugin/main/index.json';
var MANIFEST_URL='https://raw.githubusercontent.com/dadejinshi/starlight-frontend-plugin/main/manifest.json';
var CURRENT_CODE=19,CURRENT_NAME='5.7';
var THEMES=[['classic-gray','经典灰','#cfccc2'],['starlight-black','星夜黑','#16203a'],['cream','米白','#efe3c8'],['transparent','透明壳','#9fc8ae']];
var ORIENTS=[['portrait','竖屏'],['landscape','横屏'],['auto','自动']];
var KEYSIZES=[['small','小'],['medium','中'],['large','大']];
var UPDATES=[['auto','自动更新'],['wifi','仅 Wi-Fi'],['manual','手动检查']];
var KEY_LABELS={UP:'上',DOWN:'下',LEFT:'左',RIGHT:'右',A:'A',B:'B',L:'L',R:'R',SELECT:'Select',START:'Start'};
var CHIN={FAST_FORWARD:'快进',SAVE:'存档',LOAD:'读档',ROTATE:'横竖屏'};
var TUNE_DEFAULTS={keyScale:'100',keyOpacity:'100',screenScale:'100',speedGear:'2',orientation:'portrait',showKeyHint:'1',keyVibrate:'0'};
var settings={theme:'classic-gray',orientation:'portrait',keySize:'medium',speedGear:'2',keyOpacity:'100',screenScale:'100',keyScale:'100',showKeyHint:'1',keyVibrate:'0',updateMode:'auto',repoUrl:DEFAULT_REPO};
var currentPage='home',gbaSetFrom='settings',selectedFileName=null,selectedFile=null,pressed=new Set(),chinTimer=null,lastShown='';
var emu=null,emuStarting=false,ffOn=false,gameRunning=false;
var pages={};['onboarding','home','plugins','settings','gba-settings','pick','game','cheats'].forEach(function(n){pages[n]=$('page-'+n)});

function getSetting(k,d){try{if(hasShell&&Shell.getSetting)return Shell.getSetting(k,d)||d;var v=localStorage.getItem('xy.'+k);return v===null?d:v}catch(e){return d}}
function setSetting(k,v){try{if(hasShell&&Shell.setSetting)Shell.setSetting(k,String(v));else localStorage.setItem('xy.'+k,String(v))}catch(e){}}
function toast(msg){var t=$('toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(t._h);t._h=setTimeout(function(){t.classList.add('hidden')},2200)}

function applySettings(){
 document.body.dataset.theme=settings.theme;
 document.body.dataset.keysize=settings.keySize;
 $('repoInput').value=settings.repoUrl;
 renderOpts($('setTheme'),THEMES,'theme',true);
 document.body.style.setProperty('--key-opacity',(+effectiveSetting('keyOpacity')||100)/100);
 document.body.style.setProperty('--screen-scale',(+effectiveSetting('screenScale')||100)/100);
 document.body.style.setProperty('--ks',(+effectiveSetting('keyScale')||100)/100);
 if($('gbaSettingsList'))renderGbaSettings();
 renderOpts($('setUpdateMode'),UPDATES,'updateMode');
}
function renderOpts(box,opts,key,swatch){
 box.innerHTML='';
 opts.forEach(function(o){
  var b=document.createElement('button');b.className='opt'+(settings[key]===o[0]?' on':'');
  b.innerHTML=(swatch?'<span class="sw" style="background:'+o[2]+'"></span>':'')+o[1];
  b.onclick=function(){settings[key]=o[0];setSetting(key,o[0]);if(key==='keySize'){settings.keyScale=o[0]==='small'?'88':o[0]==='large'?'112':'100';setSetting('keyScale',settings.keyScale)}applySettings();if(obStep<4)renderOb()};
  box.appendChild(b);
 });
}

/* GBA 插件设置声明项：加一项只改这里，渲染与存取自动跟 */
var ICONS={
 key:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="7" width="18" height="11" rx="2"/><path d="M7 11h.01M11 11h.01M15 11h.01M7 15h10"/></svg>',
 speed:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l6 7-6 7M12 5l6 7-6 7"/></svg>',
 orient:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>',
 opacity:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="12" r="6"/><circle cx="16" cy="12" r="6"/></svg>',
 screen:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M9 21h6"/></svg>'};
var GBA_SETTINGS=[
 {key:'keySize',icon:'key',title:'按键大小',desc:'十字、A/B、L/R 整体放大或缩小',opts:KEYSIZES},
 {key:'speedGear',icon:'speed',title:'快进档位',desc:'点下巴条「快进」时的倍速；当前开源内核快进时音乐会随之变速，加速不变调以后自研内核再做',opts:[['2','2 倍'],['3','3 倍'],['4','4 倍']]},
 {key:'orientation',icon:'orient',title:'方向',desc:'默认竖屏 1989 造型，横屏造型后续插件更新',opts:ORIENTS},
 {key:'keyOpacity',icon:'opacity',title:'按键透明度',desc:'按键半透明时能透出机身纹理',opts:[['70','70%'],['85','85%'],['100','不透明']]},
 {key:'screenScale',icon:'screen',title:'画面大小',desc:'画面在屏幕框内的占比，始终保持 3:2',opts:[['92','92%'],['96','96%'],['100','满框']]}
];
function renderGbaSettings(){
 var box=$('gbaSettingsList');box.innerHTML='';
 GBA_SETTINGS.forEach(function(item){
  var card=document.createElement('section');card.className='set-card';
  card.innerHTML='<div class="set-head">'+ICONS[item.icon]+'<div><div class="set-title">'+item.title+'</div><p class="set-desc">'+item.desc+'</p></div></div><div class="opt-grid"></div>';
  renderOpts(card.querySelector('.opt-grid'),item.opts,item.key);
  box.appendChild(card);
 });
}
function loadSettings(){Object.keys(settings).forEach(function(k){settings[k]=getSetting(k,settings[k])})}
/* 设置三层覆盖、只存差异：全局(shell.*) → 插件(settings) → 逐游戏(game.<名>.<key>)，下层没设用上层 */
function gameOverrideKey(k){return 'game.'+(selectedFileName||'').replace(/\.[^.]+$/,'')+'.'+k}
function effectiveSetting(k){
 if(selectedFileName){var v=getSetting(gameOverrideKey(k),'');if(v!=='')return v}
 return settings[k];
}
function setGameOverride(k,v){ /* v='' 清除差异、回落插件层 */
 if(!selectedFileName)return;
 setSetting(gameOverrideKey(k),v==null?'':String(v));
}
/* P0 条目模型：只存元数据不存ROM字节，id稳定挂档案/金手指 */
function loadEntries(){try{var d=JSON.parse(getSetting('game.entries',''));if(Array.isArray(d))return d}catch(e){}return[]}
function saveEntries(l){setSetting('game.entries',JSON.stringify(l))}
function upsertEntry(name,size){
 var l=loadEntries(),e=l.filter(function(x){return x.fileName===name})[0];
 if(!e){e={id:'g'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),fileName:name,displayName:name.replace(/\.[^.]+$/,''),sizeBytes:size||0,addedAt:Date.now(),lastPlayedAt:0,favorite:false};l.unshift(e)}
 e.lastPlayedAt=Date.now();saveEntries(l);renderLibrary();return e;
}
function renderLibrary(){
 var box=$('gameLibrary');if(!box)return;var l=loadEntries();
 box.innerHTML=l.length?l.map(function(e){return '<div class="sub-card"><div class="sub-main"><b>'+esc(e.displayName)+'</b><p class="sub-url">'+esc(e.fileName)+' · '+(e.sizeBytes?Math.round(e.sizeBytes/1048576*10)/10+'MB':'大小未知')+'</p></div><button class="mini-btn" data-entry-fav="'+e.id+'">'+(e.favorite?'★':'☆')+'</button><button class="mini-btn" data-entry-del="'+e.id+'">删除</button></div>'}).join(''):'<p class="note">还没游戏条目，手动选文件后自动建条目。</p>';
 box.querySelectorAll('[data-entry-fav]').forEach(function(b){b.onclick=function(){var a=loadEntries(),e=a.filter(function(x){return x.id===b.dataset.entryFav})[0];if(e)e.favorite=!e.favorite;saveEntries(a);renderLibrary()}});
 box.querySelectorAll('[data-entry-del]').forEach(function(b){b.onclick=function(){if(!confirm('删除条目记录？不删原文件，逐游戏设置保留。'))return;saveEntries(loadEntries().filter(function(x){return x.id!==b.dataset.entryDel}));renderLibrary()}});
}
function renderGameProfile(){
 var box=$('gameProfile');if(!box)return;
 if(!selectedFileName){box.innerHTML='<section class="set-card"><div class="set-title">逐游戏档案</div><p class="set-desc">先选游戏，再给它单独设快进/按键，只存差异。</p></section>';return}
 var gear=getSetting(gameOverrideKey('speedGear'),'');
 box.innerHTML='<section class="set-card"><div class="set-title">逐游戏档案 · '+esc(selectedFileName)+'</div><p class="set-desc">快进档位覆盖（当前 '+(gear?gear+' 倍':'跟随插件 '+settings.speedGear+' 倍')+'）；存档类型/RTC 当前内核不支持改，不假装。</p><div class="opt-grid" id="profileGear"></div></section>';
 var g=$('profileGear');
 [['','跟随插件'],['2','2 倍'],['3','3 倍'],['4','4 倍']].forEach(function(o){var b=document.createElement('button');b.className='opt'+(gear===o[0]?' on':'');b.textContent=o[1];b.onclick=function(){setGameOverride('speedGear',o[0]);renderGameProfile();toast('逐游戏档案已保存')};g.appendChild(b)});
}


function switchPage(name){
 Object.keys(pages).forEach(function(n){pages[n].classList.toggle('active',n===name)});
 currentPage=name;
 var nav=$('bottomNav');
 nav.classList.toggle('hidden',['home','plugins','settings'].indexOf(name)<0);
 nav.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.dataset.nav===name)});
 if(hasShell&&Shell.setPage)try{Shell.setPage(name==='home'?'start':name)}catch(e){}
 if(name==='game')resizeCanvas();else $('gameMenu').classList.add('hidden');
 if(name==='home'||name==='pick')schedulePreload();
}
window.onShellBack=function(target){
 var map={start:'home',home:'home',pick:'pick',game:'game',plugins:'plugins',settings:'settings','gba-settings':'gba-settings',cheats:'cheats'};
 switchPage(map[target]||'home');
};
function goBack(fallback){
 if(hasShell&&Shell.goBack)try{Shell.goBack();return}catch(e){}
 switchPage(fallback);
}

/* 插件列表：Shell 只读状态，装卸走空壳管理页（接口§13） */
function pluginData(){
 if(hasShell&&Shell.listPlugins){try{var d=JSON.parse(Shell.listPlugins());if(Array.isArray(d)&&d.length)return d}catch(e){}}
 return [{id:'gba-frontend',name:'GBA 前端',description:'竖屏掌机前端 · 1989 造型',versionName:hasShell?Shell.pluginVersion()  :'5.7',installed:true,enabled:true,current:true,hasUpdate:false}];
}
function statusBadge(p){
 if(p.hasUpdate)return '<span class="badge up">有更新</span>';
 if(!p.installed)return '<span class="badge off">未装</span>';
 if(p.enabled===false)return '<span class="badge off">已停用</span>';
 return '<span class="badge">'+(p.current?'当前 · 已启用':'已启用')+'</span>';
}
function cardHTML(p,actions){
 return '<div class="plugin-card" data-id="'+p.id+'"><div class="plugin-ico">✦</div><div><b>'+p.name+'</b> '+statusBadge(p)+
 '<p>'+(p.description||'')+'</p><p>版本 '+(p.versionName||'-')+'</p></div>'+(actions||'')+'</div>';
}
function renderPlugins(filter){
 var list=pluginData();
 var recent=list.filter(function(p){return !filter||(p.name+p.id).toLowerCase().indexOf(filter.toLowerCase())>=0});
 $('recentList').innerHTML=recent.length?recent.map(function(p){return cardHTML(p)}).join(''):'<p class="note">没找到这个插件</p>';
 $('pluginList').innerHTML=list.map(function(p){
  var acts='<div class="card-actions"><button class="mini-btn" data-act="tune">微调</button><button class="mini-btn" data-act="gba-settings">设置</button>'+
   (p.installed?'<button class="mini-btn" data-act="toggle">'+(p.enabled===false?'启用':'停用')+'</button><button class="mini-btn" data-act="uninstall">卸载</button>'
               :'<button class="mini-btn" data-act="install">安装</button>')+'</div>';
  return cardHTML(p,acts);
 }).join('');
 document.querySelectorAll('#recentList .plugin-card').forEach(function(c){c.onclick=function(){switchPage('pick')}});
 document.querySelectorAll('#pluginList .mini-btn').forEach(function(b){
  b.onclick=function(ev){ev.stopPropagation();if(b.dataset.act==='tune')openTune();else if(b.dataset.act==='gba-settings'){gbaSetFrom='plugins';switchPage('gba-settings')}else toast('装卸停用请长按应用图标走空壳管理页，这里只看状态')};
 });
}

/* 空壳仓桥回调（接口§15）：addRepo/checkUpdate 共用 onShellCallback */
var shellCallbacks={},shellCbSeq=0;
window.onShellCallback=function(id,resultJson){
 var fn=shellCallbacks[id];delete shellCallbacks[id];
 if(!fn)return;
 var r;try{r=JSON.parse(resultJson)}catch(e){r={ok:false,message:'空壳返回看不懂'}}
 fn(r);
};
function shellCall(method,args,fn){
 var id='cb'+(++shellCbSeq)+'-'+Date.now();
 shellCallbacks[id]=fn;
 try{Shell[method].apply(null,args.concat([id]))}
 catch(e){delete shellCallbacks[id];fn({ok:false,message:String(e&&e.message||e)})}
}

/* 检查插件更新：接口v2无此桥方法，优先桥（未来），否则fetch固定仓库raw清单对比versionCode */
function setUpdateStatus(cls,msg){
 var s=$('updateStatus');s.className='update-status '+cls;s.textContent=msg;
}
function checkPluginUpdate(){
 var btn=$('btnCheckUpdate');btn.disabled=true;btn.textContent='正在检查…';
 setUpdateStatus('checking','正在查仓库新版…');
 function done(cls,msg){setUpdateStatus(cls,msg);btn.disabled=false;btn.textContent='检查插件更新'}
 function compare(remote){
  if(!remote||typeof remote.versionCode!=='number')throw new Error('bad manifest');
  if(remote.versionCode>CURRENT_CODE)done('has','有新版 '+(remote.versionName||remote.versionCode)+'，重开应用自动更新（当前 '+CURRENT_NAME+'）');
  else done('latest','已是最新版 '+CURRENT_NAME);
 }
 if(hasShell&&typeof Shell.checkUpdate==='function'){
  shellCall('checkUpdate',[],function(r){
   if(r&&r.ok&&r.status==='updated')done('has','已更新到 '+(r.toVersionName||'')+'，重开应用生效');
   else if(r&&r.ok)done('latest','已是最新版 '+CURRENT_NAME);
   else done('fail',(r&&r.message)||('检查失败，继续用缓存版 '+CURRENT_NAME));
  });
  return;
 }
 var ctl=('AbortController' in window)?new AbortController():null;
 var timer=ctl?setTimeout(function(){ctl.abort()},5000):null;
 fetch(MANIFEST_URL+'?t='+Date.now(),ctl?{signal:ctl.signal,cache:'no-store'}:{cache:'no-store'})
  .then(function(resp){if(!resp.ok)throw new Error(resp.status);return resp.json()})
  .then(function(m){if(timer)clearTimeout(timer);compare(m)})
  .catch(function(){if(timer)clearTimeout(timer);done('fail','检查失败，继续用缓存版 '+CURRENT_NAME)});
}

/* 订阅管理：版式自研，数据存设置桥；默认仓不可删只可停用（接口§11） */
var DEFAULT_SUB={name:'星夜插件仓',url:'https://github.com/dadejinshi/starlight-frontend-plugin',enabled:true,isDefault:true};
function loadSubs(){
 try{var d=JSON.parse(getSetting('subscriptions',''));if(Array.isArray(d)&&d.length)return d}catch(e){}
 return [JSON.parse(JSON.stringify(DEFAULT_SUB))];
}
function saveSubs(list){setSetting('subscriptions',JSON.stringify(list))}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function renderSubs(){
 var list=loadSubs();
 $('subList').innerHTML=list.map(function(s,i){
  return '<div class="sub-card"><div class="sub-main"><b>'+esc(s.name)+'</b>'+(s.isDefault?' <span class="badge">默认</span>':'')+
   '<p class="sub-url">'+esc(s.url)+'</p></div>'+
   '<label class="switch"><input type="checkbox" data-sub-toggle="'+i+'"'+(s.enabled?' checked':'')+'><span></span></label>'+
   '<div class="sub-menu-wrap"><button class="dots-btn" data-sub-menu="'+i+'" aria-label="更多">⋮</button>'+
   '<div class="sub-menu hidden" id="subMenu'+i+'">'+
   '<button data-sub-copy="'+i+'">复制链接</button>'+
   (s.isDefault?'<button disabled>默认仓不可删除</button>':'<button data-sub-del="'+i+'">删除订阅</button>')+
   '</div></div></div>';
 }).join('');
 document.querySelectorAll('[data-sub-toggle]').forEach(function(t){
  t.onchange=function(){var l=loadSubs();l[+t.dataset.subToggle].enabled=t.checked;saveSubs(l);toast(t.checked?'订阅已启用':'订阅已停用，不参与更新检查')};
 });
 document.querySelectorAll('[data-sub-menu]').forEach(function(b){
  b.onclick=function(){var m=$('subMenu'+b.dataset.subMenu);var was=m.classList.contains('hidden');
   document.querySelectorAll('.sub-menu').forEach(function(x){x.classList.add('hidden')});
   if(was)m.classList.remove('hidden')};
 });
 document.querySelectorAll('[data-sub-copy]').forEach(function(b){
  b.onclick=function(){var u=loadSubs()[+b.dataset.subCopy].url;
   if(navigator.clipboard)navigator.clipboard.writeText(u).then(function(){toast('链接已复制')},function(){toast(u)});else toast(u)};
 });
 document.querySelectorAll('[data-sub-del]').forEach(function(b){
  b.onclick=function(){var l=loadSubs();l.splice(+b.dataset.subDel,1);saveSubs(l);renderSubs();toast('订阅已删除，已装插件不受影响')};
 });
}
function parseRepoUrl(v){
 v=v.trim();
 var m=v.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/.*)?$/);
 if(m)return{owner:m[1],repo:m[2],url:'https://github.com/'+m[1]+'/'+m[2],
  index:'https://raw.githubusercontent.com/'+m[1]+'/'+m[2]+'/main/index.json',
  manifest:'https://raw.githubusercontent.com/'+m[1]+'/'+m[2]+'/main/manifest.json'};
 m=v.match(/^https:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/[\w.-]+\/(?:index|manifest)\.json$/);
 if(m)return{owner:m[1],repo:m[2],url:'https://github.com/'+m[1]+'/'+m[2],index:v,manifest:v};
 return null;
}
/* 导入预览页：展示名/版本/来源/权限声明，用户确认才装（docs/12 §3） */
var previewConfirmFn=null;
function showImportPreview(rows,onConfirm){
 $('previewBody').innerHTML=rows.map(function(r){return '<div class="preview-row"><span>'+esc(r[0])+'</span><b>'+esc(r[1])+'</b></div>'}).join('');
 previewConfirmFn=onConfirm;
 $('previewBackdrop').classList.remove('hidden');
}
function closeImportPreview(){$('previewBackdrop').classList.add('hidden');previewConfirmFn=null}
function importSub(){
 var tip=$('subAddTip'),btn=$('btnSubImport');
 var info=parseRepoUrl($('subUrlInput').value);
 if(!info){tip.textContent='链接不对：要 https://github.com/作者/仓库 这样的 GitHub 仓库链接。';return}
 var list=loadSubs();
 if(list.some(function(s){return s.url===info.url})){tip.textContent='这个仓库已经订阅过了。';return}
 btn.disabled=true;btn.textContent='校验中…';tip.textContent='正在校验仓库清单…';
 if(hasShell&&typeof Shell.addRepo==='function'){
  btn.disabled=false;btn.textContent='导入并校验';tip.textContent='';
  showImportPreview([['来源仓库',info.url],['类型','在线插件仓库'],['权限声明','空壳代拉清单并逐文件校验哈希；插件不直连外网'],['更新','只认这个原仓库']],
  function(){
   btn.disabled=true;btn.textContent='校验中…';tip.textContent='正在校验仓库清单…';
   shellCall('addRepo',[info.url],function(r){
   btn.disabled=false;btn.textContent='导入并校验';
   if(r&&r.ok){$('subUrlInput').value='';tip.textContent='导入成功，已启用（'+(r.pluginCount||0)+' 个插件）。';toast('订阅已添加');renderSubs()}
   else tip.textContent='没导入：'+((r&&r.message)||'校验失败')+'。只加信任的仓库。';
   });
  });
  return;
 }
 function fail(){btn.disabled=false;btn.textContent='导入并校验';tip.textContent='校验失败：仓库里没找到可用的插件清单（index.json / manifest.json），没导入。只加信任的仓库。'}
 function ok(name,detail){
  btn.disabled=false;btn.textContent='导入并校验';tip.textContent='';
  showImportPreview([['名称',name||info.repo],['来源仓库',info.url],['内容',detail||'插件清单已校验'],['权限声明','逐文件哈希校验后才装；插件不直连外网'],['更新','只认这个原仓库']],
  function(){
   list.push({name:name||info.repo,url:info.url,enabled:true,isDefault:false});
   saveSubs(list);renderSubs();$('subUrlInput').value='';
   tip.textContent='导入成功，已启用。';toast('订阅已添加');
  });
 }
 function tryFetch(url,isIndex,next){
  var ctl=('AbortController' in window)?new AbortController():null;
  var timer=ctl?setTimeout(function(){ctl.abort()},5000):null;
  fetch(url,ctl?{signal:ctl.signal,cache:'no-store'}:{cache:'no-store'})
   .then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})
   .then(function(d){if(timer)clearTimeout(timer);
    if(isIndex&&Array.isArray(d.plugins)&&d.plugins.length)ok(d.repoName,d.plugins.length+' 个插件：'+d.plugins.map(function(x){return (x.name||x.id)+' '+(x.versionName||'')}).join('、'));
    else if(!isIndex&&typeof d.versionCode==='number')ok(info.repo,'单插件 · 版本 '+(d.versionName||d.versionCode));
    else if(next)next();else fail()})
   .catch(function(){if(timer)clearTimeout(timer);if(next)next();else fail()});
 }
 tryFetch(info.index,true,function(){tryFetch(info.manifest,false,null)});
}

/* 本地导入插件：与导入游戏严格隔离——独立入口/类型校验/存储键，不执行插件代码，装载走空壳 */
var PLUGIN_STORE_KEY='plugin.localImports';
var GAME_EXT=/\.(gba|gbc|gb|zip|7z)$/i,PLUGIN_EXT=/\.(json|zip)$/i,GAME_ONLY_EXT=/\.(gba|gbc|gb|7z)$/i;
function loadLocalPlugins(){try{var d=JSON.parse(getSetting(PLUGIN_STORE_KEY,''));if(Array.isArray(d))return d}catch(e){}return[]}
function saveLocalPlugins(l){setSetting(PLUGIN_STORE_KEY,JSON.stringify(l))}
function renderLocalPlugins(){
 var box=$('localPluginList');if(!box)return;
 var list=loadLocalPlugins();
 box.innerHTML=list.length?list.map(function(p,i){
  return '<div class="sub-card"><div class="sub-main"><b>'+esc(p.name)+'</b> <span class="badge off">本地导入</span>'+
   '<p class="sub-url">'+esc(p.detail||'')+'</p></div>'+
   '<button class="mini-btn" data-local-del="'+i+'">移除记录</button></div>';
 }).join(''):'<p class="note">还没本地导入过插件。</p>';
 box.querySelectorAll('[data-local-del]').forEach(function(b){
  b.onclick=function(){var l=loadLocalPlugins();l.splice(+b.dataset.localDel,1);saveLocalPlugins(l);renderLocalPlugins();toast('已移除本地导入记录')};
 });
}
function sha256Hex(buf){
 if(!(window.crypto&&crypto.subtle))return Promise.resolve('');
 return crypto.subtle.digest('SHA-256',buf).then(function(h){
  return Array.from(new Uint8Array(h)).map(function(x){return x.toString(16).padStart(2,'0')}).join('');
 }).catch(function(){return ''});
}
function importLocalPlugin(file){
 var tip=$('pluginFileTip');
 function refuse(msg){tip.textContent=msg;toast('没导入')}
 if(!file)return;
 if(GAME_ONLY_EXT.test(file.name)){refuse('这是游戏文件，这里只收插件。请去「选游戏」导入游戏。');return}
 if(!PLUGIN_EXT.test(file.name)){refuse('只收插件清单（.json）或插件包（.zip），这个文件类型不对，没导入。');return}
 if(file.size>20*1024*1024){refuse('文件太大了（超过 20MB），没导入。');return}
 tip.textContent='正在校验 '+file.name+' …';
 file.arrayBuffer().then(function(buf){
  var detail;
  if(/\.json$/i.test(file.name)){
   var data;try{data=JSON.parse(new TextDecoder().decode(buf))}catch(e){refuse('清单不是合法 JSON，没导入。');return null}
   if(Array.isArray(data.plugins)&&data.plugins.length)detail='插件总清单 · '+data.plugins.length+' 个插件';
   else if(typeof data.versionCode==='number'&&data.files)detail='插件清单 · 版本 '+(data.versionName||data.versionCode);
   else{refuse('这不是插件清单（缺 plugins 或 versionCode/files），没导入。');return null}
  }else{
   var head=new Uint8Array(buf.slice(0,2));
   if(head[0]!==0x50||head[1]!==0x4b){refuse('插件包格式不对（不是 zip），没导入。');return null}
   detail='插件包 · '+(file.size/1024).toFixed(0)+' KB · 待空壳校验装载';
  }
  return sha256Hex(buf).then(function(hash){
   var list=loadLocalPlugins();
   if(hash&&list.some(function(p){return p.hash===hash})){tip.textContent='这个插件文件已经导入过了。';return}
   tip.textContent='';
   showImportPreview([['文件名',file.name],['内容',detail],['大小',(file.size/1024).toFixed(0)+' KB'],['权限声明','只记录不执行；装载校验走空壳']],
   function(){
    list.unshift({name:file.name,detail:detail,hash:hash,at:Date.now()});
    saveLocalPlugins(list);renderLocalPlugins();
    tip.textContent='导入成功，已记录。插件代码不在这里执行，装载校验走空壳。';
    toast('插件已导入');
   });
  });
 }).catch(function(){refuse('读取文件失败，没导入。')});
}

/* 首次引导五步 */
var OB=[
 {title:'选个主题',desc:'经典灰是 1989 原机味道，之后随时能在设置里换。',key:'theme',opts:THEMES,sw:true},
 {title:'默认方向',desc:'先竖屏，横屏 1980 造型后面靠插件更新加。',key:'orientation',opts:ORIENTS},
 {title:'按键大小',desc:'手大选大，游戏页按键整体放大。',key:'keySize',opts:KEYSIZES},
 {title:'更新方式',desc:'插件更新不用重装应用，自动更新最省事。',key:'updateMode',opts:UPDATES},
 {title:'选游戏文件',desc:'手动选一个，只记名字，不扫描手机、不读内容。'}
];
var obStep=0;
function renderOb(){
 var s=OB[obStep];
 $('obTitle').textContent=(obStep+1)+' / 5 · '+s.title;
 $('obDesc').textContent=s.desc;
 $('obDots').innerHTML=OB.map(function(_,i){return '<i class="'+(i===obStep?'on':'')+'"></i>'}).join('');
 $('obFolder').classList.toggle('hidden',obStep!==4);
 $('obOptions').classList.toggle('hidden',obStep===4);
 if(s.key)renderOpts($('obOptions'),s.opts,s.key,s.sw);
 $('btnObBack').style.visibility=obStep===0?'hidden':'visible';
 $('btnObNext').textContent=obStep===4?'完成，开始用':'下一步';
}
function finishOb(){setSetting('shell.onboardingDone','1');switchPage('home');toast('设置好了，选游戏开玩')}

/* 选文件 */
function pickFile(){if(hasShell&&Shell.pickFile)Shell.pickFile();else $('fileInput').click()}
function handlePicked(name,file){
 if(name&&PLUGIN_EXT.test(name)&&!/\.zip$/i.test(name)){toast('这是插件文件，请去「插件」页导入');return}
 if(name&&!GAME_EXT.test(name)){toast('这里只收游戏文件（.gba/.gbc/.gb/.zip/.7z）');return}
 if(name){selectedFileName=name;selectedFile=file||null;$('fileNameDisplay').textContent=name;$('btnEnterGame').disabled=false;$('obFileName').textContent=name;upsertEntry(name,file?file.size:0);renderGameProfile();schedulePreload()}
 else{selectedFileName=null;selectedFile=null;$('fileNameDisplay').textContent='还没选文件';$('btnEnterGame').disabled=true}
}
window.onFilePicked=handlePicked;
window.onPluginUpdated=function(v){var t=$('updateTip');t.classList.remove('hidden');t.textContent='插件已更新到 '+v};

/* mGBA 开源内核（@thenick775/mgba-wasm 1.1.1，MPL-2.0，见 LICENSE-MPL-2.0.txt） */
var statusMsg='',transientTimer=null,startGen=0,emuBoot=null;
function setStatus(msg){
 statusMsg=msg;
 var st=$('gameStatus');if(st)st.textContent=msg;
 var d=$('keyDisplay');
 if(gameRunning){d.textContent='';lastShown='status'}
 else{d.textContent=msg;d.style.fontSize=msg.length>18?'17px':'24px';d.style.color='#f5c95c';lastShown='status'}
}
function showTransient(msg,ms){
 clearTimeout(transientTimer);
 var st=$('gameStatus');if(st)st.textContent=msg;
 if(!gameRunning){var d=$('keyDisplay');d.textContent=msg;d.style.fontSize=msg.length>18?'17px':'24px';d.style.color='#f5c95c';lastShown='transient'}
 transientTimer=setTimeout(function(){lastShown='x';updateKeyDisplay()},ms||1600);
}
function showRetry(mode){
 var b=$('btnRetryGame');if(!b)return;
 b.dataset.mode=mode;b.textContent=mode==='pick'?'重新选游戏':'重试启动';b.classList.remove('hidden');
}
function hideRetry(){var b=$('btnRetryGame');if(b)b.classList.add('hidden')}
function withTimeout(promise,ms,label){
 return new Promise(function(resolve,reject){
  var done=false;
  var timer=setTimeout(function(){if(!done){done=true;reject(new Error(label+'（超过 '+(ms/1000)+' 秒）'))}},ms);
  promise.then(function(v){if(!done){done=true;clearTimeout(timer);resolve(v)}},
               function(e){if(!done){done=true;clearTimeout(timer);reject(e)}});
 });
}
/* SDL/Emscripten 会给 canvas 写内联 width/height/padding，压过样式表导致画面被裁（黑屏只剩底部）。
   强制铺满画面槽 324x216(3:2)，240x160 完整显示不裁切；内部分辨率不强改（改了会清 GL 缓冲与视口错位）。 */
function fitCanvas(){
 var c=$('emuCanvas');if(!c)return;
 ['padding','margin','transform'].forEach(function(k){c.style.removeProperty(k)});
 c.style.setProperty('position','absolute','important');
 c.style.setProperty('left','0','important');c.style.setProperty('top','0','important');
 c.style.setProperty('width','100%','important');c.style.setProperty('height','100%','important');
}
function validateCanvas(){
 fitCanvas();
 var c=$('emuCanvas'),slot=$('screenSlot');
 var cr=c.getBoundingClientRect(),sr=slot.getBoundingClientRect();
 var ok=c.width>0&&c.height>0&&sr.width>0&&Math.abs(cr.width-sr.width)<=2&&Math.abs(cr.height-sr.height)<=2;
 var v={ok:ok,internal:c.width+'x'+c.height,css:Math.round(cr.width)+'x'+Math.round(cr.height),slot:Math.round(sr.width)+'x'+Math.round(sr.height)};
 window.__xyCanvasCheck=v;return v;
}
function watchCanvas(){
 var c=$('emuCanvas');
 if(!c||!window.MutationObserver||c._xyWatched)return;c._xyWatched=true;
 new MutationObserver(function(){
  if(c.style.width!=='100%'||c.style.height!=='100%'||c.style.padding)fitCanvas();
 }).observe(c,{attributes:true,attributeFilter:['style','width','height']});
}
/*ZIP-EXTRACT-BEGIN*/
/* 纯 JS 零依赖解 zip：只取最大 .gba/.gbc/.gb 条目，exe 等一律忽略；stored 直读，deflate 走 DecompressionStream */
function extractGameFromZip(buf){
 var bytes=new Uint8Array(buf),view=new DataView(buf),len=bytes.length;
 function u16(o){return view.getUint16(o,true)}
 function u32(o){return view.getUint32(o,true)}
 if(len<22||bytes[0]!==0x50||bytes[1]!==0x4b)throw new Error('这个 .zip 文件读不出来（不是有效的 zip 包）');
 var eocd=-1,scanStart=Math.max(0,len-65557);
 for(var i=len-22;i>=scanStart;i--){if(u32(i)===0x06054b50){eocd=i;break}}
 if(eocd<0)throw new Error('这个 .zip 文件不完整（找不到目录），请重新拷贝或解压后选 .gba');
 var total=u16(eocd+10),cdOffset=u32(eocd+16);
 if(total===0xFFFF||cdOffset===0xFFFFFFFF)throw new Error('这个 zip 太大（zip64），请解压后直接选里面的 .gba 文件');
 var best=null,pos=cdOffset;
 for(var n=0;n<total;n++){
  if(pos+46>len||u32(pos)!==0x02014b50)break;
  var method=u16(pos+10),compSize=u32(pos+20),uncompSize=u32(pos+24);
  var nameLen=u16(pos+28),extraLen=u16(pos+30),commentLen=u16(pos+32),localOffset=u32(pos+42);
  var nameBytes=bytes.subarray(pos+46,pos+46+nameLen);
  var name='';try{name=new TextDecoder('utf-8').decode(nameBytes)}catch(e){name=''}
  if(/\.(gba|gbc|gb)$/i.test(name)&&uncompSize>0&&(!best||uncompSize>best.uncompSize))
   best={name:name,method:method,compSize:compSize,uncompSize:uncompSize,localOffset:localOffset};
  pos+=46+nameLen+extraLen+commentLen;
 }
 if(!best)throw new Error('这个 zip 里没有 .gba/.gbc/.gb 游戏文件（exe 等已忽略），请换一个包或解压后选游戏文件');
 if(best.uncompSize>64*1024*1024)throw new Error('zip 里的游戏文件异常大（超过 64MB），已停下，请解压后选 .gba');
 var lo=best.localOffset;
 if(lo+30>len||u32(lo)!==0x04034b50)throw new Error('这个 .zip 文件不完整（条目损坏），请重新拷贝');
 var dataStart=lo+30+u16(lo+26)+u16(lo+28);
 var comp=bytes.subarray(dataStart,dataStart+best.compSize);
 if(comp.length<best.compSize)throw new Error('这个 .zip 文件不完整（数据被截断），请重新拷贝');
 function finish(out){
  var arr=out instanceof Uint8Array?out:new Uint8Array(out);
  if(arr.length!==best.uncompSize)throw new Error('zip 解包大小对不上（'+arr.length+'≠'+best.uncompSize+'），文件可能损坏');
  return {name:best.name.split(/[\\/]/).pop(),bytes:arr};
 }
 if(best.method===0)return Promise.resolve(finish(comp.slice()));
 if(best.method!==8)return Promise.reject(new Error('这个 zip 用了不支持的压缩方式（'+best.method+'），请解压后选 .gba'));
 if(typeof DecompressionStream==='undefined')
  return Promise.reject(new Error('当前 WebView 不支持解压 zip，请先解压再选里面的 .gba'));
 var stream=new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
 return new Response(stream).arrayBuffer().then(finish);
}
/*ZIP-EXTRACT-END*/
function readGamePayload(file){
 return file.arrayBuffer().then(function(buf){
  if(/\.zip$/i.test(file.name))return extractGameFromZip(buf);
  return {name:file.name,bytes:new Uint8Array(buf)};
 });
}

/* 5.3 大ROM(32-64MB)防卡死:分片写FS并让出主线程+进度,清旧ROM防IDBFS堆积,写完释放JS副本,帧看门狗 */
var frameCount=0,frameWatchTimer=null,framePollTimer=null,watchdogTrippedGen=0,frameProbeCanvas=null;
function yieldFrame(){return new Promise(function(r){requestAnimationFrame(function(){setTimeout(r,0)})})}
function ensureRomMemfs(mod){try{mod.FS.mkdir('/rom')}catch(e){}try{mod.FS.mount(mod.FS.filesystems.MEMFS,{},'/rom')}catch(e){}}
function writeRomChunked(mod,path,bytes,file){
 ensureRomMemfs(mod);
 try{mod.FS.readdir('/rom').forEach(function(n){if(n!=='.'&&n!=='..'){try{mod.FS.unlink('/rom/'+n)}catch(e){}}})}catch(e){}
 try{mod.FS.readdir('/data/games').forEach(function(n){if(n!=='.'&&n!=='..'){try{mod.FS.unlink('/data/games/'+n)}catch(e){}}})}catch(e){}
 var total=file?file.size:(bytes?bytes.length:0),CH=4*1024*1024,off=0,stream=mod.FS.open(path,'w');
 function step(){
  if(off>=total){mod.FS.close(stream);return Promise.resolve()}
  var end=Math.min(off+CH,total);
  var get=file?file.slice(off,end).arrayBuffer().then(function(b){return new Uint8Array(b)}):Promise.resolve(bytes.subarray(off,end));
  return get.then(function(chunk){mod.FS.write(stream,chunk,0,chunk.length,off);off=end;
   setStatus('正在载入大游戏 '+Math.round(off*100/total)+'%（'+Math.round(total/1048576)+'MB）');
   return yieldFrame().then(step)});
 }
 return step().catch(function(e){try{mod.FS.close(stream)}catch(_){}throw e});
}
function noteFrame(mod,gen){
 if(gen!==startGen)return;
 frameCount++;
 if(frameCount>1&&watchdogTrippedGen!==gen&&$('btnRetryGame').classList.contains('hidden'))return;
 clearTimeout(frameWatchTimer);frameWatchTimer=null;
 if(watchdogTrippedGen===gen){
  /* 5.6:看门狗误报后只要再有帧/画面,立刻撤重试并恢复,绝不让按钮压住已出画面的游戏 */
  watchdogTrippedGen=0;gameRunning=true;
  $('screenSlot').classList.add('running');hideRetry();
  if(currentPage==='game'&&$('gameMenu').classList.contains('hidden')&&!document.hidden){emuPaused=false;try{mod.resumeGame()}catch(e){}}
  else emuPaused=true;
  setStatus('运行中 · 按任意键');
 }else hideRetry();
}
function canvasHasVisibleFrame(){
 try{
  var c=$('emuCanvas');if(!c||!c.width||!c.height)return false;
  if(!frameProbeCanvas){frameProbeCanvas=document.createElement('canvas');frameProbeCanvas.width=60;frameProbeCanvas.height=40}
  var ctx=frameProbeCanvas.getContext('2d',{willReadFrequently:true});if(!ctx)return false;
  ctx.clearRect(0,0,60,40);ctx.drawImage(c,0,0,60,40);
  var d=ctx.getImageData(0,0,60,40).data,lit=0,total=0;
  for(var i=0;i<d.length;i+=16){total++;if(d[i+3]>16&&(d[i]>24||d[i+1]>24||d[i+2]>24))lit++}
  return total>0&&lit/total>0.02;
 }catch(e){return false}
}
function armFrameWatch(mod,gen,bytesLen){
 frameCount=0;watchdogTrippedGen=0;
 clearTimeout(frameWatchTimer);clearInterval(framePollTimer);
 /* 必须在 loadGame 成功后注册:载入前注册会被核心重置,画面已出但计数仍为0而误报(魂金实证) */
 try{mod.addCoreCallbacks({
  videoFrameStartedCallback:function(){noteFrame(mod,gen)},
  videoFrameEndedCallback:function(){noteFrame(mod,gen)},
  coreCrashedCallback:function(){if(gen===startGen)setStatus('内核崩溃：这个大包可能超出当前开源内核支持，点菜单退出换游戏')}})}catch(e){}
 var polls=0;
 framePollTimer=setInterval(function(){
  polls++;
  if(gen!==startGen||polls>40){clearInterval(framePollTimer);framePollTimer=null;return}
  if(canvasHasVisibleFrame()){noteFrame(mod,gen);clearInterval(framePollTimer);framePollTimer=null}
 },500);
 frameWatchTimer=setTimeout(function(){
  if(gen!==startGen||!gameRunning||frameCount>0)return;
  if(canvasHasVisibleFrame()){noteFrame(mod,gen);return}
  watchdogTrippedGen=gen;gameRunning=false;try{mod.pauseGame()}catch(e){}
  setStatus('卡住检测：'+Math.round(bytesLen/1048576)+'MB大包10秒无画面。GBA上限32MB，若为64MB扩容包需celio类银行切换内核；点重试');
  showRetry('retry');
  /* 误报兜底:暂停后画面若已在屏上,轮询探到立刻自动隐藏重试并恢复 */
  if(!framePollTimer){
   var latePolls=0;
   framePollTimer=setInterval(function(){
    latePolls++;
    if(gen!==startGen||watchdogTrippedGen!==gen||latePolls>20){clearInterval(framePollTimer);framePollTimer=null;return}
    if(canvasHasVisibleFrame()){noteFrame(mod,gen);clearInterval(framePollTimer);framePollTimer=null}
   },500);
  }
 },10000);
}
function startGame(){
 if(!selectedFile){ /* 空壳选文件只回名字、拿不到字节：明确提示，不崩溃 */
  gameRunning=false;$('screenSlot').classList.remove('running');
  setStatus('空壳只回了文件名，拿不到游戏字节，暂时开不了游戏；等空壳把文件内容传进来再玩');
  showRetry('pick');return;
 }
 if(emuStarting)return;emuStarting=true;
 var gen=++startGen,file=selectedFile;
 hideRetry();watchCanvas();fitCanvas();
 var tStart=nowMs(),bootCached=emuReady,timing={cached:bootCached};
 setStatus(bootCached?'内核已预加载，正在载入游戏…':'正在启动内核…');
 var boot=ensureEmuBoot(); /* 预加载/上次进游戏已拉起则直接复用，不重建内核 */
 withTimeout(boot,15000,'内核启动超时')
 .then(function(mod){
  timing.bootMs=Math.round(nowMs()-tStart);
  if(gen!==startGen)throw {stale:true};
  setStatus(/\.zip$/i.test(file.name)?'正在解开 zip 取游戏…':'正在读取游戏文件…');
  return withTimeout(/\.zip$/i.test(file.name)?readGamePayload(file):Promise.resolve({name:file.name,bytes:null,file:file}),60000,'读取/解包超时').then(function(payload){return {mod:mod,payload:payload}});
 })
 .then(function(r){
  if(gen!==startGen)throw {stale:true};
  setStatus('正在载入游戏…');
  return new Promise(function(res){setTimeout(res,30)}).then(function(){ /* 先让提示画出来再同步载入 */
   if(gen!==startGen)throw {stale:true};
   var safe=r.payload.name.replace(/[^\w.\-\u4e00-\u9fff]/g,'_');
   if(!/\.(gba|gbc|gb|7z)$/i.test(safe))safe+='.gba';
   try{if(gameRunning)r.mod.quitGame()}catch(e){}
   var bytesLen=r.payload.file?r.payload.file.size:r.payload.bytes.length;
   if(bytesLen>64*1024*1024)throw new Error('游戏文件超过64MB，当前内核载不动，请换32MB版');
   return writeRomChunked(r.mod,'/rom/'+safe,r.payload.bytes,r.payload.file).then(function(){
   r.payload.bytes=null; /* 释放JS副本,给内核载入腾内存 */
   return yieldFrame();
   }).then(function(){
   if(gen!==startGen)throw {stale:true};
   timing.writeMs=Math.round(nowMs()-tStart)-timing.bootMs;
   var t0=Date.now();
   if(!r.mod.loadGame('/rom/'+safe))
    throw new Error('loadGame 失败，文件可能不是有效的 GBA 游戏'+(/\.7z$/i.test(file.name)?'（.7z 请先解压成 .gba 或 .zip）':''));
   if(Date.now()-t0>15000)throw new Error('载入游戏超时（超过 15 秒）');
   try{r.mod.gameName='/rom/'+safe;r.mod.saveName='/data/saves/'+safe.replace(/\.[^.]+$/,'')+'.sav'}catch(e){} gameRunning=true;ffOn=false;emuStarting=false;
   try{if(r.mod.SDL2&&r.mod.SDL2.audioContext&&r.mod.SDL2.audioContext.resume)r.mod.SDL2.audioContext.resume()}catch(e){}
   $('screenSlot').classList.add('running');hideRetry();
   armFrameWatch(r.mod,gen,bytesLen);
   var v=validateCanvas();
   timing.loadMs=Date.now()-t0;timing.totalMs=Math.round(nowMs()-tStart);
   window.__xyLoadTiming=timing;
   setStatus(v.ok?'运行中 · 按任意键':'运行中 · 画面尺寸异常('+v.internal+')已强制铺满');
   showTransient('载入用时 '+(timing.totalMs/1000).toFixed(1)+' 秒'+(timing.cached?'（内核预加载命中）':''),1800);
   setTimeout(validateCanvas,120);setTimeout(validateCanvas,600);
   });
  });
 })
 .catch(function(err){
  if(err&&err.stale)return;
  emuStarting=false;gameRunning=false;$('screenSlot').classList.remove('running');
  setStatus('启动失败：'+(err&&err.message?err.message:err)+'。点「重试启动」再试一次，或重新选游戏文件。');
  showRetry('retry');
 });
}
function emuKey(k,down){
 if(!emu||!gameRunning)return;
 try{if(down)emu.buttonPress(k.toLowerCase());else emu.buttonUnpress(k.toLowerCase())}catch(e){}
}

/*PRELOAD-BEGIN*/
/* 5.7 预加载：首页/选游戏页空闲时先把 mgba wasm 拉起+FSInit，进游戏只剩读ROM；
   重复进游戏复用同一内核（emuBoot 缓存），失败清缓存下次重试，不卡主线程（idle 调度） */
var emuReady=false,preloadScheduled=false;
var emuLoader=function(){return import('./mgba.js').then(function(m){return m.default({canvas:$('emuCanvas')})})};
function ensureEmuBoot(){
 if(emuBoot)return emuBoot;
 emuBoot=emuLoader().then(function(mod){emu=mod;window.__xyEmu=mod;return mod.FSInit().then(function(){emuReady=true;return mod})});
 emuBoot.catch(function(){emuBoot=null;emu=null;emuReady=false});
 return emuBoot;
}
function schedulePreload(){
 if(emuBoot||preloadScheduled)return;preloadScheduled=true;
 var run=function(){preloadScheduled=false;try{ensureEmuBoot()}catch(e){}};
 if(window.requestIdleCallback)requestIdleCallback(run,{timeout:3000});
 else setTimeout(run,800);
}
function nowMs(){return (window.performance&&performance.now)?performance.now():Date.now()}
/*PRELOAD-END*/

/*SAVE-LOAD-BEGIN*/
/* 5.7 存读档真功能：下巴直存直读最近槽，菜单槽1-3选择，读档前自动备撤销槽8，
   落盘（FSSync resolve）确认后才报成功；失败/没落盘明说，元数据只在落盘后写 */
var SAVE_SLOTS=[1,2,3],UNDO_SLOT=8,saveLoadBusy=false;
function saveMetaBase(){return 'saveMeta.'+(selectedFileName||'未选游戏')}
function slotMetaTime(slot){
 var v=+getSetting(saveMetaBase()+'.slot'+slot,'')||0;
 if(!v&&slot===1)v=+getSetting(saveMetaBase(),'')||0; /* 兼容5.6旧键（槽1） */
 return v;
}
function lastSaveSlot(){
 var v=+getSetting(saveMetaBase()+'.last','')||1;
 return SAVE_SLOTS.indexOf(v)>=0?v:1;
}
function fmtSlotTime(ts){
 var d=new Date(ts),p=function(n){return (n<10?'0':'')+n};
 return p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
}
function slotFileExists(slot){ /* 元数据缺失时探内核状态目录，探不到不下结论 */
 try{
  if(!emu||!emu.FS||!emu.FS.readdir)return false;
  var base=(selectedFileName||'').replace(/\.[^.]+$/,'').replace(/[^\w.\-\u4e00-\u9fff]/g,'_');
  return emu.FS.readdir('/data/states').some(function(n){
   return n.indexOf(base)>=0&&new RegExp('(^|[^0-9])'+slot+'(\\.|$)').test(n.replace(base,''));
  });
 }catch(e){return false}
}
function slotLabel(slot){
 var t=slotMetaTime(slot);
 if(t)return '槽'+slot+'\n'+fmtSlotTime(t);
 if(slotFileExists(slot))return '槽'+slot+'\n有存档';
 return '槽'+slot+'\n空';
}
function undoMetaTime(){return +getSetting(saveMetaBase()+'.undo','')||0}
function syncFs(){return emu.FSSync?emu.FSSync():Promise.reject(new Error('内核不支持落盘确认'))}
function doSave(slot){
 slot=SAVE_SLOTS.indexOf(slot)>=0?slot:1;
 if(!emu||!gameRunning){showTransient('还没开始游戏，不能存档，先选游戏文件',2400);return Promise.resolve(false)}
 if(saveLoadBusy){showTransient('存读档进行中，等一下');return Promise.resolve(false)}
 saveLoadBusy=true;showTransient('正在存档槽 '+slot+' …');
 if(emuPaused)resumeEmu();
 var r;
 try{r=emu.saveStateSlot(slot)}catch(e){saveLoadBusy=false;showTransient('存档失败：'+(e&&e.message?e.message:e),2600);return Promise.resolve(false)}
 if(!r){saveLoadBusy=false;showTransient('存档失败：内核没写成槽 '+slot,2600);return Promise.resolve(false)}
 return syncFs().then(function(){
  setSetting(saveMetaBase()+'.slot'+slot,String(Date.now()));
  setSetting(saveMetaBase()+'.last',String(slot));
  saveLoadBusy=false;showTransient('已存档槽 '+slot+' 并落盘',2200);return true;
 }).catch(function(){
  saveLoadBusy=false;showTransient('已存槽 '+slot+' 但没落盘，关掉可能丢，请再存一次',3000);return false;
 });
}
function doLoad(slot){
 slot=SAVE_SLOTS.indexOf(slot)>=0?slot:1;
 if(!emu||!gameRunning){showTransient('还没开始游戏，不能读档，先选游戏文件',2400);return Promise.resolve(false)}
 if(saveLoadBusy){showTransient('存读档进行中，等一下');return Promise.resolve(false)}
 saveLoadBusy=true;showTransient('正在读档槽 '+slot+' …');
 if(emuPaused)resumeEmu();
 try{
  var backed=false;
  try{backed=!!emu.saveStateSlot(UNDO_SLOT)}catch(e){}
  if(!backed){saveLoadBusy=false;showTransient('读档前备份当前进度失败，已取消读档，进度没动',3000);return Promise.resolve(false)}
  if(!emu.loadStateSlot(slot)){saveLoadBusy=false;showTransient('槽 '+slot+' 还没有存档，当前进度没动',2600);return Promise.resolve(false)}
 }catch(e){saveLoadBusy=false;showTransient('读档失败：'+(e&&e.message?e.message:e),2600);return Promise.resolve(false)}
 setSetting(saveMetaBase()+'.last',String(slot));
 setSetting(saveMetaBase()+'.undo',String(Date.now()));
 return syncFs().then(function(){
  saveLoadBusy=false;showTransient('已读档槽 '+slot+'，读错了菜单里可撤销',2400);return true;
 }).catch(function(){
  saveLoadBusy=false;showTransient('已读档槽 '+slot+'（撤销备份没落盘，关掉就没了）',3000);return true;
 });
}
function doUndoLoad(){
 if(!emu||!gameRunning){showTransient('还没开始游戏，不能撤销读档',2400);return Promise.resolve(false)}
 if(!undoMetaTime()){showTransient('还没有可撤销的读档',2200);return Promise.resolve(false)}
 if(saveLoadBusy){showTransient('存读档进行中，等一下');return Promise.resolve(false)}
 saveLoadBusy=true;if(emuPaused)resumeEmu();
 try{
  if(!emu.loadStateSlot(UNDO_SLOT)){saveLoadBusy=false;showTransient('撤销失败：备份槽读不出来',2600);return Promise.resolve(false)}
 }catch(e){saveLoadBusy=false;showTransient('撤销失败：'+(e&&e.message?e.message:e),2600);return Promise.resolve(false)}
 setSetting(saveMetaBase()+'.undo','');
 return syncFs().then(function(){saveLoadBusy=false;showTransient('已撤销读档，回到读档前',2200);return true})
  .catch(function(){saveLoadBusy=false;showTransient('已撤销读档（没落盘确认）',2600);return true});
}
function renderSlotMenu(){
 SAVE_SLOTS.forEach(function(slot){
  var sv=$('menuSave'+slot),ld=$('menuLoad'+slot);
  if(sv)sv.textContent=slotLabel(slot)+(lastSaveSlot()===slot?' ·最近':'');
  if(ld)ld.textContent=slotLabel(slot);
 });
 var u=$('menuUndo');
 if(u){var t=undoMetaTime();u.textContent=t?('撤销读档（回到 '+fmtSlotTime(t)+' 前）'):'撤销读档（暂无）';u.disabled=!t}
}
/*SAVE-LOAD-END*/

/* 游戏页按键 */
function resizeCanvas(){var s=Math.min(innerWidth/412,innerHeight/915);$('canvas').style.transform='translate(-50%,-50%) scale('+s+')'}
function updateKeyDisplay(){
 var d=$('keyDisplay'),st=$('gameStatus');
 if(gameRunning){
  d.textContent='';
  if(st)st.textContent=(settings.showKeyHint!=='0'&&pressed.size)
   ?'按键 '+Array.from(pressed).map(function(k){return KEY_LABELS[k]}).join('+')
   :(statusMsg||'运行中 · 按任意键');
  lastShown='running';return;
 }
 if(settings.showKeyHint==='0'&&pressed.size){d.textContent='';lastShown='hidden';return}
 if(!pressed.size){
  if(lastShown==='status')return; /* 启动/失败提示留着，不被松键清掉 */
  if(lastShown!==''){d.textContent='按任意键';d.style.fontSize='32px';d.style.color='#9fc3ff';lastShown=''}
 }else{var str=Array.from(pressed).map(function(k){return KEY_LABELS[k]}).join('+');
  if(str!==lastShown){d.textContent=str;d.style.fontSize='56px';d.style.color='#fff';lastShown=str}}
}
function bindKeys(){
 document.querySelectorAll('[data-key]').forEach(function(el){
  var k=el.dataset.key;
  el.addEventListener('pointerdown',function(e){e.preventDefault();try{el.setPointerCapture(e.pointerId)}catch(_){}pressed.add(k);el.classList.add('on');if(settings.keyVibrate==='1'&&navigator.vibrate)try{navigator.vibrate(10)}catch(_){}emuKey(k,true);updateKeyDisplay()});
  var off=function(){if(pressed.has(k))emuKey(k,false);pressed.delete(k);el.classList.remove('on');updateKeyDisplay()};
  ['pointerup','pointercancel','pointerleave','lostpointercapture'].forEach(function(ev){el.addEventListener(ev,off)});
  el.addEventListener('contextmenu',function(e){e.preventDefault()});
 });
 document.querySelectorAll('.chin-btn:not(.chin-menu-btn)').forEach(function(btn){
  btn.addEventListener('pointerdown',function(e){e.preventDefault();
   var act=btn.dataset.action,msg;
   if(act==='FAST_FORWARD'){
    if(!emu||!gameRunning)msg='还没开始游戏，先选游戏文件';
    else{ffOn=!ffOn;try{emu.setFastForwardMultiplier(ffOn?(+effectiveSetting('speedGear')||2):1)}catch(_){}
     msg=ffOn?'快进 '+effectiveSetting('speedGear')+' 倍（音乐随之变速）':'快进关 · 1 倍'}
   }else if(act==='SAVE'){doSave(lastSaveSlot());return}
   else if(act==='LOAD'){doLoad(lastSaveSlot());return}
   else msg=CHIN[act]+'：后续版本再做';
   showTransient(msg)});
  btn.addEventListener('contextmenu',function(e){e.preventDefault()});
 });
}

/* 4.5 插件微调弹窗：开关/滑杆/选项，实时生效持久化 */
var TUNE_SLIDERS=[
 {key:'keyScale',title:'按键大小',desc:'十字、A/B、L/R 整体缩放',min:80,max:120,unit:'%'},
 {key:'keyOpacity',title:'按键透明度',desc:'半透明时透出机身纹理',min:50,max:100,unit:'%'},
 {key:'screenScale',title:'画面大小',desc:'屏幕框内占比，始终 3:2',min:85,max:100,unit:'%'}];
var TUNE_TOGGLES=[
 {key:'showKeyHint',title:'按键大字提示',desc:'按下时画面中央显示键名'},
 {key:'keyVibrate',title:'按键震动',desc:'按下按键时轻震一下'}];
var TUNE_OPTS=[
 {key:'speedGear',title:'快进档位',opts:[['2','2 倍'],['3','3 倍'],['4','4 倍']]},
 {key:'orientation',title:'方向',opts:ORIENTS}];
function renderTune(){
 var box=$('tuneBody');box.innerHTML='';
 TUNE_TOGGLES.forEach(function(it){
  var row=document.createElement('div');row.className='tune-row';
  row.innerHTML='<div><div class="set-title">'+it.title+'</div><p class="set-desc">'+it.desc+'</p></div>'+
   '<label class="switch"><input type="checkbox"'+(settings[it.key]==='1'?' checked':'')+'><span></span></label>';
  row.querySelector('input').onchange=function(e){settings[it.key]=e.target.checked?'1':'0';setSetting(it.key,settings[it.key]);applySettings();updateKeyDisplay()};
  box.appendChild(row);
 });
 TUNE_SLIDERS.forEach(function(it){
  var row=document.createElement('div');row.className='tune-row tune-slider';
  row.innerHTML='<div class="tune-slider-top"><div><div class="set-title">'+it.title+'</div><p class="set-desc">'+it.desc+'</p></div>'+
   '<span class="tune-val">'+settings[it.key]+it.unit+'</span></div>'+
   '<input type="range" min="'+it.min+'" max="'+it.max+'" step="1" value="'+settings[it.key]+'" aria-label="'+it.title+'">';
  var input=row.querySelector('input'),val=row.querySelector('.tune-val');
  input.addEventListener('input',function(){
   settings[it.key]=input.value;val.textContent=input.value+it.unit;setSetting(it.key,input.value);
   if(it.key==='keyScale'){settings.keySize=+input.value<=92?'small':+input.value>=108?'large':'medium';setSetting('keySize',settings.keySize)}
   applySettings();
  });
  box.appendChild(row);
 });
 TUNE_OPTS.forEach(function(it){
  var row=document.createElement('div');row.className='tune-row tune-opts';
  row.innerHTML='<div class="set-title">'+it.title+'</div><div class="opt-grid"></div>';
  renderOpts(row.querySelector('.opt-grid'),it.opts,it.key);
  /* renderOpts 点击后 applySettings 会重渲染 GBA 设置页，但不重渲染弹窗：手动刷新选中态 */
  row.querySelectorAll('.opt').forEach(function(b){var old=b.onclick;b.onclick=function(){old();renderTune()}});
  box.appendChild(row);
 });
}
function openTune(){renderTune();$('tuneBackdrop').classList.remove('hidden')}
function closeTune(){$('tuneBackdrop').classList.add('hidden')}
function resetTune(){
 Object.keys(TUNE_DEFAULTS).forEach(function(k){settings[k]=TUNE_DEFAULTS[k];setSetting(k,TUNE_DEFAULTS[k])});
 settings.keySize='medium';setSetting('keySize','medium');
 applySettings();renderTune();updateKeyDisplay();toast('已恢复默认');
}


/* 暂停二级菜单：开菜单即暂停内核（RetroArch Quick Menu 形状，只学机制） */
var emuPaused=false;
function pauseEmu(){if(emu&&gameRunning&&!emuPaused){try{emu.pauseGame();emuPaused=true}catch(e){}}}
function resumeEmu(){if(emu&&gameRunning&&emuPaused){try{emu.resumeGame();emuPaused=false}catch(e){}}}
function clearPressed(){pressed.forEach(function(k){emuKey(k,false)});pressed.clear();document.querySelectorAll('[data-key].on').forEach(function(el){el.classList.remove('on')})}
function openGameMenu(){renderSlotMenu();pauseEmu();clearPressed();pressed.clear();document.querySelectorAll('[data-key].on').forEach(function(el){el.classList.remove('on')});$('gameMenu').classList.remove('hidden')}
function closeGameMenu(resume){$('gameMenu').classList.add('hidden');if(resume)resumeEmu()}

/* 金手指第一版（不改内核）：按游戏存 JSON → 生成 .cheats 喂 mGBA（MPL-2.0） */
var CHEAT_TYPES=[['codebreaker','CodeBreaker'],['gameshark','GameShark'],['actionreplay','Action Replay']];
var cheatType='codebreaker';
function cheatStoreKey(){return 'cheats.'+(selectedFileName||'未选游戏').replace(/\.[^.]+$/,'')}
function loadCheats(){try{var d=JSON.parse(getSetting(cheatStoreKey(),''));if(Array.isArray(d))return d}catch(e){}return[]}
function saveCheats(l){setSetting(cheatStoreKey(),JSON.stringify(l))}
function validCheatLines(code,type){
 var lines=code.split(/\r?\n/).map(function(x){return x.trim().toUpperCase()}).filter(Boolean);
 if(!lines.length)return null;
 var re=type==='codebreaker'?/^[0-9A-F]{8} [0-9A-F]{4}$/:/^[0-9A-F]{8} [0-9A-F]{8}$/;
 for(var i=0;i<lines.length;i++){if(!re.test(lines[i]))return null}
 return lines;
}
function renderCheats(){
 $('cheatsGameName').textContent=selectedFileName?('当前游戏：'+selectedFileName):'还没选游戏，先选游戏再加金手指';
 var list=loadCheats();
 $('cheatList').innerHTML=list.length?list.map(function(c,i){
  return '<div class="cheat-card"><div class="cheat-main"><b>'+esc(c.name)+'</b>'+(c.master?' <span class="badge">主码</span>':'')+
   '<p>'+esc((CHEAT_TYPES.filter(function(t){return t[0]===c.type})[0]||[])[1]||c.type)+'</p><code>'+esc(c.code.replace(/\n/g,' / '))+'</code></div>'+
   '<label class="switch"><input type="checkbox" data-cheat-toggle="'+i+'"'+(c.enabled?' checked':'')+'><span></span></label>'+
   '<button class="mini-btn" data-cheat-del="'+i+'">删除</button></div>';
 }).join(''):'<p class="note">这个游戏还没加金手指。</p>';
 document.querySelectorAll('[data-cheat-toggle]').forEach(function(t){
  t.onchange=function(){var l=loadCheats();l[+t.dataset.cheatToggle].enabled=t.checked;saveCheats(l);
   $('cheatApplyTip').textContent=t.checked?'已打开，点「应用到内核」生效。先确认存过档。':'已关闭，点「应用到内核」生效。'};
 });
 document.querySelectorAll('[data-cheat-del]').forEach(function(b){
  b.onclick=function(){var l=loadCheats();l.splice(+b.dataset.cheatDel,1);saveCheats(l);renderCheats();toast('金手指已删除')};
 });
 var box=$('cheatTypeOpts');box.innerHTML='';
 CHEAT_TYPES.forEach(function(t){
  var b=document.createElement('button');b.className='opt'+(cheatType===t[0]?' on':'');b.textContent=t[1];
  b.onclick=function(){cheatType=t[0];renderCheats()};box.appendChild(b);
 });
}
function buildCheatsText(list){
 /* mGBA .cheats 形态：# 名称起头、!disabled 整组关、其后逐行代码；主码排最前 */
 var sorted=list.slice().sort(function(a,b){return (b.master?1:0)-(a.master?1:0)});
 return sorted.map(function(c){
  return '# '+c.name.replace(/[\r\n]/g,' ')+'\n'+(c.enabled?'':'!disabled\n')+c.code.trim()+'\n';
 }).join('\n');
}
function applyCheats(){
 var tip=$('cheatApplyTip'),list=loadCheats();
 if(!emu||!gameRunning){tip.textContent='游戏还没运行：金手指已按游戏保存，进游戏后再点应用。';return}
 try{try{emu.saveStateSlot(9)}catch(e){} /* 开前自动备一槽，失败不阻断 */
  var base=(selectedFileName||'game').replace(/\.[^.]+$/,'').replace(/[^\w.\-\u4e00-\u9fff]/g,'_');
  emu.FS.writeFile('/data/cheats/'+base+'.cheats',new TextEncoder().encode(buildCheatsText(list)));
  var ok=emu.autoLoadCheats&&emu.autoLoadCheats(); if(emu.FSSync)emu.FSSync().catch(function(){});
  tip.textContent=ok?'已应用到内核。没生效的话重进一次游戏。':'已写入内核，自动加载没确认；重进一次游戏生效。';
 }catch(e){tip.textContent='应用失败：'+(e&&e.message?e.message:e)}
}

function init(){
 loadSettings();applySettings();renderPlugins('');renderOb();
 $('pluginVersion').textContent=hasShell?Shell.pluginVersion() :'5.7预览';
 $('shellVersion').textContent=hasShell?Shell.shellVersion():'预览';
 document.querySelectorAll('#bottomNav button').forEach(function(b){b.onclick=function(){switchPage(b.dataset.nav)}});
 $('btnSearch').onclick=function(){$('searchBox').classList.toggle('hidden');if(!$('searchBox').classList.contains('hidden'))$('searchInput').focus()};
 $('searchInput').addEventListener('input',function(e){renderPlugins(e.target.value.trim())});
 $('btnStartPick').onclick=function(){switchPage('pick')};
 $('btnCheckUpdate').onclick=checkPluginUpdate;
 renderSubs();
 $('btnGbaSetBack').onclick=function(){switchPage(gbaSetFrom);if(gbaSetFrom==='game')resumeEmu()};
 $('btnGotoPlugins').onclick=function(){renderSubs();renderLocalPlugins();switchPage('plugins')};
 $('btnSubImport').onclick=importSub;
 $('tabImportOnline').onclick=function(){$('tabImportOnline').classList.add('on');$('tabImportLocal').classList.remove('on');$('importOnlineBox').classList.remove('hidden');$('importLocalBox').classList.add('hidden')};
 $('tabImportLocal').onclick=function(){$('tabImportLocal').classList.add('on');$('tabImportOnline').classList.remove('on');$('importLocalBox').classList.remove('hidden');$('importOnlineBox').classList.add('hidden');renderLocalPlugins()};
 $('btnPickPluginFile').onclick=function(){$('pluginFileInput').click()};
 $('pluginFileInput').addEventListener('change',function(e){if(e.target.files.length)importLocalPlugin(e.target.files[0]);e.target.value=''});
 renderLocalPlugins();
 $('btnSubTutorial').onclick=function(){$('subTutorial').classList.toggle('hidden')};
 document.querySelector('.back-btn').onclick=function(){goBack('home')};
 $('btnPickFile').onclick=pickFile;
 $('fileInput').addEventListener('change',function(e){if(e.target.files.length)handlePicked(e.target.files[0].name,e.target.files[0])});
 $('btnEnterGame').onclick=function(){if(!selectedFileName)return;$('gameNameDisplay').textContent=selectedFileName;$('gameNameSmall').textContent=selectedFileName;switchPage('game');fitCanvas();startGame()};
 $('btnRetryGame').onclick=function(){if(this.dataset.mode==='pick')switchPage('pick');else startGame()};
 $('btnSaveRepo').onclick=function(){
  var v=$('repoInput').value.trim();
  if(v.indexOf('https://')!==0){$('repoTip').textContent='仓库地址要是 https 开头，没保存。';return}
  settings.repoUrl=v;setSetting('repoUrl',v);$('repoTip').textContent='已保存。添加新仓库时空壳会先校验清单格式，校验不过不保存。';toast('仓库地址已保存')};
 $('btnRedoGuide').onclick=function(){obStep=0;renderOb();switchPage('onboarding')};
 $('btnObBack').onclick=function(){if(obStep>0){obStep--;renderOb()}};
 $('btnObSkip').onclick=finishOb;
 $('btnObNext').onclick=function(){if(obStep<4){obStep++;renderOb()}else finishOb()};
 $('btnObPick').onclick=pickFile;
 bindKeys();updateKeyDisplay();
 $('btnTuneDone').onclick=function(){closeTune();if(currentPage==='game')resumeEmu();toast('微调已保存')};
 $('btnTuneClose').onclick=function(){closeTune();if(currentPage==='game')resumeEmu()};
 $('btnTuneReset').onclick=resetTune;
 $('tuneBackdrop').addEventListener('pointerdown',function(e){if(e.target===$('tuneBackdrop'))closeTune()});
 document.addEventListener('keydown',function(e){if(e.key==='Escape')closeTune()});
 $('btnGameMenu').addEventListener('pointerdown',function(e){e.preventDefault();
  if($('gameMenu').classList.contains('hidden'))openGameMenu();else closeGameMenu(true)});
 document.querySelectorAll('#gameMenu button').forEach(function(b){b.onclick=function(){
  var m=b.dataset.menu;
  if(m==='continue'){closeGameMenu(true);setStatus('运行中 · 按任意键')}
  else if(m==='save'||m==='load'||m==='undo'){
   closeGameMenu(true);
   if(m==='save')doSave(+b.dataset.slot||1);
   else if(m==='load')doLoad(+b.dataset.slot||1);
   else doUndoLoad();
  }
  else if(m==='cheats'){closeGameMenu(false);renderCheats();switchPage('cheats')}
  else if(m==='tune'){closeGameMenu(false);openTune()}
  else if(m==='settings'){closeGameMenu(false);gbaSetFrom='game';switchPage('gba-settings')}
  else if(m==='back'){closeGameMenu(false);resumeEmu();goBack('pick')}
  else{closeGameMenu(false);resumeEmu();goBack('home')}
 }});
 $('btnCheatsBack').onclick=function(){switchPage('game');resumeEmu()};
 $('btnCheatAdd').onclick=function(){
  var name=$('cheatName').value.trim(),code=$('cheatCode').value;
  if(!selectedFileName){$('cheatTip').textContent='先选游戏，金手指按游戏保存。';return}
  if(!name){$('cheatTip').textContent='先起个名称。';return}
  var lines=validCheatLines(code,cheatType);
  if(!lines){$('cheatTip').textContent='代码格式不对：CodeBreaker 每行 8+4 位，GameShark/Action Replay 每行 8+8 位。';return}
  var l=loadCheats();
  l.push({name:name,type:cheatType,master:$('cheatMaster').checked,code:lines.join('\n'),enabled:false});
  saveCheats(l);renderCheats();
  $('cheatName').value='';$('cheatCode').value='';$('cheatMaster').checked=false;
  $('cheatTip').textContent='已添加（默认关闭），打开开关后点「应用到内核」。';
 };
 $('btnCheatApply').onclick=applyCheats;
 $('btnPreviewCancel').onclick=function(){closeImportPreview();toast('已取消，没导入')};
 $('btnPreviewClose').onclick=closeImportPreview;
 $('btnPreviewConfirm').onclick=function(){var fn=previewConfirmFn;closeImportPreview();if(fn)fn()};

 document.addEventListener('visibilitychange',function(){if(document.hidden){clearPressed();pauseEmu()}});renderLibrary();renderGameProfile();addEventListener('resize',resizeCanvas);resizeCanvas();
 switchPage(getSetting('shell.onboardingDone','')==='1'?'home':'onboarding');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
