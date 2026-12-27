(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var hasShell=!!window.Shell;
var DEFAULT_REPO='https://raw.githubusercontent.com/dadejinshi/starlight-frontend-plugin/main/index.json';
var MANIFEST_URL='https://raw.githubusercontent.com/dadejinshi/starlight-frontend-plugin/main/manifest.json';
var CURRENT_CODE=9,CURRENT_NAME='4.3';
var THEMES=[['classic-gray','经典灰','#cfccc2'],['starlight-black','星夜黑','#16203a'],['cream','米白','#efe3c8'],['transparent','透明壳','#9fc8ae']];
var ORIENTS=[['portrait','竖屏'],['landscape','横屏'],['auto','自动']];
var KEYSIZES=[['small','小'],['medium','中'],['large','大']];
var UPDATES=[['auto','自动更新'],['wifi','仅 Wi-Fi'],['manual','手动检查']];
var KEY_LABELS={UP:'上',DOWN:'下',LEFT:'左',RIGHT:'右',A:'A',B:'B',L:'L',R:'R',SELECT:'Select',START:'Start'};
var CHIN={FAST_FORWARD:'快进',SAVE:'存档',LOAD:'读档',ROTATE:'横竖屏'};
var settings={theme:'classic-gray',orientation:'portrait',keySize:'medium',speedGear:'2',keyOpacity:'100',screenScale:'100',updateMode:'auto',repoUrl:DEFAULT_REPO};
var currentPage='home',gbaSetFrom='settings',selectedFileName=null,pressed=new Set(),chinTimer=null,lastShown='';
var pages={};['onboarding','home','plugins','settings','gba-settings','subscriptions','pick','game'].forEach(function(n){pages[n]=$('page-'+n)});

function getSetting(k,d){try{if(hasShell&&Shell.getSetting)return Shell.getSetting(k,d)||d;var v=localStorage.getItem('xy.'+k);return v===null?d:v}catch(e){return d}}
function setSetting(k,v){try{if(hasShell&&Shell.setSetting)Shell.setSetting(k,String(v));else localStorage.setItem('xy.'+k,String(v))}catch(e){}}
function toast(msg){var t=$('toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(t._h);t._h=setTimeout(function(){t.classList.add('hidden')},2200)}

function applySettings(){
 document.body.dataset.theme=settings.theme;
 document.body.dataset.keysize=settings.keySize;
 $('repoInput').value=settings.repoUrl;
 renderOpts($('setTheme'),THEMES,'theme',true);
 document.body.style.setProperty('--key-opacity',(+settings.keyOpacity||100)/100);
 document.body.style.setProperty('--screen-scale',(+settings.screenScale||100)/100);
 if($('gbaSettingsList'))renderGbaSettings();
 renderOpts($('setUpdateMode'),UPDATES,'updateMode');
}
function renderOpts(box,opts,key,swatch){
 box.innerHTML='';
 opts.forEach(function(o){
  var b=document.createElement('button');b.className='opt'+(settings[key]===o[0]?' on':'');
  b.innerHTML=(swatch?'<span class="sw" style="background:'+o[2]+'"></span>':'')+o[1];
  b.onclick=function(){settings[key]=o[0];setSetting(key,o[0]);applySettings();if(obStep<4)renderOb()};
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
 {key:'speedGear',icon:'speed',title:'快进档位',desc:'点下巴条「快进」时的倍速，音乐保持 1 倍不变调',opts:[['2','2 倍'],['3','3 倍'],['4','4 倍']]},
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

function switchPage(name){
 Object.keys(pages).forEach(function(n){pages[n].classList.toggle('active',n===name)});
 currentPage=name;
 var nav=$('bottomNav');
 nav.classList.toggle('hidden',['home','plugins','settings'].indexOf(name)<0);
 nav.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.dataset.nav===name)});
 if(hasShell&&Shell.setPage)try{Shell.setPage(name==='home'?'start':name)}catch(e){}
 if(name==='game')resizeCanvas();else $('gameMenu').classList.add('hidden');
}
window.onShellBack=function(target){
 var map={start:'home',home:'home',pick:'pick',game:'game',plugins:'plugins',settings:'settings','gba-settings':'gba-settings',subscriptions:'subscriptions'};
 switchPage(map[target]||'home');
};
function goBack(fallback){
 if(hasShell&&Shell.goBack)try{Shell.goBack();return}catch(e){}
 switchPage(fallback);
}

/* 插件列表：Shell 只读状态，装卸走空壳管理页（接口§13） */
function pluginData(){
 if(hasShell&&Shell.listPlugins){try{var d=JSON.parse(Shell.listPlugins());if(Array.isArray(d)&&d.length)return d}catch(e){}}
 return [{id:'gba-frontend',name:'GBA 前端',description:'竖屏掌机前端 · 1989 造型',versionName:hasShell?Shell.pluginVersion():'4.3',installed:true,enabled:true,current:true,hasUpdate:false}];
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
  var acts='<div class="card-actions"><button class="mini-btn" data-act="gba-settings">设置</button>'+
   (p.installed?'<button class="mini-btn" data-act="toggle">'+(p.enabled===false?'启用':'停用')+'</button><button class="mini-btn" data-act="uninstall">卸载</button>'
               :'<button class="mini-btn" data-act="install">安装</button>')+'</div>';
  return cardHTML(p,acts);
 }).join('');
 document.querySelectorAll('#recentList .plugin-card').forEach(function(c){c.onclick=function(){switchPage('pick')}});
 document.querySelectorAll('#pluginList .mini-btn').forEach(function(b){
  b.onclick=function(ev){ev.stopPropagation();if(b.dataset.act==='gba-settings'){gbaSetFrom='plugins';switchPage('gba-settings')}else toast('装卸停用请长按应用图标走空壳管理页，这里只看状态')};
 });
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
 if(hasShell&&Shell.checkPluginUpdate){
  try{var r=Shell.checkPluginUpdate();if(r&&r.then)r.then(compare).catch(function(){done('fail','检查失败，继续用缓存版 '+CURRENT_NAME)});else compare(typeof r==='string'?JSON.parse(r):r)}
  catch(e){done('fail','检查失败，继续用缓存版 '+CURRENT_NAME)}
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
function importSub(){
 var tip=$('subAddTip'),btn=$('btnSubImport');
 var info=parseRepoUrl($('subUrlInput').value);
 if(!info){tip.textContent='链接不对：要 https://github.com/作者/仓库 这样的 GitHub 仓库链接。';return}
 var list=loadSubs();
 if(list.some(function(s){return s.url===info.url})){tip.textContent='这个仓库已经订阅过了。';return}
 btn.disabled=true;btn.textContent='校验中…';tip.textContent='正在校验仓库清单…';
 function fail(){btn.disabled=false;btn.textContent='导入并校验';tip.textContent='校验失败：仓库里没找到可用的插件清单（index.json / manifest.json），没导入。只加信任的仓库。'}
 function ok(name){
  list.push({name:name||info.repo,url:info.url,enabled:true,isDefault:false});
  saveSubs(list);renderSubs();
  btn.disabled=false;btn.textContent='导入并校验';$('subUrlInput').value='';
  tip.textContent='导入成功，已启用。';toast('订阅已添加');
 }
 function tryFetch(url,isIndex,next){
  var ctl=('AbortController' in window)?new AbortController():null;
  var timer=ctl?setTimeout(function(){ctl.abort()},5000):null;
  fetch(url,ctl?{signal:ctl.signal,cache:'no-store'}:{cache:'no-store'})
   .then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})
   .then(function(d){if(timer)clearTimeout(timer);
    if(isIndex&&Array.isArray(d.plugins)&&d.plugins.length)ok(d.repoName);
    else if(!isIndex&&typeof d.versionCode==='number')ok(info.repo);
    else if(next)next();else fail()})
   .catch(function(){if(timer)clearTimeout(timer);if(next)next();else fail()});
 }
 tryFetch(info.index,true,function(){tryFetch(info.manifest,false,null)});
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
function handlePicked(name){
 if(name){selectedFileName=name;$('fileNameDisplay').textContent=name;$('btnEnterGame').disabled=false;$('obFileName').textContent=name}
 else{selectedFileName=null;$('fileNameDisplay').textContent='还没选文件';$('btnEnterGame').disabled=true}
}
window.onFilePicked=handlePicked;
window.onPluginUpdated=function(v){var t=$('updateTip');t.classList.remove('hidden');t.textContent='插件已更新到 '+v};

/* 游戏页按键 */
function resizeCanvas(){var s=Math.min(innerWidth/412,innerHeight/915);$('canvas').style.transform='translate(-50%,-50%) scale('+s+')'}
function updateKeyDisplay(){
 var d=$('keyDisplay');
 if(!pressed.size){if(lastShown!==''){d.textContent='按任意键';d.style.fontSize='32px';d.style.color='#9fc3ff';lastShown=''}}
 else{var str=Array.from(pressed).map(function(k){return KEY_LABELS[k]}).join('+');
  if(str!==lastShown){d.textContent=str;d.style.fontSize='56px';d.style.color='#fff';lastShown=str}}
}
function bindKeys(){
 document.querySelectorAll('[data-key]').forEach(function(el){
  var k=el.dataset.key;
  el.addEventListener('pointerdown',function(e){e.preventDefault();try{el.setPointerCapture(e.pointerId)}catch(_){}pressed.add(k);el.classList.add('on');updateKeyDisplay()});
  var off=function(){pressed.delete(k);el.classList.remove('on');updateKeyDisplay()};
  ['pointerup','pointercancel','pointerleave','lostpointercapture'].forEach(function(ev){el.addEventListener(ev,off)});
  el.addEventListener('contextmenu',function(e){e.preventDefault()});
 });
 document.querySelectorAll('.chin-btn:not(.chin-menu-btn)').forEach(function(btn){
  btn.addEventListener('pointerdown',function(e){e.preventDefault();clearTimeout(chinTimer);
   var d=$('keyDisplay');d.textContent=btn.dataset.action==='FAST_FORWARD'?'快进 '+settings.speedGear+' 倍':CHIN[btn.dataset.action];d.style.fontSize='40px';d.style.color='#f5c95c';lastShown='chin';
   chinTimer=setTimeout(function(){lastShown='x';updateKeyDisplay()},1200)});
  btn.addEventListener('contextmenu',function(e){e.preventDefault()});
 });
}

function init(){
 loadSettings();applySettings();renderPlugins('');renderOb();
 $('pluginVersion').textContent=hasShell?Shell.pluginVersion():'4.3预览';
 $('shellVersion').textContent=hasShell?Shell.shellVersion():'预览';
 document.querySelectorAll('#bottomNav button').forEach(function(b){b.onclick=function(){switchPage(b.dataset.nav)}});
 $('btnSearch').onclick=function(){$('searchBox').classList.toggle('hidden');if(!$('searchBox').classList.contains('hidden'))$('searchInput').focus()};
 $('searchInput').addEventListener('input',function(e){renderPlugins(e.target.value.trim())});
 $('btnStartPick').onclick=function(){switchPage('pick')};
 $('btnCheckUpdate').onclick=checkPluginUpdate;
 renderSubs();
 $('btnGbaSetBack').onclick=function(){switchPage(gbaSetFrom)};
 $('btnSubscriptions').onclick=function(){renderSubs();switchPage('subscriptions')};
 $('btnSubBack').onclick=function(){goBack('settings')};
 $('btnSubAdd').onclick=function(){$('subAddBox').classList.toggle('hidden');if(!$('subAddBox').classList.contains('hidden'))$('subUrlInput').focus()};
 $('btnSubImport').onclick=importSub;
 $('btnSubTutorial').onclick=function(){$('subTutorial').classList.toggle('hidden')};
 document.querySelector('.back-btn').onclick=function(){goBack('home')};
 $('btnPickFile').onclick=pickFile;
 $('fileInput').addEventListener('change',function(e){if(e.target.files.length)handlePicked(e.target.files[0].name)});
 $('btnEnterGame').onclick=function(){if(!selectedFileName)return;$('gameNameDisplay').textContent=selectedFileName;$('gameNameSmall').textContent=selectedFileName;switchPage('game')};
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
 $('btnGameMenu').addEventListener('pointerdown',function(e){e.preventDefault();$('gameMenu').classList.toggle('hidden')});
 document.querySelectorAll('#gameMenu button').forEach(function(b){b.onclick=function(){
  $('gameMenu').classList.add('hidden');
  if(b.dataset.menu==='back')goBack('pick');
  else if(b.dataset.menu==='settings'){gbaSetFrom='game';switchPage('gba-settings')}
  else goBack('home');
 }});

 addEventListener('resize',resizeCanvas);resizeCanvas();
 switchPage(getSetting('shell.onboardingDone','')==='1'?'home':'onboarding');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
