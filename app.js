function xyMain(){
'use strict';
var $=function(id){return document.getElementById(id)};
var hasShell=!!window.Shell;
var DEFAULT_REPO='https://raw.githubusercontent.com/dadejinshi/starlight-frontend-plugin/main/manifest.json';
var CURRENT_CODE=69,CURRENT_NAME='7.37';
var UI_THEMES=[['ios','清爽浅色','浅底白卡 · 大标题 · 软阴影'],['material','柔和圆角','大圆角 · 色调卡片 · 椭圆选中'],['fluent','紧凑信息','白底细边框 · 信息排布密'],['carbon','直角细线','灰白直角 · 细线列表 · 蓝竖条']]; /* 中性风格名，内部 id 不变，老存档不丢 */
var BODY_STYLES=[['modern','现代简约竖屏','浅灰磨砂 · 金月标志 · 灰蓝圆键','portrait'],['starnight','星夜黑竖屏','纯黑机身 · 金环圆键 · 星点','portrait'],['landscape','横屏现代','深灰横机 · 画面居中两侧按键','landscape'],['clear','透明壳竖屏','透壳见电路板电池 · 透明键','portrait']]; /* 7.7：造型只换材质/配色变量，几何与热区四造型共用同一套 DOM 坐标；预览/封面/游戏页同源代码绘制，不贴图 */
var ORIENTS=[['portrait','竖屏'],['landscape','横屏'],['auto','自动']];
var KEYSIZES=[['small','小'],['medium','中'],['large','大']];
var UPDATES=[['auto','自动更新'],['wifi','仅 Wi-Fi'],['manual','手动检查']];
var KEY_LABELS={UP:'上',DOWN:'下',LEFT:'左',RIGHT:'右',A:'A',B:'B',L:'L',R:'R',SELECT:'Select',START:'Start'};
var CHIN={FAST_FORWARD:'快进',SAVE:'存档',LOAD:'读档',ROTATE:'横竖屏'};
var TUNE_DEFAULTS={keyScale:'100',keyOpacity:'100',screenScale:'100',speedGear:'2',orientation:'portrait',showKeyHint:'1',keyVibrate:'0',turboA:'0',turboB:'0',turboPeriod:'6',screenFilter:'nearest',screenBrightness:'100',volume:'100',muted:'0'};
var settings={uiTheme:'ios',bodyStyle:'modern',orientation:'portrait',keySize:'medium',speedGear:'2',keyOpacity:'100',screenScale:'100',keyScale:'100',showKeyHint:'1',keyVibrate:'0',turboA:'0',turboB:'0',turboPeriod:'6',screenFilter:'nearest',screenBrightness:'100',volume:'100',muted:'0',updateMode:'auto',repoUrl:DEFAULT_REPO};
var currentPage='home',gbaSetFrom='settings',selectedFileName=null,selectedFile=null,pressed=new Set(),chinTimer=null,lastShown='';
var inputState=XYInput.createState(),emuSent=new Set(),turboStart={A:null,B:null},inputRaf=null,padConnected=false,padAxis={},padPrev={},currentOrient=null,suppressGbaRender=false;
var emu=null,emuStarting=false,startingGen=0,coreHasGame=false,lastStartError='',ffOn=false,ffApplied=null,gameRunning=false,runningFileName=null; /* 7.36 内核里真在跑的游戏名: 改选别游戏后回游戏页, 存档/金手指/内存仍记运行中的, 不串到已选的 */
function effectiveGameName(){return (gameRunning&&runningFileName)?runningFileName:selectedFileName}
var pages={};['onboarding','home','plugins','settings','gba-settings','pick','game','cheats','memory'].forEach(function(n){pages[n]=$('page-'+n)});

/* ===== 编排层 app.js：DOM/settings存储/emu出口/事件绑定。纯逻辑在 xy-library/xy-input/xy-display/xy-fastload/xy-home.js，模块不读 settings/localStorage/emu ===== */
function getSetting(k,d){try{if(hasShell&&Shell.getSetting)return Shell.getSetting(k,d)||d;var v=localStorage.getItem('xy.'+k);return v===null?d:v}catch(e){return d}}
function setSetting(k,v){try{if(hasShell&&Shell.setSetting)Shell.setSetting(k,String(v));else localStorage.setItem('xy.'+k,String(v))}catch(e){}}
function toast(msg){var t=$('toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(t._h);t._h=setTimeout(function(){t.classList.add('hidden')},2200)}
/* 7.3 P0：#canvas 内按钮（游戏菜单/重试）不能只靠 click——SDL/Emscripten 在 #canvas 冒泡层
   touchstart preventDefault 吞 click（7.2 云手机探针实证 pointerdown/up 落点正常、click 不生成）。
   改 pointerdown 触发（与下巴键一致）；click 只留键盘/无障碍路径（detail===0），
   且 pointerdown 后 700ms 内的 click 一律抑制，防 stopPropagation 放行 touch 后 click 复活双触发。
   touchstart/touchend 在按钮层 stopPropagation（不 preventDefault）阻断冒泡到 #canvas。 */
function bindTap(el,fn){
 if(!el)return;
 el.addEventListener('pointerdown',function(e){
  if(e.isPrimary===false||(e.button!==undefined&&e.button>0))return;
  e.preventDefault();el._tapAt=Date.now();fn.call(el,e);
 });
 el.onclick=function(e){
  if(e&&e.detail!==0)return; /* 鼠标/触摸 click 已由 pointerdown 处理 */
  if(Date.now()-(el._tapAt||0)<700)return;
  fn.call(el,e);
 };
 ['touchstart','touchend'].forEach(function(ev){
  el.addEventListener(ev,function(e){e.stopPropagation()},{passive:true});
 });
}

/*APPLY-BEGIN*/
function applySettings(){ /* 界面三项一律走 effectiveSetting：逐游戏差异 > 插件层 */
 if(UI_THEMES.every(function(t){return t[0]!==settings.uiTheme}))settings.uiTheme='ios';
 document.body.dataset.uiTheme=settings.uiTheme;
 if(BODY_STYLES.every(function(t){return t[0]!==settings.bodyStyle}))settings.bodyStyle='modern';
 document.body.dataset.bodyStyle=settings.bodyStyle;
 syncDrawerSelection();if(typeof renderHomeCover==='function')renderHomeCover(); /* 7.7 抽屉卡片懒渲染：applySettings 只切选中态，不重建 */
 var ks=+effectiveSetting('keyScale')||100;
 document.body.dataset.keysize=ks<=92?'small':ks>=108?'large':'medium';
 var ri=$('repoInput');if(ri){if(document.activeElement!==ri&&(!ri.dataset.synced||ri.value===ri.dataset.synced))ri.value=settings.repoUrl;ri.dataset.synced=settings.repoUrl;ri.title=settings.repoUrl}var rf=$('repoFull');if(rf)rf.textContent='完整地址：'+settings.repoUrl; /* 7.21 整行可核对; 7.31 未保存的仓库输入不被 applySettings 冲掉(点更新模式曾清掉刚填的地址) */
 document.body.style.setProperty('--key-opacity',(+effectiveSetting('keyOpacity')||100)/100);
 document.body.style.setProperty('--screen-scale',(+effectiveSetting('screenScale')||100)/100);
 document.body.style.setProperty('--ks',ks/100);
 if($('gbaSettingsList')&&!(typeof suppressGbaRender!=='undefined'&&suppressGbaRender))renderGbaSettings();
 renderOpts($('setUpdateMode'),UPDATES,'updateMode');
 if(typeof applyScreenAudio==='function')applyScreenAudio();
 if(typeof applyOrientation==='function')applyOrientation();
}
/*APPLY-END*/
function miniConsoleHTML(styleId){ /* 代码小机身：抽屉/引导预览与游戏页/封面同源材质，不加载全尺寸贴图 */
 return '<span class="mini-console mc-'+styleId+'" aria-hidden="true"><i class="mc-lr l"></i><i class="mc-lr r"></i>'+
  '<i class="mc-screen"></i><i class="mc-chin"></i><i class="mc-dpad"></i><i class="mc-ab b"></i><i class="mc-ab a"></i>'+
  '<i class="mc-sel"></i><i class="mc-led"></i></span>';
}
function segDesc(s){var a=String(s).split(' · ');return a.map(function(x,i){return '<span class="desc-seg">'+esc(x)+'</span>'+(i<a.length-1?'<span class="desc-sep"> · </span><wbr>':'')}).join('')} /* 7.25 分隔符连同两侧空格收进nowrap的desc-sep贴住前段, 只在·后wbr换行, ·不再落行首(7.24前置空格给了·前断点) */
function themeCard(t,on,previewCls,onclick,isBody){
 var b=document.createElement('button');b.type='button';
 b.className='ui-theme-card'+(on?' on':'');b.dataset.themeId=t[0];b.setAttribute('aria-pressed',on?'true':'false'); /* 7.30 抽屉卡选中态读屏可辨 */
 var preview=isBody?miniConsoleHTML(t[0]):'<span class="ui-theme-preview '+previewCls+'"><i class="pv-top"></i><i class="pv-title"></i><i class="pv-card"></i><i class="pv-btn"></i></span>';
 b.innerHTML=preview+'<span class="ui-theme-main"><b>'+t[1]+'</b><small>'+segDesc(t[2])+'</small></span>'+(on?'<span class="ui-theme-check">\u2713</span>':'');
 b.onclick=onclick;return b;
}
var drawerBuilt=false;
function renderUiThemes(){ /* 懒渲染：抽屉首次打开才建，之后只切 on 类 */
 if(drawerBuilt)return;
 var box=$('drawerUiThemeList');if(!box)return;
 UI_THEMES.forEach(function(t){
  box.appendChild(themeCard(t,settings.uiTheme===t[0],'pv-'+t[0],function(){previewUiTheme(t)},false));
 });
}
function renderBodyStyles(){
 if(drawerBuilt)return;
 var box=$('drawerBodyStyleList');if(!box)return;
 BODY_STYLES.forEach(function(t){
  box.appendChild(themeCard(t,settings.bodyStyle===t[0],'pv-body-'+t[0],function(){previewBodyStyle(t)},true));
 });
}
function syncDrawerSummary(){var el=$('drawerSummary');if(!el)return;var ui=(UI_THEMES.filter(function(t){return t[0]===settings.uiTheme})[0]||[])[1]||settings.uiTheme;var bd=(BODY_STYLES.filter(function(t){return t[0]===settings.bodyStyle})[0]||[])[1]||settings.bodyStyle;el.innerHTML=segDesc('当前预览：'+ui+' · '+bd)+'<small class="drawer-summary-note">确认应用才保存</small>'} /* 7.24 摘要主行分段不拆+小字独立行, 不再断词孤行 */
function syncDrawerSelection(){ /* 只切选中态与对勾徽标，不重建卡片、不重载预览 */
 [['drawerUiThemeList',settings.uiTheme],['drawerBodyStyleList',settings.bodyStyle]].forEach(function(pair){
  var box=$(pair[0]);if(!box)return;
  box.querySelectorAll('.ui-theme-card').forEach(function(card){
   var on=card.dataset.themeId===pair[1];
   card.classList.toggle('on',on);card.setAttribute('aria-pressed',on?'true':'false');
   var chk=card.querySelector('.ui-theme-check');
   if(on&&!chk){chk=document.createElement('span');chk.className='ui-theme-check';chk.textContent='\u2713';card.appendChild(chk)}
   else if(!on&&chk)chk.remove();
  });
 });
}
/* 二级菜单实时预览：点选只改内存+画面不落盘，确认应用才保存，取消/关菜单回滚快照 */
var themeSnapshot=null;
function ensureThemeSnapshot(){if(!themeSnapshot)themeSnapshot={uiTheme:settings.uiTheme,bodyStyle:settings.bodyStyle,orientation:settings.orientation}}
function previewUiTheme(t){ensureThemeSnapshot();settings.uiTheme=t[0];applySettings();syncDrawerSelection();syncDrawerSummary();toast('预览：'+t[1]+'，确认应用才保存')}
function previewBodyStyle(t){ensureThemeSnapshot();settings.bodyStyle=t[0];settings.orientation=t[3];applySettings();syncDrawerSelection();syncDrawerSummary();toast('预览造型：'+t[1]+'，确认应用才保存')}
function confirmTheme(){
 var orientChanged=!!(themeSnapshot&&settings.orientation!==themeSnapshot.orientation); /* 7.35 只改界面风格确认时不覆盖逐游戏方向差异, 真预览换方向才同步本游戏 */
 setSetting('uiTheme',settings.uiTheme);setSetting('bodyStyle',settings.bodyStyle);setSetting('orientation',settings.orientation);
 if(orientChanged&&typeof gameOverrideValue==='function'&&gameOverrideValue('orientation')!=='')setGameOverride('orientation',settings.orientation);
 themeSnapshot=null;applySettings();toast('主题已应用');
}
function cancelTheme(){
 if(themeSnapshot){settings.uiTheme=themeSnapshot.uiTheme;settings.bodyStyle=themeSnapshot.bodyStyle;settings.orientation=themeSnapshot.orientation;themeSnapshot=null;applySettings()}
}
/* 插件内菜单：主入口下巴菜单按钮；辅助左边缘非按键区滑动达阈值、长按机身标志/画面框。
   打开暂停+独占触摸+释放已按按键不透传，关闭恢复运行不重启不重载 */
var drawerResume=false;
function drawerOpen(){var d=$('pluginDrawer');return !!(d&&!d.classList.contains('hidden'))}
function openDrawer(resumeAfter){
 if(drawerOpen())return;
 drawerResume=(resumeAfter!==undefined)?!!resumeAfter:(currentPage==='game'&&gameRunning&&!emuPaused);
 clearPressed();if(currentPage==='game')pauseEmu();
 ensureThemeSnapshot();renderUiThemes();renderBodyStyles();drawerBuilt=true;syncDrawerSelection();syncDrawerSummary(); /* 首次打开才建卡，关抽屉不重建 */
 $('drawerBackdrop').classList.remove('hidden');$('pluginDrawer').classList.remove('hidden');
}
function closeDrawer(confirm){
 if(!drawerOpen())return;
 if(confirm)confirmTheme();else cancelTheme();
 $('drawerBackdrop').classList.add('hidden');$('pluginDrawer').classList.add('hidden');
 if(drawerResume&&currentPage==='game'&&$('gameMenu').classList.contains('hidden')&&$('tuneBackdrop').classList.contains('hidden'))resumeEmu();
 drawerResume=false;
}
function bindDrawer(){
 var start=null,tStart=null,longTimer=null;
 /* 左滑呼出统一出口：pointer/touch 双路径谁先达阈值谁呼出，并清掉另一路跟踪防同手势双触发/关后重开 */
 function swipeOpen(){start=null;tStart=null;openDrawer()}
 function swipeExcluded(t){return !!(t&&t.closest&&t.closest('[data-key],.chin-btn,button,input,select,textarea,a,.game-menu,.plugin-drawer,.tune-backdrop'))}
 document.addEventListener('pointerdown',function(e){
  if(drawerOpen())return;
  var ae=document.activeElement;
  if(ae&&(ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'))return;
  /* 长按只认机身标志/画面框 */
  if(e.target.closest&&e.target.closest('.top-logo,.screen-frame')){
   var x0=e.clientX,y0=e.clientY;
   longTimer=setTimeout(function(){longTimer=null;openDrawer()},550);
   var cancelLong=function(ev){if(Math.abs(ev.clientX-x0)>12||Math.abs(ev.clientY-y0)>12){clearTimeout(longTimer);longTimer=null}};
   document.addEventListener('pointermove',cancelLong,{once:true});
   document.addEventListener('pointerup',function(){clearTimeout(longTimer);longTimer=null},{once:true});
   document.addEventListener('pointercancel',function(){clearTimeout(longTimer);longTimer=null},{once:true}); /* 7.36 系统手势取消长按不许定时器到点仍开抽屉 */
   return;
  }
  /* 左滑辅助：只限左边缘非按键区，达阈值才呼出。
     7.3：边缘 28->36、阈值 52->32（7.2 实测 pointercancel 时 dx 约 34 未达 52 呼不出） */
  if(e.isPrimary===false)return;
  if(e.clientX>36)return;
  if(swipeExcluded(e.target))return;
  start={id:e.pointerId,x:e.clientX,y:e.clientY,lastDx:0,lastDy:0};
 },true);
 document.addEventListener('pointermove',function(e){
  if(!start||e.pointerId!==start.id)return;
  var dx=e.clientX-start.x,dy=e.clientY-start.y;
  start.lastDx=dx;start.lastDy=dy;
  if(Math.abs(dy)>70){start=null;return}
  if(dx>=32)swipeOpen();
 },true);
 /* pointercancel（系统手势/WebView 接管）时用最后跟踪的 lastDx 兜底：>=28 且纵向不离谱也呼出；
    pointerup 同理（快滑 move 事件可能只到 28~31）。
    7.3 补修：慢滑 300-800ms 实证 pointermove dx=19 即 pointercancel（未达 28 兜底），
    但 touchmove 继续——故加 touch 兜底（下），pointercancel 只清 pointer 路径不清 touch 路径。 */
 ['pointerup','pointercancel'].forEach(function(ev){document.addEventListener(ev,function(e){
  if(!start||e.pointerId!==start.id)return;
  var dx=Math.max(start.lastDx,e.clientX-start.x),dy=(ev==='pointercancel'?start.lastDy:e.clientY-start.y); /* cancel 时坐标不可靠，用跟踪值 */
  start=null;
  if(dx>=28&&Math.abs(dy)<=70)swipeOpen();
 },true)});
 /* touch 兜底（只观察不 preventDefault、passive，不挡系统返回手势/滚动，不设左边缘 touch-action:none）：
    起点左边缘 36 内、排除按键/按钮/菜单/抽屉/微调区，dx>=32 且 |dy|<=70 呼出，touchend/cancel dx>=28 兜底 */
 document.addEventListener('touchstart',function(e){
  if(drawerOpen()||tStart)return;
  var ae=document.activeElement;
  if(ae&&(ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'))return;
  var t=e.changedTouches&&e.changedTouches[0];if(!t||t.clientX>36)return;
  if(swipeExcluded(e.target))return;
  tStart={id:t.identifier,x:t.clientX,y:t.clientY,lastDx:0,lastDy:0};
 },{capture:true,passive:true});
 document.addEventListener('touchmove',function(e){
  if(!tStart)return;
  for(var i=0;i<e.changedTouches.length;i++){var t=e.changedTouches[i];if(t.identifier!==tStart.id)continue;
   var dx=t.clientX-tStart.x,dy=t.clientY-tStart.y;
   tStart.lastDx=dx;tStart.lastDy=dy;
   if(Math.abs(dy)>70){tStart=null;return}
   if(dx>=32&&Math.abs(dy)<=70)swipeOpen();
   return}
 },{capture:true,passive:true});
 ['touchend','touchcancel'].forEach(function(ev){document.addEventListener(ev,function(e){
  if(!tStart)return;
  for(var i=0;i<e.changedTouches.length;i++){var t=e.changedTouches[i];if(t.identifier!==tStart.id)continue;
   var dx=Math.max(tStart.lastDx,t.clientX-tStart.x),dy=(ev==='touchcancel'?tStart.lastDy:t.clientY-tStart.y);
   tStart=null;
   if(dx>=28&&Math.abs(dy)<=70)swipeOpen();
   return}
 },{capture:true,passive:true})});
 $('drawerBackdrop').addEventListener('pointerdown',function(e){e.preventDefault();closeDrawer(false)});
 $('btnDrawerClose').onclick=function(){closeDrawer(false)};
 $('btnDrawerConfirm').onclick=function(){closeDrawer(true)};
 $('btnDrawerCancel').onclick=function(){closeDrawer(false)};
}

/* 7.30 选项组选中态读屏可辨: .opt 的 .on 同步 aria-pressed(更新模式/GBA设置/逐游戏/排序收藏/金手指类型/内存位宽/引导/抽屉卡共用) */
function syncOptAria(root){(root||document).querySelectorAll('.opt,.ui-theme-card,.ob-theme-card').forEach(function(b){b.setAttribute('aria-pressed',b.classList.contains('on')?'true':'false')})}
document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('.opt,.ui-theme-card,.ob-theme-card'))setTimeout(function(){syncOptAria()},0)},true);
function renderOpts(box,opts,key,swatch){
 box.innerHTML='';
 opts.forEach(function(o){
  var b=document.createElement('button');b.className='opt'+(settings[key]===o[0]?' on':'');
  b.innerHTML=(swatch?'<span class="sw" style="background:'+o[2]+'"></span>':'')+o[1];
  b.onclick=function(){settings[key]=o[0];setSetting(key,o[0]);if(key==='keySize'){settings.keyScale=o[0]==='small'?'88':o[0]==='large'?'112':'100';setSetting('keyScale',settings.keyScale)}applySettings();renderGameProfile();if(obStep<OB.length-1)renderOb()};
  box.appendChild(b);
 });
 syncOptAria(box);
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
 {key:'orientation',icon:'orient',title:'方向',desc:'竖屏/横屏/自动真生效；自动依赖系统/空壳旋转，手机没横过来就仍是竖屏造型，强制横屏会把画面横过来',opts:ORIENTS},
 {key:'turboA',icon:'speed',title:'A 键连发',desc:'按住 A 自动连点，松开立即停',opts:[['0','关'],['1','开']]},
 {key:'turboB',icon:'speed',title:'B 键连发',desc:'按住 B 自动连点，松开立即停',opts:[['0','关'],['1','开']]},
 {key:'turboPeriod',icon:'speed',title:'连发速度',desc:'连发周期帧数，越小越快',opts:[['10','慢'],['6','中'],['4','快']]},
 {key:'screenFilter',icon:'screen',title:'画面滤镜',desc:'锐利像素/柔和缩放/复古扫描线',opts:[['nearest','锐利'],['smooth','柔和'],['retro','复古']]},
 {key:'screenBrightness',icon:'screen',title:'画面亮度',desc:'只调画面明暗，不改游戏本身',type:'slider',min:70,max:130,step:5,unit:'%'},
 {key:'volume',icon:'screen',title:'音量',desc:'游戏声音大小；快进时音乐随之变速（当前内核不宣称不变调）',type:'slider',min:0,max:100,step:5,unit:'%'},
 {key:'muted',icon:'screen',title:'静音',desc:'静音时保留音量滑杆位置，取消静音恢复',opts:[['0','有声'],['1','静音']]},
 {key:'keyOpacity',icon:'opacity',title:'按键透明度',desc:'按键半透明时能透出机身纹理',opts:[['70','70%'],['85','85%'],['100','不透明']]},
 {key:'screenScale',icon:'screen',title:'画面大小',desc:'画面在屏幕框内的占比，始终保持 3:2',opts:[['92','92%'],['96','96%'],['100','满框']]}
];
function renderGbaSettings(){
 var box=$('gbaSettingsList');box.innerHTML='';
 GBA_SETTINGS.forEach(function(item){
  var card=document.createElement('section');card.className='set-card';
  if(item.type==='slider'){
   card.innerHTML='<div class="set-head">'+ICONS[item.icon]+'<div><div class="set-title">'+item.title+'</div><p class="set-desc">'+item.desc+'</p></div></div>'+
    '<div class="gba-slider"><div class="tune-slider-top"><span class="set-desc">当前</span><span class="tune-val">'+settings[item.key]+item.unit+'</span></div>'+
    '<input type="range" min="'+item.min+'" max="'+item.max+'" step="'+(item.step||1)+'" value="'+settings[item.key]+'" aria-label="'+item.title+'"></div>';
   var sIn=card.querySelector('input[type=range]'),sVal=card.querySelector('.tune-val');
   sIn.addEventListener('input',function(){settings[item.key]=sIn.value;sVal.textContent=sIn.value+item.unit;setSetting(item.key,sIn.value);
    suppressGbaRender=true;applySettings();suppressGbaRender=false;renderGameProfile()});
  }else{
   card.innerHTML='<div class="set-head">'+ICONS[item.icon]+'<div><div class="set-title">'+item.title+'</div><p class="set-desc">'+item.desc+'</p></div></div><div class="opt-grid"></div>';
   renderOpts(card.querySelector('.opt-grid'),item.opts,item.key);
  }
  box.appendChild(card);
 });
}
function loadSettings(){ /* 7.34 存量坏设置清洗: 非法枚举回默认、数值钳制、开关归一、仓库地址非法回默认仓, 防无选中/滑杆乱值 */
 var defs={},raw={};Object.keys(settings).forEach(function(k){defs[k]=settings[k];raw[k]=getSetting(k,'');settings[k]=getSetting(k,settings[k])});
 var enums={uiTheme:UI_THEMES,bodyStyle:BODY_STYLES,orientation:ORIENTS,keySize:KEYSIZES,updateMode:UPDATES,
  speedGear:[['2'],['3'],['4']],turboPeriod:[['10'],['6'],['4']],screenFilter:[['nearest'],['smooth'],['retro']]};
 Object.keys(enums).forEach(function(k){if(!enums[k].some(function(o){return o[0]===String(settings[k])}))settings[k]=defs[k];else settings[k]=String(settings[k])});
 var ranges={keyScale:[80,120],keyOpacity:[50,100],screenScale:[85,100],screenBrightness:[70,130],volume:[0,100]};
 Object.keys(ranges).forEach(function(k){var n=+settings[k];settings[k]=isFinite(n)?String(Math.max(ranges[k][0],Math.min(ranges[k][1],Math.round(n)))):defs[k]});
 ['showKeyHint','keyVibrate','turboA','turboB','muted'].forEach(function(k){settings[k]=(settings[k]==='1'||settings[k]==='0')?settings[k]:defs[k]});
 var repoInfo=parseRepoUrl(settings.repoUrl);
 if(repoInfo)settings.repoUrl=repoInfo.manifest;
 else if(!/^https:\/\/[^\s]+\.json(?:\?[^\s]*)?$/.test(settings.repoUrl||''))settings.repoUrl=DEFAULT_REPO;
 /* 7.37 清洗结果回写存储: 原先只改内存, 坏值(bogus/999/未归一仓库地址)每次启动反复清洗、别的读取方仍拿到坏值; 只回写已存且被改的键, 未存的不凭空建键 */
 Object.keys(settings).forEach(function(k){if(raw[k]!==''&&String(raw[k])!==String(settings[k]))setSetting(k,settings[k])});
}
/*PERGAME-BEGIN*/
/* 逐游戏配置、只存差异：插件(settings) → 逐游戏(game.<名>.<key>)，空串=跟随插件；
   未选游戏一律拦截，绝不写 game..key 空名键；非逐游戏项不许写差异层 */
var PER_GAME_ITEMS=[
 {key:'speedGear',title:'快进档位',desc:'点下巴条「快进」时的倍速',def:'2',opts:[['2','2 倍'],['3','3 倍'],['4','4 倍']]},
 {key:'keyScale',title:'按键大小',desc:'十字、A/B、L/R 整体缩放',def:'100',min:80,max:120,unit:'%'},
 {key:'keyOpacity',title:'按键透明度',desc:'半透明时透出机身纹理',def:'100',min:50,max:100,unit:'%'},
 {key:'screenScale',title:'画面大小',desc:'屏幕框内占比，始终 3:2',def:'100',min:85,max:100,unit:'%'},
 {key:'orientation',title:'方向',desc:'自动依赖系统/空壳旋转',def:'portrait',opts:[['portrait','竖屏'],['landscape','横屏'],['auto','自动']]},
 {key:'turboA',title:'A 键连发',desc:'按住 A 自动连点',def:'0',opts:[['0','关'],['1','开']]},
 {key:'turboB',title:'B 键连发',desc:'按住 B 自动连点',def:'0',opts:[['0','关'],['1','开']]},
 {key:'turboPeriod',title:'连发速度',desc:'周期帧数，越小越快',def:'6',opts:[['10','慢'],['6','中'],['4','快']]},
 {key:'screenFilter',title:'画面滤镜',desc:'锐利/柔和/复古扫描线',def:'nearest',opts:[['nearest','锐利'],['smooth','柔和'],['retro','复古']]},
 {key:'screenBrightness',title:'画面亮度',desc:'只调画面明暗',def:'100',min:70,max:130,step:5,unit:'%'},
 {key:'volume',title:'音量',desc:'快进时音乐随之变速',def:'100',min:0,max:100,step:5,unit:'%'},
 {key:'muted',title:'静音',desc:'保留音量滑杆位置',def:'0',opts:[['0','有声'],['1','静音']]}];
function perGameItem(k){for(var i=0;i<PER_GAME_ITEMS.length;i++)if(PER_GAME_ITEMS[i].key===k)return PER_GAME_ITEMS[i];return null}
function sanitizeSetting(k,v){ /* 旧存量/手改的非法值：选项外回退、数值钳制，防界面被撑爆 */
 var it=perGameItem(k);if(!it||v==null||v==='')return v;
 if(it.opts)return it.opts.some(function(o){return o[0]===String(v)})?String(v):null;
 var n=+v;if(!isFinite(n))return null;
 return String(Math.max(it.min,Math.min(it.max,Math.round(n))));
}
function gameOverrideKey(k){return selectedFileName?'game.'+selectedFileName.replace(/\.[^.]+$/,'')+'.'+k:null}
function gameOverrideValue(k){ /* 本游戏差异，''=跟随插件；未选游戏/非法差异都按跟随 */
 if(!selectedFileName||!perGameItem(k))return '';
 var v=sanitizeSetting(k,getSetting(gameOverrideKey(k),''));
 return v==null?'':v;
}
function effectiveSetting(k){
 if(!perGameItem(k))return settings[k];
 var v=gameOverrideValue(k);
 if(v!=='')return v;
 var p=sanitizeSetting(k,settings[k]);
 return p==null||p==='' ?perGameItem(k).def:p;
}
function settingSource(k){return gameOverrideValue(k)!==''?'game':'plugin'}
function setGameOverride(k,v){ /* v=''或null=恢复跟随；返回是否真写入 */
 if(!selectedFileName||!perGameItem(k))return false;
 var s=(v==null||v==='')?'':sanitizeSetting(k,v);
 if(s==null)return false;
 setSetting(gameOverrideKey(k),s);
 return true;
}
function gameOverrideCount(){return PER_GAME_ITEMS.filter(function(it){return gameOverrideValue(it.key)!==''}).length}
function clearGameOverrides(){ /* 清当前游戏全部差异，返回清掉项数；未选游戏拦截 */
 if(!selectedFileName)return 0;
 var n=0;
 PER_GAME_ITEMS.forEach(function(it){if(gameOverrideValue(it.key)!==''){setSetting(gameOverrideKey(it.key),'');n++}});
 return n;
}
/*PERGAME-END*/
/* P0 条目模型：只存元数据不存ROM字节，id稳定挂档案/金手指 */
function loadEntries(){try{var d=JSON.parse(getSetting('game.entries',''));return XYLibrary.sanitizeEntries(d)}catch(e){}return[]} /* 形状清洗过滤坏条目，防渲染白屏 */
function saveEntries(l){setSetting('game.entries',JSON.stringify(l))}
var libPrefs=XYLibrary.sanitizePrefs(getSetting('game.libPrefs','')),libQuery='',libHighlightId=null,libComposing=false;
function saveLibPrefs(){setSetting('game.libPrefs',JSON.stringify(libPrefs))}
function syncLibToolbar(){
 var si=$('libSearch');if(si&&si.value!==libQuery)si.value=libQuery;
 document.querySelectorAll('[data-lib-sort]').forEach(function(b){b.classList.toggle('on',b.dataset.libSort===libPrefs.sort)});
 var fp=$('btnLibFavPin'),fo=$('btnLibFavOnly');
 if(fp)fp.classList.toggle('on',libPrefs.favPin);if(fo)fo.classList.toggle('on',libPrefs.favOnly);
 syncOptAria(); /* 7.30 工具栏切.on后同步aria-pressed, 防初始不一致 */
}
function upsertEntry(name,size){ /* 选文件不算游玩：lastPlayedAt 只在点进入游戏时 touch；新选重置搜索/只看收藏并高亮 */
 var l=loadEntries(),e=l.filter(function(x){return x.fileName===name})[0];
 if(!e){e={id:'g'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),fileName:name,displayName:name.replace(/\.[^.]+$/,''),sizeBytes:size||0,addedAt:Date.now(),lastPlayedAt:0,favorite:false};l.unshift(e)}
 else if(size)e.sizeBytes=size; /* 6.3：令牌取到字节后条目大小同步更新，不停在 0 */
 saveEntries(l);libQuery='';libPrefs.favOnly=false;saveLibPrefs();libHighlightId=e.id;syncLibToolbar();renderLibrary();return e;
}
function touchLastPlayed(name){ /* 7.35 进入时捕获游戏名: idle 回调前改选别游戏不把最近游玩记到新游戏头上 */
 name=name||selectedFileName;
 if(!name)return;
 var l=loadEntries(),e=l.filter(function(x){return x.fileName===name})[0];
 if(e){e.lastPlayedAt=Date.now();saveEntries(l);renderLibrary()}
}
function entryUnsupportedMsg(name){ /* 7.32 旧库条目(.7z/其它格式)点开前先明拒, 不清已选游戏、不弹选文件假装能开 */
 if(/\.7z$/i.test(name||''))return '「'+name+'」是 .7z 压缩包，当前内核解不了；请先解压成 .gba/.gbc/.gb 或 .zip 再选，旧条目可手动删';
 if(!/\.(gba|gbc|gb|zip)$/i.test(name||''))return '「'+name+'」不是支持的游戏格式（.gba/.gbc/.gb/.zip），旧条目可手动删';
 return '';
}
function renderLibrary(){ /* 视图走 xy-library 纯逻辑，不改存储顺序；仍手动选、不扫描不联网 */
 var box=$('gameLibrary');if(!box)return;var l=loadEntries();
 var view=XYLibrary.visible(l,libPrefs,libQuery);
 var cnt=$('libCount');if(cnt)cnt.textContent='显示 '+view.length+' / 共 '+l.length+' 个';
 syncLibToolbar();
 /* 7.21 空库时搜索/排序/收藏无对象可操作, 一并禁用防误以为能点; 有条目即恢复 */
 var libEmpty=!l.length;
 ['libSearch','btnLibSearchClear','btnLibFavPin','btnLibFavOnly'].forEach(function(id){var el=$(id);if(el)el.disabled=libEmpty});
 document.querySelectorAll('[data-lib-sort]').forEach(function(b){b.disabled=libEmpty});
 if(!view.length){
  if(!l.length)box.innerHTML='<p class="note">还没游戏条目，手动选一个游戏文件后自动建条目（只记名字，不扫描手机）。</p>';
  else if(libQuery)box.innerHTML='<p class="note">搜不到「'+esc(libQuery)+'」，换个词试试。</p><button class="ghost-btn wide" data-lib-action="clear-search">清除搜索</button>';
  else if(libPrefs.favOnly)box.innerHTML='<p class="note">只看收藏下没有条目，先给游戏点 ☆ 收藏，或关掉只看收藏。</p><button class="ghost-btn wide" data-lib-action="fav-off">关闭只看收藏</button>';
  else box.innerHTML='<p class="note">没有可显示的条目。</p>';
 }else{
  box.innerHTML=view.map(function(e){var bad=entryUnsupportedMsg(e.fileName);return '<div class="sub-card'+(e.id===libHighlightId?' lib-highlight':'')+'"><div class="sub-main" data-entry-open="'+esc(e.id)+'" role="button" tabindex="0" aria-label="'+(bad?'不能开玩 ':'开玩 ')+esc(e.displayName)+'" title="'+(bad?'格式不支持':'重新选这个游戏文件')+'"><b>'+esc(e.displayName)+'</b><p class="sub-url">'+esc(e.fileName)+' · '+(e.sizeBytes?Math.round(e.sizeBytes/1048576*10)/10+'MB':'大小未知')+(e.lastPlayedAt?' · 上次游玩 '+fmtSlotTime(e.lastPlayedAt):' · 还没玩过')+'</p><p class="sub-url lib-open-hint">'+(bad?'⚠ 格式不支持，解压/换文件后重新选（条目可删）':'点这里开玩（缓存直进）')+'</p></div><button class="mini-btn lib-act" data-entry-fav="'+esc(e.id)+'" aria-label="'+(e.favorite?'取消收藏 ':'收藏 ')+esc(e.displayName)+'" aria-pressed="'+!!e.favorite+'">'+(e.favorite?'★':'☆')+'</button><button class="mini-btn lib-act" data-entry-del="'+esc(e.id)+'" aria-label="删除条目 '+esc(e.displayName)+'">删除</button></div>'}).join(''); /* 7.29 条目键盘可达+读屏说清游戏名/收藏态; 7.32 旧.7z条目不再提示缓存直进 */
 }
 box.onclick=function(ev){ /* 事件委托：收藏/删除/空结果出口 */
  var t=ev.target;
  var fav=t.closest?t.closest('[data-entry-fav]'):null,del=t.closest?t.closest('[data-entry-del]'):null,act=t.closest?t.closest('[data-lib-action]'):null,open=t.closest?t.closest('[data-entry-open]'):null;
  if(fav){var a=loadEntries(),e=a.filter(function(x){return x.id===fav.dataset.entryFav})[0];if(e)e.favorite=!e.favorite;saveEntries(a);renderLibrary()}
  else if(open){ /* 6.1：先查本地缓存（只存手动选过的），命中直接开；没缓存才重新选，绝不拿名字进黑屏页 */
   var oe=loadEntries().filter(function(x){return x.id===open.dataset.entryOpen})[0];
   var badMsg=oe?entryUnsupportedMsg(oe.fileName):'';
   if(badMsg){toast(badMsg+(selectedFileName?'。仍是之前选的「'+selectedFileName+'」':''));return} /* 7.32 不清已选、不弹选文件 */
   if(oe){var cg=++cacheOpenGen;tryRomCache(oe.fileName,oe.sizeBytes||0).then(function(hit){
    if(cg!==cacheOpenGen)return; /* 7.34 后点的条目/手动选文件已接管, 旧缓存结果丢弃 */
    if(hit){handlePicked(oe.fileName,hit);toast('已用本地缓存「'+oe.fileName+'」，点进入游戏');}
    else{clearSelectedForReselect('本地没缓存，请重新选「'+oe.fileName+'」文件');pickFile();}
   });}else pickFile();
  }
  else if(del){if(!confirm('删除条目记录？不删原文件，逐游戏设置保留。'))return;saveEntries(loadEntries().filter(function(x){return x.id!==del.dataset.entryDel}));renderLibrary()}
  else if(act&&act.dataset.libAction==='clear-search'){libQuery='';syncLibToolbar();renderLibrary()}
  else if(act&&act.dataset.libAction==='fav-off'){libPrefs.favOnly=false;saveLibPrefs();renderLibrary()}
 };
 box.onkeydown=function(ev){var o=ev.target.closest?ev.target.closest('[data-entry-open]'):null;if(o&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();o.click()}}; /* 7.29 Enter/空格同点击开玩 */
}
function renderGameProfile(){
 var box=$('gameProfile');if(!box)return;
 if(!selectedFileName){
  box.innerHTML='<section class="set-card"><div class="set-title">逐游戏档案</div>'+
   '<p class="set-desc">先选游戏，再给它单独设快进、方向、连发、滤镜、音量等，只存差异。未选游戏时不能改，也不会写入任何逐游戏设置。</p>'+
   '<button class="ghost-btn wide" disabled>清除本游戏全部差异</button></section>';
  return;
 }
 var n=gameOverrideCount();
 var html='<section class="set-card"><div class="set-title">逐游戏档案 · '+esc(selectedFileName)+'</div>'+
  '<p class="set-desc">只改这个游戏、只存差异；没改的跟随下面的插件设置，插件层改动不影响本游戏已改的项。存档类型/RTC 当前内核不支持改，不假装。</p>'+
  '<button class="ghost-btn wide" id="btnClearGameOverrides"'+(n?'':' disabled')+'>清除本游戏全部差异（已改 '+n+' 项）</button>';
 PER_GAME_ITEMS.forEach(function(it){
  var src=settingSource(it.key),eff=effectiveSetting(it.key);
  var plug=sanitizeSetting(it.key,settings[it.key]);if(plug==null||plug==='')plug=it.def;
  html+='<div class="pg-item" data-pg="'+it.key+'"><div class="pg-head"><div><div class="set-title">'+it.title+'</div>'+
   '<p class="set-desc">'+it.desc+'</p></div>'+
   '<span class="pg-src '+src+'" data-pg-src>'+(src==='game'?'本游戏已改':'跟随插件')+'</span></div>';
  if(it.opts){
   html+='<div class="opt-grid">'+it.opts.map(function(o){
    return '<button class="opt'+(eff===o[0]?' on':'')+'" aria-pressed="'+(eff===o[0])+'" data-pg-opt="'+o[0]+'">'+o[1]+'</button>'}).join('')+'</div>'+
    '<p class="set-desc">插件档位 '+esc((it.opts.filter(function(o){return o[0]===plug})[0]||[])[1]||plug)+'</p>';
  }else{
   html+='<div class="tune-slider-top"><span class="set-desc">当前 <b data-pg-val>'+eff+it.unit+'</b> · 插件 '+plug+it.unit+'</span></div>'+
    '<input type="range" min="'+it.min+'" max="'+it.max+'" step="'+(it.step||1)+'" value="'+eff+'" aria-label="'+it.title+'（逐游戏）">';
  }
  html+='<button class="mini-btn pg-follow" data-pg-follow'+(src==='game'?'':' disabled')+'>恢复跟随插件</button></div>';
 });
 box.innerHTML=html+'</section>';
 var clear=$('btnClearGameOverrides');
 if(clear)clear.onclick=function(){
  var c=gameOverrideCount();if(!c)return;
  if(!confirm('清除「'+selectedFileName+'」的全部逐游戏差异（'+c+' 项）？清除后全部跟随插件设置。'))return;
  clearGameOverrides();applySettings();renderGameProfile();toast('已清除本游戏全部差异，全部跟随插件');
 };
 box.querySelectorAll('.pg-item').forEach(function(row){
  var key=row.dataset.pg;
  row.querySelectorAll('[data-pg-opt]').forEach(function(b){b.onclick=function(){
   if(setGameOverride(key,b.dataset.pgOpt)){applySettings();renderGameProfile();toast('逐游戏档案已保存')}
   else toast('先选游戏，再改逐游戏设置');
  }});
  var slider=row.querySelector('input[type=range]');
  if(slider)slider.addEventListener('input',function(){
   if(!setGameOverride(key,slider.value)){toast('先选游戏，再改逐游戏设置');return}
   applySettings();
   /* 拖动中不重渲染整卡（滑杆会被换掉），只就地更新值/来源标/恢复钮/清除计数 */
   var it=perGameItem(key);
   row.querySelector('[data-pg-val]').textContent=slider.value+it.unit;
   var tag=row.querySelector('[data-pg-src]');tag.textContent='本游戏已改';tag.className='pg-src game';
   row.querySelector('[data-pg-follow]').disabled=false;
   var c=$('btnClearGameOverrides');
   if(c){c.disabled=false;c.textContent='清除本游戏全部差异（已改 '+gameOverrideCount()+' 项）'}
  });
  row.querySelector('[data-pg-follow]').onclick=function(){
   if(setGameOverride(key,'')){applySettings();renderGameProfile();toast('已恢复跟随插件')}
   else toast('先选游戏，再改逐游戏设置');
  };
 });
}


function switchPage(name){
 if(currentPage==='game'&&name!=='game'){clearPressed();pauseEmu()} /* 7.34 离开游戏页一律暂停, 不在选游戏/首页后台继续跑(声音/进度) */
 Object.keys(pages).forEach(function(n){pages[n].classList.toggle('active',n===name)});
 currentPage=name;
 var nav=$('bottomNav');
 nav.classList.toggle('hidden',['home','plugins','settings'].indexOf(name)<0);
 nav.querySelectorAll('button').forEach(function(b){var on=b.dataset.nav===name;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}); /* 7.28 底栏当前页读屏可辨 */
 if(hasShell&&Shell.setPage)try{Shell.setPage(name==='home'?'start':name)}catch(e){}
 if(name==='game'){resizeCanvas();syncGamepadPrev();ensureInputLoop();if(gameRunning&&runningFileName){$('gameNameDisplay').textContent=runningFileName;$('gameNameSmall').textContent=runningFileName}}else $('gameMenu').classList.add('hidden'); /* 7.36 回游戏页标题说运行中的游戏, 不说刚改选还没进的 */
 if(name==='home')renderHome(); /* 7.33 回首页重渲染封面/列表: 删条目/游玩后只刷了游戏库, 封面曾残留已删游戏继续玩 */
 if(name==='gba-settings')renderGameProfile();
 if(name==='home'||name==='pick'){schedulePreload();try{refreshRomCacheInfo()}catch(e){}}
}
/* 7.3 P0：系统返回先关层、不退页。空壳回调前已弹一层栈（target=弹后栈顶），
   若只关菜单不补栈，下次返回会再弹一层跳过本页（如 game->pick 后再返回直接 home）。
   故关层后按 currentPage 补栈：Shell.setPage 语义同名截断/新名压栈，
   仅当映射后 currentPage 与 target 不同才补（相同说明栈顶已是本页，补了反而同名截断误删中间页）；
   drawer 在 home 开、target=start 时映射同为 start，跳过不补。 */
function restoreShellPage(target){
 var cur=currentPage==='home'?'start':currentPage;
 if(cur===target)return;
 if(hasShell&&Shell.setPage)try{Shell.setPage(cur)}catch(e){}
}
window.onShellBack=function(target){
 if(!$('previewBackdrop').classList.contains('hidden')){closeImportPreview();restoreShellPage(target);return} /* 7.29 导入预览是顶层弹窗: 系统返回先关它不退页, 防跨页残留+确认回调仍armed */
 if(drawerOpen()){closeDrawer(false);restoreShellPage(target);return}
 if(!$('tuneBackdrop').classList.contains('hidden')){closeTune();if(currentPage==='game')resumeEmu();restoreShellPage(target);return}
 if(currentPage==='game'&&!$('gameMenu').classList.contains('hidden')){closeGameMenu(true);restoreShellPage(target);return}
 var map={start:'home',home:'home',pick:'pick',game:'game',plugins:'plugins',settings:'settings','gba-settings':'gba-settings',cheats:'cheats',memory:'memory'};
 switchPage(map[target]||'home');
 if(map[target]==='game'&&$('gameMenu').classList.contains('hidden')&&$('tuneBackdrop').classList.contains('hidden')&&!drawerOpen()&&!document.hidden)resumeEmu(); /* 7.34 系统返回回游戏页恢复(子页期间暂停), 层开着不误恢复 */
};
function goBack(fallback){
 if(hasShell&&Shell.goBack)try{Shell.goBack();return}catch(e){}
 switchPage(fallback);
}

/* 插件列表：真插件目录（xy-home.js）打底，Shell 只读状态覆盖，装卸走空壳管理页（接口§13） */
function shellPluginList(){
 if(hasShell&&Shell.listPlugins){try{var d=JSON.parse(Shell.listPlugins());if(Array.isArray(d))return d}catch(e){}}
 return null;
}
function pluginData(){
 var list=XYHome.mergePlugins(shellPluginList());
 if(hasShell&&Shell.pluginVersion){try{var v=Shell.pluginVersion();list.forEach(function(p){if(p.id==='gba-frontend'&&v)p.versionName=String(v)})}catch(e){}}
 return list;
}
function statusBadge(p){
 if(p.hasUpdate)return '<span class="badge up">有更新</span>';
 if(!p.installed)return '<span class="badge off">未装</span>';
 if(p.enabled===false)return '<span class="badge off">已停用</span>';
 return '<span class="badge">'+(p.current?'当前 · 已启用':'已启用')+'</span>';
}
function cardAriaLabel(p){ /* 7.28 读屏说清状态+点下去去向, 与statusBadge/entryFor同源判定 */
 var st=p.hasUpdate?'有更新':(!p.installed?'未装':(p.enabled===false?'已停用':(p.current?'当前已启用':'已启用')));
 var dest=XYHome.entryFor(p)==='pick'?'打开选游戏':(!p.installed?'去插件页查看':'去插件页管理');
 return p.name+'，'+st+'，'+dest;
}
function cardHTML(p,actions,compact){
 if(compact)return '<div class="plugin-card home-card" data-id="'+esc(p.id)+'" role="button" tabindex="0" aria-label="'+esc(cardAriaLabel(p))+'">'+ /* 7.27 卡可聚焦, Enter/空格触发同点击; 7.28 aria拼状态去向 */
  '<div class="home-card-top"><div class="plugin-ico home-ico">'+esc(p.icon||'✦')+'</div><b>'+esc(p.name)+'</b></div>'+
  '<p class="home-desc">'+esc(p.description||'')+'</p>'+
  '<div class="home-meta"><span class="home-ver">'+esc(p.versionName||'-')+'</span>'+statusBadge(p)+'</div></div>';
 return '<div class="plugin-card" data-id="'+esc(p.id)+'"><div class="plugin-ico">'+esc(p.icon||'✦')+'</div><div><b>'+esc(p.name)+'</b> '+statusBadge(p)+
 '<p>'+esc(p.description||'')+'</p><p>版本 '+esc(p.versionName||'-')+'</p></div>'+(actions||'')+'</div>';
}
/* 首页最近使用：存 getSetting('home.lastUsed')（本地即 localStorage xy.home.lastUsed），只记点卡时间 */
var homeQuery='';
function loadHomeLastUsed(){try{return XYHome.sanitizeLastUsed(JSON.parse(getSetting('home.lastUsed','')))}catch(e){return{}}}

/* 7.4 首屏封面：当前机身实图 + 继续入口（最近游玩条目；无条目引导选游戏，不扫描手机） */
function renderHomeCover(){
 var btn=$('btnHomeContinue'),sub=$('homeCoverSub'),cover=$('homeCover');if(!btn)return;
 var body=BODY_STYLES.filter(function(t){return t[0]===settings.bodyStyle})[0]||BODY_STYLES[0];
 if(cover)cover.dataset.bodyStyle=body[0]; /* 7.5 正视图代码绘制封面随造型换色，不贴图 */
 var l=loadEntries().filter(function(e){return e.lastPlayedAt>0}).sort(function(a,b){return b.lastPlayedAt-a.lastPlayedAt});
 var last=l[0]||loadEntries()[0];
 if(last){btn.innerHTML='▶ 继续玩<span class="cont-name">'+esc(last.displayName)+'</span>'; /* 7.23 长游戏名独立一行省略, 不再绿/宝石式断词 */sub.innerHTML='<span class="desc-seg">'+esc(body[1])+'</span><br><span class="desc-seg">'+(entryUnsupportedMsg(last.fileName)?'⚠ 格式不支持，解压后重新选':'上次游玩 '+(last.lastPlayedAt?fmtSlotTime(last.lastPlayedAt):'还没玩过'))+'</span>'; /* 7.32 最近条目是旧.7z时封面先说清, 不假装继续玩 */ /* 7.27 副文案显式两行, 不再第一行拖尾·(7.26截图) */btn.dataset.entryId=last.id}
 else{btn.textContent='▶ 选个游戏开玩';sub.innerHTML='<span class="desc-seg">'+esc(body[1])+'</span><br>手动选文件，不扫描手机';delete btn.dataset.entryId} /* 7.27 无条目同样两行无拖尾· */
}
function clearSelectedForReselect(msg){ /* 7.7 继续/条目入口缓存未命中：清掉旧选择、禁用进入，绝不进错旧游戏 */
 pickedGen++;cacheOpenGen++;selectedFile=null;selectedFileName=null;
 $('fileNameDisplay').textContent='还没选文件';$('btnEnterGame').disabled=true;
 if(msg)toast(msg);
}
function bindHomeCover(){
 var btn=$('btnHomeContinue');if(!btn||btn._bound)return;btn._bound=true;
 btn.onclick=function(){
  var id=btn.dataset.entryId;
  if(!id){switchPage('pick');return}
  var e=loadEntries().filter(function(x){return x.id===id})[0];
  if(!e){switchPage('pick');return}
  var badHome=entryUnsupportedMsg(e.fileName);
  if(badHome){switchPage('pick');renderLibrary();toast(badHome+(selectedFileName?'。仍是之前选的「'+selectedFileName+'」':''));return} /* 7.32 继续玩旧.7z: 去选游戏页明说, 不清已选不弹选文件 */
  var cg2=++cacheOpenGen;
  tryRomCache(e.fileName,e.sizeBytes||0).then(function(hit){
   if(cg2!==cacheOpenGen)return; /* 7.34 同游戏库: 旧继续结果不覆盖新选择 */
   switchPage('pick');
   if(hit){handlePicked(e.fileName,hit);toast('已用本地缓存「'+e.fileName+'」，点进入游戏')}
   else clearSelectedForReselect('本地没缓存，请重新选「'+e.fileName+'」文件');
  });
 };
}
function renderHome(){
 renderHomeCover();bindHomeCover();
 var sc=$('btnHomeSearchClear');if(sc)sc.classList.toggle('hidden',!homeQuery); /* 7.27 有搜索词才显清除钮 */
 var list=XYHome.sortRecent(XYHome.filterPlugins(pluginData(),homeQuery),loadHomeLastUsed());
 var rt=$('recentTitle');if(rt)rt.textContent=homeQuery?('搜索结果 · '+list.length+' 个'):'最近插件'; /* 7.28 搜索后标题不再误导为最近插件, 空词恢复 */
 var box=$('recentList');
 if(!list.length){
  box.innerHTML='<div class="home-empty"><p class="note">没找到「'+esc(homeQuery)+'」，换个词试试。</p>'+
   '<button id="btnClearHomeSearch" class="ghost-btn wide">清除搜索</button></div>';
  $('btnClearHomeSearch').onclick=function(){homeQuery='';$('searchInput').value='';renderHome();$('searchInput').focus()};
  return;
 }
 box.innerHTML=list.map(function(p){return cardHTML(p,null,true)}).join('');
 box.querySelectorAll('.home-card').forEach(function(c){
  c.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();c.click()}}; /* 7.27 键盘可达 */
  c.onclick=function(){
   var p=list.filter(function(x){return x.id===c.dataset.id})[0]||{id:c.dataset.id};
   setSetting('home.lastUsed',JSON.stringify(XYHome.touchLastUsed(loadHomeLastUsed(),p.id)));
   var entry=XYHome.entryFor(p);
   if(entry==='plugins'){renderPluginPage();toast(p.installed?'在插件页管理这个插件':'还没装，去插件页看怎么装')}
   switchPage(entry);
  };
 });
}
/* 插件页已装列表：原大卡+微调/设置/装卸按钮；只列已装/当前/空壳报过的，目录里未装的不冒充已装 */
function renderPluginPage(){
 var list=pluginData().filter(function(p){return p.installed||p.current||p.fromShell});
 $('pluginList').innerHTML=list.map(function(p){
  var acts='<div class="card-actions"><button class="mini-btn" data-act="tune">微调</button><button class="mini-btn" data-act="gba-settings">设置</button>'+
   (p.installed?'<button class="mini-btn" data-act="toggle">'+(p.enabled===false?'启用':'停用')+'</button><button class="mini-btn" data-act="uninstall">卸载</button>'
               :'<button class="mini-btn" data-act="install">安装</button>')+'</div>';
  return cardHTML(p,acts);
 }).join('');
 document.querySelectorAll('#pluginList .mini-btn').forEach(function(b){
  b.onclick=function(ev){ev.stopPropagation();if(b.dataset.act==='tune')openTune();else if(b.dataset.act==='gba-settings'){gbaSetFrom='plugins';switchPage('gba-settings')}else toast('装卸停用请长按应用图标走空壳管理页，这里只看状态')};
 });
}
function renderPlugins(){renderHome();renderPluginPage()}

/* 空壳仓桥回调（接口§15）：addRepo/checkUpdate 共用 onShellCallback */
var shellCallbacks={},shellCbSeq=0;
window.onShellCallback=function(id,resultJson){
 var fn=shellCallbacks[id];delete shellCallbacks[id];
 if(!fn)return;
 var r;try{r=JSON.parse(resultJson)}catch(e){r={ok:false,message:'空壳返回看不懂'}}
 fn(r);
};
function shellCall(method,args,fn){ /* 7.36 空壳回调永不回时按钮永久禁用假死: 15秒超时明说失败, 迟到回调丢弃不二次执行 */
 var id='cb'+(++shellCbSeq)+'-'+Date.now(),done=false;
 var timer=setTimeout(function(){if(done)return;done=true;delete shellCallbacks[id];fn({ok:false,message:'空壳没回应，超时了'})},15000);
 shellCallbacks[id]=function(r){if(done)return;done=true;clearTimeout(timer);fn(r)};
 try{Shell[method].apply(null,args.concat([id]))}
 catch(e){if(!done){done=true;clearTimeout(timer);delete shellCallbacks[id];fn({ok:false,message:String(e&&e.message||e)})}}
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
 var repo=(settings.repoUrl&&settings.repoUrl.indexOf('https://')===0)?settings.repoUrl:DEFAULT_REPO; /* 7.31 检查更新真用保存的仓库地址, 不再写死默认仓(改了地址保存后仍查旧仓=假保存) */
 fetch(repo+(repo.indexOf('?')<0?'?':'&')+'t='+Date.now(),ctl?{signal:ctl.signal,cache:'no-store'}:{cache:'no-store'})
  .then(function(resp){if(!resp.ok)throw new Error(resp.status);return resp.json()})
  .then(function(m){if(timer)clearTimeout(timer);compare(m)})
  .catch(function(){if(timer)clearTimeout(timer);done('fail','检查失败，继续用缓存版 '+CURRENT_NAME)});
}

/* 订阅管理：版式自研，数据存设置桥；默认仓不可删只可停用（接口§11） */
var DEFAULT_SUB={name:'星夜插件仓',url:'https://github.com/dadejinshi/starlight-frontend-plugin',enabled:true,isDefault:true};
function loadSubs(){ /* 7.32 存量清洗: 坏条目(null/类型错/非法仓链接/重复)过滤, 默认仓缺失补回, 防 renderSubs 抛错中断 init 后半段绑定 */
 try{var d=JSON.parse(getSetting('subscriptions',''));
  if(Array.isArray(d)){var seen={},out=[];
   d.forEach(function(s){
    if(!s||typeof s!=='object'||Array.isArray(s))return;
    var info=typeof s.url==='string'?parseRepoUrl(s.url):null;
    if(!info||seen[info.url])return;seen[info.url]=1;
    var isDef=info.url===DEFAULT_SUB.url;
    out.push({name:(typeof s.name==='string'&&s.name.trim())?s.name.trim().slice(0,80):(isDef?DEFAULT_SUB.name:(info.branch&&info.branch!=='main'?info.repo+'（'+info.branch+'）':info.repo)),
     url:info.url,enabled:s.enabled!==false,isDefault:isDef});
   });
   if(!seen[DEFAULT_SUB.url])out.unshift(JSON.parse(JSON.stringify(DEFAULT_SUB)));
   return out;
  }
 }catch(e){}
 return [JSON.parse(JSON.stringify(DEFAULT_SUB))];
}
function saveSubs(list){setSetting('subscriptions',JSON.stringify(list))}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function closeSubMenus(){document.querySelectorAll('.sub-menu').forEach(function(x){x.classList.add('hidden')});
 document.querySelectorAll('[data-sub-menu]').forEach(function(b){b.setAttribute('aria-expanded','false')})} /* 7.30 订阅菜单统一关闭: 点外/Esc/切换都走这里 */
document.addEventListener('pointerdown',function(e){if(!e.target.closest||!e.target.closest('.sub-menu-wrap'))closeSubMenus()});
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeSubMenus()});
function renderSubs(){
 var list=loadSubs();
 $('subList').innerHTML=list.map(function(s,i){
  return '<div class="sub-card"><div class="sub-main"><b>'+esc(s.name)+'</b>'+(s.isDefault?' <span class="badge">默认</span>':'')+
   '<p class="sub-url">'+esc(s.url)+'</p></div>'+
   '<label class="switch"><input type="checkbox" data-sub-toggle="'+esc(s.url)+'" aria-label="启用订阅：'+esc(s.name)+'"'+(s.enabled?' checked':'')+'><span></span></label>'+ /* 7.36 按url身份操作, 渲染后列表变了下标不指错仓 */
   '<div class="sub-menu-wrap"><button class="dots-btn" data-sub-menu="'+i+'" aria-label="更多：'+esc(s.name)+'" aria-haspopup="menu" aria-expanded="false">⋮</button>'+
   '<div class="sub-menu hidden" id="subMenu'+i+'">'+
   '<button data-sub-copy="'+esc(s.url)+'">复制链接</button>'+
   (s.isDefault?'<button disabled>默认仓不可删除</button>':'<button data-sub-del="'+esc(s.url)+'">删除订阅</button>')+
   '</div></div></div>';
 }).join('');
 document.querySelectorAll('[data-sub-toggle]').forEach(function(t){
  t.onchange=function(){var l=loadSubs(),x=l.filter(function(y){return y.url===t.dataset.subToggle})[0];if(!x){renderSubs();return}x.enabled=t.checked;saveSubs(l);toast(t.checked?'订阅已启用':'订阅已停用，不参与更新检查')};
 });
 document.querySelectorAll('[data-sub-menu]').forEach(function(b){
  b.onclick=function(e){e.stopPropagation();var m=$('subMenu'+b.dataset.subMenu);var was=m.classList.contains('hidden');
   closeSubMenus(); /* 7.30 先全关再开目标, aria-expanded 同步 */
   if(was){m.classList.remove('hidden');b.setAttribute('aria-expanded','true')}};
 });
 document.querySelectorAll('[data-sub-copy]').forEach(function(b){
  b.onclick=function(){closeSubMenus();var u=b.dataset.subCopy;
   if(navigator.clipboard)navigator.clipboard.writeText(u).then(function(){toast('链接已复制')},function(){toast(u)});else toast(u)};
 });
 document.querySelectorAll('[data-sub-del]').forEach(function(b){
  b.onclick=function(){saveSubs(loadSubs().filter(function(y){return y.url!==b.dataset.subDel}));renderSubs();toast('订阅已删除，已装插件不受影响')};
 });
}
function parseRepoUrl(v){ /* 7.32 作者/仓库名按 GitHub 规则校验(拒 ../.. 路径穿越式链接), /tree/分支 与 raw 斜杠分支真用该分支不再误查 main, issues 等非仓库页拒收 */
 if(typeof v!=='string')return null;
 v=v.trim();
 var owner='([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)',repo='([A-Za-z0-9._-]+?)';
 function okBranch(b){return !!b&&!/\s|[?#]/.test(b)&&b.split('/').every(function(x){return x&&x!=='.'&&x!=='..'})}
 function okRepo(r){return !!r&&!/^\.+$/.test(r)}
 var m=v.match(new RegExp('^https://github\\.com/'+owner+'/'+repo+'(?:\\.git)?(?:/tree/(.+?))?/?$'));
 if(m){var branch=m[3]?m[3].replace(/\/+$/,''):'main';
  if(!okRepo(m[2])||!okBranch(branch))return null;
  return{owner:m[1],repo:m[2],branch:branch,url:'https://github.com/'+m[1]+'/'+m[2]+(branch==='main'?'':'/tree/'+branch), /* 7.33 订阅身份带分支: 同仓 dev 分支不再被误判已订阅 main */
   index:'https://raw.githubusercontent.com/'+m[1]+'/'+m[2]+'/'+branch+'/index.json',
   manifest:'https://raw.githubusercontent.com/'+m[1]+'/'+m[2]+'/'+branch+'/manifest.json'};}
 m=v.match(new RegExp('^https://raw\\.githubusercontent\\.com/'+owner+'/'+repo+'/(.+)/(?:index|manifest)\\.json$'));
 if(m){if(!okRepo(m[2])||!okBranch(m[3]))return null;
  return{owner:m[1],repo:m[2],branch:m[3],url:'https://github.com/'+m[1]+'/'+m[2]+(m[3]==='main'?'':'/tree/'+m[3]),
   index:'https://raw.githubusercontent.com/'+m[1]+'/'+m[2]+'/'+m[3]+'/index.json',
   manifest:'https://raw.githubusercontent.com/'+m[1]+'/'+m[2]+'/'+m[3]+'/manifest.json'};} /* 7.31 粘 index.json 也能归一出 manifest */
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
 if(!info){tip.textContent='链接不对：要 https://github.com/作者/仓库 这样的 GitHub 仓库链接（可带 /tree/分支）。';return}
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
   var fresh=loadSubs(); /* 7.34 确认时重读: 预览期间的开关/删除不被旧列表覆盖 */
   if(!fresh.some(function(s){return s.url===info.url}))fresh.push({name:name||(info.branch&&info.branch!=='main'?info.repo+'（'+info.branch+'）':info.repo),url:info.url,enabled:true,isDefault:false});
   saveSubs(fresh);renderSubs();$('subUrlInput').value='';
   tip.textContent='导入成功，已启用。';toast('订阅已添加');
  });
 }
 function tryFetch(url,isIndex,next){
  var ctl=('AbortController' in window)?new AbortController():null;
  var timer=ctl?setTimeout(function(){ctl.abort()},5000):null;
  fetch(url,ctl?{signal:ctl.signal,cache:'no-store'}:{cache:'no-store'})
   .then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})
   .then(function(d){if(timer)clearTimeout(timer);
    if(isIndex&&Array.isArray(d.plugins)&&d.plugins.length)ok(d.repoName,d.plugins.length+' 个插件：'+d.plugins.map(function(x){return x&&typeof x==='object'?((x.name||x.id||'插件')+' '+(x.versionName||'')):'插件'}).join('、')); /* 7.33 清单含 null 条目不抛错误报校验失败 */
    else if(!isIndex&&typeof d.versionCode==='number')ok(null,'单插件 · 版本 '+(d.versionName||d.versionCode));
    else if(next)next();else fail()})
   .catch(function(){if(timer)clearTimeout(timer);if(next)next();else fail()});
 }
 tryFetch(info.index,true,function(){tryFetch(info.manifest,false,null)});
}

/* 本地导入插件：与导入游戏严格隔离——独立入口/类型校验/存储键，不执行插件代码，装载走空壳 */
var PLUGIN_STORE_KEY='plugin.localImports';
var GAME_EXT=/\.(gba|gbc|gb|zip)$/i,PLUGIN_EXT=/\.(json|zip)$/i,GAME_ONLY_EXT=/\.(gba|gbc|gb|7z)$/i; /* 7.31 .7z 内核不解压: 选文件时明拒, 不再收下建条目缓存后进游戏才 loadGame 失败 */
function loadLocalPlugins(){ /* 7.32 存量清洗同订阅: 坏条目过滤防 renderLocalPlugins 抛错 */
 try{var d=JSON.parse(getSetting(PLUGIN_STORE_KEY,''));
  if(Array.isArray(d)){var seenH={},out=[];
   d.forEach(function(x){if(!x||typeof x!=='object'||Array.isArray(x)||typeof x.name!=='string'||!x.name.trim())return;
    var h=typeof x.hash==='string'?x.hash:'';if(h&&seenH[h])return;if(h)seenH[h]=1;
    out.push({name:x.name.trim().slice(0,120),detail:typeof x.detail==='string'?x.detail:'',hash:h,at:(isFinite(+x.at)&&+x.at>0)?+x.at:0})});
   return out}
 }catch(e){}return[]}
function saveLocalPlugins(l){setSetting(PLUGIN_STORE_KEY,JSON.stringify(l))}
function renderLocalPlugins(){
 var box=$('localPluginList');if(!box)return;
 var list=loadLocalPlugins();
 box.innerHTML=list.length?list.map(function(p,i){
  return '<div class="sub-card"><div class="sub-main"><b>'+esc(p.name)+'</b> <span class="badge off">本地导入</span>'+
   '<p class="sub-url">'+esc(p.detail||'')+'</p></div>'+
   '<button class="mini-btn" data-local-del="'+esc(p.hash||(p.name+'|'+p.at))+'">移除记录</button></div>'; /* 7.36 按hash/名+时间身份删, 下标错位不删错记录 */
 }).join(''):'<p class="note">还没本地导入过插件。</p>';
 box.querySelectorAll('[data-local-del]').forEach(function(b){
  b.onclick=function(){var k=b.dataset.localDel,l=loadLocalPlugins(),idx=-1;for(var j=0;j<l.length;j++)if((l[j].hash||(l[j].name+'|'+l[j].at))===k){idx=j;break}if(idx>=0)l.splice(idx,1);saveLocalPlugins(l);renderLocalPlugins();toast('已移除本地导入记录')};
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
   if(!data||typeof data!=='object'||Array.isArray(data)){refuse('这不是插件清单（缺 plugins 或 versionCode/files），没导入。');return null} /* 7.33 null/标量 JSON 明说不是清单, 不再误报读取文件失败 */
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
    var fresh=loadLocalPlugins(); /* 7.34 确认时重读: 预览期间删的记录不复活 */
    if(!(hash&&fresh.some(function(p){return p.hash===hash})))fresh.unshift({name:file.name,detail:detail,hash:hash,at:Date.now()});
    saveLocalPlugins(fresh);renderLocalPlugins();
    tip.textContent='导入成功，已记录。插件代码不在这里执行，装载校验走空壳。';
    toast('插件已导入');
   });
  });
 }).catch(function(){refuse('读取文件失败，没导入。')});
}

/* 首次引导六步：风格/造型两维（与插件内菜单主题同一套），之后方向/按键/更新/选文件 */
var OB=[
 {title:'选界面风格',desc:'只管页面颜色、圆角和排布，引导里点选即保存。之后在游戏页下巴「菜单→主题」里换，先预览、确认才保存。',kind:'ui'},
 {title:'选机身造型',desc:'只管机身长相，引导里点选即保存。之后在游戏页下巴「菜单→主题」里换，先预览、确认才保存。',kind:'body'},
 {title:'默认方向',desc:'选横屏造型会自动横屏；自动依赖系统/空壳旋转。',key:'orientation',opts:ORIENTS},
 {title:'按键大小',desc:'手大选大，游戏页按键整体放大。',key:'keySize',opts:KEYSIZES},
 {title:'更新方式',desc:'插件更新不用重装应用，自动更新最省事。',key:'updateMode',opts:UPDATES},
 {title:'选游戏文件',desc:'手动选一个，只记名字，不扫描手机、不读内容。'}
];
var obStep=0;
function renderObTheme(s){
 var box=$('obOptions');box.innerHTML='';box.className='opt-grid ob-theme-grid';
 (s.kind==='ui'?UI_THEMES:BODY_STYLES).forEach(function(t){
  var on=s.kind==='ui'?settings.uiTheme===t[0]:settings.bodyStyle===t[0];
  var b=document.createElement('button');b.type='button';b.className='ob-theme-card'+(on?' on':'');b.setAttribute('aria-pressed',on?'true':'false'); /* 7.30 引导卡选中态读屏可辨 */
  b.innerHTML=(s.kind==='body'?miniConsoleHTML(t[0]):'<span class="ui-theme-preview pv-'+t[0]+'"><i class="pv-top"></i><i class="pv-title"></i><i class="pv-card"></i><i class="pv-btn"></i></span>')+'<b>'+t[1]+'</b><small>'+segDesc(t[2])+'</small><span class="ob-check'+(on?'':' off')+'" aria-hidden="'+(on?'false':'true')+'">✓ 已选</span>'; /* 7.26 已选行常驻占位(未选visibility:hidden), 切换选中卡高不跳、行内等高 */
  b.onclick=function(){
   if(s.kind==='ui'){settings.uiTheme=t[0];setSetting('uiTheme',t[0])}
   else{settings.bodyStyle=t[0];settings.orientation=t[3];setSetting('bodyStyle',t[0]);setSetting('orientation',t[3])}
   applySettings();renderOb();
  };
  box.appendChild(b);
 });
}
function renderOb(){
 var s=OB[obStep],last=OB.length-1;
 $('obTitle').textContent=(obStep+1)+' / '+OB.length+' · '+s.title;
 if(obStep===last){var obUi=(UI_THEMES.filter(function(t){return t[0]===settings.uiTheme})[0]||[])[1]||'',obBd=(BODY_STYLES.filter(function(t){return t[0]===settings.bodyStyle})[0]||[])[1]||'';$('obDesc').innerHTML='<span class="phrase-seg">已选：'+esc(obUi)+'</span> <span class="phrase-seg">· '+esc(obBd)+'。</span> <span class="phrase-seg">手动选一个游戏，</span> <span class="phrase-seg">只记名字，</span> <span class="phrase-seg">不扫描手机。</span>'}else $('obDesc').textContent=s.desc; /* 7.24 末步说明分短语nowrap, 只在短语间换行不断词 */
 $('obDots').innerHTML=OB.map(function(_,i){return '<i class="'+(i===obStep?'on':'')+'"></i>'}).join('');
 $('obFolder').classList.toggle('hidden',obStep!==last);
 $('obOptions').classList.toggle('hidden',obStep===last);
 if(s.kind)renderObTheme(s);
 else if(s.key){$('obOptions').className='opt-grid';renderOpts($('obOptions'),s.opts,s.key,s.sw)}
 $('btnObBack').style.visibility=obStep===0?'hidden':'visible';
 $('btnObSkip').style.display=obStep===last?'none':''; /* 7.24 末步跳过真移除占位(原visibility:hidden留大空档), 完成按钮flex填满 */
 $('btnObNext').textContent=obStep===last?'完成，开始用':'下一步';
}
function finishOb(){setSetting('shell.onboardingDone','1');switchPage('home');toast('设置好了，选游戏开玩')}

/* 选文件（6.3）：普通 File 路径不变；空壳 v3 回调 onFilePicked(displayName, token字符串) 时，
   第二参不是 File，必须按令牌去空壳同源地址取字节组装 File，绝不能把字符串存进 selectedFile。 */
/*PICKED-BEGIN*/
var pickedGen=0,cacheOpenGen=0; /* 令牌取字节/缓存打开都是异步的：新选/新点后旧一代结果作废，不覆盖当前选择(7.34 缓存竞态) */
function pickFile(){if(hasShell&&Shell.pickFile)Shell.pickFile();else $('fileInput').click()}
function applyPickedFile(name,file){ /* 已拿到 File（或只回名字）后的共同落点：条目/预读/进入按钮一并更新 */
 selectedFileName=name;selectedFile=file||null;lastStartError='';$('fileNameDisplay').textContent=name;$('btnEnterGame').disabled=!file;/* 7.7 只回名字时先禁用，缓存命中补到字节才放行 */$('obFileName').textContent=name;
 /* 非关键渲染出错不能丢掉已选文件、不能让进入按钮失效（6.0） */
 try{upsertEntry(name,file?file.size:0)}catch(e){}
 try{applySettings()}catch(e){}
 try{renderGameProfile()}catch(e){}
 try{schedulePreload()}catch(e){}
 try{prefetchRom(name,file)}catch(e){} /* 6.1：选完立刻并行预读，进游戏只剩写FS+loadGame */
 if(!file)tryRomCache(name,0).then(function(hit){ /* 空壳只回名字：本地缓存命中就补字节，未命中清选禁用不进错旧游戏 */
  if(selectedFileName!==name||selectedFile)return;
  if(hit){selectedFile=hit;$('btnEnterGame').disabled=false;
   toast('已用本地缓存「'+name+'」（'+XYFastLoad.fmtBytes(hit.size)+'），点进入游戏');prefetchRom(name,hit);}
  else clearSelectedForReselect('本地没缓存，请重新选「'+name+'」文件');
 });
}
function handlePicked(name,file){
 cacheOpenGen++; /* 7.34 手动选文件接管, 在途缓存打开结果作废 */
 if(name&&/\.7z$/i.test(name)){var m7='「'+name+'」是 .7z 压缩包，当前内核解不了，没选上；请先解压成 .gba/.gbc/.gb 或 .zip 再选'+(selectedFileName?'。仍是之前选的「'+selectedFileName+'」':'');toast(m7);if(!selectedFileName)$('fileNameDisplay').textContent=m7;return} /* 7.31 选时明拒, 不建条目/不缓存/不放行进入 */
 if(name&&PLUGIN_EXT.test(name)&&!/\.zip$/i.test(name)){toast('这是插件文件，请去「插件」页导入');return}
 if(name&&!GAME_EXT.test(name)){toast('这里只收游戏文件（.gba/.gbc/.gb/.zip）');return}
 var gen=++pickedGen;
 if(name&&typeof file==='string'){ /* 空壳 v3 令牌：先禁用进入按钮，取到字节组装 File 后才放行 */
  selectedFileName=name;selectedFile=null;lastStartError='';
  $('fileNameDisplay').textContent=name;$('btnEnterGame').disabled=true;$('obFileName').textContent=name;
  try{applySettings()}catch(e){}
  try{renderGameProfile()}catch(e){}
  try{schedulePreload()}catch(e){} /* 取字节与内核预加载并行，进游戏不串行等 */
  if(!file){var emptyMsg='读取游戏文件失败：空壳没给文件令牌，「'+name+'」没拿到字节，请重新选文件';
   $('fileNameDisplay').textContent=emptyMsg;toast(emptyMsg);return}
  toast('正在读取「'+name+'」…');
  Promise.resolve().then(function(){return fetch('https://appassets.androidplatform.net/picked/'+file)})
  .then(function(r){
   if(!r||!r.ok)throw new Error('空壳返回 '+(r?r.status:'无响应'));
   return r.blob();
  }).then(function(blob){
   if(gen!==pickedGen||selectedFileName!==name)return; /* 已改选/取消，旧令牌结果丢弃 */
   if(!blob||!blob.size)throw new Error('文件是空的');
   var pickedFile;
   try{pickedFile=new File([blob],name,{type:blob.type||'application/octet-stream'})}
   catch(e){pickedFile=blob;try{Object.defineProperty(pickedFile,'name',{value:name})}catch(_){}}
   applyPickedFile(name,pickedFile);
   toast('已读取「'+name+'」'+(typeof XYFastLoad!=='undefined'?'（'+XYFastLoad.fmtBytes(pickedFile.size)+'）':'')+'，点进入游戏');
  }).catch(function(e){
   if(gen!==pickedGen)return;
   selectedFile=null;$('btnEnterGame').disabled=true;
   var msg='读取游戏文件失败：「'+name+'」没拿到字节（'+(e&&e.message?e.message:e)+'），请重新选文件';
   $('fileNameDisplay').textContent=msg;toast(msg); /* 失败明说，不假装已选好、不进黑屏页 */
  });
  return;
 }
 if(name)applyPickedFile(name,file);
 else{selectedFileName=null;selectedFile=null;$('fileNameDisplay').textContent='还没选文件';$('btnEnterGame').disabled=true;try{applySettings()}catch(e){}try{renderGameProfile()}catch(e){}}
}
window.onFilePicked=handlePicked;
/*PICKED-END*/
window.onPluginUpdated=function(v){var t=$('updateTip');t.classList.remove('hidden');t.textContent='插件已更新到 '+v};

/* ===== 旧核心载入块（暂留 app.js，后续拆分顺序见 docs/26） ===== */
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
 if(!gameRunning&&lastStartError){
  /* 6.0：启动失败原因常驻画面，存档等临时提示只进小字，绝不覆盖失败原因让用户只剩黑屏 */
  var d0=$('keyDisplay');d0.textContent=lastStartError;d0.style.fontSize='17px';d0.style.color='#f5c95c';lastShown='status';
 }else if(!gameRunning){var d=$('keyDisplay');d.textContent=msg;d.style.fontSize=msg.length>18?'17px':'24px';d.style.color='#f5c95c';lastShown='transient'}
 transientTimer=setTimeout(function(){lastShown='x';updateKeyDisplay()},ms||1600);
}
function failStart(msg,mode){ /* 所有启动失败统一出口：原因常驻+重试钮，禁止静默黑屏 */
 lastStartError=msg;emuStarting=false;gameRunning=false;
 $('screenSlot').classList.remove('running');
 setStatus(msg);showRetry(mode||'retry');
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

/* 6.1 快速载入：选文件即并行预读（与内核预加载同时跑），进游戏只剩同步写FS+loadGame；
   首帧优先：存档/金手指本就不在启动链，画面校验/音量/缓存落盘全推到首帧后。 */
var romPrefetch=null; /* {key,promise->{name,chunks,total,blob}} 只留当前所选一个 */
function wrapCachedBlob(hit){var b=hit.blob;return{name:hit.name,size:hit.size,cachedExtracted:true, /* 缓存里已是解出的游戏字节，zip 名也不再解压 */
 slice:function(a,z){return b.slice(a,z)},arrayBuffer:function(){return b.arrayBuffer()}};}
function tryRomCache(name,size){
 if(typeof XYFastLoad==='undefined')return Promise.resolve(null);
 return XYFastLoad.romCacheGet(name,size).then(function(hit){
  if(!hit&&size&&/\.zip$/i.test(name))return XYFastLoad.romCacheGet(name,0); /* zip 存的是解出的游戏，大小与 zip 本身不同 */
  if(hit&&size&&!/\.zip$/i.test(name)&&hit.size!==size)return null; /* 7.34 同名不同size是另一版本, 按名回退命中不算数, 宁可重选不进错版 */
  return hit;
 }).then(function(hit){return hit?wrapCachedBlob(hit):null}).catch(function(){return null});
}
function prefetchRom(name,file){
 if(!file||typeof XYFastLoad==='undefined')return;
 var key=XYFastLoad.cacheKey(name,file.size);
 if(romPrefetch&&romPrefetch.key===key)return;
 var promise=((/\.zip$/i.test(name)&&!file.cachedExtracted)
  ? readGamePayload(file).then(function(pl){return{name:pl.name,total:pl.bytes.length,
     chunks:XYFastLoad.chunkPlan(pl.bytes.length).map(function(q){return pl.bytes.subarray(q[0],q[1])}),
     blob:new Blob([pl.bytes])};})
  : XYFastLoad.readChunksParallel(file).then(function(chunks){return{name:name,total:file.size,chunks:chunks,blob:file};}) /* 7.7 落缓存用原 File，不从 chunks 拼新 Blob */
 ).catch(function(e){if(romPrefetch&&romPrefetch.key===key)romPrefetch=null;throw e});
 promise.catch(function(){}); /* 预读失败不吵，进游戏时再走原路报错 */
 romPrefetch={key:key,promise:promise,t0:nowMs()};
}
function refreshRomCacheInfo(){
 var el=$('romCacheInfo');if(!el||typeof XYFastLoad==='undefined')return;
 XYFastLoad.romCacheInfo().then(function(info){
  el.textContent=info.count?('本地游戏缓存：'+info.count+' 个 · 占 '+XYFastLoad.fmtBytes(info.bytes)+'（只存你手动选过的，不扫手机；下次点条目直接进）')
   :'本地游戏缓存：空（选过的游戏会自动存一份到本机，下次点条目直接进；只存手动选的，不扫手机）';
  var b=$('btnClearRomCache');if(b)b.disabled=!info.count;
 }).catch(function(){});
}
var frameCount=0,endedFrameCount=0,frameWatchTimer=null,framePollTimer=null,watchdogTrippedGen=0,watchdogFrameCount=0,frameProbeCanvas=null,firstFrameAt=0,startTimingRef=null,coreCbMod=null,coreCbGen=0,coreCbBytes=0;
/* 7.2 判活只看帧：frameCount持续增长=内核在跑，永不因探针黑failStart/停gameRunning/禁用存档。
   litSeen/probe* 只是canvas亮像素探针(纯诊断渲染)：WebGL未开preserveDrawingBuffer时
   2D drawImage在合成后读必黑(7.0误报根因)，故探针改ended回调内gl.readPixels同步采样；
   读不到也只记诊断行，不触发任何失败路径。仅frameCount=0(真无帧)才走卡住failStart。 */
var litSeen=false,probeAttempts=0,probeLitCount=0,lastProbeRatio=0,lastProbeErr='',probeMethod='',probeGL=null,probeGLChecked=false,savePresetNote='';
function diagStr(){var c=$('emuCanvas');var d='frameCount='+frameCount+' 探针='+(litSeen?'亮':'黑')+'('+probeLitCount+'/'+probeAttempts+',亮比'+lastProbeRatio.toFixed(3)+(probeMethod?','+probeMethod:'')+(lastProbeErr?',探针错:'+lastProbeErr:'')+') canvas='+(c?c.width+'x'+c.height:'无')+(savePresetNote?' '+savePresetNote:'')+((window.__xyPreload&&window.__xyPreload.ms!=null)?' 预加载='+window.__xyPreload.ms+'ms':'');var _gs=$('gameStatus');if(_gs)_gs.title=d;window.__xyWatchdog={frameCount:frameCount,endedFrameCount:endedFrameCount,litSeen:litSeen,probeAttempts:probeAttempts,probeLitCount:probeLitCount,lastProbeRatio:lastProbeRatio,probeMethod:probeMethod,lastProbeErr:lastProbeErr,gameRunning:gameRunning,watchdogTripped:watchdogTrippedGen!==0,diag:d};return d}
function yieldFrame(){return new Promise(function(r){requestAnimationFrame(function(){setTimeout(r,0)})})}
function ensureRomMemfs(mod){try{mod.FS.mkdir('/rom')}catch(e){}try{mod.FS.mount(mod.FS.filesystems.MEMFS,{},'/rom')}catch(e){}}
/* 同步分片写：不再每片 yield 一帧+刷进度（32MB 原来白等 8 帧）；纯 memcpy，写完立刻 loadGame */
function writeRomChunked(mod,path,chunks,gen){
 ensureRomMemfs(mod);
 try{mod.FS.readdir('/rom').forEach(function(n){if(n!=='.'&&n!=='..'){try{mod.FS.unlink('/rom/'+n)}catch(e){}}})}catch(e){}
 try{mod.FS.readdir('/data/games').forEach(function(n){if(n!=='.'&&n!=='..'){try{mod.FS.unlink('/data/games/'+n)}catch(e){}}})}catch(e){}
 var stream=mod.FS.open(path,'w'),off=0;
 try{
  for(var i=0;i<chunks.length;i++){
   if(gen!=null&&gen!==startGen){try{mod.FS.close(stream)}catch(e){}throw {stale:true}}
   mod.FS.write(stream,chunks[i],0,chunks[i].length,off);off+=chunks[i].length;
  }
  mod.FS.close(stream);
 }catch(e){try{mod.FS.close(stream)}catch(_){}throw e}
}
function recoverWatchdog(mod,gen){
 /* 帧增长即恢复：撤遮罩、恢复gameRunning(存读档随之可用)，不再等litSeen */
 watchdogTrippedGen=0;gameRunning=true;lastStartError='';
 clearTimeout(frameWatchTimer);frameWatchTimer=null;
 clearInterval(framePollTimer);framePollTimer=null;
 $('screenSlot').classList.add('running');hideRetry();
 if(currentPage==='game'&&$('gameMenu').classList.contains('hidden')&&!document.hidden){emuPaused=false;try{mod.resumeGame()}catch(e){}}
 else emuPaused=true;
 setStatus('运行中 · 按任意键');
}
function noteFrame(mod,gen,ended){
 if(gen!==startGen)return;
 if(frameCount===0&&typeof nowMs==='function'){firstFrameAt=nowMs();if(typeof startTimingRef!=='undefined'&&startTimingRef&&startTimingRef.tStart!=null){
  startTimingRef.firstFrameMs=Math.round(firstFrameAt-startTimingRef.tStart);
  window.__xyLoadTiming=startTimingRef;}}
 frameCount++;
 /* 7.12 P2-1 帧计数实时可观测: 每帧同步到__xyWatchdog, 外部计时不再读到陈旧快照 */
 if(window.__xyWatchdog)window.__xyWatchdog.frameCount=frameCount;
 if(ended){endedFrameCount++;
  /* 探针只在ended回调内同步读(帧刚画完、合成清缓冲前)；纯诊断，黑也不判死 */
  if(!litSeen&&(endedFrameCount===1||endedFrameCount%30===0))probeCanvas();
  /* 真黑屏不掩盖也不误停：约5秒探针仍黑只把诊断写状态行，用户看得见、存读档不受影响 */
  /* 7.9 必须加花括号：无花括号时 setStatus 每帧执行，存档/读档等临时提示刚写就被「运行中」覆盖 */
  if(!litSeen&&endedFrameCount===300){diagStr();setStatus('运行中')}
 }
 if(watchdogTrippedGen===gen){
  if(frameCount>watchdogFrameCount)recoverWatchdog(mod,gen);
  return;
 }
 /* 帧持续增长即判活(started+ended各计一次，>=10约5帧)：撤看门狗，不等探针亮 */
 if(frameCount>=10&&(frameWatchTimer||framePollTimer)){
  clearTimeout(frameWatchTimer);frameWatchTimer=null;
  clearInterval(framePollTimer);framePollTimer=null;
  hideRetry();diagStr();
 }
}
function noteLit(mod,gen){
 if(gen!==startGen||!litSeen)return;
 clearTimeout(frameWatchTimer);frameWatchTimer=null;
 clearInterval(framePollTimer);framePollTimer=null;
 if(watchdogTrippedGen===gen)recoverWatchdog(mod,gen);
 hideRetry();
}
function probeCanvas(){
 probeAttempts++;
 try{
  var c=$('emuCanvas');if(!c||!c.width||!c.height){lastProbeErr='canvas无尺寸';return false}
  if(!probeGLChecked){probeGLChecked=true;
   /* 取已有WebGL上下文：类型不符返回null不新建；两种都试，取到哪个用哪个 */
   try{probeGL=c.getContext('webgl2')||c.getContext('webgl')}catch(e){probeGL=null}
  }
  var lit=0,total=0;
  if(probeGL){
   /* ended回调内readPixels采样6x4点；canvas高度异常(如240x1)时网格自动收缩防越界 */
   probeMethod='readPixels';
   if(probeGL.isContextLost&&probeGL.isContextLost()){lastProbeErr='GL上下文丢失';diagStr();return false}
   var bw=probeGL.drawingBufferWidth||c.width,bh=probeGL.drawingBufferHeight||c.height;
   var nx=Math.min(6,bw),ny=Math.min(4,bh),px=new Uint8Array(4);
   /* 只读当前绑定帧缓冲(mGBA可能渲到FBO再呈现，绑null读默认缓冲必黑，7.2云测实证)；
      readPixels不改GL状态。读不到亮像素也只记诊断，判活看帧增长 */
   for(var iy=0;iy<ny;iy++)for(var ix=0;ix<nx;ix++){
    var x=Math.max(0,Math.min(bw-1,Math.floor((ix+0.5)*bw/nx)));
    var y=Math.max(0,Math.min(bh-1,Math.floor((iy+0.5)*bh/ny)));
    probeGL.readPixels(x,y,1,1,probeGL.RGBA,probeGL.UNSIGNED_BYTE,px);
    total++;if(px[0]>24||px[1]>24||px[2]>24)lit++;
   }
  }else{
   /* 无GL上下文才降级2D drawImage：合成后必黑，只作纯诊断，永不判死 */
   probeMethod='drawImage纯诊断';
   if(!frameProbeCanvas){frameProbeCanvas=document.createElement('canvas');frameProbeCanvas.width=60;frameProbeCanvas.height=40}
   var ctx=frameProbeCanvas.getContext('2d',{willReadFrequently:true});if(!ctx){lastProbeErr='探针ctx空';return false}
   ctx.clearRect(0,0,60,40);ctx.drawImage(c,0,0,60,40);
   var d=ctx.getImageData(0,0,60,40).data;
   for(var i=0;i<d.length;i+=16){total++;if(d[i+3]>16&&(d[i]>24||d[i+1]>24||d[i+2]>24))lit++}
  }
  lastProbeRatio=total?lit/total:0;lastProbeErr='';
  if(lastProbeRatio>0.02){litSeen=true;probeLitCount++;diagStr();return true}
  diagStr();return false;
 }catch(e){lastProbeErr=String(e&&e.message||e).slice(0,60);diagStr();return false}
}
function canvasHasVisibleFrame(){return litSeen} /* 帧外探针不可靠，不再帧外probe */
function armFrameWatch(mod,gen,bytesLen){
 frameCount=0;endedFrameCount=0;watchdogTrippedGen=0;watchdogFrameCount=0;litSeen=false;probeAttempts=0;probeLitCount=0;lastProbeRatio=0;lastProbeErr='';probeMethod='';
 clearTimeout(frameWatchTimer);clearInterval(framePollTimer);
 /* 必须在 loadGame 成功后注册:载入前注册会被核心重置,画面已出但计数仍为0而误报(魂金实证) */
 /* 7.8 watchdog陈旧根治：核心回调只注册一次，闭包读最新coreCbGen/Mod。
    旧版每次重进都addCoreCallbacks新闭包，核心只认首个(旧gen)回调，
    noteFrame因gen!==startGen全丢弃，fc停在10不刷新。 */
 coreCbMod=mod;coreCbGen=gen;coreCbBytes=bytesLen;
 /* quitGame会清回调，必须每次arm都重注册；闭包读最新gen防旧闭包丢弃 */
  try{mod.addCoreCallbacks({
   videoFrameStartedCallback:function(){noteFrame(coreCbMod,coreCbGen,false)},
   videoFrameEndedCallback:function(){noteFrame(coreCbMod,coreCbGen,true)},
   coreCrashedCallback:function(){if(coreCbGen===startGen){diagStr();setStatus('内核崩溃：大包可能超出当前内核支持，点菜单退出换游戏')}}})}catch(e){}
 var polls=0,lastPollCount=0;
 framePollTimer=setInterval(function(){
  polls++;
  if(gen!==startGen||polls>60){clearInterval(framePollTimer);framePollTimer=null;return}
  /* 轮询只看帧增长判活，不在帧外读探针(合成后必黑，7.0误报根因) */
  if(frameCount>=10&&frameCount>lastPollCount){clearInterval(framePollTimer);framePollTimer=null;clearTimeout(frameWatchTimer);frameWatchTimer=null;hideRetry();diagStr();return}
  lastPollCount=frameCount;
 },500);
 frameWatchTimer=setTimeout(function(){
  if(gen!==startGen||!gameRunning)return;
  frameWatchTimer=null;
  if(emuPaused||document.hidden||currentPage!=='game'||!$('gameMenu').classList.contains('hidden')){diagStr();return} /* 7.35 启动后被菜单/离页/后台暂停且尚无帧: 不误判卡住failStart, 恢复后帧轮询继续判活 */
  if(frameCount>0){
   /* 有帧：再等1秒复核增长；增长/暂停/菜单/后台都判活。探针黑只记诊断，
      不failStart、不弹遮罩、不停gameRunning、不禁用存档。未增长也不误停(仅0帧才fail) */
   var fc0=frameCount;
   setTimeout(function(){
    if(gen!==startGen||!gameRunning)return;
    clearInterval(framePollTimer);framePollTimer=null;hideRetry();
    if(frameCount>fc0||emuPaused||document.hidden||!$('gameMenu').classList.contains('hidden')){
     diagStr(); /* 判活，诊断留痕 */
    }else{
     diagStr();setStatus('运行中 · 帧暂未增长');
    }
   },1000);
   return;
  }
  /* 真无帧才卡住 */
  watchdogTrippedGen=gen;watchdogFrameCount=frameCount;
  try{mod.pauseGame()}catch(e){}
  diagStr();failStart('卡住检测：'+Math.round(bytesLen/1048576)+'MB大包10秒无画面。GBA上限32MB，64MB扩容包需银行切换内核；点重试。','retry');
  if(!framePollTimer){
   var latePolls=0;
   framePollTimer=setInterval(function(){
    latePolls++;
    if(gen!==startGen||watchdogTrippedGen!==gen||latePolls>40){clearInterval(framePollTimer);framePollTimer=null;return}
    if(frameCount>watchdogFrameCount)recoverWatchdog(mod,gen);
   },500);
  }
 },10000);
}
/* 6.9 魂金/绿宝石改版预置：需 Flash128K+RTC。当前 mgba-wasm 未暴露存档类型/RTC override 接口
   (已查 mgba.js 导出无 setSaveTypeOverride/setOverride 类方法)，有接口才设、没有明说不假装 */
function applySavePreset(mod,name){
 savePresetNote='';
 if(!/魂金|心金|绿宝石|emerald|heartgold|soulsilver/i.test(name||''))return;
 var cands=['setSaveTypeOverride','setOverride','setCoreOverride','overrideSaveType'];
 for(var i=0;i<cands.length;i++){
  if(mod&&typeof mod[cands[i]]==='function'){
   try{mod[cands[i]]({saveType:'flash128k',rtc:true});savePresetNote='存档预置:Flash128K+RTC已设('+cands[i]+')';}
   catch(e){savePresetNote='存档预置:接口'+cands[i]+'调用失败:'+String(e&&e.message||e).slice(0,40)}
   window.__xySavePreset=savePresetNote;return;
  }
 }
 savePresetNote='存档预置:Flash128K+RTC未设(内核未暴露override接口,靠内核自动识别)';
 window.__xySavePreset=savePresetNote;
}
function startGame(){
 if(!selectedFile){ /* 只回名字、拿不到字节：明确提示重新选文件，不进黑屏猜谜 */
  failStart(hasShell?'空壳只回了文件名，本地也没缓存，暂时开不了游戏；重新选一次文件就会存本地缓存'
                   :'还没拿到游戏文件（条目只记名字、本地也没缓存），请重新选游戏文件再进','pick');return;
 }
 /* 6.0：每次点进入/重试都开新一代，旧一代在各检查点自废，重试必须能真正重跑。
    6.1：内核启动与 ROM 预读并行（选文件时已开跑），不再串行等、不再固定等 30ms/yield。 */
 var gen=++startGen,file=selectedFile,startName=selectedFileName||file.name;
 emuStarting=true;startingGen=gen;lastStartError='';firstFrameAt=0;
 hideRetry();watchCanvas();fitCanvas();
 var tStart=nowMs(),bootCached=emuReady,timing={cached:bootCached,tStart:tStart};
 startTimingRef=timing;
 setStatus(bootCached?'内核已预加载，正在载入游戏…':'正在启动内核…');
 if(typeof XYFastLoad!=='undefined')prefetchRom(file.name||selectedFileName,file);
 var payloadPromise=(romPrefetch&&typeof XYFastLoad!=='undefined'&&romPrefetch.key===XYFastLoad.cacheKey(file.name||selectedFileName,file.size))
  ? romPrefetch.promise
  : (/\.zip$/i.test(file.name||'')?readGamePayload(file).then(function(pl){return{name:pl.name,total:pl.bytes.length,
      chunks:[pl.bytes],blob:new Blob([pl.bytes])};})
     : XYFastLoad.readChunksParallel(file).then(function(chunks){return{name:file.name,total:file.size,chunks:chunks,blob:file};}));
 var boot=withTimeout(ensureEmuBoot(),15000,'内核启动超时').catch(function(e){
  if(/超时/.test(String(e&&e.message||e)))resetEmuBoot(); /* 挂起预加载作废，下次重试新建 */
  throw e;
 });
 Promise.all([boot,withTimeout(payloadPromise,60000,'读取/解包超时')])
 .then(function(rs){
  var mod=rs[0],payload=rs[1];
  timing.bootMs=Math.round(nowMs()-tStart);
  if(gen!==startGen)throw {stale:true};
  var safe=payload.name.replace(/[^\w.\-\u4e00-\u9fff]/g,'_');
  if(!/\.(gba|gbc|gb|7z)$/i.test(safe))safe+='.gba';
  try{if(coreHasGame||gameRunning)mod.quitGame()}catch(e){} coreHasGame=false;gameRunning=false;emuPaused=false;
  var bytesLen=payload.total;
  if(bytesLen>64*1024*1024)throw new Error('游戏文件超过64MB，当前内核载不动，请换32MB版');
  var tWrite=nowMs();
  writeRomChunked(mod,'/rom/'+safe,payload.chunks,gen);
  payload.chunks=null; /* 7.7 写完 MEMFS 立刻释放 JS 分片副本，不等首帧后 idle */
  if(romPrefetch&&typeof XYFastLoad!=='undefined'&&romPrefetch.key===XYFastLoad.cacheKey(file.name||payload.name,file.size))romPrefetch=null;
  timing.writeMs=Math.round(nowMs()-tWrite);
  var t0=nowMs();
  if(!mod.loadGame('/rom/'+safe))
   throw new Error('loadGame 失败，文件可能不是有效的 GBA 游戏'+(/\.7z$/i.test(file.name||'')?'（.7z 请先解压成 .gba 或 .zip）':''));
  timing.loadMs=Math.round(nowMs()-t0);
  if(timing.loadMs>15000)throw new Error('载入游戏超时（超过 15 秒）');
  try{mod.gameName='/rom/'+safe;mod.saveName='/data/saves/'+safe.replace(/\.[^.]+$/,'')+'.sav'}catch(e){}
  coreHasGame=true;gameRunning=true;runningFileName=startName;emuPaused=false;lastStartError='';ffOn=false;memResetSession(); /* 7.34 新游戏清旧冻结表/槽9备份标记, 防旧地址写进新游戏 */if(startingGen===gen)emuStarting=false;
  $('screenSlot').classList.add('running');hideRetry();emuSent.clear();
  applySavePreset(mod,payload.name);
  armFrameWatch(mod,gen,bytesLen); /* 必须在 loadGame 后注册（魂金实证） */
  try{mod.resumeGame()}catch(e){} /* 6.9 loadGame后强制resume一次，防核心停在暂停态黑屏 */
  var startBlocked=currentPage!=='game'||!$('gameMenu').classList.contains('hidden')||!$('tuneBackdrop').classList.contains('hidden')||drawerOpen()||document.hidden;
  if(startBlocked){pauseEmu();if(document.hidden&&currentPage==='game')visibilityPaused=true} /* 7.35 启动完成时已离页/菜单层开着/切后台: 立刻暂停, 不在菜单后或选游戏页后台跑; 关菜单/系统返回回游戏/回前台的既有恢复链接管 */
  timing.totalMs=Math.round(nowMs()-tStart);window.__xyLoadTiming=timing;
  setStatus(startBlocked?'已暂停 · 回游戏页或关菜单继续':('运行中 · 按任意键'+(savePresetNote?' · '+savePresetNote:'')));
  showTransient('载入用时 '+(timing.totalMs/1000).toFixed(2)+' 秒'+(timing.cached?'（内核预加载命中）':''),1800);
  /* 首帧后才做的事：音频恢复/音量、画面校验、ROM 落本地缓存——全不挡首帧 */
  var defer=function(){
   try{if(mod.SDL2&&mod.SDL2.audioContext&&mod.SDL2.audioContext.resume)mod.SDL2.audioContext.resume()}catch(e){}
   try{applyScreenAudio()}catch(e){}
   var v=validateCanvas();
   if(!v.ok&&!emuPaused&&currentPage==='game')setStatus('运行中 · 画面尺寸异常('+v.internal+')已强制铺满'); /* 7.35 已暂停/离页时不把状态改回运行中 */
   setTimeout(validateCanvas,600);
   if(typeof XYFastLoad!=='undefined'&&payload.blob){
    var blob=payload.blob;payload.blob=null; /* 原 File/解出字节 Blob 直接落缓存，不拼新 Blob */
    XYFastLoad.romCachePut(file.name||payload.name,bytesLen,blob).then(refreshRomCacheInfo).catch(function(){});
   }
  };
  if(window.requestIdleCallback)requestIdleCallback(defer,{timeout:2000});else setTimeout(defer,300);
 })
 .catch(function(err){
  if(err&&err.stale)return;
  if(startingGen===gen)emuStarting=false;
  failStart('启动失败：'+(err&&err.message?err.message:err)+'。点「重试启动」再试一次，或重新选游戏文件。','retry');
  if(coreHasGame){gameRunning=true;emuPaused=true;$('screenSlot').classList.add('running')} /* 7.36 坏包在quit旧游戏前就失败(解包/读文件): 内核里旧游戏还在, 恢复运行标记+暂停态, 菜单存档/继续不被误判没开始; loadGame后失败coreHasGame已清不恢复 */
 });
}
function emuKey(k,down){ /* 唯一 emu 出口：emuSent 去重，同键不重复下发 */
 if(down){if(emuSent.has(k))return;emuSent.add(k)}
 else{if(!emuSent.has(k))return;emuSent.delete(k)}
 if(!emu||!gameRunning)return;
 try{if(down)emu.buttonPress(k.toLowerCase());else emu.buttonUnpress(k.toLowerCase())}catch(e){}
}
/* ===== 输入编排：多来源引用计数（xy-input）→ 意图高亮 → 连发相位 → emuKey ===== */
function turboEnabled(k){return (k==='A'&&effectiveSetting('turboA')==='1')||(k==='B'&&effectiveSetting('turboB')==='1')}
function refreshEmuKey(k){ /* 连发按真实时间相位（周期=帧数*16.67ms），120Hz 屏不翻倍 */
 if(!XYInput.isPressed(inputState,k)){turboStart[k]=null;emuKey(k,false);return}
 if(turboEnabled(k)){
  if(turboStart[k]==null)turboStart[k]=nowMs();
  emuKey(k,XYInput.turboPhaseMs(nowMs()-turboStart[k],effectiveSetting('turboPeriod')));
 }else emuKey(k,true);
}
function syncPressedUI(){ /* 高亮按意图，不随连发通断闪 */
 pressed=new Set(XYInput.intentKeys(inputState));
 document.querySelectorAll('[data-key]').forEach(function(el){el.classList.toggle('on',pressed.has(el.dataset.key))});
 updateKeyDisplay();
}
function inputBlocked(){var m=$('gameMenu'),t=$('tuneBackdrop');return !!((m&&!m.classList.contains('hidden'))||(t&&!t.classList.contains('hidden'))||drawerOpen())} /* 菜单/微调开着：触控/手柄/键盘一律不注入游戏键 */
function pressSource(source,k){if(inputBlocked())return;if(XYInput.press(inputState,source,k)){refreshEmuKey(k);syncPressedUI();ensureInputLoop()}} /* 关闭后不自动重压：触控无新 pointerdown、手柄 padPrev 已记当前态、键盘 repeat 已忽略，都等松开再按 */
function releaseSource(source,k){if(XYInput.release(inputState,source,k)){refreshEmuKey(k);syncPressedUI()}}
function ensureInputLoop(){
 if(inputRaf!=null)return;
 var need=function(){return currentPage==='game'&&((turboEnabled('A')&&XYInput.isPressed(inputState,'A'))||(turboEnabled('B')&&XYInput.isPressed(inputState,'B'))||padConnected)};
 if(!need())return;
 var step=function(){ /* 执行期间 inputRaf 保持非空，防 poll 内 pressSource 再调度一条环 */
  if(padConnected&&currentPage==='game')pollGamepads(); /* 菜单开着也继续 poll 更新 padPrev，关菜单时按住的手柄键不算新按下 */
  ['A','B'].forEach(function(k){if(turboEnabled(k)&&XYInput.isPressed(inputState,k))refreshEmuKey(k)});
  if(need())inputRaf=requestAnimationFrame(step);else inputRaf=null;
 };
 inputRaf=requestAnimationFrame(step);
}
function pollGamepads(){
 if(!navigator.getGamepads)return;
 var pads=navigator.getGamepads();
 for(var i=0;i<pads.length;i++){
  var pad=pads[i];if(!pad)continue;
  var snap=XYInput.gamepadSnapshot(pad,padAxis[i]);padAxis[i]=snap.axis;
  var prev=padPrev[i]||new Set();
  snap.keys.forEach(function(k){if(!prev.has(k))pressSource('pad:'+i+':'+k,k)});
  prev.forEach(function(k){if(!snap.keys.has(k))releaseSource('pad:'+i+':'+k,k)});
  padPrev[i]=snap.keys;
 }
}
function syncGamepadPrev(){ /* 进游戏页先记手柄当前态不注入：在菜单/别的页按住的键不算新按下，松开再按才触发 */
 if(!navigator.getGamepads)return;
 var pads=navigator.getGamepads();
 for(var i=0;i<pads.length;i++){
  var pad=pads[i];if(!pad)continue;
  var snap=XYInput.gamepadSnapshot(pad,padAxis[i]);padAxis[i]=snap.axis;padPrev[i]=snap.keys;
 }
}
/* ===== 显示/音频编排：方向/滤镜/音量（xy-display 纯逻辑 + DOM/emu 下发） ===== */
function applyScreenAudio(){
 var filter=XYDisplay.sanitizeFilter(effectiveSetting('screenFilter'));
 var bright=XYDisplay.clampBrightness(effectiveSetting('screenBrightness'));
 var slot=$('screenSlot');
 if(slot){slot.dataset.screenFilter=filter;slot.style.setProperty('--screen-brightness',bright/100)}
 var vol=+effectiveSetting('volume'),muted=effectiveSetting('muted')==='1';
 var eff=XYDisplay.effectiveVolume(vol,muted);
 if(emu&&typeof emu.setVolume==='function'){try{emu.setVolume(eff)}catch(e){}}
 var emuVol=null;if(emu&&typeof emu.getVolume==='function'){try{emuVol=emu.getVolume()}catch(e){}}
 if(emu&&gameRunning&&typeof emu.setFastForwardMultiplier==='function'){ /* 7.32 快进中改档位/重进游戏(ffOn已重置)都同步内核倍速, 只在变化时下发 */
  var ffMul=ffOn?(+effectiveSetting('speedGear')||2):1;
  if(ffApplied!==ffMul){try{emu.setFastForwardMultiplier(ffMul);ffApplied=ffMul}catch(e){}}
 }
 window.__xyAudioCheck={volume:isFinite(vol)?vol:100,muted:muted,effective:eff,emuVolume:emuVol};
 window.__xyScreenCheck={filter:filter,brightness:bright};
}
function applyOrientation(){
 var setting=effectiveSetting('orientation');
 var resolved=XYDisplay.resolveOrientation(setting,innerWidth,innerHeight);
 var changed=currentOrient!==null&&currentOrient!==resolved;
 var menuOpen=!$('gameMenu').classList.contains('hidden');
 var tuneOpen=!$('tuneBackdrop').classList.contains('hidden');
 var wasRunning=gameRunning&&!emuPaused;
 document.body.dataset.orient=resolved;currentOrient=resolved;
 resizeCanvas();
 if(changed){
  clearPressed();
  if(wasRunning&&!menuOpen&&!tuneOpen){ /* 真切换才暂停，validate 后恢复；菜单开保持暂停 */
   pauseEmu();
   requestAnimationFrame(function(){validateCanvas();
    if(currentPage==='game'&&$('gameMenu').classList.contains('hidden')&&$('tuneBackdrop').classList.contains('hidden')&&!drawerOpen()&&!document.hidden)resumeEmu()});
  }
 }
}

/*PRELOAD-BEGIN*/
/* 5.7 预加载：首页/选游戏页空闲时先把 mgba wasm 拉起+FSInit，进游戏只剩读ROM；
   重复进游戏复用同一内核（emuBoot 缓存），失败清缓存下次重试，不卡主线程（idle 调度） */
var emuReady=false,preloadScheduled=false,bootGen=0,emuMemoryMode=false; /* 7.2：IndexedDB 不可用降级内存模式，存档不落盘 */
var emuLoader=function(){return import('./mgba.js').then(function(m){
 var opts={canvas:$('emuCanvas')};
 if(typeof XYFastLoad!=='undefined')opts.instantiateWasm=XYFastLoad.wasmInstantiate('./mgba.wasm',CURRENT_NAME);
 return m.default(opts)});};
function resetEmuBoot(){ /* 6.0：挂起/失败的预加载作废，迟到的旧内核不许回写 emu */
 bootGen++;emuBoot=null;emuReady=false;emuMemoryMode=false;window.__xyMemoryMode=false;
 if(!coreHasGame){emu=null;window.__xyEmu=null}
}
function isIdbError(e){return /IndexedDB|IDBFactory|SecurityError/i.test(String((e&&e.message)||e||''))}
function degradeToMemory(mod){ /* 卸载 /data 的 IDBFS、重建目录，内存模式先能开；存档关掉会丢 */
 try{if(mod&&mod.FS&&mod.FS.unmount)mod.FS.unmount('/data')}catch(e){}
 ['/data','/data/saves','/data/states','/data/games','/data/cheats','/data/screenshots','/data/patches'].forEach(function(p){
  try{mod.FS.mkdir(p)}catch(e){}
 });
 emuMemoryMode=true;window.__xyMemoryMode=true;
 try{showTransient('存档存储不可用，已降级内存模式先开游戏；存档关掉会丢',4000)}catch(e){}
 return mod;
}
function ensureEmuBoot(){
 if(emuBoot)return emuBoot;
 var myGen=++bootGen;emuMemoryMode=false;window.__xyMemoryMode=false;
 /* 7.13 P2-2 冷内核可观测: 只记预加载起止耗时供验收读数, 不改加载/内核/存档路径 */
 var preloadT0=(window.performance&&performance.now)?performance.now():Date.now();
 window.__xyPreload={t0:preloadT0,ms:null,ready:false};
 emuBoot=emuLoader().then(function(mod){
  return mod.FSInit().catch(function(e){
   if(!isIdbError(e))throw e; /* 其他错误照旧抛出，不吞 */
   return degradeToMemory(mod);
  }).then(function(){
   if(myGen!==bootGen)throw {stale:true};
   emu=mod;window.__xyEmu=mod;emuReady=true;
   if(window.__xyPreload){window.__xyPreload.ms=Math.round(((window.performance&&performance.now)?performance.now():Date.now())-preloadT0);window.__xyPreload.ready=true}
   return mod;
  });
 });
 emuBoot.catch(function(){if(myGen===bootGen){emuBoot=null;emuReady=false;if(!coreHasGame)emu=null}});
 return emuBoot;
}
function schedulePreload(){ /* 6.1：立刻预加载，不再等 idle 最长 3 秒——编译走 IDB 缓存，不卡界面 */
 if(emuBoot||preloadScheduled)return;preloadScheduled=true;
 var run=function(){preloadScheduled=false;try{ensureEmuBoot()}catch(e){}};
 if(window.requestAnimationFrame)requestAnimationFrame(run);else setTimeout(run,0);
}
function nowMs(){return (window.performance&&performance.now)?performance.now():Date.now()}
/*PRELOAD-END*/

/* ===== 旧存档块（暂留 app.js） ===== */
/*SAVE-LOAD-BEGIN*/
/* 5.7 存读档真功能：下巴直存直读最近槽，菜单槽1-3选择，读档前自动备撤销槽8，
   落盘（FSSync resolve）确认后才报成功；失败/没落盘明说，元数据只在落盘后写 */
var SAVE_SLOTS=[1,2,3],UNDO_SLOT=8,saveLoadBusy=false;
function saveMetaBase(){return 'saveMeta.'+(effectiveGameName()||'未选游戏')} /* 7.36 存档元数据记运行中的游戏 */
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
  var base=(effectiveGameName()||'').replace(/\.[^.]+$/,'').replace(/[^\w.\-\u4e00-\u9fff]/g,'_');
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
var undoSessionTime=0,undoSessionGame=null,undoSessionConsumed=false; /* 7.34 撤销备份没落盘时只记本会话, 持久元数据等落盘成功才写, 杀应用后标签不撒谎 */
function undoMetaTime(){
 if(undoSessionGame===effectiveGameName()&&(undoSessionTime||undoSessionConsumed))return undoSessionConsumed?0:undoSessionTime;
 return +getSetting(saveMetaBase()+'.undo','')||0;
}
function syncFs(){if(emuMemoryMode)return Promise.reject(new Error('内存模式没落盘，关掉会丢'));return emu.FSSync?emu.FSSync():Promise.reject(new Error('内核不支持落盘确认'))}
function doSave(slot){
 slot=SAVE_SLOTS.indexOf(slot)>=0?slot:1;
 if(!emu||!gameRunning){showTransient('还没开始游戏，不能存档，先选游戏文件',2400);return Promise.resolve(false)}
 if(saveLoadBusy){showTransient('存读档进行中，等一下');return Promise.resolve(false)}
 saveLoadBusy=true;showTransient('正在存档槽 '+slot+' …');
 var metaBase=saveMetaBase(),metaGame=effectiveGameName(); /* 7.35 落盘异步期间改选游戏, 元数据仍记回存档的游戏不串到新游戏 */
 if(emuPaused)resumeEmu();
 var r;
 try{r=emu.saveStateSlot(slot)}catch(e){saveLoadBusy=false;showTransient('存档失败：'+(e&&e.message?e.message:e),2600);return Promise.resolve(false)}
 if(!r){saveLoadBusy=false;showTransient('存档失败：内核没写成槽 '+slot,2600);return Promise.resolve(false)}
 return syncFs().then(function(){
  setSetting(metaBase+'.slot'+slot,String(Date.now()));
  setSetting(metaBase+'.last',String(slot));
  saveLoadBusy=false;if(effectiveGameName()===metaGame)showTransient('已存档槽 '+slot+' 并落盘',2200);return true;
 }).catch(function(){
  saveLoadBusy=false;if(effectiveGameName()===metaGame)showTransient('已存槽 '+slot+' 但没落盘，关掉可能丢，请再存一次',3000);return false;
 });
}
function doLoad(slot){
 slot=SAVE_SLOTS.indexOf(slot)>=0?slot:1;
 if(!emu||!gameRunning){showTransient('还没开始游戏，不能读档，先选游戏文件',2400);return Promise.resolve(false)}
 if(saveLoadBusy){showTransient('存读档进行中，等一下');return Promise.resolve(false)}
 if(undoMetaTime()&&!slotMetaTime(slot)&&!slotFileExists(slot)){showTransient('槽 '+slot+' 还没有存档，当前进度和撤销备份都没动',2600);return Promise.resolve(false)} /* 7.33 空槽读档先拦: 原先先备撤销槽再发现空槽, 旧撤销备份被当前进度覆盖且时间标签还指旧时刻; 无撤销可护时照旧走内核(防探针假阴性挡真档) */
 saveLoadBusy=true;showTransient('正在读档槽 '+slot+' …');
 if(emuPaused)resumeEmu();
 try{
  var backed=false;
  try{backed=!!emu.saveStateSlot(UNDO_SLOT)}catch(e){}
  if(!backed){saveLoadBusy=false;showTransient('读档前备份当前进度失败，已取消读档，进度没动',3000);return Promise.resolve(false)}
  if(!emu.loadStateSlot(slot)){saveLoadBusy=false;showTransient('槽 '+slot+' 还没有存档，当前进度没动',2600);return Promise.resolve(false)}
 }catch(e){saveLoadBusy=false;showTransient('读档失败：'+(e&&e.message?e.message:e),2600);return Promise.resolve(false)}
 var undoAt=Date.now(),undoGame=effectiveGameName();
 var metaBase=saveMetaBase(); /* 7.35 同存档: 落盘期间改选不串元数据 */
 return syncFs().then(function(){
  setSetting(metaBase+'.last',String(slot));setSetting(metaBase+'.undo',String(undoAt));
  undoSessionTime=0;undoSessionGame=null;undoSessionConsumed=false;
  saveLoadBusy=false;if(effectiveGameName()===undoGame)showTransient('已读档槽 '+slot+'，读错了菜单里可撤销',2400);return true;
 }).catch(function(){
  undoSessionTime=undoAt;undoSessionGame=undoGame;undoSessionConsumed=false; /* 本会话可撤销, 持久元数据不动 */
  saveLoadBusy=false;if(effectiveGameName()===undoGame)showTransient('已读档槽 '+slot+'（撤销备份没落盘，关掉就没了）',3000);return true;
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
 var undoGame2=effectiveGameName();
 var metaBase=saveMetaBase(); /* 7.35 同存档: 落盘期间改选不清错游戏的撤销元数据 */
 return syncFs().then(function(){
  setSetting(metaBase+'.undo','');undoSessionTime=0;undoSessionGame=null;undoSessionConsumed=false;
  saveLoadBusy=false;if(effectiveGameName()===undoGame2)showTransient('已撤销读档，回到读档前',2200);return true})
  .catch(function(){
   undoSessionTime=0;undoSessionGame=undoGame2;undoSessionConsumed=true; /* 本会话已消费不再撤销, 持久元数据与槽8文件保持旧一致 */
   saveLoadBusy=false;if(effectiveGameName()===undoGame2)showTransient('已撤销读档（没落盘确认）',2600);return true});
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
function resizeCanvas(){
 var setting=effectiveSetting('orientation');
 var o=currentOrient||XYDisplay.resolveOrientation(setting,innerWidth,innerHeight);
 var t=XYDisplay.canvasTransform(o,innerWidth,innerHeight,setting);
 $('canvas').style.transform=t.transform;
 window.__xyOrient={setting:setting,resolved:o,viewport:[innerWidth,innerHeight],rotate:t.rotate,scale:t.scale,logical:[t.w,t.h]};
}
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
  if(lastStartError){d.textContent=lastStartError;d.style.fontSize='17px';d.style.color='#f5c95c';lastShown='status';return}
  if(lastShown==='status')return; /* 启动/失败提示留着，不被松键清掉 */
  if(lastShown!==''){d.textContent='按任意键';d.style.fontSize='32px';d.style.color='#9fc3ff';lastShown=''}
 }else{var str=Array.from(pressed).map(function(k){return KEY_LABELS[k]}).join('+');
  if(str!==lastShown){d.textContent=str;d.style.fontSize='56px';d.style.color='#fff';lastShown=str}}
}
function bindKeys(){
 document.querySelectorAll('[data-key]').forEach(function(el){
  var k=el.dataset.key;
  el.addEventListener('pointerdown',function(e){e.preventDefault();if(inputBlocked())return;try{el.setPointerCapture(e.pointerId)}catch(_){}if(settings.keyVibrate==='1'&&navigator.vibrate)try{navigator.vibrate(10)}catch(_){}pressSource('touch:'+e.pointerId,k)});
  var off=function(e){releaseSource('touch:'+(e?e.pointerId:''),k)};
  ['pointerup','pointercancel','pointerleave','lostpointercapture'].forEach(function(ev){el.addEventListener(ev,off)});
  el.addEventListener('contextmenu',function(e){e.preventDefault()});
 });
 document.querySelectorAll('.chin-btn:not(.chin-menu-btn)').forEach(function(btn){
  btn.addEventListener('pointerdown',function(e){e.preventDefault();
   if(inputBlocked()){showTransient('菜单开着，先关菜单再用下巴键');return} /* 7.35 菜单是小面板不遮下巴: 开菜单暂停后下巴存档/读档曾 resume 在菜单后跑、快进/横竖屏穿透, 与按键同口径拦截 */
   var act=btn.dataset.action,msg;
   if(act==='FAST_FORWARD'){
    if(!emu||!gameRunning)msg='还没开始游戏，先选游戏文件';
    else{ffOn=!ffOn;var ffMul2=ffOn?(+effectiveSetting('speedGear')||2):1;try{emu.setFastForwardMultiplier(ffMul2);ffApplied=ffMul2}catch(_){}
     msg=ffOn?'快进 '+effectiveSetting('speedGear')+' 倍（音乐随之变速）':'快进关 · 1 倍'}
   }else if(act==='SAVE'){doSave(lastSaveSlot());return}
   else if(act==='LOAD'){doLoad(lastSaveSlot());return}
   else if(act==='ROTATE'){ /* 取反写当前生效层：逐游戏已改写差异，否则插件层 */
    var resolved=currentOrient||XYDisplay.resolveOrientation(effectiveSetting('orientation'),innerWidth,innerHeight);
    var next=resolved==='landscape'?'portrait':'landscape';
    if(gameOverrideValue('orientation')!=='')setGameOverride('orientation',next);
    else{settings.orientation=next;setSetting('orientation',next)}
    applySettings();renderGameProfile();
    msg=next==='landscape'?'已切横屏，把手机横过来':'已切竖屏，把手机竖过来';
   }
   else msg=CHIN[act]+'：后续版本再做';
   showTransient(msg)});
  btn.addEventListener('contextmenu',function(e){e.preventDefault()});
 });
}

/* 4.5 插件微调弹窗：开关/滑杆/选项，实时生效持久化 */
var TUNE_SLIDERS=[
 {key:'keyScale',title:'按键大小',desc:'十字、A/B、L/R 整体缩放',min:80,max:120,unit:'%'},
 {key:'keyOpacity',title:'按键透明度',desc:'半透明时透出机身纹理',min:50,max:100,unit:'%'},
 {key:'screenScale',title:'画面大小',desc:'屏幕框内占比，始终 3:2',min:85,max:100,unit:'%'},
 {key:'screenBrightness',title:'画面亮度',desc:'只调画面明暗',min:70,max:130,step:5,unit:'%'},
 {key:'volume',title:'音量',desc:'快进时音乐随之变速',min:0,max:100,step:5,unit:'%'}];
var TUNE_TOGGLES=[
 {key:'showKeyHint',title:'按键大字提示',desc:'按下时画面中央显示键名'},
 {key:'keyVibrate',title:'按键震动',desc:'按下按键时轻震一下'},
 {key:'turboA',title:'A 键连发',desc:'按住 A 自动连点'},
 {key:'turboB',title:'B 键连发',desc:'按住 B 自动连点'},
 {key:'muted',title:'静音',desc:'保留音量滑杆位置'}];
var TUNE_OPTS=[
 {key:'speedGear',title:'快进档位',opts:[['2','2 倍'],['3','3 倍'],['4','4 倍']]},
 {key:'orientation',title:'方向',opts:ORIENTS},
 {key:'turboPeriod',title:'连发速度',opts:[['10','慢'],['6','中'],['4','快']]},
 {key:'screenFilter',title:'画面滤镜',opts:[['nearest','锐利'],['smooth','柔和'],['retro','复古']]}];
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
   '<input type="range" min="'+it.min+'" max="'+it.max+'" step="'+(it.step||1)+'" value="'+settings[it.key]+'" aria-label="'+it.title+'">';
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
function openTune(){clearPressed();renderTune();$('tuneBackdrop').classList.remove('hidden')}
function closeTune(){$('tuneBackdrop').classList.add('hidden')}
function resetTune(){
 Object.keys(TUNE_DEFAULTS).forEach(function(k){settings[k]=TUNE_DEFAULTS[k];setSetting(k,TUNE_DEFAULTS[k])});
 settings.keySize='medium';setSetting('keySize','medium');
 applySettings();renderTune();renderGameProfile();updateKeyDisplay();
 var pgN=selectedFileName?gameOverrideCount():0;
 toast(pgN?('插件微调已恢复默认；本游戏逐游戏差异还在（'+pgN+' 项仍生效），去逐游戏档案清'):'已恢复默认'); /* 7.35 逐游戏差异优先于插件层, 只恢复插件层不宣称全默认, 也不擅自删差异 */
}


/* 暂停二级菜单：开菜单即暂停内核（RetroArch Quick Menu 形状，只学机制） */
var emuPaused=false,visibilityPaused=false; /* 7.33 只恢复自己因切后台暂停的, 菜单/微调暂停不误恢复 */
function pauseEmu(){if(emu&&gameRunning&&!emuPaused){try{emu.pauseGame();emuPaused=true}catch(e){}}}
function resumeEmu(){visibilityPaused=false;if(emu&&gameRunning&&emuPaused){try{emu.resumeGame();emuPaused=false}catch(e){}}}
function clearPressed(){ /* 清全部来源/连发/emuSent 并逐键抬起，保证最终抬起一次 */
 XYInput.clear(inputState);turboStart.A=null;turboStart.B=null;
 Array.from(emuSent).forEach(function(k){emuKey(k,false)});
 emuSent.clear();pressed=new Set();
 document.querySelectorAll('[data-key].on').forEach(function(el){el.classList.remove('on')});
 updateKeyDisplay();
}
function openGameMenu(){renderSlotMenu();var pg=$('menuPerGame');if(pg)pg.textContent='逐游戏设置'+(selectedFileName?'（已改 '+gameOverrideCount()+' 项）':'（先选游戏）');pauseEmu();clearPressed();$('gameMenu').classList.remove('hidden')}
function closeGameMenu(resume){$('gameMenu').classList.add('hidden');if(resume)resumeEmu()}

/* ===== 旧金手指块（暂留 app.js） ===== */
/* 金手指第一版（不改内核）：按游戏存 JSON → 生成 .cheats 喂 mGBA（MPL-2.0） */
var CHEAT_TYPES=[['codebreaker','CodeBreaker'],['gameshark','GameShark'],['actionreplay','Action Replay']];
var cheatType='codebreaker';
function cheatStoreKey(){return 'cheats.'+(effectiveGameName()||'未选游戏').replace(/\.[^.]+$/,'')} /* 7.36 金手指按运行中的游戏存/应用 */
function loadCheats(){ /* 7.32 存量清洗: 类型/代码不合法的坏条目过滤, 防 renderCheats/buildCheatsText 抛错 */
 try{var d=JSON.parse(getSetting(cheatStoreKey(),''));
  if(Array.isArray(d)){var out=[];
   d.forEach(function(c){if(!c||typeof c!=='object'||Array.isArray(c)||typeof c.name!=='string'||!c.name.trim()||typeof c.code!=='string')return;
    if(!CHEAT_TYPES.some(function(t){return t[0]===c.type}))return;
    var lines=validCheatLines(c.code,c.type);if(!lines)return;
    out.push({name:c.name.trim().slice(0,80),type:c.type,master:!!c.master,code:lines.join('\n'),enabled:!!c.enabled})});
   return out}
 }catch(e){}return[]}
function saveCheats(l){setSetting(cheatStoreKey(),JSON.stringify(l))}
function validCheatLines(code,type){ /* 7.33 粘贴归一: 多空格/Tab/连字符/无空格连写(网上常见形态)都收, 统一成 8+4/8+8 单空格存 */
 var lines=code.split(/\r?\n/).map(function(x){return x.trim().toUpperCase()}).filter(Boolean);
 if(!lines.length)return null;
 var tail=type==='codebreaker'?4:8,out=[];
 for(var i=0;i<lines.length;i++){
  var compact=lines[i].replace(/[\s-]+/g,'');
  if(compact.length!==8+tail||!/^[0-9A-F]+$/.test(compact))return null;
  out.push(compact.slice(0,8)+' '+compact.slice(8));
 }
 return out;
}
function renderCheats(){
 var noGame=!effectiveGameName(); /* 7.22 没选游戏时添加/应用禁用, 不亮着像能点(同7.21空库口径) */
 $('btnCheatAdd').disabled=noGame;$('btnCheatApply').disabled=noGame;
 /* 7.23 没选游戏时表单一并禁用, 不填了白填(类型钮在下方建时带disabled) */
 ['cheatName','cheatCode','cheatMaster'].forEach(function(id){var el=$(id);if(el)el.disabled=noGame});
 $('cheatsGameName').textContent=effectiveGameName()?('当前游戏：'+effectiveGameName()):'还没选游戏，先选游戏再加金手指';
 var list=loadCheats();
 $('cheatList').innerHTML=list.length?list.map(function(c,i){
  return '<div class="cheat-card"><div class="cheat-main"><b>'+esc(c.name)+'</b>'+(c.master?' <span class="badge">主码</span>':'')+
   '<p>'+esc((CHEAT_TYPES.filter(function(t){return t[0]===c.type})[0]||[])[1]||c.type)+'</p><code>'+esc(c.code.replace(/\n/g,' / '))+'</code></div>'+
   '<label class="switch"><input type="checkbox" data-cheat-toggle="'+esc(encodeURIComponent(c.name+'|'+c.type+'|'+c.code))+'"'+(c.enabled?' checked':'')+'><span></span></label>'+ /* 7.36 按名+类型+代码身份操作 */
   '<button class="mini-btn" data-cheat-del="'+esc(encodeURIComponent(c.name+'|'+c.type+'|'+c.code))+'">删除</button></div>';
 }).join(''):(noGame?'<p class="note">还没选游戏，选了游戏再加金手指。</p>':'<p class="note">这个游戏还没加金手指。</p>');
 document.querySelectorAll('[data-cheat-toggle]').forEach(function(t){
  t.onchange=function(){var l=loadCheats(),k=decodeURIComponent(t.dataset.cheatToggle),x=l.filter(function(y){return (y.name+'|'+y.type+'|'+y.code)===k})[0];if(!x){renderCheats();return}x.enabled=t.checked;saveCheats(l);
   $('cheatApplyTip').textContent=t.checked?'已打开，点「应用到内核」生效。先确认存过档。':'已关闭，点「应用到内核」生效。'};
 });
 document.querySelectorAll('[data-cheat-del]').forEach(function(b){
  b.onclick=function(){var l=loadCheats(),k=decodeURIComponent(b.dataset.cheatDel),idx=-1;for(var j=0;j<l.length;j++)if((l[j].name+'|'+l[j].type+'|'+l[j].code)===k){idx=j;break}if(idx>=0)l.splice(idx,1);saveCheats(l);renderCheats();toast('金手指已删除')};
 });
 var box=$('cheatTypeOpts');box.innerHTML='';
 CHEAT_TYPES.forEach(function(t){
  var b=document.createElement('button');b.className='opt'+(cheatType===t[0]?' on':'');b.textContent=t[1];b.disabled=noGame;b.setAttribute('aria-pressed',cheatType===t[0]?'true':'false');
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
 try{ /* 7.37 槽9是金手指/内存共用的改前备份: 本会话只备最早一次(memBackupDone共用标记, 新游戏memResetSession清), 后来者不覆盖先备的, 防互相毁备份; 合成ROM验不了新槽号故不引入新槽 */
  if(!memBackupDone){try{if(emu.saveStateSlot(9))memBackupDone=true}catch(e){}} /* 开前自动备一槽，失败不阻断 */
  var base=(effectiveGameName()||'game').replace(/\.[^.]+$/,'').replace(/[^\w.\-\u4e00-\u9fff]/g,'_');
  emu.FS.writeFile('/data/cheats/'+base+'.cheats',new TextEncoder().encode(buildCheatsText(list)));
  var ok=emu.autoLoadCheats&&emu.autoLoadCheats();
  var doneTip=ok?'已应用到内核。没生效的话重进一次游戏。':'已写入内核，自动加载没确认；重进一次游戏生效。';
  /* 7.37 落盘确认后才报已应用: 原先FSSync没等就报成功, 关掉可能丢还以为存好了(同doSave口径) */
  if(emu.FSSync){tip.textContent='正在应用并落盘…';
   emu.FSSync().then(function(){tip.textContent=doneTip},function(){tip.textContent='已应用到内核，但没落盘，关掉可能丢，请再点一次应用。'});
  }else tip.textContent=doneTip;
 }catch(e){tip.textContent='应用失败：'+(e&&e.message?e.message:e)}
}

/* ===== 旧内存块（暂留 app.js） ===== */
/*MEMORY-BEGIN*/
/* 读改内存/冻结骨架（docs/fullchain/19 §3.3 二期）：现 mgba.js/wasm 实查无任何内存读写导出
   （只有 autoLoadCheats/uploadCheats 等），故先做特性探测：旧内核明说不支持、不白屏、不假装能改；
   将来内核补 xy_mem_read(addr,size)/xy_mem_write(addr,size,value)（0 成功、负数错误）后自动可用，
   也兼容 read8/16/32+write8/16/32 与 memRead/memWrite 两种形状。护栏在插件侧先于内核调用。 */
var MEM_REGIONS=[
 [0x00000000,0x00003FFF,'BIOS','ro'],
 [0x02000000,0x0203FFFF,'EWRAM 主内存','rw'],
 [0x03000000,0x03007FFF,'IWRAM 片上内存','rw'],
 [0x04000000,0x040003FF,'MMIO 硬件寄存器','mmio'],
 [0x05000000,0x050003FF,'调色板','rw'],
 [0x06000000,0x06017FFF,'VRAM','rw'],
 [0x07000000,0x070003FF,'OAM','rw'],
 [0x08000000,0x0DFFFFFF,'ROM','ro'],
 [0x0E000000,0x0E00FFFF,'SRAM','rw']];
var memSize=2,memFreezeList=[],memFreezeTimer=null,memBackupDone=false;
function memProbe(mod){
 mod=mod===undefined?emu:mod;
 if(!mod)return {supported:false,kind:null,code:'no-kernel',missing:['xy_mem_read','xy_mem_write']};
 if(typeof mod.xy_mem_read==='function'&&typeof mod.xy_mem_write==='function')
  return {supported:true,kind:'xy',code:'ok',missing:[]};
 if([8,16,32].every(function(b){return typeof mod['read'+b]==='function'&&typeof mod['write'+b]==='function'}))
  return {supported:true,kind:'sized',code:'ok',missing:[]};
 if(typeof mod.memRead==='function'&&typeof mod.memWrite==='function')
  return {supported:true,kind:'alias',code:'ok',missing:[]};
 return {supported:false,kind:null,code:'unsupported',missing:['xy_mem_read','xy_mem_write']};
}
function memRegion(addr){
 for(var i=0;i<MEM_REGIONS.length;i++){var r=MEM_REGIONS[i];
  if(addr>=r[0]&&addr<=r[1])return {start:r[0],end:r[1],label:r[2],access:r[3]}}
 return null;
}
function memHex(v,size){var s=(v>>>0).toString(16).toUpperCase();while(s.length<size*2)s='0'+s;return '0x'+s}
function parseMemHex(str){
 if(typeof str!=='string')return null;
 var s=str.trim().replace(/^0[xX]/,'');
 if(!/^[0-9A-Fa-f]{1,8}$/.test(s))return null;
 return parseInt(s,16)>>>0;
}
/* op:'read'|'write'；返回 {ok,code,msg,region,needsConfirm}，写 ROM/BIOS 在此拒、MMIO 标二次确认 */
function memCheck(addr,size,op){
 if([1,2,4].indexOf(size)<0)return {ok:false,code:'bad-size',msg:'位宽只能选 8/16/32 位'};
 if(typeof addr!=='number'||!isFinite(addr)||Math.floor(addr)!==addr||addr<0||addr>0xFFFFFFFF)
  return {ok:false,code:'bad-addr',msg:'地址不对，要 0x00000000–0xFFFFFFFF 的十六进制'};
 if(size>1&&addr%size!==0)return {ok:false,code:'unaligned',msg:'地址没对齐：'+(size*8)+' 位读写地址要能被 '+size+' 整除'};
 var region=memRegion(addr);
 if(!region)return {ok:false,code:'bad-addr',msg:'地址 '+memHex(addr,4)+' 不在 GBA 已知内存域（只认规范地址，不认镜像）'};
 if(addr+size-1>region.end)return {ok:false,code:'bad-addr',msg:'读写跨出 '+region.label+' 边界，已停下',region:region};
 if(op==='write'&&region.access==='ro')
  return {ok:false,code:'readonly',msg:region.label+' 域只读，拒写（地址 '+memHex(addr,4)+'）',region:region};
 if(op==='write'&&region.access==='mmio')
  return {ok:true,code:'mmio-confirm',needsConfirm:true,msg:'这是 MMIO 硬件寄存器，写错可能死机/花屏',region:region};
 return {ok:true,code:'ok',msg:'',region:region};
}
function memValueCheck(size,value){
 var max=size===1?0xFF:size===2?0xFFFF:0xFFFFFFFF;
 if(typeof value!=='number'||!isFinite(value)||Math.floor(value)!==value||value<0||value>max)
  return {ok:false,code:'bad-value',msg:'值超出 '+(size*8)+' 位范围（0–'+memHex(max,size)+'）'};
 return {ok:true,code:'ok',msg:''};
}
function memRawRead(probe,addr,size){
 if(probe.kind==='xy')return emu.xy_mem_read(addr,size);
 if(probe.kind==='sized')return emu['read'+(size*8)](addr);
 return emu.memRead(addr,size);
}
function memRawWrite(probe,addr,size,value){
 var r;
 if(probe.kind==='xy')r=emu.xy_mem_write(addr,size,value);
 else if(probe.kind==='sized')r=emu['write'+(size*8)](addr,value);
 else r=emu.memWrite(addr,size,value);
 if(probe.kind==='xy')return r===0;
 return r!==false&&!(typeof r==='number'&&r<0);
}
function memGate(op){
 var probe=memProbe();
 if(!probe.supported)return {ok:false,code:probe.code,probe:probe,
  msg:probe.code==='no-kernel'?'内核还没启动，进游戏后再读改内存':'当前内核不支持读改内存（缺 xy_mem_read/xy_mem_write），金手指文件功能不受影响'};
 if(!gameRunning)return {ok:false,code:'not-running',probe:probe,msg:'游戏还没运行，先选游戏进游戏再读改内存'};
 return {ok:true,code:'ok',probe:probe};
}
function memRead(addr,size){
 var gate=memGate('read');if(!gate.ok)return gate;
 var chk=memCheck(addr,size,'read');if(!chk.ok)return chk;
 try{
  var mask=size===1?0xFF:size===2?0xFFFF:0xFFFFFFFF;
  return {ok:true,code:'ok',value:(memRawRead(gate.probe,addr,size)>>>0)&mask,region:chk.region};
 }catch(e){return {ok:false,code:'kernel-error',msg:'内核读取失败：'+(e&&e.message?e.message:e)}}
}
function memEnsureBackup(){ /* 首次写/冻结前备槽 9，与金手指共用 memBackupDone 只备本会话最早一次不互相覆盖；备不成不写 */
 if(memBackupDone)return true;
 try{if(emu&&typeof emu.saveStateSlot==='function'&&emu.saveStateSlot(9)){memBackupDone=true;return true}}catch(e){}
 return false;
}
function memWrite(addr,size,value,opts){
 opts=opts||{};
 var gate=memGate('write');if(!gate.ok)return gate;
 var chk=memCheck(addr,size,'write');if(!chk.ok)return chk;
 var vc=memValueCheck(size,value);if(!vc.ok)return vc;
 if(chk.needsConfirm&&!opts.confirmed)
  return {ok:false,code:'needs-confirm',needsConfirm:true,region:chk.region,
   msg:chk.msg+'。确认要把 '+memHex(value,size)+' 写到 '+memHex(addr,4)+' 吗？'};
 if(!memEnsureBackup())return {ok:false,code:'backup-failed',msg:'写入前备槽 9 失败，已取消写入；先手动存档再试'};
 try{
  if(!memRawWrite(gate.probe,addr,size,value))
   return {ok:false,code:'kernel-error',msg:'内核拒绝写入 '+memHex(addr,4)};
  return {ok:true,code:'ok',region:chk.region,msg:'已写入 '+memHex(addr,4)+' = '+memHex(value,size)+'（'+chk.region.label+'）'};
 }catch(e){return {ok:false,code:'kernel-error',msg:'内核写入失败：'+(e&&e.message?e.message:e)}}
}
function freezeAdd(addr,size,value,opts){
 opts=opts||{};
 var gate=memGate('write');if(!gate.ok)return gate;
 var chk=memCheck(addr,size,'write');if(!chk.ok)return chk;
 var vc=memValueCheck(size,value);if(!vc.ok)return vc;
 if(chk.needsConfirm&&!opts.confirmed)
  return {ok:false,code:'needs-confirm',needsConfirm:true,region:chk.region,
   msg:chk.msg+'。确认要冻结 '+memHex(addr,4)+' = '+memHex(value,size)+' 吗？'};
 var found=null;
 memFreezeList.forEach(function(f){if(f.addr===addr&&f.size===size)found=f});
 if(!found&&memFreezeList.length>=64)return {ok:false,code:'freeze-full',msg:'冻结表满了（64 条），先删几条'};
 if(!memEnsureBackup())return {ok:false,code:'backup-failed',msg:'冻结前备槽 9 失败，已取消；先手动存档再试'};
 if(found){found.value=value;found.enabled=true}
 else{found={addr:addr,size:size,value:value,enabled:true};memFreezeList.push(found)}
 memFreezeSyncTimer();
 return {ok:true,code:'ok',entry:found,msg:'已冻结 '+memHex(addr,4)+' = '+memHex(value,size)+'（'+chk.region.label+'）'};
}
function freezeRemove(index){
 if(index<0||index>=memFreezeList.length)return false;
 memFreezeList.splice(index,1);memFreezeSyncTimer();return true;
}
function freezeClear(){memFreezeList=[];memFreezeSyncTimer()}
function memResetSession(){freezeClear();memBackupDone=false}
function freezeTick(){ /* 暂停/未运行/旧内核不覆写；条目入表时已过护栏与二次确认，这里只复核域 */
 if(!gameRunning||emuPaused||!memFreezeList.length)return {ok:true,written:0,failed:0};
 var probe=memProbe();if(!probe.supported)return {ok:false,written:0,failed:0};
 var written=0,failed=0;
 memFreezeList.forEach(function(f){
  if(!f.enabled)return;
  if(!memCheck(f.addr,f.size,'write').ok){failed++;return}
  try{if(memRawWrite(probe,f.addr,f.size,f.value))written++;else failed++}catch(e){failed++}
 });
 return {ok:failed===0,written:written,failed:failed};
}
function memFreezeSyncTimer(){
 var active=memFreezeList.some(function(f){return f.enabled});
 if(active&&memFreezeTimer===null&&typeof setInterval==='function')
  memFreezeTimer=setInterval(freezeTick,50);
 if(!active&&memFreezeTimer!==null){clearInterval(memFreezeTimer);memFreezeTimer=null}
}
function renderMemorySupport(){
 var probe=memProbe(),tip=$('memSupportTip');
 if(tip)tip.textContent=probe.supported
  ?'当前内核支持读改内存（'+probe.kind+' 接口）。写前先存档，改错可能死机。'
  :(probe.code==='no-kernel'
    ?'内核还没启动：进游戏后再打开这里探测。当前页只是骨架，不会假装能改。'
    :'当前内核不支持读改内存（缺 xy_mem_read / xy_mem_write 导出）。金手指文件功能不受影响；等内核补上接口，这里自动可用。');
 ['btnMemRead','btnMemWrite','btnMemFreezeAdd','memAddr','memValue'].forEach(function(id){
  var b=$(id);if(b)b.disabled=!probe.supported}); /* 7.23 内核不支持时地址/值输入一并禁用 */
 return probe;
}
function renderFreezeList(){
 var box=$('memFreezeList');if(!box)return;
 box.innerHTML=memFreezeList.length?memFreezeList.map(function(f,i){
  var region=memRegion(f.addr);
  return '<div class="cheat-card"><div class="cheat-main"><b>'+memHex(f.addr,4)+' = '+memHex(f.value,f.size)+'</b>'+
   '<p>'+(f.size*8)+' 位 · '+esc(region?region.label:'未知域')+'</p></div>'+
   '<label class="switch"><input type="checkbox" data-freeze-toggle="'+i+'"'+(f.enabled?' checked':'')+'><span></span></label>'+
   '<button class="mini-btn" data-freeze-del="'+i+'">删除</button></div>';
 }).join(''):'<p class="note">冻结表是空的。读到目标地址后，把值填好点「加入冻结表」。</p>';
 box.querySelectorAll('[data-freeze-toggle]').forEach(function(t){
  t.onchange=function(){var f=memFreezeList[+t.dataset.freezeToggle];if(f){f.enabled=t.checked;memFreezeSyncTimer()}};
 });
 box.querySelectorAll('[data-freeze-del]').forEach(function(b){
  b.onclick=function(){freezeRemove(+b.dataset.freezeDel);renderFreezeList();toast('已删除冻结条目')};
 });
}
function renderMemory(){
 var memOk=memProbe().supported; /* 7.23 位宽钮随内核支持态禁用 */
 $('memoryGameName').textContent=effectiveGameName()?('当前游戏：'+effectiveGameName()):'还没选游戏，先选游戏再读改内存';
 renderMemorySupport();renderFreezeList();
 var box=$('memSizeOpts');box.innerHTML='';
 [[1,'8 位'],[2,'16 位'],[4,'32 位']].forEach(function(o){
  var b=document.createElement('button');b.className='opt'+(memSize===o[0]?' on':'');b.textContent=o[1];b.disabled=!memOk;b.setAttribute('aria-pressed',memSize===o[0]?'true':'false');
  b.onclick=function(){memSize=o[0];renderMemory()};box.appendChild(b);
 });
}
function memFormAddr(){
 var addr=parseMemHex($('memAddr').value);
 if(addr===null)$('memTip').textContent='地址格式不对：填十六进制，如 0x02000000。';
 return addr;
}
function memFormValue(){
 var v=parseMemHex($('memValue').value);
 if(v===null)$('memTip').textContent='值格式不对：填十六进制，如 423F。';
 return v;
}
function memDoRead(){
 var addr=memFormAddr();if(addr===null)return;
 var r=memRead(addr,memSize);
 $('memReadResult').textContent=r.ok
  ?(memHex(addr,4)+'（'+r.region.label+'，'+(memSize*8)+' 位）= '+memHex(r.value,memSize)+'（十进制 '+r.value+'）')
  :r.msg;
 if(r.ok)$('memValue').value=memHex(r.value,memSize).slice(2);
}
function memDoWrite(){
 var addr=memFormAddr();if(addr===null)return;
 var value=memFormValue();if(value===null)return;
 var r=memWrite(addr,memSize,value);
 if(r.needsConfirm&&confirm(r.msg))r=memWrite(addr,memSize,value,{confirmed:true});
 else if(r.needsConfirm)r={ok:false,msg:'已取消，没写 MMIO。'};
 $('memTip').textContent=r.msg||'';
 if(r.ok)memDoRead();
}
function memDoFreezeAdd(){
 var addr=memFormAddr();if(addr===null)return;
 var value=memFormValue();if(value===null)return;
 var r=freezeAdd(addr,memSize,value);
 if(r.needsConfirm&&confirm(r.msg))r=freezeAdd(addr,memSize,value,{confirmed:true});
 else if(r.needsConfirm)r={ok:false,msg:'已取消，没冻结 MMIO。'};
 $('memTip').textContent=r.msg||'';
 renderFreezeList();
}
/*MEMORY-END*/

function init(){
 loadSettings();applySettings();renderPlugins();renderOb();
 try{schedulePreload()}catch(e){} /* 6.1：开应用就预编译/预加载内核 */
 try{refreshRomCacheInfo()}catch(e){}
 $('pluginVersion').textContent=hasShell?Shell.pluginVersion()   :CURRENT_NAME+' 预览';
 $('shellVersion').textContent=hasShell?Shell.shellVersion():'预览';
 var apv=$('aboutPluginVer');if(apv)apv.textContent=$('pluginVersion').textContent;var asv=$('aboutShellVer');if(asv)asv.textContent=$('shellVersion').textContent; /* 7.21 设置页关于卡与首页版本行同源, 须在两行赋值后 */
 document.querySelectorAll('#bottomNav button').forEach(function(b){b.onclick=function(){switchPage(b.dataset.nav)}});
 /* 首页搜索常驻：实时过滤只影响首页网格，不动插件页列表 */
 $('searchInput').addEventListener('input',function(e){homeQuery=e.target.value.trim();renderHome()});
 var hsc=$('btnHomeSearchClear');if(hsc)hsc.onclick=function(){homeQuery='';$('searchInput').value='';renderHome();$('searchInput').focus()}; /* 7.27 清除搜索回全列表 */
 $('btnCheckUpdate').onclick=checkPluginUpdate;
 renderSubs();syncOptAria(); /* 7.30 静态排序/收藏钮启动同步aria-pressed */
 $('btnGbaSetBack').onclick=function(){switchPage(gbaSetFrom);if(gbaSetFrom==='game')resumeEmu()};
 bindDrawer();
 $('btnGotoPlugins').onclick=function(){renderSubs();renderLocalPlugins();switchPage('plugins')};
 $('btnSubImport').onclick=importSub;
 $('tabImportOnline').onclick=function(){$('tabImportOnline').classList.add('on');$('tabImportOnline').setAttribute('aria-selected','true');$('tabImportLocal').classList.remove('on');$('tabImportLocal').setAttribute('aria-selected','false'); /* 7.29 tab选中态读屏可辨 */$('importOnlineBox').classList.remove('hidden');$('importLocalBox').classList.add('hidden')};
 $('tabImportLocal').onclick=function(){$('tabImportLocal').classList.add('on');$('tabImportLocal').setAttribute('aria-selected','true');$('tabImportOnline').classList.remove('on');$('tabImportOnline').setAttribute('aria-selected','false');$('importLocalBox').classList.remove('hidden');$('importOnlineBox').classList.add('hidden');renderLocalPlugins()};
 $('btnPickPluginFile').onclick=function(){$('pluginFileInput').click()};
 $('pluginFileInput').addEventListener('change',function(e){if(e.target.files.length)importLocalPlugin(e.target.files[0]);e.target.value=''});
 renderLocalPlugins();
 $('btnSubTutorial').onclick=function(){$('subTutorial').classList.toggle('hidden')};
 document.querySelector('.back-btn').onclick=function(){goBack('home')};
 $('btnPickFile').onclick=pickFile;
 if($('btnClearRomCache'))$('btnClearRomCache').onclick=function(){
  if(!confirm('清除本地游戏缓存？只删本机缓存副本，不删你的原游戏文件、存档和逐游戏设置。下次玩要重新选一次文件。'))return;
  XYFastLoad.romCacheClear().then(function(ok){toast(ok?'本地游戏缓存已清除':'清除失败，缓存还在');refreshRomCacheInfo();});
 };
 $('fileInput').addEventListener('change',function(e){var f=e.target.files[0];e.target.value='';if(f)handlePicked(f.name,f)}); /* 重置 value，同文件可重选 */
 $('btnEnterGame').onclick=function(){
  if(!selectedFileName)return;
  if(!selectedFile&&!hasShell){toast('还没拿到游戏文件，请重新选文件');pickFile();return} /* 网页版无字节不进黑屏页 */
  clearPressed();$('gameNameDisplay').textContent=selectedFileName;$('gameNameSmall').textContent=selectedFileName;
  switchPage('game');try{fitCanvas()}catch(e){}
  try{startGame()}catch(e){failStart('启动失败：'+(e&&e.message?e.message:e)+'。点「重试启动」再试一次。','retry')}
  /* 7.7 首帧优先：applySettings 推到 idle（选文件时已应用过，这里只是兜底同步），不与载入抢主线程 */
  var enteredName=selectedFileName;var afterEnter=function(){try{touchLastPlayed(enteredName)}catch(e){}try{applySettings()}catch(e){}}; /* 7.35 捕获进入的游戏名 */
  if(window.requestIdleCallback)requestIdleCallback(afterEnter,{timeout:2000});else setTimeout(afterEnter,800);
 };
 bindTap($('btnRetryGame'),function(){if(this.dataset.mode==='pick')switchPage('pick');else startGame()}); /* #canvas 内，click 会被 SDL 吞，走 bindTap */
 $('btnSaveRepo').onclick=function(){
  var v=$('repoInput').value.trim(),info=parseRepoUrl(v);
  if(info)v=info.manifest; /* 7.31 粘 GitHub 仓库链接自动归一到 raw 清单地址, 检查更新才查得到 */
  else if(!/^https:\/\/[^\s]+\.json(?:\?[^\s]*)?$/.test(v)){$('repoTip').textContent='地址不对，没保存：要 GitHub 仓库链接（https://github.com/作者/仓库）或 https 的 manifest.json 清单地址。';return}
  settings.repoUrl=v;setSetting('repoUrl',v);$('repoInput').value=v;$('repoInput').dataset.synced=v;$('repoInput').title=v;var rf2=$('repoFull');if(rf2)rf2.textContent='完整地址：'+v;$('repoTip').textContent='已保存，点「检查插件更新」就查这个地址。';toast('仓库地址已保存')};
 $('btnRedoGuide').onclick=function(){obStep=0;renderOb();switchPage('onboarding')};
 $('btnObBack').onclick=function(){if(obStep>0){obStep--;renderOb()}};
 $('btnObSkip').onclick=finishOb;
 $('btnObNext').onclick=function(){if(obStep<OB.length-1){obStep++;renderOb()}else finishOb()};
 $('btnObPick').onclick=pickFile;
 bindKeys();updateKeyDisplay();
 $('btnTuneDone').onclick=function(){closeTune();if(currentPage==='game')resumeEmu();toast('微调已保存')};
 $('btnTuneClose').onclick=function(){closeTune();if(currentPage==='game')resumeEmu()};
 $('btnTuneReset').onclick=resetTune;
 $('tuneBackdrop').addEventListener('pointerdown',function(e){if(e.target===$('tuneBackdrop')){closeTune();if(currentPage==='game')resumeEmu()}}); /* 点遮罩关闭与完成/✕一致：游戏页恢复运行 */
 document.addEventListener('keydown',function(e){
  if(e.code==='Escape'){
   if(e.repeat)return;
   if(!$('previewBackdrop').classList.contains('hidden'))closeImportPreview(); /* 7.29 Esc先关导入预览, 与✕同义不导入 */
   else if(drawerOpen())closeDrawer(false);
   else if(!$('tuneBackdrop').classList.contains('hidden')){closeTune();if(currentPage==='game')resumeEmu()}
   else if(currentPage==='game'){if($('gameMenu').classList.contains('hidden'))openGameMenu();else closeGameMenu(true)}
   return;
  }
  if(e.repeat)return; /* 长按自动重复忽略，只认首下 */
  var k=XYInput.keyboardKey(e.code);if(!k)return;
  var ae=document.activeElement;
  var typing=ae&&(ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'||ae.isContentEditable);
  if(currentPage!=='game'||typing||inputBlocked())return;
  e.preventDefault();pressSource('kbd:'+e.code,k);
 });
 document.addEventListener('keyup',function(e){var k=XYInput.keyboardKey(e.code);if(k)releaseSource('kbd:'+e.code,k)}); /* 全局解粘 */
 addEventListener('gamepadconnected',function(e){padConnected=true;toast('手柄已连接：'+(e.gamepad&&e.gamepad.id?e.gamepad.id:'手柄'));ensureInputLoop()});
 addEventListener('gamepaddisconnected',function(e){
  var idx=e.gamepad?e.gamepad.index:0;
  XYInput.releasePrefix(inputState,'pad:'+idx+':').forEach(refreshEmuKey);
  delete padAxis[idx];delete padPrev[idx];syncPressedUI();
  padConnected=!!(navigator.getGamepads&&Array.from(navigator.getGamepads()).some(Boolean));
  toast('手柄已断开');
 });
 addEventListener('blur',function(){clearPressed()});
 addEventListener('pagehide',function(){clearPressed()});
 /* 游戏库工具栏：搜索（中文输入法组合期间不渲染）/排序/收藏置顶/只看收藏 */
 var libSearch=$('libSearch');
 if(libSearch){
  libSearch.addEventListener('compositionstart',function(){libComposing=true});
  libSearch.addEventListener('compositionend',function(){libComposing=false;libQuery=libSearch.value;renderLibrary()});
  libSearch.addEventListener('input',function(){if(libComposing)return;libQuery=libSearch.value;renderLibrary()});
 }
 var libClear=$('btnLibSearchClear');
 if(libClear)libClear.onclick=function(){libQuery='';syncLibToolbar();renderLibrary();if(libSearch)libSearch.focus()};
 document.querySelectorAll('[data-lib-sort]').forEach(function(b){b.onclick=function(){libPrefs.sort=b.dataset.libSort;saveLibPrefs();renderLibrary()}});
 var fpBtn=$('btnLibFavPin');if(fpBtn)fpBtn.onclick=function(){libPrefs.favPin=!libPrefs.favPin;saveLibPrefs();renderLibrary()};
 var foBtn=$('btnLibFavOnly');if(foBtn)foBtn.onclick=function(){libPrefs.favOnly=!libPrefs.favOnly;saveLibPrefs();renderLibrary()};
 $('btnGameMenu').addEventListener('pointerdown',function(e){e.preventDefault();
  if($('gameMenu').classList.contains('hidden'))openGameMenu();else closeGameMenu(true)});
 /* 7.3 P0：菜单在 #canvas 内，按钮改 bindTap（pointerdown 触发+抑制 click），
    容器层再 stopPropagation touch 阻断冒泡到 #canvas（不 preventDefault，保留滚动/click 生成后被抑制） */
 ['touchstart','touchend'].forEach(function(ev){$('gameMenu').addEventListener(ev,function(e){e.stopPropagation()},{passive:true})});
 document.querySelectorAll('#gameMenu button').forEach(function(b){bindTap(b,function(){
  var m=b.dataset.menu;
  if(m==='continue'){closeGameMenu(true);setStatus('运行中 · 按任意键')}
  else if(m==='save'||m==='load'||m==='undo'){
   var slotN=+b.dataset.slot||1;
   if(m==='save'&&(slotMetaTime(slotN)||slotFileExists(slotN))&&!confirm('槽 '+slotN+' 已有存档（'+slotLabel(slotN).replace('\n',' ')+'），覆盖吗？覆盖后旧存档找不回来。'))return; /* 7.32 菜单选槽覆盖先确认(防点错槽), 下巴直存最近槽仍是快速存档不弹; 取消时菜单保持打开、游戏保持暂停 */
   closeGameMenu(true);
   if(m==='save')doSave(slotN);
   else if(m==='load')doLoad(slotN);
   else doUndoLoad();
  }
  else if(m==='cheats'){closeGameMenu(false);renderCheats();switchPage('cheats')}
  else if(m==='tune'){closeGameMenu(false);openTune()}
  else if(m==='theme'){closeGameMenu(false);openDrawer(true)}
  else if(m==='pergame'){
   if(!selectedFileName){toast('先选游戏，再改逐游戏设置');return}
   closeGameMenu(false);gbaSetFrom='game';switchPage('gba-settings');
  }
  else if(m==='settings'){closeGameMenu(false);gbaSetFrom='game';switchPage('gba-settings')}
  else if(m==='back'){closeGameMenu(false);memResetSession();goBack('pick')} /* 7.34 退选游戏页保持暂停, switchPage 离页暂停兜底 */
  else{closeGameMenu(false);memResetSession();goBack('home')}
 })});
 $('btnCheatsBack').onclick=function(){switchPage('game');resumeEmu()};
 $('btnCheatAdd').onclick=function(){
  var name=$('cheatName').value.trim(),code=$('cheatCode').value;
  if(!effectiveGameName()){$('cheatTip').textContent='先选游戏，金手指按游戏保存。';return}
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
 $('btnGotoMemory').onclick=function(){renderMemory();switchPage('memory')};
 $('btnMemoryBack').onclick=function(){renderCheats();switchPage('cheats')};
 $('btnMemRead').onclick=memDoRead;
 $('btnMemWrite').onclick=memDoWrite;
 $('btnMemFreezeAdd').onclick=memDoFreezeAdd;
 $('btnMemFreezeClear').onclick=function(){freezeClear();renderFreezeList();$('memTip').textContent='已停用并清空全部冻结。'};
 $('btnPreviewCancel').onclick=function(){closeImportPreview();toast('已取消，没导入')};
 $('btnPreviewClose').onclick=closeImportPreview;
 $('btnPreviewConfirm').onclick=function(){var fn=previewConfirmFn;closeImportPreview();if(fn)fn()};
 $('previewBackdrop').addEventListener('pointerdown',function(e){if(e.target===$('previewBackdrop'))closeImportPreview()}); /* 7.29 点遮罩关预览(同微调弹窗), 不导入 */

 document.addEventListener('visibilitychange',function(){ /* 7.33 切后台暂停、回前台恢复: 原先只暂停不恢复, 回来画面冻住还显示运行中 */
  if(document.hidden){clearPressed();if(currentPage==='game'&&gameRunning&&!emuPaused){pauseEmu();visibilityPaused=emuPaused}}
  else if(visibilityPaused){visibilityPaused=false;if(currentPage==='game'&&$('gameMenu').classList.contains('hidden')&&$('tuneBackdrop').classList.contains('hidden')&&!drawerOpen())resumeEmu()}
 });renderLibrary();renderGameProfile();addEventListener('resize',applyOrientation);addEventListener('orientationchange',applyOrientation);applyOrientation();
 switchPage(getSetting('shell.onboardingDone','')==='1'?'home':'onboarding');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
}
/*BOOT-GUARD-BEGIN*/
/* 6.0 模块加载顺序护栏：各模块必须先于 app.js（index.html 已按序），
   预览合并/内联若把顺序弄反，这里等模块到齐再启动，绝不因 XYInput 未定义整页静默死掉；
   等不到就把原因写到画面上并给刷新重试，不留黑屏猜谜。 */
(function xyBoot(){
 var tries=0;
 function ready(){return !!(window.XYLibrary&&window.XYInput&&window.XYDisplay&&window.XYFastLoad&&window.XYHome)}
 function go(){
  if(ready()){xyMain();return}
  if(++tries>50){
   var d=document.getElementById('keyDisplay');
   if(d){d.textContent='模块没加载全（游戏库/按键/画面/快速载入/首页目录），请刷新重试';d.style.fontSize='17px';d.style.color='#f5c95c'}
   var st=document.getElementById('gameStatus');if(st)st.textContent='启动失败：模块加载顺序不对或文件缺失';
   var b=document.getElementById('btnRetryGame');
   if(b){b.classList.remove('hidden');b.textContent='刷新重试';b.onclick=function(){location.reload()}}
   return;
  }
  setTimeout(go,100);
 }
 go();
})();
/*BOOT-GUARD-END*/
