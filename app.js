/* ==========================================================================
   App WebView 兼容兜底（必须最先执行，勿删）
   背景：本文件在 App 内置 WebView 里运行，部分壳子的 WebView 与桌面浏览器有差异：
     ① 有的 WebView 禁用了 DOM Storage，直接访问 localStorage 会抛异常；
        本文件顶层有多处 localStorage 调用，一抛就整段脚本停止执行 —— 表现为
        「App 里白屏/卡在准备加载…，但浏览器里完全正常」。
     ② 老版本 WebView（Chromium < 80）不支持可选链 ?. 、String.matchAll 等语法/API，
        一旦遇到就是整文件 SyntaxError，同样表现为 App 里完全跑不起来。
     ③ 出错时页面没有任何提示，无法定位 —— 这里把错误直接显示到页面上。
   ========================================================================== */
(function(){
  /* ① localStorage 兜底：不可用时降级为内存实现，保证脚本不中断 */
  var _lsOk=false;
  try{ var _k='__wo_probe__'; window.localStorage.setItem(_k,'1'); window.localStorage.removeItem(_k); _lsOk=true; }catch(e){}
  if(!_lsOk){
    try{
      var _mem={};
      var _shim={
        getItem:function(k){ return Object.prototype.hasOwnProperty.call(_mem,k)?_mem[k]:null; },
        setItem:function(k,v){ _mem[k]=String(v); },
        removeItem:function(k){ delete _mem[k]; },
        clear:function(){ _mem={}; },
        key:function(i){ var a=Object.keys(_mem); return i<a.length?a[i]:null; }
      };
      try{ Object.defineProperty(_shim,'length',{get:function(){return Object.keys(_mem).length;}}); }catch(e){}
      Object.defineProperty(window,'localStorage',{configurable:true,get:function(){return _shim;}});
    }catch(e){}
  }

  /* ② String.prototype.matchAll 兜底（老 WebView 缺此 API） */
  if(typeof String.prototype.matchAll!=='function'){
    String.prototype.matchAll=function(re){
      var s=String(this), flags=(re&&re.flags)||'', r;
      if(flags.indexOf('g')<0) flags+='g';
      try{ r=new RegExp(re.source,flags); }catch(e){ return []; }
      var m,out=[],guard=0;
      while((m=r.exec(s))!==null){
        out.push(m);
        if(m[0]==='') r.lastIndex++;      /* 防止零宽匹配死循环 */
        if(++guard>200000) break;
      }
      return out;
    };
  }

  /* ③ Array.prototype.flatMap / flat 兜底（Chromium 69 以下缺失） */
  if(typeof Array.prototype.flatMap!=='function'){
    Array.prototype.flatMap=function(fn,ctx){
      var self=this,out=[];
      for(var i=0;i<self.length;i++){
        var v=fn.call(ctx,self[i],i,self);
        if(Array.isArray(v)){ for(var j=0;j<v.length;j++) out.push(v[j]); } else out.push(v);
      }
      return out;
    };
  }
  if(typeof Array.prototype.flat!=='function'){
    Array.prototype.flat=function(depth){
      var self=this,d=(depth===undefined?1:depth)|0,out=[];
      for(var i=0;i<self.length;i++){
        var v=self[i];
        if(Array.isArray(v)&&d>0){ var f=v.flat(d-1); for(var j=0;j<f.length;j++) out.push(f[j]); }
        else out.push(v);
      }
      return out;
    };
  }

  /* ④ AbortController 兜底（极老 WebView 缺此 API） */
  if(typeof window.AbortController==='undefined'){
    window.AbortController=function(){ this.signal=undefined; this.abort=function(){}; };
  }

  /* ⑤ 错误可视化：脚本抛错时直接显示在页面状态栏，避免「无声卡死」无法排查 */
  function _showErr(msg){
    try{
      var el=document.getElementById('status');
      if(!el) return;
      el.textContent='脚本错误：'+msg;
      el.style.color='#ff6b6b';
      el.style.display='block';
      el.style.whiteSpace='pre-wrap';
    }catch(e){}
  }
  window.addEventListener('error', function(e){
    if(e&&e.message) _showErr(e.message+(e.lineno?(' @line '+e.lineno):''));
  });
  window.addEventListener('unhandledrejection', function(e){
    var r=e&&e.reason;
    _showErr('Promise: '+((r&&r.message)||r||'未知'));
  });

  /* ⑥ 原生桥接请求用的 UA：必须发完整浏览器 UA。
     过去发的是裸 'Mozilla/5.0'，米字等站会把它当爬虫直接返回 sgcaptcha 盾页(202)，
     解析不出任何卡片 → 表现为「卡在黑屏一直刷新」。 */
  window.__WO_NATIVE_UA__=(typeof navigator!=='undefined'&&navigator.userAgent)||
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
  /* ⑦ 个别站只放行特定 UA（米字：Chrome 类 UA 一律返加速乐 sgcaptcha 盾页，iPhone Safari 才放行）
        按请求域名自动切换，其它站仍用 WebView 原生 UA。 */
  var _IPHONE_UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  var _UA_OVERRIDES=[/(^|\.)mizixing\.com$/i];
  /* 91porn：WebView UA（含 wv/应用标识）易被其 CF 规则 403，改用桌面 Chrome UA */
  var _DESKTOP_UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  var _UA_DESKTOP_OVERRIDES=[/(^|\.)91porn\.com$/i];
  window.__woUaForUrl__=function(url){
    try{
      var h=(String(url).match(/^https?:\/\/([^\/?#]+)/)||[])[1]||'';
      for(var i=0;i<_UA_OVERRIDES.length;i++){ if(_UA_OVERRIDES[i].test(h)) return _IPHONE_UA; }
      for(var j=0;j<_UA_DESKTOP_OVERRIDES.length;j++){ if(_UA_DESKTOP_OVERRIDES[j].test(h)) return _DESKTOP_UA; }
    }catch(e){}
    return window.__WO_NATIVE_UA__;
  };
})();


/* iOS 标记（对齐听书；布局仅靠 html.is-ios + @supports，安卓不加 class） */
(function(){
  try{
    var ua=navigator.userAgent||'';
    var ios=/iPad|iPhone|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&(navigator.maxTouchPoints||0)>1);
    if(ios) document.documentElement.classList.add('is-ios');
  }catch(e){}
})();

;

/* 清除历史主题 class 残留 */
(function(){
  try{
    var b=document.body;
    if(!b)return;
    ['neon','theme-amber','theme-rose','theme-indigo','theme-teal','theme-sand','theme-jade'].forEach(function(c){b.classList.remove(c);});
    localStorage.removeItem('wo_theme');
    localStorage.removeItem('theme');
  }catch(e){}
})();

;
(function(){'use strict';

/* ========================================================
   全屏 / Chrome 模式管理
   文档：fm.ui.setChrome / fm.ui.restoreChrome / fmviewport
   ======================================================== */
var _chromeReady = false;

/* 初始化 edge 全屏融合模式（首页推荐模式：隐藏原生顶底栏，WebView 铺满窗口） */
function initChrome() {
  if (_chromeReady || !window.fm || !fm.ui) return;
  _chromeReady = true;
  try {
    fm.ui.setChrome({
      mode: 'edge',
      statusBarStyle: 'light',
      navigationBarStyle: 'light',
      restoreAffordance: 'auto',
      scrim: { top: 'transparent', bottom: 'transparent' },
      startup: true
    });
  } catch(e) {}
  // 首帧主动读一次当前视口状态，fmviewport 事件只在后续变化时才触发
  try {
    var vp = fm.ui.getViewport && fm.ui.getViewport();
    if (vp && vp.chromeMode) _applyChromeModeClass(vp.chromeMode);
  } catch(e) {}
}

/* 监听 Native 安全区变化，同步更新 CSS 变量 */
window.addEventListener('fmviewport', function(e) {
  var d = e.detail || {};
  var r = document.documentElement.style;
  if (d.safeTop    !== undefined) r.setProperty('--safe-top',    d.safeTop    + 'px');
  if (d.safeBottom !== undefined) r.setProperty('--safe-bottom', d.safeBottom + 'px');
  if (d.safeLeft   !== undefined) r.setProperty('--safe-left',   d.safeLeft   + 'px');
  if (d.safeRight  !== undefined) r.setProperty('--safe-right',  d.safeRight  + 'px');
  if (d.chromeMode !== undefined) _applyChromeModeClass(d.chromeMode);
});

/* 根据 chromeMode 给 html 打 class，非全屏(normal)时去掉顶部多余的安全区叠加 */
function _applyChromeModeClass(mode) {
  var cl = document.documentElement.classList;
  cl.toggle('chrome-normal', mode === 'normal');
  cl.toggle('chrome-edge',   mode !== 'normal');
}

/* 屏幕旋转：详情页打开时，旋转后重新拉取对应方向(横版/竖版)的无字海报和轮播图集 */
var _detOrientTimer=null;
window.addEventListener('resize',function(){
  if(!_currentDetailItem)return;
  clearTimeout(_detOrientTimer);
  _detOrientTimer=setTimeout(function(){
    var v=_currentDetailItem;
    if(!v)return;
    // 黄豆/黄果/吃瓜/麻豆：禁止 TMDB 封面海报
    if(v._noTmdb || v.siteId==='huangguoai' || v.siteId==='flickreels' || v.siteId==='cg57' || v.siteId==='huangdou' || v.siteId==='flickreels' || v.siteId==='jinguo' || v.siteId==='madou' || v.siteId==='badnews') return;
    // 重新取 hero 图（横竖屏取不同方向无字图）
    tmdbDetailHeroCached(v.title||'',extractYearStrict(v)||extractYear(v)||'',extractRegionHint(v)).then(function(url){
      if(_currentDetailItem!==v||!url)return;
      var A=document.getElementById('detHeroBgA'),B=document.getElementById('detHeroBgB');
      var pos=window.innerWidth>=window.innerHeight?'center 12%':'center 28%';
      if(A){A.style.backgroundImage='url("'+String(url).replace(/"/g,'')+'")';A.style.backgroundPosition=pos;A.style.opacity='1';}
      if(B){B.style.opacity='0';B.style.backgroundPosition=pos;}
      _bgRot.active='A';
      try{syncDetFrost(url);}catch(eF){}
    }).catch(function(){});
    // 重新取轮播图集（横竖屏取不同方向无字图集）
    tmdbImagesCached(v.title||'',extractYear(v)).then(function(entries){
      if(_currentDetailItem!==v)return;
      if(entries&&entries.length)setBackdrops(entries);
    }).catch(function(){});
  },350);  // debounce，旋转动画期间不连续触发
});

/* ── History 哨兵 + popstate（参考 Eclipse） ──
   栈结构（底→顶）：[sentinel(无hash), detail(#detail)]
   popstate 只看实际 UI 状态，不依赖 event.state */

// 初始化：清除残留 hash，建立底层哨兵
if (history.scrollRestoration) history.scrollRestoration = 'manual';
if (location.hash) history.replaceState({}, '', location.pathname + location.search);

function _ensureHome() {
  // 回到主页时补一条无 hash 哨兵，防止再 back 退出 App
  if (!location.hash)
    history.pushState({ wo: 'home' }, '', location.pathname + location.search);
}

// 是否处于搜索结果页：直接读内容区实际状态，不用 JS 标志位（更不容易和真实状态错位）
function _inSearchMode(){
  return !!content && content.dataset.mode === 'search';
}
function _enterSearchHistory() {
  if (location.hash !== '#search')
    history.pushState({ wo: 'search' }, '', '#search');
}
function _exitSearchToHome() {
  _searchGen++;                 // 让仍在后台跑的旧搜索结果作废
  _catActive=true;
  if (kw) kw.value = '';
  hideSugg();
  _clearSearchUI();
  const snap = _catSnapshot;
  // 站源 + 分类一致且有缓存内容 → 直接还原，不再发网络请求
  if (snap && snap.site === activeSite && snap.cat === activeCat && snap.list && snap.list.length) {
    page = snap.page || 1;
    renderGrid(snap.list, true);
    if (snap.statusText) status.textContent = snap.statusText;
    requestAnimationFrame(() => setMainScrollY(snap.scrollY || 0));
  } else {
    loadCategory();
  }
}

function _doCloseSheet() {
  const sheet = $('#sheet');
  _currentDetailItem=null;   // 作废任何仍在 await 的 _loadDetailContent
  // 关闭详情必须同时停止仍在播放的媒体（51吃瓜等）：此前只有点 X 走 closeDetail() 才会关播放器，
  // 而返回手势 / 浏览器后退直接进 _doCloseSheet，漏了这一步 → 详情页关了、视频还在后台继续播。
  try{ if(typeof closeBrowserHlsPlayer==='function') closeBrowserHlsPlayer(); }catch(e){}
  try{ if(typeof stopAllMedia==='function') stopAllMedia(); }catch(e){}
  _initCg51HeroCarousel._inited=false;   // 下次打开详情允许重新初始化
  if(_cg51HeroRot.timer){clearInterval(_cg51HeroRot.timer);_cg51HeroRot.timer=null;}
  sheet.classList.remove('cg51-det','cg57-det');   // 关闭详情时移除透明标记（含 57吃瓜）
  // 关键：真正删掉挂在 #detHero 上的轮播控件（左右箭头）。
  // #detHero 是跨详情复用的「持久节点」（静态存在于 index.html），此前关闭时只把
  // _initCg51HeroCarousel._inited 重置、没删 DOM，导致看过一次吃瓜详情后箭头就残留在
  // #detHero 里，再打开玩偶等任何站点详情都会跟着显示「左右切换」按钮（用户看到的全站都有）。
  try{ document.body.classList.remove('cg51-det','cg57-det'); }catch(e){}   // body 上海报层标记同步清除（contain/去遮罩依赖它）
  try{ const _hc=document.getElementById('cg51HeroCtl'); if(_hc) _hc.remove(); }catch(e){}
  try{ const _hp=document.getElementById('cg51HeroPrev'); if(_hp) _hp.remove(); }catch(e){}
  try{ const _hn=document.getElementById('cg51HeroNext'); if(_hn) _hn.remove(); }catch(e){}
  if (!sheet.classList.contains('active')) return;
  sheet.classList.remove('landscape-mode','res-open','sheet-anim-done');
  try{ document.querySelectorAll('body > .det-collapse-row').forEach(function(el){ el.remove(); }); }catch(e){}
  // 先恢复 transform 能力
  stopBgRotation();
  {const bg=document.getElementById('detHeroBg');if(bg){bg.style.transition='none';bg.classList.remove('show');const A=document.getElementById('detHeroBgA'),B=document.getElementById('detHeroBgB');if(A){A.style.transition='none';A.style.opacity='0';}if(B){B.style.transition='none';B.style.opacity='0';}requestAnimationFrame(()=>requestAnimationFrame(()=>{bg.style.transition='';if(A)A.style.transition='';if(B)B.style.transition='';}));}}   // 隐藏全屏海报背景（瞬间，双 rAF 确保 opacity:0 已提交再恢复 transition）
  sheet.classList.remove('active');
  const topbar = $('#detTopbar');
  if (topbar) topbar.classList.remove('scrolled');
  if (sheet._detScrollCb) {
    sheet.removeEventListener('scroll', sheet._detScrollCb);
    sheet._detScrollCb = null;
  }
}

window.addEventListener('popstate', function() {
  try{
    const _bm=document.getElementById('browserHlsMask');
    if(_bm && _bm.style.display!=='none' && typeof closeBrowserHlsPlayer==='function') closeBrowserHlsPlayer();
  }catch(e){}
  if ($('#sheet').classList.contains('active')) {
    _doCloseSheet();
    _ensureHome();
    try{ _flushHistDirty(); }catch(e){}
    return;
  }
  // sheet 还未 active（openDetail 极速返回），但 detHeroBg 可能已 show，需清理
  _currentDetailItem=null;   // 作废仍在 await 的 _loadDetailContent
  {const bg=document.getElementById('detHeroBg');if(bg&&bg.classList.contains('show')){bg.style.transition='none';bg.classList.remove('show');const A=document.getElementById('detHeroBgA'),B=document.getElementById('detHeroBgB');if(A){A.style.transition='none';A.style.opacity='0';}if(B){B.style.transition='none';B.style.opacity='0';}requestAnimationFrame(()=>requestAnimationFrame(()=>{bg.style.transition='';if(A)A.style.transition='';if(B)B.style.transition='';}));}}
  if (_inSearchMode()) {
    _exitSearchToHome();
    _ensureHome();
    return;
  }
  if (document.documentElement.classList.contains('search-focused')) {
    document.documentElement.classList.remove('search-focused');
    hideSugg();
    kw.blur();
    try{ if(typeof closeNavPanels==='function') closeNavPanels(); }catch(e){}
    _ensureHome();
    return;
  }
  // 已在主页，放行（宿主处理退出）
});


if (window.fm && window.fm.ui) {
  initChrome();
} else {
  var _chromeTimer = 0, _chromeTries = 0;
  _chromeTimer = setInterval(function() {
    if (window.fm && window.fm.ui) { clearInterval(_chromeTimer); initChrome(); return; }
    if (++_chromeTries > 30) clearInterval(_chromeTimer);
  }, 100);
}

/* ======================================================== */
// 本地存储持久化：收藏 + 历史记录
const STORAGE_KEY_FAV = 'wo_fav_list';
const STORAGE_KEY_HIST = 'wo_history_list';
const STORAGE_KEY_SEARCH_HIST = 'wo_search_kw_history';
let favList = JSON.parse(localStorage.getItem(STORAGE_KEY_FAV) || '[]');
let historyList = JSON.parse(localStorage.getItem(STORAGE_KEY_HIST) || '[]');
let searchKwHistory = (()=>{try{return JSON.parse(localStorage.getItem(STORAGE_KEY_SEARCH_HIST)||'[]')}catch(e){return []}})();

// 蜂蜜影视(Fongmi) 部分版本注入的是 window.fongmiBridge 而不是 window.fm。
// 这里统一别名，让后面所有 window.fm 判断（UI 初始化、fm.req、播放等）都能命中，
// 否则原生分支会被跳过、退回 App webview 播放器导致「打不开/放不出」。
if(!window.fm&&window.fongmiBridge)window.fm=window.fongmiBridge;
if(window.fongmiBridge||window.fm)document.documentElement.classList.add('fm-native');
const SITES=[{id:'nostr',name:'Nostr',domains:[],noAutoCats:true,noTmdb:true,listSelector:'.nostr-item',searchListSelector:'.nostr-item',detailPanSelector:'',cats:[['all','推荐'],['movie','电影'],['tv','电视剧'],['variety','综艺'],['short','短剧']],catGroups:{movie:[['movie:all','全部'],['movie:hot','热门'],['movie:new','最新'],['movie:top','高分'],['movie:cn','华语'],['movie:us','欧美'],['movie:jpkr','日韩'],['movie:comedy','喜剧'],['movie:action','动作'],['movie:scifi','科幻'],['movie:love','爱情'],['movie:anim','动画']],tv:[['tv:cn','国产'],['tv:new','最新'],['tv:hot','热门'],['tv:all','全部'],['tv:top','高分'],['tv:us','欧美'],['tv:jpkr','日韩'],['tv:anim','动画']],variety:[['variety:hot','热门'],['variety:new','最新'],['variety:cn','国内'],['variety:global','国外']],short:[['short:hot','热门'],['short:new','最新']]}},{id:'duoduo',name:'多多',domains:['https://tv.yydsys.cc','https://yydsys.de5.net','https://tv.214521.xyz'],listSelector:'.module-item',searchListSelector:'.module-search-item',detailPanSelector:'.module-row-info p',categoryUrl:'/index.php/vod/show/id/{categoryId}/page/{page}.html',searchUrl:'/index.php/vod/search/page/{page}/wd/{keyword}.html',cats:[['1','电影'],['2','剧集'],['3','综艺'],['4','动漫'],['5','短剧'],['20','纪录']]},{id:'zhainan',name:'至臻',domains:['https://v.time1080.xyz'],listSelector:'a.card,.grid .card',searchListSelector:'a.card,.grid .card',detailPanSelector:'.res-list a,.weui-cells a,a[href]',categoryUrl:'/c/{categoryId}.html',searchUrl:'/s.php?wd={keyword}',cats:[['history','最近'],['电影','电影'],['电视剧','电视剧'],['动漫','动漫'],['综艺','综艺'],['短剧','短剧']]},{id:'huajuan',name:'花卷',domains:['https://www.hjzhencai.top'],listSelector:'.module-item',searchListSelector:'.module-card-item',detailPanSelector:'a.down-card-url',searchUrl:'/index.php/vod/search/page/{page}/wd/{keyword}.html',cats:[['22','高帧'],['1','电影'],['2','剧集'],['3','动漫'],['23','AI短剧'],['21','综艺']]},{id:'dyyjv',name:'云集',type:'flarum',domains:['https://bbs.dyyjv.com'],pageSize:20,categoryUrl:'/api/discussions?filter%5Btag%5D={categoryId}&page%5Blimit%5D=20&page%5Boffset%5D={offset}&include=firstPost',searchUrl:'/?q={keyword}',cats:[['Movie','电影'],['TVplay','剧集'],['dongman','动漫'],['Variety','综艺'],['duanju','短剧']]},{id:'fangkong',name:'放空',hidden:true,domains:['https://fangkong.cc'],listSelector:'.list a.item',searchListSelector:'.list a.item',detailPanSelector:'a[href*="pan.quark"],a[href*="pan.baidu"],a[href*="pan.xunlei"],a[href*="aliyundrive"],a[href*="115.com"],a[href*="quark.cn"],a[href*="caiyun"]',categoryUrl:'/',searchUrl:'/s/{keyword}.html',listStyle:'list',cats:[['home','最近']]}, 
{id:'xb6v',name:'星河',panBlockRE:'6v123\\.com|6v520\\.tv|xb6v\\.com|66ss\\.org|hao6v\\.org',domains:['https://www.xb6v.com','https://www.66ss.org','https://www.hao6v.org'],listSelector:'li.post',searchListSelector:'li.post',titleSelector:'.article_container h1',noAutoCats:true,searchMethod:'post',searchUrl:'/e/search/so.php',searchBody:'show=title&tempid=1&tbname=article&mid=1&dopost=search&keyboard={keyword}',categoryUrl:'/{categoryId}/index_{page}.html',cats:[['movie','电影'],['dianshiju','剧集'],['donghuapian','动画'],['jilupian','纪录'],['ZongYi','综艺']],catGroups:{movie:[['xijupian','喜剧'],['dongzuopian','动作'],['aiqingpian','爱情'],['kehuanpian','科幻'],['kongbupian','恐怖'],['juqingpian','剧情'],['zhanzhengpian','战争']],dianshiju:[['dianshiju/guoju','国剧'],['dianshiju/rihanju','日韩'],['dianshiju/oumeiju','欧美'],['dianshiju/duanju','短剧']]}},{id:'jinpai',name:'金牌',type:'jinpai',hidden:true,onlineOnly:true,domains:['https://ghw9zwp5.com'],apiBase:'https://ghw9zwp5.com/api/mw-movie',apiHosts:['https://ghw9zwp5.com/api/mw-movie','https://ghw9zwp5.com/mw-movie','https://ady.wxojcopfw.com/mw-movie'],noAutoCats:true,listSelector:'a.content-card',categoryUrl:'/vod/show/id/{categoryId}/page/{page}',cats:[['1','电影'],['2','电视剧'],['3','综艺'],['4','动漫'],['88','短剧']]},{id:'gz360',name:'瓜子',type:'gz360',hidden:true,onlineOnly:true,domains:['https://gz360.tv'],apiBase:'https://api.gudvxty.com',noAutoCats:true,cats:[['p1','热门'],['p5','动漫'],['p62344',''],['p3','电影'],['p4','国产剧'],['p16','短剧'],['p6','综艺'],['p23656','海外剧'],['p26916','儿童']],catGroups:{'p5':[['p5','全部'],['g50','冒险'],['g51','热血'],['g52','搞笑'],['g53','爱情'],['g54','推理'],['g55','竞技'],['g56','益智'],['g57','童话'],['g58','经典'],['g60','奇幻'],['g61','校园'],['g62','励志'],['g63','剧情'],['g64','后宫'],['g65','青春'],['g94','动作'],['g95','喜剧'],['g96','科幻'],['g97','悬疑'],['g98','动画']],'p3':[['p3','全部'],['g1','惊悚'],['g2','悬疑'],['g3','科幻'],['g4','罪案'],['g5','灾难'],['g6','动画'],['g7','古装'],['g8','青春'],['g9','恐怖'],['g10','文艺'],['g11','生活'],['g12','历史'],['g13','励志'],['g66','喜剧'],['g68','冒险'],['g69','纪录片'],['g71','爱情'],['g77','犯罪'],['g82','剧情'],['g83','家庭'],['g84','动作'],['g86','奇幻'],['g87','战争'],['g88','同性'],['g93','武侠']],'p4':[['p4','全部'],['g15','爱情'],['g16','都市'],['g17','家庭'],['g18','生活'],['g19','偶像'],['g20','喜剧'],['g21','历史'],['g22','古装'],['g23','武侠'],['g24','刑侦'],['g25','战争'],['g26','神话'],['g27','谍战'],['g28','宫斗'],['g29','剧情'],['g30','奇幻'],['g31','科幻'],['g32','悬疑'],['g36','犯罪'],['g37','动作']],'p6':[['p6','全部'],['g39','脱口秀'],['g40','真人秀'],['g41','选秀'],['g42','情感'],['g43','访谈'],['g44','时尚'],['g45','晚会'],['g47','益智'],['g48','音乐'],['g49','游戏'],['g75','职场']],'p23656':[['p23656','全部'],['g15','爱情'],['g16','都市'],['g17','家庭'],['g19','偶像'],['g20','喜剧'],['g29','剧情'],['g30','奇幻'],['g31','科幻'],['g32','悬疑'],['g36','犯罪'],['g37','动作']],'p26916':[['p26916','全部'],['g50','冒险'],['g51','热血'],['g52','搞笑'],['g57','童话'],['g58','经典'],['g60','奇幻'],['g61','校园']]}},{id:'huangdou',name:'黄豆',noTmdb:true,type:'huangdou',hidden:true,onlineOnly:true,hideDomain:true,domains:['https://hd.920410.xyz'],apiBase:'https://hd.920410.xyz',noAutoCats:true,cats:[['all','全部'],['yuandou','黄豆原创'],['mod','魔改短剧'],['caibian','擦边短剧'],['zhenren','真人短剧'],['erciyuan','二次元']]},{id:'huangguoai',name:'黄果',noTmdb:true,type:'huangguoai',hidden:true,onlineOnly:true,domains:['https://huangguoai.com'],apiBase:'https://huangguoai.com',noAutoCats:true,cats:[['hot','热门'],['new','最新'],['rank','排行榜'],['ai-duanju','AI成人漫剧短剧'],['ai-manju','AI成人漫剧'],['ai-huanlian','AI换脸'],['ai-mogai','AI魔改'],['tag:dushi','都市'],['tag:xiandai','现代'],['tag:xiaoyuan','校园'],['tag:shunv','熟女'],['tag:haomen','豪门'],['tag:hougong','后宫'],['tag:luanlun','乱伦'],['tag:gufeng','古风'],['tag:qihuan','奇幻'],['tag:zhichang','职场'],['tag:yulequan','娱乐圈'],['tag:tianchong','甜宠'],['tag:nianxia','年下']]},{id:'flickreels',name:'黄雀',type:'flickreels',hidden:true,onlineOnly:true,noTmdb:true,domains:['https://www.flickreels.net'],apiBase:'https://www.flickreels.net',noAutoCats:true,cats:[['home','热门'],['tag:甜宠','甜宠'],['tag:霸总','霸总'],['tag:重生','重生'],['tag:穿越','穿越'],['tag:复仇','复仇'],['tag:都市','都市'],['tag:古装','古装'],['tag:爽剧','爽剧'],['tag:浪漫','浪漫'],['tag:大女主','大女主'],['tag:豪门','豪门']]},{id:'cg57',name:'吃瓜',noTmdb:true,type:'chigua57',hidden:true,onlineOnly:true,domains:['https://57cg4.com'],noAutoCats:true,cats:[['hot','热门'],['aichengduanju','成人AI短剧'],['jrcg','今日吃瓜'],['mrds','每日大赛'],['wanghong','网红黑料'],['video','网黄合集'],['cheating','出轨劈腿'],['live','直播擦边']]},{id:'cg51',name:'51吃瓜',noTmdb:true,type:'chigua51',hidden:true,onlineOnly:true,domains:['https://at.kcqjomih.cc','https://at.xcoswrmx.cc','https://at.aygsjxzi.cc','https://amazing.kcqjomih.cc','https://amazing.mmxpvspw.cc','https://51cg1.com','https://benefit.jcqlbbes.cc','https://benefit.vxufzzcl.cc'],noAutoCats:true,cats:[['wpcz','今日吃瓜'],['cbdj','AI成人短剧'],['xsxy','学生校园'],['whhl','网红黑料'],['rdsj','热门大瓜'],['mrdg','吃瓜榜单'],['bkdg','必看大瓜'],['ysyl','成人视频'],['mrds','每日大赛'],['lldd','伦理道德'],['gcjq','国产视频'],['thjx','探花精选'],['whhj','网黄合集'],['snsn','骚男骚女'],['whmx','明星爆料'],['hwcg','海外吃瓜'],['rrcg','人人吃瓜'],['ldcg','领导干部'],['jpll','软萌甜妹'],['sjb','竞技吃瓜'],['qubk','吃瓜看戏'],['dcbq','擦边撩骚'],['zzs','性爱技巧'],['cgxw','吃瓜新闻'],['51djc','51剧场'],['yczq','原创博主'],['51hd','往期活动']]},{id:'madou',name:'Av',noTmdb:true,onlineOnly:true,type:'adultx',domains:['https://madou.club','https://257915.xyz','https://missav.ws','https://missav.ai','https://missav.live','https://134x.com'],listSelector:'article.excerpt',searchListSelector:'article.excerpt',titleSelector:'h1.article-title,h1',detailPanSelector:'a[href]',noAutoCats:true,categoryUrl:'/category/{categoryId}/page/{page}',searchUrl:'/?s={keyword}',cats:[['md','麻豆传媒'],['miss','MissAV'],['av321','321AV'],['liss','LissAV'],['av18','18AV'],['x134','134X']],catGroups:{'md':[['md:麻豆传媒','麻豆传媒'],['md:hongkongdoll','HongKongDoll'],['md:果冻传媒','果冻传媒'],['md:蜜桃影像','蜜桃影像'],['md:天美传媒','天美传媒'],['md:精东影业','精东影业'],['md:91制片厂','91制片厂'],['md:皇家华人','皇家华人'],['md:兔子先生','兔子先生'],['md:星空无限传媒','星空无限'],['md:爱豆','爱豆'],['md:麻豆导演系列','导演系列'],['md:大象传媒','大象传媒'],['md:猫爪影像','猫爪影像'],['md:杏吧','杏吧'],['md:乐播传媒','乐播传媒'],['md:psychoporntw','PsychoPorn'],['md:麻豆番外篇','番外篇'],['md:麻豆花絮','花絮']],'miss':[['miss:new','最新'],['miss:release','新作'],['miss:uncensored-leak','无码流出'],['miss:chinese-subtitle','中文字幕'],['miss:today-hot','今日热门'],['miss:weekly-hot','本周热门'],['miss:monthly-hot','本月热门'],['miss:search/HEYZO','HEYZO'],['miss:search/Caribbeancom','Caribbeancom'],['miss:search/XXX-AV','XXX-AV']],'av321':[['av321:20','有码'],['av321:21','无码'],['av321:22','中字']],'liss':[['liss:videos/new-releases','最新'],['liss:videos/recent','最近'],['liss:videos/hot/today','今日热'],['liss:videos/hot/week','本周热'],['liss:videos/hot/month','本月热'],['liss:videos/tag/中文字幕','中文字幕'],['liss:videos/tag/无码流出','无码流出']],'av18':[['av18:chinese_random','中文字幕'],['av18:censored_random','有码'],['av18:uncensored_random','无码'],['av18:amateurjav_random','素人'],['av18:reducing-mosaic_random','无码破解'],['av18:dt_random','国产自拍']],'x134':[['x134:popular','热门'],['x134:featured','精选']]}},{id:'badnews',name:'坏新闻',noTmdb:true,hidden:true,onlineOnly:true,domains:['https://bad.news'],listSelector:'.twi.hasMedia.link,.link.show',searchListSelector:'.twi.hasMedia.link,.link.show',titleSelector:'h3 a.title,a.title',detailPanSelector:'video[data-source],a[href]',noAutoCats:true,categoryUrl:'/{categoryId}',searchUrl:'/search/q-{keyword}/type-all',cats:[['sort-hot','热门'],['sort-new','最新'],['sort-score','高分'],['sort-better','精选'],['tag/porn','视频'],['tag/long-porn','长视频']]},{id:'okxxx',name:'91Porn',noTmdb:true,hidden:true,onlineOnly:true,type:'91porn',domains:['https://91porn.com','https://www.91porn.com'],noAutoCats:true,_land:true,cats:[['hot','热门'],['rf','精华'],['ori','原创'],['top','本月'],['mf','收藏'],['long','10分钟+'],['longer','20分钟+']]},{id:'lifan',name:'里番',noTmdb:true,onlineOnly:true,type:'lifan',domains:['https://www.hanime102.com','https://www.cartoonporno.cc','https://18av02.com'],noAutoCats:true,cats:[['hanime','Hanime'],['cartoon','Cartoon'],['av18','18AV']],catGroups:{'hanime':[['hanime:最新上市','最新'],['hanime:裏番','裏番'],['hanime:泡麵番','泡麵番'],['hanime:Motion Anime','Motion'],['hanime:3DCG','3DCG'],['hanime:2D動畫','2D']],'cartoon':[['cartoon:new','最新'],['cartoon:hentai','Hentai'],['cartoon:anime','Anime']],'av18':[['av18:animation_random','H动画'],['av18:CensoredAnimation_random','H有码动画'],['av18:UncensoredAnimation_random','H无码动画'],['av18:tdAnimation_random','H_3D']]}},{id:'hsex',name:'肉视频',noTmdb:true,hidden:true,onlineOnly:true,type:'rouvid',domains:['https://rou.video'],noAutoCats:true,_land:true,cats:[['watching','热播'],['home','首页'],['t:自拍流出','自拍流出'],['t:日本','日本'],['t:國產AV','国产AV'],['t:探花','探花'],['t:OnlyFans','OnlyFans'],['t:麻豆傳媒','麻豆']]},{id:'av591',name:'591AV',noTmdb:true,hidden:true,onlineOnly:true,type:'av591',domains:['https://591av.net'],noAutoCats:true,cats:[['pp1/','最新'],['pp1/hot/','热门'],['new/','新作'],['categories/released/','已发布'],['categories/taiwan/','台湾'],['categories/korea/','韩国'],['categories/hongkong/','香港'],['categories/91-tanhua/','91探花'],['categories/first-person-pov/','第一人称']],_land:true},{id:'xsite',name:'XXX',noTmdb:true,onlineOnly:true,type:'xsite',domains:['https://bad.news','https://57cg4.com','https://rou.video','https://591av.net','https://91porn.com'],noAutoCats:true,cats:[['av591','591AV'],['bn','坏新闻'],['cg','吃瓜'],['cg51','51吃瓜']],catGroups:{'av591':[['av591:pp1/','最新'],['av591:pp1/hot/','热门'],['av591:new/','新作'],['av591:categories/released/','已发布'],['av591:categories/taiwan/','台湾'],['av591:categories/korea/','韩国'],['av591:categories/hongkong/','香港'],['av591:categories/91-tanhua/','91探花'],['av591:categories/first-person-pov/','第一人称']],'bn':[['bn:sort-hot','热门'],['bn:sort-new','最新'],['bn:sort-score','高分'],['bn:sort-better','精选'],['bn:tag/porn','视频'],['bn:tag/long-porn','长视频']],'cg':[['cg:hot','热门'],['cg:aichengduanju','成人AI短剧'],['cg:jrcg','今日吃瓜'],['cg:mrds','每日大赛'],['cg:wanghong','网红黑料'],['cg:video','网黄合集'],['cg:cheating','出轨劈腿'],['cg:live','直播擦边']],'cg51':[['cg51:wpcz','今日吃瓜'],['cg51:cbdj','AI成人短剧'],['cg51:xsxy','学生校园'],['cg51:whhl','网红黑料'],['cg51:rdsj','热门大瓜'],['cg51:mrdg','吃瓜榜单'],['cg51:bkdg','必看大瓜'],['cg51:ysyl','成人视频'],['cg51:mrds','每日大赛'],['cg51:lldd','伦理道德'],['cg51:gcjq','国产视频'],['cg51:thjx','探花精选'],['cg51:whhj','网黄合集'],['cg51:snsn','骚男骚女'],['cg51:whmx','明星爆料'],['cg51:hwcg','海外吃瓜'],['cg51:rrcg','人人吃瓜'],['cg51:ldcg','领导干部'],['cg51:jpll','软萌甜妹'],['cg51:sjb','竞技吃瓜'],['cg51:qubk','吃瓜看戏'],['cg51:dcbq','擦边撩骚'],['cg51:zzs','性爱技巧'],['cg51:cgxw','吃瓜新闻'],['cg51:51djc','51剧场'],['cg51:yczq','原创博主'],['cg51:51hd','往期活动']]}},{id:'sese',name:'色色',noTmdb:true,onlineOnly:true,type:'sese',_land:true,domains:['https://www.xnxx.com'],noAutoCats:true,cats:[],catGroups:{}},{id:'wanou',name:'玩偶',domains:['https://woggpan.333232.xyz','https://woggpan.888484.xyz','https://www.wogg.net','https://woggpan.xxooo.cf','https://wogg.xxooo.cf'],listSelector:'.module-item',searchListSelector:'.module-search-item',detailPanSelector:'.module-row-info p',categoryUrl:'/vodshow/{categoryId}--------{page}---.html',searchUrl:'/vodsearch/-------------.html?wd={keyword}&page={page}',cats:[['history','最近'],['44','臻彩'],['1','电影'],['2','电视剧'],['3','动漫'],['4','综艺'],['5','音乐'],['6','短剧'],['46','纪录片']],catGroups:{'1':[['1','全部'],['1---喜剧','喜剧'],['1---爱情','爱情'],['1---动作','动作'],['1---科幻','科幻'],['1---剧情','剧情'],['1---恐怖','恐怖'],['1---悬疑','悬疑'],['1---犯罪','犯罪'],['1---惊悚','惊悚'],['1---战争','战争'],['1---古装','古装'],['1---奇幻','奇幻']],'2':[['2','全部'],['2---古装','古装'],['2---都市','都市'],['2---家庭','家庭'],['2---喜剧','喜剧'],['2---悬疑','悬疑'],['2---犯罪','犯罪'],['2---青春偶像','青春偶像'],['2---剧情','剧情'],['2---动作','动作']],'3':[['3','全部'],['3---热血','热血'],['3---搞笑','搞笑'],['3---校园','校园'],['3---冒险','冒险'],['3---科幻','科幻'],['3---推理','推理'],['3---情感','情感'],['3---动作','动作']],'4':[['4','全部'],['4---选秀','选秀'],['4---综艺','综艺'],['4---音乐','音乐'],['4---美食','美食'],['4---游戏','游戏']]}}
,{id:'jable',name:'Jable',noTmdb:true,onlineOnly:true,type:'jable',_land:true,domains:['https://jable.tv'],noAutoCats:true,searchUrl:'/search/{keyword}/',cats:[['latest-updates','最新'],['new-release','新片上架'],['hot','热门'],['hot:t=today','今日热门'],['hot:t=week','本周热门'],['hot:t=month','本月热门'],['categories/chinese-subtitle','中文字幕'],['categories/roleplay','角色剧情'],['tags/creampie','中出'],['tags/mature-woman','熟女'],['tags/big-tits','巨乳'],['tags/pantyhose','丝袜']]},{id:'av123',name:'123AV',noTmdb:true,onlineOnly:true,type:'av123',_land:true,domains:['https://123av.com'],noAutoCats:true,searchUrl:'/cn/search?keyword={keyword}',cats:[['new','最新'],['hot','热门'],['censored','有码'],['uncensored','无码'],['uncensored-leaked','无码流出']]},{id:'pornhub',name:'Pornhub',noTmdb:true,onlineOnly:true,type:'pornhub',_land:true,domains:['https://www.pornhub.com','https://cn.pornhub.com','https://www.pornhub.org'],noAutoCats:true,searchUrl:'/video/search?search={keyword}',cats:[['o:ht','热门'],['o:mv','最多观看'],['o:cm','最新'],['o:tr','高分'],['c:28','熟女'],['c:29','辣妈'],['c:27','女同'],['c:111','日本'],['c:35','肛交'],['c:65','3P']]},{id:'xnxx',name:'XNXX',noTmdb:true,onlineOnly:true,type:'xnxx',_land:true,domains:['https://www.xnxx.com'],noAutoCats:true,searchUrl:'/search/{keyword}',cats:[['best','热门'],['hits','最多观看'],['c:Amateur-65','素人'],['c:Mature-38','成熟'],['c:Milf-19','辣妈'],['c:Asian_Woman-32','亚洲'],['c:Lesbian-26','女同'],['c:Anal-12','肛交'],['c:Big_Tits-23','巨乳'],['c:Creampie-40','中出']]},{id:'xhamster',name:'xHamster',noTmdb:true,onlineOnly:true,type:'xhamster',_land:true,domains:['https://xhamster.com'],noAutoCats:true,searchUrl:'/search/{keyword}',cats:[['best','热门'],['newest','最新'],['c:asian','亚洲'],['c:mature','成熟'],['c:milf','辣妈'],['c:lesbian','女同'],['c:anal','肛交'],['c:big-tits','巨乳'],['c:creampie','中出'],['c:amateur','素人']]},{id:'muou',name:'木偶',domains:['https://www.muou.site','https://www.muou.asia','https://666.666291.xyz','https://123.666291.xyz'],listSelector:'#main .module-item',searchListSelector:'.module-search-item',detailPanSelector:'.module-row-info p',cats:[['25','臻选'],['1','电影'],['2','电视剧'],['3','动漫'],['4','纪录片'],['29','综艺'],['30','原盘']]},{id:'shandian',name:'闪电',domains:['http://sd.sduc.site','http://shandian.blog'],listSelector:'#main .module-item',searchListSelector:'.module-search-item',detailPanSelector:'.module-row-info p',categoryUrl:'/index.php/vod/show/id/{categoryId}/page/{page}.html',searchUrl:'/index.php/vod/search/page/{page}/wd/{keyword}.html',cats:[['1','电影'],['2','剧集'],['3','综艺'],['4','动漫'],['30','短剧']]},{id:'ouge',name:'讴歌',domains:['https://woog.nxog.eu.org','https://woog.430520.xyz','https://woog.nxog.fun'],listSelector:'#main .module-item',searchListSelector:'.module-search-item',detailPanSelector:'.module-row-info p',cats:[['1','电影'],['2','电视剧'],['3','动漫'],['4','综艺'],['5','短剧'],['21','综合']]}];
/* ===== 通用 MacCMS V10 provide/vod 采集源（TVBox 同款接口，m3u8 在线播放）=====
   这些源站用 MacCMS 标准采集接口（/api.php/provide/vod/）返回 JSON，TVBox 直接拉取；
   前端 HTML 可能显示「跑路/关闭」但采集接口仍活着（用户实测 tvbox 能拉到内容）。
   分类 type_id 各站不统一（?ac=type 也不可靠），故仅暴露「最新」(ac=list 默认最新) + 搜索；
   播放为 m3u8 在线（vod_play_url 按 $/#/$$$ 拆集）。 */
const MACCMS_SOURCES=[
  {id:'zy360',name:'360资源',apiBase:'https://360zy.com/api.php/provide/vod'},
  {id:'zyjs',name:'极速资源',apiBase:'https://jszyapi.com/api.php/provide/vod'},
  {id:'zysn',name:'索尼资源',apiBase:'https://suoniapi.com/api.php/provide/vod'},
  {id:'zywj',name:'无尽资源',apiBase:'https://api.wujinapi.com/api.php/provide/vod'},
  {id:'zybd',name:'百度资源',apiBase:'https://api.apibdzy.com/api.php/provide/vod'},
  {id:'zyhh',name:'豪华资源',apiBase:'https://hhzyapi.com/api.php/provide/vod'},
  {id:'zymd',name:'魔都资源',apiBase:'https://caiji.moduapi.cc/api.php/provide/vod'},
  {id:'zydytt',name:'电影天堂',apiBase:'https://caiji.dyttzyapi.com/api.php/provide/vod'}
];
MACCMS_SOURCES.forEach(function(o){
  const root=o.apiBase.replace(/\/api\.php\/provide\/vod.*$/,'');
  SITES.push({
    id:o.id, name:o.name, type:'maccms', onlineOnly:true,
    domains:[root],
    apiBase:o.apiBase,
    noAutoCats:true,
    cats:[['latest','最新']],
    searchUrl:'?ac=search&wd={keyword}'
  });
});

/* 站源域名自定义：持久化覆盖，保存后立即生效，无需改代码 */
const SITE_DOMAINS_DEFAULT={};
/* 色色二级分类在 SESE_TRIAL 定义后构建（见文件后部），此处不能提前调用：SESE_TRIAL 是 const，提前访问会抛 TDZ 错误被 catch 吞掉，导致 cats 为空 */
SITES.forEach(s=>{ SITE_DOMAINS_DEFAULT[s.id]=(s.domains||[]).slice(); });
const SITE_DOMAIN_OVERRIDES=(()=>{try{return JSON.parse(localStorage.getItem('wo_site_domains')||'{}')}catch(e){return {}}})();
/* 可选站源开关：麻豆默认关闭，通用设置里打开后显示在站源列表 */
/* 瓜子 / 麻豆 / 里番 / XXX / 短剧：仅在「非大陆 IP」或「疑似 VPN/代理」时显示；短剧内黄豆/黄果/黄雀/禁果均随 IP 显隐；吃瓜已并入 XXX */
const OVERSEAS_SITE_IDS=['gz360','duanju','sese']; // 2026-12-27 色色类全挪入 sese 二级入口，旧入口强制隐藏（见下）
// 实时网络探测结果（不落盘缓存，每次启动重新检测）
let _netAccessShow=false;   // 默认隐藏，探测完成后再决定
let _netAccessReady=false;
let _netAccessReason='检测中';
let _netAccessInfo={country:'', ip:'', vpn:false};
let _netDetecting=null;     // 进行中的 Promise，避免并发重复打接口

function _netShouldShowOverseas(){
  return !!_netAccessShow;
}

function applySiteEnables(){
  const show=_netShouldShowOverseas();
  SITES.forEach(s=>{
    if(OVERSEAS_SITE_IDS.indexOf(s.id)>=0){
      s.hidden = !show;
    }
  });
  // 内部站源：坏新闻/吃瓜/HSEX/591AV/OKXXX 仅供 XXX 一级菜单；黄豆/黄果/黄雀/禁果 仅供「短剧」一级菜单
  SITES.forEach(s=>{
    if(s.id==='badnews'||s.id==='cg57'||s.id==='cg51'||s.id==='hsex'||s.id==='av591'||s.id==='okxxx'||s.id==='huangdou'||s.id==='huangguoai'||s.id==='flickreels'||s.id==='jinguo') s.hidden=true;
    // 旧色色入口已挪入「色色」二级入口，坞里不再单独出现（定义保留供子站函数/详情复用）
    if(s.id==='madou'||s.id==='lifan'||s.id==='xsite'||s.id==='jable'||s.id==='av123'||s.id==='pornhub'||s.id==='xnxx'||s.id==='xhamster') s.hidden=true;
  });
}

function _switchAwayIfHiddenSite(){
  let switched=false;
  let catSwitched=false;
  try{
    const cur=SITES.find(x=>x.id===activeSite);
    if(cur&&cur.hidden){
      const first=SITES.find(x=>!x.hidden);
      if(first){ activeSite=first.id; switched=true; }
    }
  }catch(e){}
  // 短剧内：非海外时若停在黄豆/黄果/黄雀/禁果，切回
  try{
    const cur=SITES.find(x=>x.id===activeSite);
    if(cur&&(cur.id==='duanju'||cur.type==='duanju')&&typeof _netShouldShowOverseas==='function'&&!_netShouldShowOverseas()){
      const c=String(activeCat||'');
      const grp=(typeof catGroupOf==='function')?catGroupOf(cur,c):'';
      const overseasTab=(c==='hd'||c==='hga'||c==='hq'||c==='jg'||grp==='hd'||grp==='hga'||grp==='hq'||grp==='jg'||c.indexOf('hd:')===0||c.indexOf('hga:')===0||c.indexOf('hq:')===0||c.indexOf('jg:')===0);
      if(overseasTab){
        // 非海外时整站将隐藏，此处仅作兜底切走
        activeCat=(typeof resolveCat==='function')?resolveCat(cur,'jg'):'jg:heat';
        catSwitched=true;
      }
    }
  }catch(e){}
  try{ if(typeof renderTabs==='function') renderTabs(); }catch(e){}
  if(switched||catSwitched){
    try{
      _catActive=true; page=1;
      try{ if(typeof ensureActiveCatLocked==='function') ensureActiveCatLocked(SITES.find(x=>x.id===activeSite)); }catch(eL){}
      if(typeof renderChips==='function') renderChips();
      else if(typeof renderChipsSkeleton==='function') renderChipsSkeleton();
      if(typeof loadCategory==='function') loadCategory();
    }catch(e){}
  }else{
    // 探测结果变化时刷新短剧一级 tab（黄豆等显隐）
    try{
      const cur=SITES.find(x=>x.id===activeSite);
      if(cur&&(cur.id==='duanju'||cur.type==='duanju')&&typeof renderChips==='function') renderChips();
    }catch(e){}
  }
  return switched||catSwitched;
}

async function _netFetchJson(url, timeoutMs){
  timeoutMs=timeoutMs||4000;
  try{
    let fm=null;
    try{
      fm=window.fm||(typeof fmReady==='function'?await Promise.race([fmReady(),new Promise(r=>setTimeout(()=>r(null),600))]):null);
    }catch(e0){ fm=window.fm||null; }
    if(fm&&fm.req){
      const r=await Promise.race([
        fm.req(url,{method:'GET',responseType:'json',timeout:Math.ceil(timeoutMs/1000)}),
        new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),timeoutMs))
      ]);
      if(r&&r.ok){
        const b=r.body;
        return typeof b==='string'?JSON.parse(b):b;
      }
    }
  }catch(e){}
  try{
    const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
    const t=setTimeout(()=>{try{ctrl&&ctrl.abort()}catch(e){}}, timeoutMs);
    const resp=await fetch(url,{signal:ctrl?ctrl.signal:undefined,cache:'no-store'});
    clearTimeout(t);
    if(!resp.ok) throw new Error('HTTP '+resp.status);
    return await resp.json();
  }catch(e){ return null; }
}

/* 综合判定：非 CN → 显示；proxy/hosting/vpn → 显示；大陆直连 → 隐藏 */
async function detectOverseasAccess(){
  const result={show:false, reason:'大陆网络', country:'', vpn:false, ip:''};
  const probes=[
    {url:'https://ipapi.co/json/', pick:d=>{
      if(!d)return null;
      const cc=String(d.country_code||d.country||'').toUpperCase();
      if(!cc||cc.length>3) return null;
      const vpn=!!(d.org&&/vpn|proxy|hosting|cloud|datacenter/i.test(d.org));
      return {cc, vpn, ip:d.ip||'', org:d.org||''};
    }},
    {url:'http://ip-api.com/json/?fields=status,country,countryCode,proxy,hosting,query,org,as', pick:d=>{
      if(!d||d.status==='fail')return null;
      const cc=String(d.countryCode||'').toUpperCase();
      if(!cc) return null;
      const vpn=!!(d.proxy||d.hosting||(d.org&&/vpn|proxy|hosting|cloud|datacenter/i.test(d.org)));
      return {cc, vpn, ip:d.query||'', org:d.org||d.as||''};
    }},
    {url:'https://ipwho.is/', pick:d=>{
      if(!d||d.success===false)return null;
      const cc=String(d.country_code||'').toUpperCase();
      if(!cc) return null;
      const sec=d.security||{};
      const vpn=!!(sec.vpn||sec.proxy||sec.tor||sec.hosting);
      return {cc, vpn, ip:d.ip||'', org:(d.connection&&d.connection.org)||''};
    }},
    {url:'https://api.ip.sb/geoip', pick:d=>{
      if(!d)return null;
      const cc=String(d.country_code||d.country||'').toUpperCase();
      if(!cc||cc.length>3) return null;
      return {cc, vpn:false, ip:d.ip||'', org:d.organization||d.isp||''};
    }},
    {url:'https://ip.sb/geoip', pick:d=>{
      if(!d)return null;
      const cc=String(d.country_code||d.country||'').toUpperCase();
      if(!cc||cc.length>3) return null;
      return {cc, vpn:false, ip:d.ip||'', org:d.organization||d.isp||''};
    }}
  ];
  // 并行探测，取第一个有效结果（实时、更快）
  let hit=null;
  try{
    hit=await new Promise(resolve=>{
      let settled=false;
      const fail=()=>{};
      const timer=setTimeout(()=>{ if(!settled){ settled=true; resolve(null); } }, 4500);
      probes.forEach(p=>{
        _netFetchJson(p.url, 4000).then(data=>{
          if(settled) return;
          try{
            const parsed=p.pick(data);
            if(parsed&&parsed.cc){
              settled=true;
              clearTimeout(timer);
              resolve(parsed);
            }
          }catch(e){ fail(); }
        }).catch(fail);
      });
    });
  }catch(e){ hit=null; }

  if(hit){
    result.country=hit.cc;
    result.ip=hit.ip||'';
    result.vpn=!!hit.vpn;
    if(hit.cc!=='CN' && hit.cc!=='CHN'){
      result.show=true;
      result.reason='非大陆 IP ('+hit.cc+')';
    }else if(hit.vpn){
      result.show=true;
      result.reason='检测到代理/VPN';
    }else{
      result.show=false;
      result.reason='大陆 IP';
    }
  }else{
    result.show=false;
    result.reason='网络探测失败，默认隐藏';
  }
  // 时区辅助：系统时区非中国但 IP 报 CN → 更像出口在境外的代理
  try{
    const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';
    if(!result.show && result.country==='CN' && tz && !/Shanghai|Chongqing|Urumqi|Hong_Kong|Taipei|Macau/i.test(tz)){
      result.show=true;
      result.vpn=true;
      result.reason='时区与大陆不符（疑似代理）';
    }
  }catch(e){}
  return result;
}

async function refreshNetAccessSites(force){
  // 已有进行中的探测且非强制：复用同一 Promise
  if(!force && _netDetecting) return _netDetecting;
  const run=(async()=>{
    try{
      const r=await detectOverseasAccess();
      _netAccessShow=!!r.show;
      _netAccessReason=r.reason||'';
      _netAccessReady=true;
      _netAccessInfo={country:r.country||'', ip:r.ip||'', vpn:!!r.vpn};
    }catch(e){
      _netAccessShow=false;
      _netAccessReason='探测异常';
      _netAccessReady=true;
      _netAccessInfo={country:'', ip:'', vpn:false};
    }
    applySiteEnables();
    _switchAwayIfHiddenSite();
    try{ _paintOverseasNetStatus(); }catch(e){}
    return {show:_netAccessShow, reason:_netAccessReason, country:_netAccessInfo.country, ip:_netAccessInfo.ip, vpn:_netAccessInfo.vpn};
  })();
  _netDetecting=run;
  try{ return await run; }
  finally{ if(_netDetecting===run) _netDetecting=null; }
}

// 兼容旧设置开关调用（已改为网络自动控制）
const SITE_ENABLE_KEY='wo_site_enable';
const SITE_ENABLE=(()=>{try{return JSON.parse(localStorage.getItem(SITE_ENABLE_KEY)||'{}')}catch(e){return {}}})();
function setSiteEnabled(id, on){
  applySiteEnables();
  _switchAwayIfHiddenSite();
}

// 启动：默认隐藏瓜子/麻豆，主页加载后立刻实时检测（无本地缓存）
applySiteEnables();
try{ refreshNetAccessSites(true); }catch(e){}

function _applySiteDomainOverrides(){
  SITES.forEach(s=>{
    const ov=SITE_DOMAIN_OVERRIDES[s.id];
    if(Array.isArray(ov)&&ov.length){
      s.domains=ov.map(d=>String(d||'').trim().replace(/\/+$/,'')).filter(Boolean);
    }else{
      s.domains=(SITE_DOMAINS_DEFAULT[s.id]||[]).slice();
    }
  });
}
_applySiteDomainOverrides();

/* ===== 站点URL状态监控：自动同步最新可用域名 =====
   主数据源（无需 VPN）：https://site.920410.xyz/assets/data/monitor_data.json
   备用：vercel 同构镜像（国内可能需代理）
   - 按站名（玩偶/木偶/…）匹配本页 SITES
   - 用户手动改过的域名（wo_site_domains）不覆盖
   - best_url 优先，其余可用镜像作备用；失败站保留原默认
   - 结果缓存 1 小时，离线回退上次快照
*/
const MONITOR_ENDPOINTS=[
  'https://site.920410.xyz/assets/data/monitor_data.json',
  'https://site.920410.xyz/api/data',
  'https://pan-site-monitor.vercel.app/assets/data/monitor_data.json'
];
const MONITOR_CACHE_KEY='wo_monitor_snapshot';
const MONITOR_TTL_MS=60*60*1000;
function _normDomain(u){
  u=String(u||'').trim();
  if(!u)return '';
  if(!/^https?:\/\//i.test(u)) u='https://'+u.replace(/^\/+/,'');
  return u.replace(/\/+$/,'');
}
function _mergeMonitorDomains(best, urls, fallback){
  const seen=new Set(), out=[];
  function add(u){
    u=_normDomain(u);
    if(!u||seen.has(u))return;
    seen.add(u); out.push(u);
  }
  add(best);
  (urls||[]).forEach(x=>{
    if(!x)return;
    // 只收测通且带关键词的；无字段时也收（兼容旧结构）
    if(x.has_keyword===false)return;
    add(x.url||x);
  });
  (fallback||[]).forEach(add);
  return out;
}
async function fetchMonitorData(){
  try{
    const raw=localStorage.getItem(MONITOR_CACHE_KEY);
    if(raw){
      const o=JSON.parse(raw);
      if(o&&o.ts&&(Date.now()-o.ts)<MONITOR_TTL_MS&&o.data&&o.data.sites) return o.data;
    }
  }catch(e){}
  let lastErr=null;
  for(const url of MONITOR_ENDPOINTS){
    try{
      let data=null;
      const fm=await fmReady();
      if(fm&&fm.req){
        const r=await fm.req(url,{method:'GET',headers:{},responseType:'text',timeout:12});
        if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r?r.status:'?')));
        data=typeof r.body==='string'?JSON.parse(r.body):r.body;
      }else{
        const ac=new AbortController();
        const t=setTimeout(()=>ac.abort(),12000);
        try{
          const resp=await fetch(url,{signal:ac.signal,cache:'no-store'});
          if(!resp.ok) throw new Error('HTTP '+resp.status);
          data=await resp.json();
        }finally{ clearTimeout(t); }
      }
      if(data&&data.sites){
        try{ localStorage.setItem(MONITOR_CACHE_KEY, JSON.stringify({ts:Date.now(), data})); }catch(e){}
        return data;
      }
    }catch(e){ lastErr=e; }
  }
  // 过期缓存兜底
  try{
    const raw=localStorage.getItem(MONITOR_CACHE_KEY);
    if(raw){ const o=JSON.parse(raw); if(o&&o.data&&o.data.sites) return o.data; }
  }catch(e){}
  throw lastErr||new Error('monitor unavailable');
}
async function syncDomainsFromMonitor(){
  const data=await fetchMonitorData();
  const map=data.sites||{};
  let changed=0;
  SITES.forEach(s=>{
    const info=map[s.name];
    // 监控明确失败且无可用域名：标记离线，聚合搜索直接跳过（避免空等超时）
    if(info && info.status==='failed' && !info.best_url){
      s._monitorOffline=true;
      return;
    }
    if(info) s._monitorOffline=false;
    // 用户手动覆盖：不自动改域名列表
    if(SITE_DOMAIN_OVERRIDES[s.id] && SITE_DOMAIN_OVERRIDES[s.id].length) return;
    if(!info) return;
    const merged=_mergeMonitorDomains(info.best_url, info.urls, SITE_DOMAINS_DEFAULT[s.id]);
    if(!merged.length) return;
    const prev=(s.domains||[]).join('\n');
    const next=merged.join('\n');
    if(prev!==next){
      s.domains=merged.slice();
      // 同步“默认列表”，使“恢复默认”也能回到最近一次监控结果
      SITE_DOMAINS_DEFAULT[s.id]=merged.slice();
      changed++;
    }
    if(info.best_url){
      const b=_normDomain(info.best_url);
      if(b){
        try{
          if(typeof DOMAIN_CACHE!=='undefined'){
            if(DOMAIN_CACHE[s.id]!==b){ DOMAIN_CACHE[s.id]=b; _saveDomainCache(); }
          }
        }catch(e){}
      }
    }
  });
  return {changed, timestamp:data.timestamp||'', summary:data.summary||null};
}

function saveSiteDomains(siteId, domains){
  const list=(domains||[]).map(d=>String(d||'').trim().replace(/\/+$/,'')).filter(Boolean);
  if(!list.length){
    delete SITE_DOMAIN_OVERRIDES[siteId];
  }else{
    SITE_DOMAIN_OVERRIDES[siteId]=list;
  }
  try{ localStorage.setItem('wo_site_domains', JSON.stringify(SITE_DOMAIN_OVERRIDES)); }catch(e){}
  const s=SITES.find(x=>x.id===siteId);
  if(s){
    s.domains=list.length ? list.slice() : (SITE_DOMAINS_DEFAULT[siteId]||[]).slice();
  }
  try{ delete DOMAIN_CACHE[siteId]; _saveDomainCache(); }catch(e){}
  try{ delete CATS_CACHE[siteId]; }catch(e){}
  try{ delete SEARCH_URL_CACHE[siteId]; _saveSearchUrlCache(); }catch(e){}
}
/* 输入法弹起时：用 visualViewport 锁住遮罩在可见区域居中，避免整页被顶高 */
(function(){
  var root=document.documentElement;
  function syncVV(){
    try{
      var vv=window.visualViewport;
      if(!vv){
        root.style.setProperty('--vv-top','0px');
        root.style.setProperty('--vv-left','0px');
        root.style.setProperty('--vv-width','100%');
        root.style.setProperty('--vv-height','100%');
        return;
      }
      root.style.setProperty('--vv-top', (vv.offsetTop||0)+'px');
      root.style.setProperty('--vv-left', (vv.offsetLeft||0)+'px');
      root.style.setProperty('--vv-width', (vv.width||window.innerWidth)+'px');
      root.style.setProperty('--vv-height', (vv.height||window.innerHeight)+'px');
    }catch(e){}
  }
  syncVV();
  window.__woSyncVV=syncVV;
  if(window.visualViewport){
    visualViewport.addEventListener('resize',syncVV,{passive:true});
    visualViewport.addEventListener('scroll',syncVV,{passive:true});
  }
  window.addEventListener('resize',syncVV,{passive:true});
  window.addEventListener('orientationchange',function(){ setTimeout(syncVV,120); },{passive:true});
  document.addEventListener('focusin', function(e){
    var t=e.target;
    if(!t||!t.closest) return;
    if(t.closest('.custom-modal-mask.show')){
      syncVV();
      setTimeout(syncVV, 50);
      setTimeout(syncVV, 300);
    }
  }, true);
  document.addEventListener('focusout', function(e){
    setTimeout(syncVV, 50);
    setTimeout(syncVV, 300);
  }, true);
})();
function _paintOverseasNetStatus(){
  const el=document.getElementById('overseasNetStatus');
  if(!el)return;
  const show=_netShouldShowOverseas();
  const reason=_netAccessReason||'';
  const cc=(_netAccessInfo&&_netAccessInfo.country)||'';
  const ip=(_netAccessInfo&&_netAccessInfo.ip)||'';
  if(!_netAccessReady){
    el.textContent='实时检测中…';
    el.style.color='rgba(255,255,255,.55)';
    return;
  }
  if(show){
    el.textContent='已显示 · '+(reason||'海外/代理网络')+(cc?(' · '+cc):'')+(ip?(' · '+ip):'');
    el.style.color='rgba(48,209,88,.95)';
  }else{
    el.textContent='已隐藏 · '+(reason||'大陆网络')+(cc?(' · '+cc):'')+(ip?(' · '+ip):'');
    el.style.color='rgba(255,255,255,.55)';
  }
}
function _paintMadouSwitch(){ _paintOverseasNetStatus(); }

function openSiteDomainConfig(){
  return new Promise(resolve=>{
    const mask=document.getElementById('siteDomainMask');
    const input=document.getElementById('siteDomainInput');
    const titleEl=document.getElementById('siteDomainTitle');
    const okBtn=document.getElementById('siteDomainOk');
    const cancelBtn=document.getElementById('siteDomainCancel');
    const resetBtn=document.getElementById('siteDomainReset');
    const syncBtn=document.getElementById('siteDomainSync');
    const netRefreshBtn=document.getElementById('overseasNetRefresh');
    const proxyInput=document.getElementById('cfProxyInput');
    if(!mask||!input){resolve(false);return}
    if(proxyInput){
      try{
        var _pv=localStorage.getItem('wo_cf_proxy');
        proxyInput.value=(_pv!==null)?_pv:DEFAULT_CF_PROXY;
      }catch(e){}
    }
    const s=site();
    if(titleEl) titleEl.textContent='设置';
    // 黄豆域名内置隐藏，不在设置中展示/修改
    const domainLocked = !!(s && (s.id==='huangdou' || s.hideDomain));
    const domainHint = document.querySelector('#siteDomainMask [data-page-node-id="FaIjtHmIDnALv1YxzTTEAX"]') || input.previousElementSibling;
    if(domainLocked){
      input.value = '';
      input.placeholder = '该站源域名已内置，无需配置';
      input.disabled = true;
      input.style.display = 'none';
      if(domainHint) domainHint.style.display = 'none';
      if(resetBtn) resetBtn.style.display = 'none';
      if(syncBtn) syncBtn.style.display = 'none';
    }else{
      input.disabled = false;
      input.style.display = '';
      input.placeholder = 'https://example.com\nhttps://backup.example.com';
      if(domainHint) domainHint.style.display = '';
      if(resetBtn) resetBtn.style.display = '';
      if(syncBtn) syncBtn.style.display = '';
      input.value=(s.domains||[]).join('\n');
    }
    _paintOverseasNetStatus();
    try{ bindRenrenLoginUI(); }catch(e){}
    try{ if(window.__woSyncVV) window.__woSyncVV(); }catch(e){}
    mask.classList.add('show');
    /* 不自动 focus：避免输入法立刻把弹窗顶高；用户点输入框再弹出键盘 */
    if(netRefreshBtn){
      netRefreshBtn.onclick=async(e)=>{
        e.stopPropagation();
        const st=document.getElementById('overseasNetStatus');
        if(st){ st.textContent='重新检测中…'; st.style.color='rgba(255,255,255,.55)'; }
        netRefreshBtn.disabled=true;
        try{
          await refreshNetAccessSites(true);
          _paintOverseasNetStatus();
          try{
            if(window._toast) window._toast(_netShouldShowOverseas()?'已显示瓜子/麻豆/短剧':'已隐藏瓜子/麻豆/短剧');
          }catch(err){}
        }finally{
          netRefreshBtn.disabled=false;
        }
      };
    }
    let done=false;
    const finish=(ok, reset)=>{
      if(done)return; done=true;
      mask.classList.remove('show');
      okBtn.onclick=null; cancelBtn.onclick=null; mask.onclick=null; resetBtn.onclick=null;
      if(syncBtn) syncBtn.onclick=null;
      if(netRefreshBtn) netRefreshBtn.onclick=null;
      input.onkeydown=null;
      if(ok){
        // 黄豆域名不写入覆盖
        if(s&&s.id==='huangdou'){ resolve(true); return; }
        let list;
        if(reset){
          list=(SITE_DOMAINS_DEFAULT[s.id]||[]).slice();
          saveSiteDomains(s.id, []); // 清掉覆盖，走默认
          s.domains=list.slice();
        }else{
          list=input.value.split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean);
          // 自动补协议
          list=list.map(u=>{
            if(!/^https?:\/\//i.test(u)) u='https://'+u.replace(/^\/+/, '');
            return u.replace(/\/+$/,'');
          });
          if(!list.length){
            if(window._toast) window._toast('请至少填写一个域名');
            else alert('请至少填写一个域名');
            resolve(false); return;
          }
          saveSiteDomains(s.id, list);
        }
        if(proxyInput){
          try{
            var _pv=(proxyInput.value||'').trim();
            // 始终落库（含空串）：空串 = 用户显式停用代理，避免回退到内置默认值
            localStorage.setItem('wo_cf_proxy',_pv);
            CF_PROXY=_pv;
          }catch(e){}
        }
        resolve(true);
      }else resolve(false);
    };
    okBtn.onclick=()=>finish(true,false);
    cancelBtn.onclick=()=>finish(false);
    resetBtn.onclick=()=>{
      input.value=(SITE_DOMAINS_DEFAULT[s.id]||[]).join('\n');
      finish(true, true);
    };
    if(syncBtn){
      syncBtn.onclick=async()=>{
        const prev=syncBtn.textContent;
        syncBtn.disabled=true; syncBtn.textContent='同步中…';
        try{
          // 强制跳过 1h 缓存，拉最新
          try{ localStorage.removeItem(MONITOR_CACHE_KEY); }catch(e){}
          const r=await syncDomainsFromMonitor();
          // 当前站：若监控有数据，填入输入框（不直接保存，让用户确认）
          const map=(await fetchMonitorData()).sites||{};
          const info=map[s.name];
          if(info&&(info.best_url||(info.urls&&info.urls.length))){
            const list=_mergeMonitorDomains(info.best_url, info.urls, SITE_DOMAINS_DEFAULT[s.id]);
            if(list.length) input.value=list.join('\n');
          }
          if(window._toast) window._toast(r&&r.changed?('已同步，'+r.changed+' 站有更新'):'已同步最新监控数据');
        }catch(e){
          if(window._toast) window._toast('监控同步失败');
          else alert('监控同步失败：'+(e&&e.message||e));
        }finally{
          syncBtn.disabled=false; syncBtn.textContent=prev||'监控同步';
        }
      };
    }
    mask.onclick=(e)=>{ if(e.target===mask) finish(false); };
    input.onkeydown=(e)=>{
      if(e.key==='Escape'){ e.preventDefault(); finish(false); }
    };
  });
}
let activeSite='nostr',activeCat='',page=1,last=[];
let _siteSwitchGen=0;  // 切站源代际：防止 ensureCats 慢返回覆盖新站
/* 搜索默认聚合；用户手动切换后写入 localStorage，未设置时一律聚合 */
let aggregate=(function(){
  try{
    var v=localStorage.getItem('wo_aggregate');
    if(v===null||v===undefined||v==='') return true;
    return v==='1'||v==='true';
  }catch(e){ return true; }
})();
// 是否处于“分类浏览”态，专门给左右滑动手势用。
// 之前滑动判定依赖 content.dataset.mode==='category'，但这个值要等一次分类请求真正渲染完成才会被设置，
// 导致“滑到下一类、还在加载”的这段时间里 dataset.mode 可能还是上一次的值（甚至是 search），滑动手势被锁住、必须等加载完。
// 改成这个显式标志：一旦“决定要看分类”（滑动/点击分类、切站源、从搜索返回分类）就立刻置 true，不等网络请求结果，做到跟手；
// 只有真正离开分类浏览（进入搜索）才置 false。
let _catActive=true;
const CATS_CACHE={};   // 各站自动抓取到的真实分类缓存（按 siteId）

/* ===== 导航模式：dock 底坞 / top 顶栏（wogg 交互） ===== */
const NAV_MODE_KEY='wo_nav_mode';
function getNavMode(){
  try{ const m=localStorage.getItem(NAV_MODE_KEY); if(m==='top'||m==='dock') return m; }catch(e){}
  return 'dock';
}
function setNavMode(mode){
  if(mode!=='top'&&mode!=='dock') mode='dock';
  try{ localStorage.setItem(NAV_MODE_KEY, mode); }catch(e){}
  applyNavMode(mode);
}
function applyNavMode(mode){
  mode = mode || getNavMode();
  const root=document.documentElement;
  root.classList.toggle('nav-mode-top', mode==='top');
  root.classList.toggle('nav-mode-dock', mode!=='top');
  const nav=document.getElementById('navMain');
  if(nav) nav.classList.remove('nav-src-open','nav-search-open');
  // 底坞展开态复位
  const dock=document.getElementById('bottomDock');
  const row=document.getElementById('srcRow');
  if(dock) dock.classList.remove('expanded');
  if(row) row.classList.remove('expanded');
  syncSrcToggleLabel();
  // 刷新 switch UI
  const sw=document.getElementById('navModeSwitch');
  if(sw){
    sw.querySelectorAll('button').forEach(b=>{
      b.classList.toggle('on', b.dataset.mode===mode);
    });
  }
  // 模式切换后：重新按模式处理「最近」分类，并刷新 chips
  try{
    if(typeof renderChips==='function' && typeof site==='function'){
      const s=site();
      const cats=typeof effCats==='function'?effCats(s):(s.cats||[]);
      if(mode==='dock'){
        // 底坞去掉各站最近；若当前在 history，切到 history_all 或第一个真实分类
        if(activeCat==='history') activeCat='history_all';
        else if(activeCat==='history_all'){ /* keep */ }
        else if(!cats.some(c=>c[0]===activeCat)){
          activeCat=typeof resolveCat==='function'?resolveCat(s,firstRealCat(cats)):firstRealCat(cats);
        }
      }else{
        // 顶栏：若在 history_all，改为当前站 history
        if(activeCat==='history_all') activeCat='history';
        else if(!cats.some(c=>c[0]===activeCat) && activeCat!=='history'){
          activeCat=typeof resolveCat==='function'?resolveCat(s,firstRealCat(cats)):firstRealCat(cats);
        }
      }
      renderChips();
      if(activeCat==='history'||activeCat==='history_all'){
        if(typeof activateCategory==='function') activateCategory(activeCat);
      }
    }
    if(typeof syncHistoryPill==='function') syncHistoryPill();
  }catch(e){}
}
function syncSrcToggleLabel(){ /* 顶栏用 wogg 纯图标，无需文字 */ }
function closeNavPanels(){
  const nav=document.getElementById('navMain');
  if(!nav)return;
  nav.classList.remove('nav-src-open','nav-search-open');
  // 还原顶栏控件（清掉展开时的强制隐藏）
  const filter=document.getElementById('navFilter');
  const searchBtn=document.getElementById('searchToggle');
  const rowTop=document.getElementById('srcRowTop');
  if(filter){ filter.style.cssText=''; }
  if(searchBtn){ searchBtn.style.cssText=''; }
  if(rowTop){ rowTop.style.cssText=''; }
  // 保险：顶栏模式下强制让一级分类可见（横屏/搜索返回时偶发不刷新）
  try{
    if(document.documentElement.classList.contains('nav-mode-top') && filter){
      filter.style.display='';
      filter.style.visibility='';
      filter.style.opacity='';
      filter.style.pointerEvents='';
      filter.style.position='';
      filter.style.width='';
      filter.style.height='';
      filter.style.left='';
      filter.style.overflow='';
    }
    if(document.documentElement.classList.contains('nav-mode-top') && searchBtn){
      searchBtn.style.display='';
      searchBtn.style.visibility='';
      searchBtn.style.opacity='';
      searchBtn.style.pointerEvents='';
      searchBtn.style.position='';
      searchBtn.style.width='';
      searchBtn.style.height='';
      searchBtn.style.left='';
    }
  }catch(e){}
}
function openSrcPanelTop(){
  const nav=document.getElementById('navMain');
  if(!nav)return;
  if(nav.classList.contains('nav-search-open')){
    try{ hideSugg(); }catch(e){}
    if(typeof kw!=='undefined'&&kw) try{kw.blur()}catch(e){}
    document.documentElement.classList.remove('search-focused');
  }
  nav.classList.remove('nav-search-open');
  // 强制隐藏站源按钮/分类/搜索，只留站源横排（CSS + 内联双保险，杜绝按钮污染）
  const filter=document.getElementById('navFilter');
  const searchBtn=document.getElementById('searchToggle');
  const row=document.getElementById('srcRowTop');
  if(filter){
    filter.style.cssText='display:none!important;visibility:hidden!important;pointer-events:none!important;position:absolute!important;left:-9999px!important;width:0!important;height:0!important;opacity:0!important;overflow:hidden!important;';
  }
  if(searchBtn){
    searchBtn.style.cssText='display:none!important;visibility:hidden!important;pointer-events:none!important;position:absolute!important;left:-9999px!important;width:0!important;height:0!important;opacity:0!important;';
  }
  // 重启动画
  nav.classList.remove('nav-src-open');
  if(row){
    row.style.cssText='';
    try{ void row.offsetWidth; }catch(e){}
  }
  try{ void nav.offsetWidth; }catch(e){}
  nav.classList.add('nav-src-open');
  if(row){
    row.style.display='flex';
    row.style.flex='1 1 auto';
    row.style.width='100%';
    row.style.minWidth='0';
    row.style.opacity='1';
    row.style.pointerEvents='auto';
  }
  requestAnimationFrame(function(){
    const on=row&&row.querySelector('.src-tab-top.on');
    if(!on||!row)return;
    try{
      const left=on.offsetLeft-(row.clientWidth-on.offsetWidth)/2;
      row.scrollLeft=Math.max(0,left);
    }catch(e){
      try{on.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'})}catch(_){}
    }
  });
}
function openSearchPanelTop(){
  const nav=document.getElementById('navMain');
  // 先清掉站源展开留下的内联隐藏，避免关搜索后 tab 仍不显示
  const filter=document.getElementById('navFilter');
  const searchBtn=document.getElementById('searchToggle');
  const rowTop=document.getElementById('srcRowTop');
  if(filter){ filter.style.cssText=''; }
  if(searchBtn){ searchBtn.style.cssText=''; }
  if(rowTop){ rowTop.style.cssText=''; }
  if(nav){ nav.classList.remove('nav-src-open'); nav.classList.add('nav-search-open'); }
  document.documentElement.classList.add('search-focused');
  requestAnimationFrame(()=>{
    if(typeof kw!=='undefined'&&kw){ try{ kw.focus(); if(window._searchHistUpdate)_searchHistUpdate(); }catch(e){} }
  });
}

// 顶栏按钮绑定（对齐 wogg-1：click 展开/收起，长按打开设置）
(function bindTopNav(){
  const srcBtn=document.getElementById('srcToggle');
  const searchBtn=document.getElementById('searchToggle');
  const nav=document.getElementById('navMain');
  if(srcBtn){
    // 长按打开设置（与 wogg-1 一致）
    (function(){
      var LP=560, MOVE=12;
      var timer=null, sx=0, sy=0, fired=false;
      function clearT(){ if(timer){ clearTimeout(timer); timer=null; } }
      function start(x,y){
        if(getNavMode()!=='top') return;
        fired=false; sx=x; sy=y; clearT();
        timer=setTimeout(function(){
          timer=null; fired=true; srcBtn._lpFired=true;
          if(navigator.vibrate){ try{ navigator.vibrate(12); }catch(_){} }
          try{ closeNavPanels(); }catch(e){}
          try{
            var sb=document.getElementById('srcSettingsBtn');
            if(sb) sb.click();
          }catch(err){}
        }, LP);
      }
      function move(x,y){
        if(!timer) return;
        if(Math.abs(x-sx)>MOVE||Math.abs(y-sy)>MOVE) clearT();
      }
      function end(e){
        clearT();
        if(fired){ try{ e.preventDefault(); e.stopPropagation(); }catch(_){} }
      }
      srcBtn.addEventListener('touchstart',function(e){ var t=e.touches[0]; start(t.clientX,t.clientY); },{passive:true});
      srcBtn.addEventListener('touchmove',function(e){ var t=e.touches[0]; move(t.clientX,t.clientY); },{passive:true});
      srcBtn.addEventListener('touchend',end,{passive:false});
      srcBtn.addEventListener('touchcancel',clearT,{passive:true});
      srcBtn.addEventListener('mousedown',function(e){ if(e.button===0) start(e.clientX,e.clientY); });
      srcBtn.addEventListener('mousemove',function(e){ move(e.clientX,e.clientY); });
      srcBtn.addEventListener('mouseup',end);
      srcBtn.addEventListener('mouseleave',clearT);
    })();
    // 点击：展开/收起站源（对齐 wogg-1）
    srcBtn.addEventListener('click', function(e){
      e.stopPropagation();
      if(getNavMode()!=='top') return;
      if(srcBtn._lpFired){ srcBtn._lpFired=false; return; }
      if(nav && nav.classList.contains('nav-src-open')) closeNavPanels();
      else openSrcPanelTop();
    });
  }
  if(searchBtn){
    searchBtn.addEventListener('click', function(e){
      e.stopPropagation();
      if(getNavMode()!=='top') return;
      openSearchPanelTop();
    });
  }
  // 设置弹窗内切换导航模式
  const sw=document.getElementById('navModeSwitch');
  if(sw){
    sw.addEventListener('click', function(e){
      const b=e.target.closest('button[data-mode]');
      if(!b)return;
      setNavMode(b.dataset.mode);
    });
  }
  // 顶栏展开站源时，点外部收起
  document.addEventListener('pointerdown', function(e){
    if(getNavMode()!=='top') return;
    if(!nav||!nav.classList.contains('nav-src-open')) return;
    if(nav.contains(e.target)) return;
    closeNavPanels();
  }, true);
  // init
  applyNavMode(getNavMode());
})();

/* ===== 左侧站点面板：只放站点（两列大卡片，常用置顶） ===== */
/* 分类不在侧栏里，入口保留在顶部 chips / 二级 subchips 横滑行，
   不再因分类多而隐藏顶部分类。左缘浮动按钮常驻，点站点切换并自动收起。 */
function applyCatPanelMode(){
  try{
    document.documentElement.classList.remove('cat-panel-on');
    const btn=document.getElementById('catPanelBtn');
    if(btn) btn.hidden=false;
    renderCatPanel();
  }catch(e){}
}
const CP_SITE_USAGE_KEY='wo_cp_site_usage';
function _cpSiteUsage(){
  try{
    const v=JSON.parse(localStorage.getItem(CP_SITE_USAGE_KEY)||'{}');
    return (v&&typeof v==='object'&&!Array.isArray(v))?v:{};
  }catch(e){ return {}; }
}
function _cpRecordSiteUse(id){
  if(!id) return;
  try{
    const usage=_cpSiteUsage();
    const cur=(usage[id]&&typeof usage[id]==='object')?usage[id]:{};
    usage[id]={n:(Number(cur.n)||0)+1,last:Date.now()};
    // 只保留最近 60 个站点记录，避免长期膨胀
    const ids=Object.keys(usage).sort((a,b)=>(Number(usage[b]&&usage[b].last)||0)-(Number(usage[a]&&usage[a].last)||0));
    ids.slice(60).forEach(k=>delete usage[k]);
    localStorage.setItem(CP_SITE_USAGE_KEY,JSON.stringify(usage));
  }catch(e){}
}
function _panelVisSites(){
  const _PAN_SITE_IDS=['wanou','muou','shandian','duoduo','zhainan','huajuan','dyyjv','xb6v','ouge','fangkong'];
  const usage=_cpSiteUsage();
  return SITES.filter(s=>!s.hidden).map((s,i)=>({s,i})).sort((a,b)=>{
    const ua=usage[a.s.id]||{}, ub=usage[b.s.id]||{};
    const na=Number(ua.n)||0, nb=Number(ub.n)||0;
    if(na!==nb) return nb-na; // 常用站置顶：点击次数优先
    const la=Number(ua.last)||0, lb=Number(ub.last)||0;
    if(la!==lb) return lb-la; // 同次数最近用过的在前
    const ga=a.s.id==='nostr'?-1:(a.s.type==='maccms'?0:(_PAN_SITE_IDS.indexOf(a.s.id)>=0?1:2));
    const gb=b.s.id==='nostr'?-1:(b.s.type==='maccms'?0:(_PAN_SITE_IDS.indexOf(b.s.id)>=0?1:2));
    return (ga-gb)||(a.i-b.i);
  }).map(x=>x.s);
}
async function switchSiteFromPanel(targetId){
  // 点选站点后整个左侧导航立即缩回去，回到内容区（同站也收起）
  _cpRecordSiteUse(targetId);
  closeCatPanel();
  if(!targetId||targetId===activeSite){ renderCatPanel(); return; }
  _catActive=true;
  const switchGen=++_siteSwitchGen;
  _reqGen++;
  activeSite=targetId;
  try{ _histMode=false; }catch(e){}
  try{ setMainScrollY(0); }catch(e){}
  renderTabs();
  try{ renderChipsSkeleton(); }catch(e){}
  try{ renderSkeleton(12); }catch(e){ try{ content.innerHTML=skeletonCards(12);}catch(_){} }
  const s=site();
  try{ await ensureCats(s); }catch(e){}
  if(activeSite!==targetId||switchGen!==_siteSwitchGen) return;
  page=1;
  try{ ensureActiveCatLocked(s); }catch(e){ activeCat=resolveCat(s,firstRealCat(effCats(s))); }
  renderChips();
  loadCategory();
  // 面板已在点选时收起；这里只刷新面板内容，下次打开即是新站分类
  renderCatPanel();
}
function renderCatPanel(){
  try{
    const s=site(); if(!s) return;
    const t=document.getElementById('catPanelTitle');
    if(t) t.textContent='站点';
    const list=document.getElementById('catPanelList');
    if(!list) return;
    const usage=_cpSiteUsage();
    const visSites=_panelVisSites();
    const sitesHtml=visSites.map(x=>{
      const used=Number(usage[x.id]&&usage[x.id].n)||0;
      return '<button type="button" class="cp-item cp-site'+(x.id===activeSite?' on':'')+(used?' used':'')+'" data-site="'+esc(x.id)+'" aria-pressed="'+(x.id===activeSite?'true':'false')+'"><span class="cp-site-name">'+esc(x.name||x.id)+'</span>'+(used?'<span class="cp-site-use" aria-label="常用">★</span>':'')+'</button>';
    }).join('');
    // 站点：两列大卡片网格，常用在前（分类在顶部 chips，不进侧栏）
    list.innerHTML='<div class="cp-sec">常用在前<span class="cp-sec-count">'+visSites.length+'</span></div>'
      +'<div class="cp-sites">'+(sitesHtml||'<div class="cp-empty">没有站点</div>')+'</div>';
    list.querySelectorAll('.cp-site').forEach(b=>{
      b.onclick=(e)=>{
        e.stopPropagation();
        switchSiteFromPanel(b.dataset.site);
      };
    });
  }catch(e){}
}
let _cpCloseTimer=null;
function openCatPanel(){
  try{
    if(_cpCloseTimer){ clearTimeout(_cpCloseTimer); _cpCloseTimer=null; }
    renderCatPanel();
    const p=document.getElementById('catPanel');
    const m=document.getElementById('catPanelMask');
    if(p){ p.hidden=false; requestAnimationFrame(()=>p.classList.add('open')); }
    if(m){ m.hidden=false; requestAnimationFrame(()=>m.classList.add('open')); }
  }catch(e){}
}
function closeCatPanel(){
  try{
    const p=document.getElementById('catPanel');
    const m=document.getElementById('catPanelMask');
    if(p) p.classList.remove('open');
    if(m) m.classList.remove('open');
    // 等 CSS 滑出动画（.26s）播完再 hidden，否则收起是瞬间消失、没有缩回去的效果；
    // 动画期间重新打开会被 openCatPanel 清掉这个定时器，不会误关
    if(_cpCloseTimer) clearTimeout(_cpCloseTimer);
    _cpCloseTimer=setTimeout(function(){
      _cpCloseTimer=null;
      if(p&&!p.classList.contains('open')) p.hidden=true;
      if(m&&!m.classList.contains('open')) m.hidden=true;
    },280);
  }catch(e){}
}
(function bindCatPanel(){
  const btn=document.getElementById('catPanelBtn');
  const mask=document.getElementById('catPanelMask');
  const close=document.getElementById('catPanelClose');
  if(btn) btn.addEventListener('click', function(e){
    e.stopPropagation();
    const p=document.getElementById('catPanel');
    if(p&&!p.hidden&&p.classList.contains('open')) closeCatPanel();
    else openCatPanel();
  });
  if(mask) mask.addEventListener('click', closeCatPanel);
  if(close) close.addEventListener('click', closeCatPanel);
  applyCatPanelMode(); // 浮动按钮常驻，不等首屏分类渲染
  // Esc 收起（桌面端）
  document.addEventListener('keydown', function(e){
    if(e&&e.key==='Escape') closeCatPanel();
  });
})();

// 搜索失焦时清掉顶栏 nav-search-open
(function(){
  document.addEventListener('click', function(e){
    if(getNavMode()!=='top') return;
    const nav=document.getElementById('navMain');
    if(!nav||!nav.classList.contains('nav-search-open')) return;
    if(e.target.closest('.search-wrap')||e.target.closest('#searchToggle')||e.target.closest('#searchFocusMask')) return;
    // 让原有逻辑处理；延迟同步 class
    setTimeout(function(){
      if(!document.documentElement.classList.contains('search-focused')){
        nav.classList.remove('nav-search-open');
      }
    }, 50);
  }, true);
})();



const $=s=>document.querySelector(s),chips=$('#chips'),content=$('#content'),status=$('#status');
/* 内容区滚动（顶栏固定后，滚动容器是 #content 而不是 window） */
function getMainScrollY(){ return content ? (content.scrollTop||0) : (window.scrollY||0); }
function setMainScrollY(y,smooth){
  if(content){
    if(smooth) try{ content.scrollTo({top:y||0,behavior:'smooth'}); return; }catch(e){}
    content.scrollTop=y||0;
  }else{
    try{ window.scrollTo(0,y||0); }catch(e){}
  }
}
function mainScrollEl(){ return content || document.scrollingElement || document.documentElement; }


// ===== 自绘输入弹窗：替代原生 prompt()，避免浏览器自带的“网址为 xxx 的网页显示”样式 =====
function customPrompt(title,defaultValue){
  return new Promise(resolve=>{
    const mask=$('#panCfgMask'),input=$('#panCfgInput'),okBtn=$('#panCfgOk'),cancelBtn=$('#panCfgCancel'),titleEl=mask&&mask.querySelector('.custom-modal-title');
    if(!mask){resolve(null);return}
    const typeCfg=$('#panTypeCfg'); if(typeCfg) typeCfg.style.display='none';
    if(titleEl) titleEl.textContent=title||'';
    input.value=defaultValue||'';
    mask.classList.add('show');
    requestAnimationFrame(()=>{input.focus();input.select()});
    let done=false;
    const finish=(val)=>{
      if(done)return;done=true;
      mask.classList.remove('show');
      okBtn.onclick=null;cancelBtn.onclick=null;mask.onclick=null;input.onkeydown=null;
      resolve(val);
    };
    okBtn.onclick=()=>finish(input.value);
    cancelBtn.onclick=()=>finish(null);
    mask.onclick=(e)=>{ if(e.target===mask) finish(null); };
    input.onkeydown=(e)=>{
      if(e.key==='Enter'){e.preventDefault();finish(input.value)}
      else if(e.key==='Escape'){e.preventDefault();finish(null)}
    };
  });
}

// 常用 DOM 引用缓存，避免热路径里反复查询
const appEl=$('.app'),navrowEl=$('.navrow'),searchOverlayEl=$('#searchOverlay');
// 分类返回快照：进入搜索前记下分类列表/滚动位置/页码，返回时秒级还原（不再重新请求）
let _catSnapshot=null;
// 左右滑动切换分类的临时状态
let _pendingSlide=null,_swiped=false;
// 统一清理搜索态的视觉效果（去模糊、关遮罩、退出聚焦）
function _clearSearchUI(){
  if(navrowEl)navrowEl.classList.remove('blurred');
  content.classList.remove('searching');
  if(appEl)appEl.classList.remove('searching');
  if(searchOverlayEl)searchOverlayEl.classList.remove('show');
  document.documentElement.classList.remove('search-focused');
  // 顶栏模式：同步还原分类/搜索按钮，避免从搜索结果返回后 tab 消失
  try{ if(typeof closeNavPanels==='function') closeNavPanels(); }catch(e){}
}

// 本地存储工具函数
function saveFav(){localStorage.setItem(STORAGE_KEY_FAV,JSON.stringify(favList))}
function saveHistory(){localStorage.setItem(STORAGE_KEY_HIST,JSON.stringify(historyList))}
function saveSearchKwHistory(){try{localStorage.setItem(STORAGE_KEY_SEARCH_HIST,JSON.stringify(searchKwHistory))}catch(e){}}
function addSearchKwHistory(q){
  q=String(q||'').trim();
  if(!q)return;
  const idx=searchKwHistory.indexOf(q);
  if(idx>-1)searchKwHistory.splice(idx,1);
  searchKwHistory.unshift(q);
  if(searchKwHistory.length>8)searchKwHistory.length=8;
  saveSearchKwHistory();
}
function isFav(item){return favList.some(x=>x.href===item.href)}
// 轻提示
let _toastTimer=null;
function toast(msg){
  let el=document.getElementById('toast');
  if(!el){el=document.createElement('div');el.id='toast';document.body.appendChild(el)}
  el.textContent=msg;el.classList.add('show');
  clearTimeout(_toastTimer);_toastTimer=setTimeout(()=>el.classList.remove('show'),1500);
}
function toggleFav(item){
  const idx = favList.findIndex(x=>x.href===item.href);
  const willFav = idx<0;
  if(idx>-1) favList.splice(idx,1);
  else favList.unshift(item);
  saveFav();
  // 正在浏览“收藏”分类时，取消收藏需从列表移除并重渲染
  if(content.dataset.mode==='category' && activeCat==='fav'){
    // 延后一帧重建网格：避免在手指仍按住（长按触发）时同步拆除被触摸的卡片，
    // 否则会残留卡片的 :active 缩放态并导致后续点击无响应
    status.textContent='我的收藏 · '+favList.length+' 条';
    requestAnimationFrame(()=>{
      if(activeCat==='fav'){renderGrid(favList,false);content.dataset.mode='category'}
    });
  }else{
    // 其它情况仅就地切换对应卡片的描边态，避免整页重渲染
    [...content.querySelectorAll('.card')].forEach(c=>{
      if(c.dataset.href===item.href) c.classList.toggle('is-fav',willFav);
    });
  }
  toast(willFav?'已收藏':'已取消收藏');
  return willFav;
}
function addHistory(item){
  if(!item||!item.href) return;
  const idx = historyList.findIndex(x=>x.href===item.href && (!item.siteId||x.siteId===item.siteId));
  let prev=null;
  if(idx>-1){ prev=historyList[idx]; historyList.splice(idx,1); }
  // 合并：保留进度字段，避免仅点进详情就把集数冲掉
  const merged=Object.assign({}, prev||{}, item);
  if(prev){
    if(prev._lastEpName && !item._lastEpName) merged._lastEpName=prev._lastEpName;
    if(prev._lastEpIndex!=null && item._lastEpIndex==null) merged._lastEpIndex=prev._lastEpIndex;
    if(prev._lastEpUrl && !item._lastEpUrl) merged._lastEpUrl=prev._lastEpUrl;
    if(prev._lastWatchAt && !item._lastWatchAt) merged._lastWatchAt=prev._lastWatchAt;
  }
  historyList.unshift(merged);
  if(historyList.length>60) historyList.length=60;
  saveHistory();
  // 实时同步：正停留在「最近观看/浏览历史」页时立刻刷新，不退出 App 也能看到刚看的那条
  try{ syncHistView(); }catch(e){}
}
/** 记录在线源观看到第几集（瓜子/金牌等） */
function markHistoryProgress(item, p){
  try{
    if(!item||!item.href) return;
    const epName=String((p&&(p.name||p.title))||'').trim();
    const epUrl=String((p&&p.url)||'').trim();
    function _vidOf(x){
      try{
        const s=String(x||'').split('@')[0];
        const uo=new URL(s, 'https://local.invalid');
        return (uo.searchParams.get('vid')||uo.searchParams.get('id')||'').trim();
      }catch(_){
        const m=String(x||'').match(/[?&]vid=(\d+)/);
        return m?m[1]:'';
      }
    }
    let epVid=_vidOf(epUrl);
    let epIndex=null;
    if(p&&p._allEpisodes&&p._allEpisodes.length){
      let i=p._allEpisodes.findIndex(e=>e&&(e.url===epUrl||e.name===epName));
      if(i<0 && epVid) i=p._allEpisodes.findIndex(e=>e&&_vidOf(e.url)===epVid);
      if(i>=0){
        epIndex=i;
        if(!epVid) epVid=_vidOf(p._allEpisodes[i].url);
      }
    }
    if(epIndex==null && epName){
      const m=epName.match(/(\d+)/);
      if(m) epIndex=Math.max(0, parseInt(m[1],10)-1);
    }
    const patch={
      _lastEpName: epName||(epIndex!=null?('第'+(epIndex+1)+'集'):''),
      _lastEpIndex: epIndex,
      _lastEpUrl: epUrl,
      _lastEpVid: epVid||'',
      _lastWatchAt: Date.now()
    };
// 列表角标：看到第 N 集（仅多集短剧；坏新闻等单条在线源不改 remark，避免「看到最高画质·标题」）
    if(patch._lastEpName){
      const _isEpStyle=/第\d+集|全\d+集|EP\s*\d+|第\s*\d+\s*话/i.test(patch._lastEpName);
      const _isBn=!!(item&&(item.siteId==='badnews'||item.siteName==='坏新闻'))||!!(p&&p._badnews);
      if(_isEpStyle && !_isBn){
        patch.remark=patch._lastEpName+(item.remark&&!/第\d+集|全\d+集|看到/.test(item.remark)?(' · '+item.remark):'');
        patch.remark='看到'+patch._lastEpName.replace(/^看到/,'');
      }
    }
    const base=Object.assign({}, item, patch);
    // 同步到当前详情条目
    try{
      if(_currentDetailItem&&_currentDetailItem.href===item.href){
        Object.assign(_currentDetailItem, patch);
      }
    }catch(e){}
    addHistory(base);
  }catch(e){}
}
function getHistoryProgress(item){
  try{
    if(!item||!item.href) return null;
    const hit=historyList.find(x=>x.href===item.href && (!item.siteId||x.siteId===item.siteId));
    if(hit&&(hit._lastEpUrl||hit._lastEpName||hit._lastEpIndex!=null)) return hit;
    if(item._lastEpUrl||item._lastEpName||item._lastEpIndex!=null) return item;
  }catch(e){}
  return null;
}
// 删除浏览历史条目（长按触发，直删不提示）：按 href+siteId 精准定位，避免跨站同链接误删

/** 在线短剧共用：从 URL 取 vid（黄豆 token 会变，不能整串比 URL） */
function _woEpVid(x){
  try{
    const s=String(x||'').split('@')[0];
    const uo=new URL(s, 'https://local.invalid');
    return (uo.searchParams.get('vid')||uo.searchParams.get('id')||'').trim();
  }catch(_){
    const m=String(x||'').match(/[?&]vid=([^&]+)/);
    return m?decodeURIComponent(m[1]):'';
  }
}
function _woEpNum(name){
  const m=String(name||'').match(/(\d+)/);
  return m?parseInt(m[1],10):-1;
}
/** 在 pans/epList 里定位一集：vid → url → 名 → 下标 → 集数 */
function _woFindEpisode(list, hint){
  const arr=list||[];
  if(!arr.length||!hint) return null;
  const url=String(hint.url||hint._lastEpUrl||'').trim();
  const name=String(hint.name||hint.title||hint._lastEpName||'').trim();
  const vid=String(hint.vid||hint._lastEpVid||_woEpVid(url)||'').trim();
  let index=hint.index!=null?hint.index:(hint._lastEpIndex!=null?hint._lastEpIndex:null);
  let hit=null;
  if(vid) hit=arr.find(x=>x&&_woEpVid(x.url)===vid)||null;
  if(!hit&&url) hit=arr.find(x=>x&&String(x.url||'')===url)||null;
  if(!hit&&name) hit=arr.find(x=>x&&String(x.name||'').trim()===name)||null;
  if(!hit&&index!=null&&arr[index]) hit=arr[index];
  if(!hit&&name){
    const n=_woEpNum(name);
    if(n>0) hit=arr.find(x=>x&&_woEpNum(x.name)===n)||null;
  }
  return hit||null;
}
function _woFindEpisodeIndex(list, hint){
  const hit=_woFindEpisode(list, hint);
  if(!hit) return -1;
  const i=(list||[]).indexOf(hit);
  if(i>=0) return i;
  const vid=_woEpVid(hit.url);
  return (list||[]).findIndex(x=>x&&(x===hit||(vid&&_woEpVid(x.url)===vid)||(x.name&&hit.name&&x.name===hit.name)));
}

function deleteHistory(item){
  const siteId=item.siteId||activeSite;
  const idx=historyList.findIndex(x=>x.href===item.href && x.siteId===siteId);
  if(idx<0)return false;
  historyList.splice(idx,1);
  saveHistory();
  // 正在浏览历史分类：就地重渲染（延后一帧，避免手指仍按住时同步拆除被触摸卡片残留 :active 态）
  if(content.dataset.mode==='category' && (activeCat==='history'||activeCat==='history_all')){
    requestAnimationFrame(()=>{
      if(activeCat==='history'||activeCat==='history_all') renderHistView();
    });
  }else{
    [...content.querySelectorAll('.card')].forEach(c=>{ if(c.dataset.href===item.href) c.remove(); });
  }
  try{ syncHistoryPill(); }catch(e){}
  return true;
}

/* ===== 观看记录：实时同步 / 单条删除 / 一键清空 ===== */
let _histClearArmed=0, _histClearTimer=0;
function isHistView(){
  try{ return !!_histMode && !!content && content.dataset.mode==='category'; }catch(e){ return false; }
}
// history_all（底坞「最近观看」按钮）= 全站记录；history（顶栏「最近」）= 当前站记录
function histViewAll(){ return activeCat==='history_all'; }
function histViewList(){
  const all=histViewAll();
  const site=activeSite||'';
  return {all:all, list:all?historyList.slice():(site?historyList.filter(x=>x.siteId===site):historyList.slice())};
}
// 状态栏：条数 + 「清空」按钮（两次点击确认，兼容 App webview 无 window.confirm）
function setHistoryStatus(all,len){
  if(!status) return;
  status.textContent=(all?'最近观看 · ':'浏览历史 · ')+len+' 条';
  if(len>0){
    const b=document.createElement('button');
    b.type='button'; b.className='hist-clear';
    b.textContent=_histClearArmed?'确认清空？':'清空';
    if(_histClearArmed) b.classList.add('is-armed');
    b.addEventListener('click',function(e){
      e.stopPropagation();
      if(!_histClearArmed){
        _histClearArmed=1;
        try{ setHistoryStatus(all,len); }catch(e2){}
        clearTimeout(_histClearTimer);
        _histClearTimer=setTimeout(function(){
          _histClearArmed=0;
          try{ const v=histViewList(); setHistoryStatus(v.all,v.list.length); }catch(e3){}
        },3500);
        return;
      }
      clearTimeout(_histClearTimer); _histClearArmed=0;
      clearHistory(all);
    });
    status.appendChild(b);
  }
}
function renderHistView(){
  // 作废在飞的分类/搜索请求，避免它们返回后把历史列表覆盖掉
  try{ _searchGen++; _catGen++; _catSnapshot=null; }catch(e){}
  const v=histViewList();
  // 渲染期置标志：activeCat 可能被 chips/切站逻辑改写，卡片是否带删除按钮以本标志为准
  _histRender=true; _histMode=true;
  try{
    _aggSearchRender=!!v.all;
    renderGrid(v.list,false);
  }finally{ _histRender=false; }
  content.dataset.mode='category';
  setHistoryStatus(v.all,v.list.length);
}
let _histDirty=false;
// 正在渲染历史/最近观看网格：card() 据此给卡片加「删除」按钮与「看到第 N 集」
let _histRender=false;
// 当前处于历史/最近观看视图（不依赖 activeCat，避免被 chips 锁定逻辑改写后误判）
let _histMode=false;
/** 增删记录后：若正停留在历史视图就就地刷新 —— 不退出 App 也能立刻看到刚看的那条 */
function syncHistView(){
  try{ syncHistoryPill(); }catch(e){}
  if(!isHistView()) return false;
  // 详情正开着：不重建背景网格（会打断滚动位置），标记脏，等返回列表时再刷新
  let detailOpen=false;
  try{ const sh=$('#sheet'); detailOpen=!!(sh&&sh.classList.contains('active')); }catch(e){}
  if(detailOpen){ _histDirty=true; return false; }
  try{ requestAnimationFrame(function(){ if(isHistView()) renderHistView(); }); }catch(e){}
  return true;
}
/** 从详情返回列表后：补刷新历史视图（详情期间新增/删除的记录） */
function _flushHistDirty(){
  if(!_histDirty) return;
  _histDirty=false;
  try{
    if(isHistView()){
      const v=histViewList();
      _aggSearchRender=!!v.all;
      renderGrid(v.list,false);
      _aggSearchRender=false;
      content.dataset.mode='category';
      setHistoryStatus(v.all,v.list.length);
    }
  }catch(e){}
}
/** 一键清空：all=true 清全部；否则只清当前站 */
function clearHistory(all){
  const site=activeSite||'';
  if(all!==false||!site){ historyList.length=0; }
  else{ for(let i=historyList.length-1;i>=0;i--){ if(historyList[i]&&historyList[i].siteId===site) historyList.splice(i,1); } }
  saveHistory();
  // 只在正停留在历史视图时重渲染；否则保持当前页面（长按清空时不会被强行跳到历史页）
  if(isHistView()) renderHistView();
  else{ try{ syncHistoryPill(); }catch(e){} }
  toast(all!==false?'已清空全部观看记录':'已清空本站观看记录');
}
// 跨标签/多窗口同步：另一页面写入后本页立即跟随
window.addEventListener('storage',function(e){
  if(!e||e.key!==STORAGE_KEY_HIST) return;
  try{ historyList=JSON.parse(localStorage.getItem(STORAGE_KEY_HIST)||'[]'); }catch(err){ return; }
  syncHistView();
});

function esc(s){return String(s||'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'"'}[c]))}
function clean(s){return String(s||'').replace(/\s+/g,' ').trim()}
function site(){const s=SITES.find(x=>x.id===activeSite); if(s&&!s.hidden)return s; return SITES.find(x=>!x.hidden)||SITES[0]}
function abs(base,u){try{return new URL(u,base+'/').href}catch(e){return u||''}}
// 等待原生桥接注入：App 可能在页面脚本之后才注入 window.fm，最多等 4 秒
// 除 fm / fongmiBridge 外，部分壳子用别的名字注入桥接（android / jsBridge / webview ...），
// 这里做一次浅扫描兜底；认不出则按「纯浏览器网页」处理（不再傻等 4 秒）。
let _fmReadyP=null,_bridgeFound=false;
function _discoverBridge(){
  if(_bridgeFound)return _fmReadyP&&_fmReadyP._v;
  var names=['fm','fongmiBridge','fongmi','webview','webView','android','Android',
             'jsBridge','JSBridge','jsbridge','bridge','native','nativeApi','nativejs','appJs','app'];
  for(var i=0;i<names.length;i++){
    try{ var o=window[names[i]];
      if(o&&typeof o==='object'&&typeof o.req==='function'){ _bridgeFound=true; return o; }
    }catch(e){}
  }
  try{
    for(var k in window){
      var o=window[k];
      if(!o||typeof o!=='object'||typeof o.req!=='function') continue;
      if(o.ui||o.res||o.play||o.player||o.video){ _bridgeFound=true; return o; }
    }
  }catch(e){}
  return null;
}
/* 桥接返回值归一化：不同壳子返回结构不一样（{ok,body} / {code,data} / {status,response} / 纯字符串），
   不归一化会让「r.ok 为 undefined」被当成失败 → 所有采集站打不开。 */
function _normBridgeResp(r){
  if(r==null) return {ok:false,status:0,body:'',error:'桥接无响应'};
  if(typeof r==='string') return {ok:true,status:200,body:r,error:''};
  if(typeof r!=='object') return {ok:false,status:0,body:'',error:'桥接返回类型异常'};
  var body=(r.body!=null)?r.body:((r.data!=null)?r.data:((r.response!=null)?r.response:((r.content!=null)?r.content:'')));
  var ok, status;
  if(r.ok!=null){ ok=!!r.ok; status=(r.status!=null?r.status:200); }
  else if(r.status!=null){ status=r.status; ok=(status>=200&&status<300); }
  else if(r.code!=null){ status=r.code; ok=(r.code===200||r.code===1||r.code===0); }
  else { ok=true; status=200; }
  var err=r.error||r.message||'';
  if(!ok&&!err) err='桥接 HTTP '+status;
  return {ok:ok,status:status,body:body,error:err};
}
function fmReady(){
  if(_fmReadyP)return _fmReadyP;
  _fmReadyP=new Promise(res=>{
    // 蜂蜜影视(Fongmi) 部分版本注入的是 window.fongmiBridge 而非 window.fm；
    // 两者都认，否则原生播放分支会被整段跳过、退回 App webview 播放器而打不开。
    const pick=()=>window.fm||window.fongmiBridge||_discoverBridge();
    if(pick())return res(pick());
    let t=0;const iv=setInterval(()=>{t+=60;if(pick()||t>4000){clearInterval(iv);res(pick())}},60);
  });
  return _fmReadyP;
}
// 仅在「非 App 的浏览器网页」且直连失败时才会用到的 CORS 代理兜底（App 内不会走到这里）
// 公共 CORS 代理现状（2026-10-21 实测，境内外多网络）：
//   api.allorigins.win  → 522 源站挂了（且失败要等 20s）
//   corsproxy.io        → 401 已改为收费 API key
//   corsproxy.org       → 域名被卖，变成 VPN 站
//   cors.eu.org / cors.lol → 429 限流
//   codetabs / workers.dev → 国内网络直连不通
// 因此不再内置死代理：浏览器场景统一靠「CORS 友好的源」（Nostr/TMDB、云集 flarum API），
// 其余站源在浏览器里会快速失败并提示，不再假死 60s+。
// 浏览器网页（非 App）直连失败时的 CORS 代理兜底，仅兜底用，App 内走 fm.req 不受影响。
// 公共代理为「尽力而为」：可能限流/偶发不可用，挂了也只是退回「打不开」，不会更糟。
// 主：allorigins（免费无需 key，玩偶盘搜优化版同款）；备：codetabs（免费无需 key）。
// 注意：corsproxy.io 已改为强制 API key（免费 ?url= 返回 401），故不再使用。
const CORS_PROXIES=[
  u=>'https://api.allorigins.win/raw?url='+encodeURIComponent(u),
  u=>'https://api.codetabs.com/v1/proxy/?quest='+encodeURIComponent(u)
];
// ===== 采集代理（已内置默认值，开箱即用）=====
// 采集站(MacCMS/盘搜类)几乎都不返回 CORS 头：纯浏览器/无原生桥接的壳打开时，直连必被跨域策略拦截，
// 表现为「卡住一直刷新」。因此内置了一个线上采集代理作为默认值，无需任何配置即可正常加载。
// App 壳内有原生桥接(fm.req)时走系统网络直连，不使用本代理（更快、也保留站点对手机 IP 的放行）。
// 用户可在「设置 → 站源域名 → 采集代理地址」覆盖；
// 填法二选一：A) 简单代理 "...?url=" 或含 {url} 占位符；B) FlareSolverr，地址以 "/v1" 结尾走 POST JSON。
// 在输入框留空并保存 = 显式停用代理（localStorage 记空串）；从未设置过 = 用下面的内置默认值。
// 采集代理默认值：玩偶聚合自有的 Cloudflare Worker（xv.noyu.ccwu.cc，/?url= 参数）。
// 旧默认 ab88ae64998dcdcff.app.workbuddy.host 已失效（WAF 403）。
const DEFAULT_CF_PROXY='https://xv.noyu.ccwu.cc/?url=';
let CF_PROXY=DEFAULT_CF_PROXY;
try{ const _c=localStorage.getItem('wo_cf_proxy'); if(_c!==null) CF_PROXY=_c.trim(); }catch(e){}
// CF 挑战页识别：命中即说明拿到了 Cloudflare 五秒盾/WAF 拦截页而非真内容
// 覆盖：五秒盾(Just a moment)、浏览器校验(cf-browser)、按 IP 拉黑(Attention Required! | Cloudflare)、Access denied
function _isCfChallenge(t){ const _t=String(t||''); return /just a moment|cf-browser|access denied|attention required!?\s*\|?\s*cloudflare|<title>\s*Just a moment/i.test(_t) || (_t.length<600 && /please visit/i.test(_t)); }
// 上行另含 XNXX 软封锁「Please visit」短页（HTTP 200、<600 字符、无真内容）：
// 此前 cfReq 把它当成功返回，公共代理兜底从未触发、列表静默为空；识别为拦截后 cfReq 抛错，
// _reqViaBrowser 才回落 CORS_PROXIES 公共代理换出口重试。正常长页面含 please visit 文案不误杀。
// abort 识别：各 WebView 文案不一（AbortError / signal is aborted without reason / The operation was aborted），
// 统一归一化，绝不把原始 abort 文案抛给 UI。
function _isAbortErr(e){ return !!e && (e.name==='AbortError' || /aborted|aborterror/i.test(String(e.message||e||''))); }
// 公共代理轮询：每家单独限时（分类长请求给 15s，allorigins 抓 XNXX 大页面 6s 经常不够，
// 旧版 6s abort 后直接把「signal is aborted without reason」显示成分类失败）。
// 一家 abort/超时/软封锁就明确换下一家；长请求最后再重试一次 allorigins（实测它能抓 XNXX，只是慢）。
async function _tryCorsProxies(url,timeoutSec){
  const perMs=(timeoutSec>=24)?15000:Math.max(6000,Math.min(12000,(timeoutSec||16)*600));
  const makers=(timeoutSec>=24)?CORS_PROXIES.concat(CORS_PROXIES[0]):CORS_PROXIES;
  let lastErr='';
  for(let i=0;i<makers.length;i++){
    try{
      const _ac=new AbortController(); const _pt=setTimeout(()=>_ac.abort(),perMs);
      let r,t='';
      try{ r=await fetch(makers[i](url),{signal:_ac.signal}); if(r.ok) t=await r.text(); }
      finally{ clearTimeout(_pt); }
      if(r.ok){
        if(_isCfChallenge(t)){ lastErr='源站拦截当前代理出口（Please visit/挑战页），已换代理重试仍被拦截'; continue; }
        if(t) return t;
        lastErr='公共代理返回空内容';
      }else lastErr='公共代理 HTTP '+r.status;
    }catch(err){
      lastErr=_isAbortErr(err)?('公共代理超时（'+Math.round(perMs/1000)+'秒未返回），已自动换代理重试'):String(err&&err.message||err||'公共代理请求失败');
    }
  }
  throw new Error(lastErr||'公共代理请求失败');
}
// 把任意 https URL 经「?url= 型采集代理」输出（图片/视频等二进制资源用，<img>/<video> 可直接加载）。
// 仅当 CF_PROXY 为简单代理形态时可用；FlareSolverr（/v1）不能代理二进制，返回原值。
function _cfGateUrl(url){
  try{
    if(!url || !/^https?:\/\//i.test(url)) return url;
    const cf=(typeof CF_PROXY!=='undefined'?CF_PROXY:'')||'';
    if(!cf) return url;
    if(/\/v1\/?$/i.test(cf) || /flaresolverr/i.test(cf)) return url;
    if(/\{url\}/i.test(cf)) return cf.replace(/\{url\}/i, encodeURIComponent(url));
    if(/\?url=|&url=/i.test(cf)) return cf+encodeURIComponent(url);
    const sep=cf.includes('?')?'&':'?';
    return cf+sep+'url='+encodeURIComponent(url);
  }catch(e){ return url; }
}
// CF 绕过代理请求：仅当 CF_PROXY 非空时可用，自动识别「简单代理 / FlareSolverr」两种形态
async function cfReq(url, timeoutSec=20, opts){
  const _cf=((opts&&opts.proxy)||CF_PROXY||'').trim();
  if(!_cf) throw new Error('未配置 CF 代理');
  const to=(timeoutSec||20)*1000;
  // 形态 B：FlareSolverr（POST JSON，自带无头浏览器真解盾，返回 solution.response）
  if(/\/v1\/?$/i.test(_cf) || /flaresolverr/i.test(_cf)){
    const ac=new AbortController();const t=setTimeout(()=>ac.abort(),to);
    try{
      const r=await fetch(_cf,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cmd:'request.get',url:url,maxTimeout:to}),signal:ac.signal});
      if(!r.ok) throw new Error('CF 代理 HTTP '+r.status);
      const j=await r.json();
      if(j&&j.solution&&j.solution.response){
        if(_isCfChallenge(j.solution.response)) throw new Error('Cloudflare 拦截：目标站屏蔽了采集节点，暂时无法加载（可稍后重试或在设置中更换采集代理）');
        return j.solution.response;
      }
      throw new Error('CF 代理未返回内容');
    }catch(e){
      if(_isAbortErr(e)) throw new Error('采集代理超时（'+timeoutSec+'秒未返回），已换公共代理重试');
      throw e;
    }finally{clearTimeout(t)}
  }
  // 形态 A：简单代理（GET，直接返回 HTML）
  let target;
  if(/\{url\}/i.test(_cf)) target=_cf.replace(/\{url\}/i, encodeURIComponent(url));
  else if(/\?url=|&url=/i.test(_cf)) target=_cf+encodeURIComponent(url);
  else { const sep=_cf.includes('?')?'&':'?'; target=_cf+sep+'url='+encodeURIComponent(url); }
  // 自定义请求头：浏览器 fetch 不能给跨域请求带头，改用查询参数 h_<头名> 交给代理解析透传
  const _hdrs=(opts&&opts.headers)||{};
  Object.keys(_hdrs).forEach(function(k){
    if(!_hdrs[k])return;
    target+='&h_'+String(k).replace(/-/g,'_')+'='+encodeURIComponent(_hdrs[k]);
  });
  let _init=null;
  if(opts&&opts.method==='POST'){
    const _b=(opts.body!=null)?opts.body:'';
    _init={method:'POST',body:(typeof _b==='string')?_b:JSON.stringify(_b)};
    // 让代理按 JSON 转发 Content-Type（否则 urllib 默认按表单解析）
    if(!_hdrs['Content-Type']&&!_hdrs['content-type']){
      target+='&h_Content_Type='+encodeURIComponent('application/json');
    }
  }
  const ac=new AbortController();const t=setTimeout(()=>ac.abort(),to);
  try{
    const r=await fetch(target,Object.assign({},_init||{},{signal:ac.signal}));
    if(r.ok){ const t2=await r.text(); if(t2){
      // 代理拿回来的是 CF 盾/WAF 拦截页（如 rou.video 按 IP 拉黑、bad.news 五秒盾）：
      // 简单代理解不动盾，别把挑战页当真内容返回（下游 JSON.parse/选择器解析只会得到空列表，表现为「暂无内容」）
      if(_isCfChallenge(t2)) throw new Error('Cloudflare 拦截：目标站屏蔽了采集节点，暂时无法加载（可稍后重试或在设置中更换采集代理）');
      return t2;
    } }
    // 非 200 也读 body：rou.video 的 WAF 是 403+挑战页，状态码非 ok 时同样要识别出 CF 盾
    let _eb=''; try{ _eb=await r.text(); }catch(e2){}
    if(_isCfChallenge(_eb)) throw new Error('Cloudflare 拦截：目标站屏蔽了采集节点，暂时无法加载（可稍后重试或在设置中更换采集代理）');
    throw new Error('CF 代理返回空/HTTP '+(r&&r.status));
  }catch(e){
    if(_isAbortErr(e)) throw new Error('采集代理超时（'+timeoutSec+'秒未返回），已换公共代理重试');
    if(/CF 代理返回空|Cloudflare 拦截|采集代理超时/.test(e.message)) throw e;
    // 代理域名本身不可达（被墙/DNS 失败/连接超时）：给出明确原因，别只抛 "Failed to fetch"
    const _pd=(_cf||'').replace(/^https?:\/\//,'').split('/')[0];
    throw new Error('采集代理不可达（'+(_pd||'未配置')+'），请检查网络/代理，或在设置中更换采集代理');
  }finally{clearTimeout(t)}
}
let _reqGen=0;   // 请求代际：切源/切分类/搜索时 ++，旧请求回来后不再更新状态栏，防止「卡在加载中」的假象
async function req(url,timeoutSec=16,quiet=false,opts){
  const _method=(opts&&opts.method==='POST')?'POST':'GET';
  const _body=(opts&&opts.body!=null)?opts.body:'';
  const __gen=_reqGen;   // 捕获发起时的代际
  if(!quiet&&__gen===_reqGen)status.textContent=(_method==='POST'?'提交：':'请求：')+url;
  // 人人站：自动附带会员 Cookie
  let _extraHeaders={};
  try{

    if(opts&&opts.headers){ Object.keys(opts.headers).forEach(function(k){ _extraHeaders[k]=opts.headers[k]; }); }
  }catch(e){}
  // ① 原生 App 桥接：直连（等桥接就绪后再判断，避免早于注入时机误走浏览器 fetch）
  const fm=await fmReady();
  if(fm&&fm.req){
    const _init={method:_method,headers:Object.assign({'User-Agent':(window.__woUaForUrl__?window.__woUaForUrl__(url):(window.__WO_NATIVE_UA__||'Mozilla/5.0')),'Referer':url}, _extraHeaders),responseType:'text',timeout:timeoutSec};
    if(_method==='POST'){_init.headers['Content-Type']=_init.headers['Content-Type']||'application/x-www-form-urlencoded';_init.body=_body}
    let r;
    try{
      // 硬超时兜底：原生桥接偶发挂住永不返回（现象：除 Nostr 外所有站源长期卡在加载中，
      // 因为 Nostr/TMDB 走浏览器 fetch 不受影响）。超时即判失败，并回落到浏览器通道。
      r=await Promise.race([
        fm.req(url,_init),
        new Promise((_,rej)=>setTimeout(()=>rej(new Error('桥接请求超时')),(timeoutSec+2)*1000))
      ]);
    }catch(eBridge){
      // 桥接失败/挂死：浏览器通道可用时回落一次，避免整个站源打不开
      try{
        // 桥接失败/挂死：回落浏览器通道。已内置默认采集代理，放行一次代理尝试
        // （CF_PROXY 存在时代码不会再去轮询公共代理，耗时可控），让桥接坏掉的壳也能打开采集站
        const fb=await _reqViaBrowser(url,_method,_body,_extraHeaders,(opts&&opts.browserFallbackSec)||Math.min(timeoutSec,8),true);
        if(fb!=null&&fb!=='') return fb;
      }catch(eFb){}
      throw eBridge;
    }
    r=_normBridgeResp(r);
    if(!r.ok){
      // 桥接被源站按 UA/IP 拦截（403/429/503）时，回落浏览器通道再试一次：
      // WebView fetch 与原生桥接的 TLS/UA 特征不同，部分站（如 91porn）只拦其一
      if(r.status===403||r.status===429||r.status===503){
        try{
          const fb=await _reqViaBrowser(url,_method,_body,_extraHeaders,(opts&&opts.browserFallbackSec)||Math.min(timeoutSec,10),true);
          if(fb!=null&&fb!=='') return fb;
        }catch(eFb){}
      }
      throw new Error(r.error||('HTTP '+r.status));
    }
    const body=r.body||'';

    return body;
  }
  // ② 没有原生桥接（纯浏览器网页）才走这里：先直连
  return await _reqViaBrowser(url,_method,_body,_extraHeaders,timeoutSec);
}
// ===== 直连不通记忆：host -> 最近一次直连失败时间戳（5 分钟 TTL）=====
// 被墙域名（如 91porn.com）在大陆直连必超时，此前每轮列表/翻页都要空等 8~10 秒才回落采集代理。
// 记住「直连已证不通」的 host，短期内跳过直连：首轮 3~4 秒出内容，后续立即走代理。
const _directFailHosts={};
async function _reqViaBrowser(url,_method,_body,_extraHeaders,timeoutSec,allowProxy){
  if(allowProxy!==false) allowProxy=true;
  // 直连不通记忆命中：先短超时试一次直连（用户可能已开 VPN/换网络），
  // 直连通了就直接用；不通再走代理，避免「开了 VPN 仍被记忆拦住黑屏」
  const _dfHost=(function(){try{return new URL(url).host}catch(e){return ''}})();
  if(_dfHost&&CF_PROXY){
    const _dfAt=_directFailHosts[_dfHost];
    if(_dfAt&&Date.now()-_dfAt<300000){
      // 快速试探直连：3 秒超时，通了就用，不再走代理
      try{
        const _ac2=new AbortController();const _t2=setTimeout(()=>_ac2.abort(),3000);
        const _h2=Object.assign({'User-Agent':(window.__woUaForUrl__?window.__woUaForUrl__(url):(window.__WO_NATIVE_UA__||'Mozilla/5.0'))},_extraHeaders);
        const _r2=await fetch(url,_method==='POST'?{method:'POST',headers:Object.assign({'Content-Type':'application/x-www-form-urlencoded'},_h2),body:_body,signal:_ac2.signal,credentials:'omit'}:{headers:_h2,signal:_ac2.signal,credentials:'omit'});
        clearTimeout(_t2);
        const _dt2=await _r2.text();
        if(_dt2&&_dt2.length>32&&(typeof _isCfChallenge!=='function'||!_isCfChallenge(_dt2))){ delete _directFailHosts[_dfHost]; return _dt2; }
      }catch(_e2){}
      // 直连试探失败：走代理
      try{ return await cfReq(url,timeoutSec,{method:_method,body:_body,headers:_extraHeaders}); }
      catch(eDf){ delete _directFailHosts[_dfHost]; }
    }
  }
  try{
    const ac=new AbortController();const t=setTimeout(()=>ac.abort(),Math.min(timeoutSec||16,12)*1000);
    let r;
    try{
      const h=Object.assign({'User-Agent':(window.__woUaForUrl__?window.__woUaForUrl__(url):(window.__WO_NATIVE_UA__||'Mozilla/5.0'))}, _extraHeaders);
      // credentials 必须 omit：这些站源（含 51吃瓜）统一返 Access-Control-Allow-Origin: *，
      // 浏览器禁止「凭证请求 + 通配符源」；且本应用无任何 Cookie 读写（document.cookie 零使用），
      // include 没有任何受益方，只会把通配符 CORS 的站全部拦死（纯浏览器网页场景）
      r=await fetch(url,_method==='POST'
        ?{method:'POST',headers:Object.assign({'Content-Type':'application/x-www-form-urlencoded'},h),body:_body,signal:ac.signal,credentials:'omit'}
        :{headers:h,signal:ac.signal,credentials:'omit'});
    }finally{clearTimeout(t)}
    const dt=await r.text();
    // CF 五秒盾：直连若拿到挑战页(普通 allorigins/codetabs 这类纯 HTTP 代抓过不了 CF)，
    // 且已配置 CF 绕过代理，则改走它求解，跳过无效的普通代理轮询。
    if(CF_PROXY && _isCfChallenge(dt)) return await cfReq(url,timeoutSec,{method:_method,body:_body,headers:_extraHeaders});
    return dt;
  }catch(e){
    // 记录直连失败（超时/CORS/网络错误）：后续同 host 请求直接走代理，免去每轮超时等待
    if(_dfHost) _directFailHosts[_dfHost]=Date.now();
    // 直连被 CORS / 混合内容拦截时，再尝试 CORS 代理（仅浏览器网页场景）
    let lastErr=_isAbortErr(e)?'直连超时，已换代理重试':e.message;
    if(!allowProxy) throw new Error(lastErr||'请求失败');
    // 已配置采集代理：公共代理普遍已失效(522/401/429)，别再拿它们浪费 16 秒造成「一直刷新」的假死
    if(CF_PROXY){
      try{ return await cfReq(url,timeoutSec,{method:_method,body:_body,headers:_extraHeaders}); }
      catch(err){ lastErr=err.message; }
      // CF 代理也失败（如 91porn 被 CF 盾拦截，简单代理绕不动）：回落到 CORS 代理
      // allorigins/corsproxy.io 这类纯 HTTP 代抓对部分站源有效，别直接抛错
      try{ return await _tryCorsProxies(url,timeoutSec); }
      catch(err){ throw new Error(err.message||lastErr||'采集代理请求失败'); }
    }
    // 公共代理轮询（含 abort 换代理重试）统一走 _tryCorsProxies
    try{ return await _tryCorsProxies(url,timeoutSec); }
    catch(err){ lastErr=err.message; }
    // CORS 代理也失败：若配了 CF 绕过代理，最后再试一次(应对「直连因 CORS 报错而非拿到挑战页」的情况)
    if(CF_PROXY){
      try{ return await cfReq(url,timeoutSec,{method:_method,body:_body,headers:_extraHeaders}); }catch(err){ lastErr=err.message; }
    }
    // 没配代理时给明确指引：纯浏览器网页下采集站几乎必被 CORS 拦，别再让用户对着黑屏猜
    var _cfHint='。采集站需在 App 壳内打开，或在「设置 → 站源域名」底部配置采集代理地址';
    if(/failed to fetch|networkerror|load failed/i.test(lastErr||'')) lastErr='浏览器直连被拦截(CORS/混合内容)';
    throw new Error((lastErr||'请求失败')+_cfHint);
  }
}
// ===== 可用域名缓存 =====
// 过去多域名站每次请求都「同时」向所有备用域名发请求。聚合搜索时 9 个站一起跑，
// 每站再放大成 2~3 个并发，瞬间二十多个请求打满原生网络桥接，排在后面的站全超时——
// 这正是「聚合只出最前面玩偶/木偶、后面站搜不到」的根因（单站搜只发 1 个站故不受影响）。
// 改为：记住每个站上次成功的那个域名，之后只打这一个（单连接），把聚合并发压到约 9 个；
// 缓存域名失效时才回退到并发竞速重新发现，并更新缓存。持久化到 localStorage 跨会话复用。
const DOMAIN_CACHE=(()=>{try{return JSON.parse(localStorage.getItem('wo_domain_cache')||'{}')}catch(e){return {}}})();
function _saveDomainCache(){try{localStorage.setItem('wo_domain_cache',JSON.stringify(DOMAIN_CACHE))}catch(e){}}
// ===== 同站请求闸门：串行 + 最小间隔，抑制单域名站（如米字）的 429 限流 =====
// 米字等单域名站被 Cloudflare/服务器按来源限流，连续/并发请求一多就 429。
// 过去无限滚动预取会一瞬间连拉好几页 + 首屏同时打域名探测，直接把限流打爆。
// 这里在 get() 这唯一入口给「每个站源」串行至多 1 个在飞请求、且两次请求至少间隔 SITE_MIN_GAP，
// 429 时再指数退避静默重试，把「弹 429 提示」的频率压下去。
const SITE_MIN_GAP=600;          // 同站两次请求最小间隔(ms)
const _siteLock={};              // siteId -> Promise（上一请求释放）
const _siteMeta={};              // siteId -> {last, backoffUntil}
function _siteM(id){ return _siteMeta[id]||(_siteMeta[id]={last:0,backoffUntil:0}); }
function _gateSleep(ms){ return new Promise(r=>setTimeout(r,ms)); }
async function get(site,path,timeoutSec=16,quiet=false,opts){
  const sid=site&&site.id; const m=sid?_siteM(sid):null;
  let attempt=0;
  for(;;){
    // 串行至多 1 个在飞请求 + 间隔 + 429 退避等待，全部锁在一次 get 调用内（含重试）
    const prev=_siteLock[sid]||Promise.resolve();
    let release; const next=new Promise(r=>release=r); if(sid)_siteLock[sid]=next;
    let result,err;
    try{
      await prev;
      if(m){
        const wb=Math.max(0,m.backoffUntil-Date.now()); if(wb>0) await _gateSleep(wb);
        const since=Date.now()-m.last; if(since<SITE_MIN_GAP) await _gateSleep(SITE_MIN_GAP-since);
        m.last=Date.now();
      }
      result=await _getInner(site,path,timeoutSec,quiet,opts);
    }catch(e){ err=e; }
    finally{ if(sid) release(); }
    if(err){
      // 429：指数退避后静默重试，最多 3 次；退避期间同站后续请求也会在闸门处等候
      if(m && /429/.test(err.message) && attempt<3){
        attempt++;
        const delay=Math.min(8000,1200*Math.pow(2,attempt-1));
        m.backoffUntil=Date.now()+delay;
        await _gateSleep(delay);
        continue;
      }
      throw err;
    }
    return result;
  }
}
async function _getInner(site,path,timeoutSec=16,quiet=false,opts){
  // IP:端口 镜像偏慢：仅分类/详情（非 quiet）放宽超时；搜索 quiet 不强制抬到 28s，避免死站拖死聚合
  try{
    if(!quiet){
      const needsLong=(site.domains||[]).some(d=>/\d+\.\d+\.\d+\.\d+|:\d{2,5}/.test(d));
      if(needsLong && timeoutSec<28) timeoutSec=28;
    }
  }catch(e){}
  // 绝对 URL（例如详情页 href，已经带着真实域名）：不依赖站源域名列表，直接请求一次。
  if(path.startsWith('http')){
    let h=await req(path,timeoutSec,quiet,opts);
    if(!h)throw new Error('响应为空');
    if(/just a moment|cf-browser|cf-chl|access denied|sgcaptcha/i.test(h))throw new Error('源站被 Cloudflare/加速乐盾拦截（需配置可解盾代理或更换站源）');
    let base=path;try{const u=new URL(path);base=u.protocol+'//'+u.host}catch(e){}
    return{html:h,base}
  }
  const domains=site.domains;
  // 单个域名探测：成功返回 {html,base}，失败抛错
  const tryOne=async(d,to)=>{
    const base=d.replace(/\/+$/,''),u=base+path;
    let h=await req(u,to,quiet,opts);
    if(!h)throw new Error('域名无响应');
    if(/just a moment|cf-browser|cf-chl|access denied|sgcaptcha/i.test(h))throw new Error('源站被 Cloudflare/加速乐盾拦截（需配置可解盾代理或更换站源）');
    // 域名过期/停放/关站页常返回 200，但无站点内容——不能当成功
    if(/domain is expired|your domain is expired|此域名|域名.*过期|停放|出售该域名|parked domain|coming soon|已经关站|站点已关闭|网站已关闭|关站维护/i.test(h)
       && !/module-item|module-search-item|vod\/detail|mac_url|mac_type|a\.card|res-it|宅男网盘|class=\"item\"|data-date|广播剧|fangkong/i.test(h)){
      throw new Error('域名已过期、关站或停放');
    }
    // 分类/列表路径若完全没有条目结构，视为该镜像不可用，换下一个
    if(/\/vod\/(show|type)|vodshow|vodtype|\/c\//i.test(path)
       && !/module-item|module-poster-item|stui-vodlist|myui-vodlist|list-item|a\.card|class=\"card\"|card-tt|class=\"item\"|data-date|id="video_/i.test(h)){
      throw new Error('列表页无有效内容');
    }
    return{html:h,base,_domain:d}
  };
  if(domains.length===1){
    return await tryOne(domains[0],timeoutSec);
  }
  // 多域名：① 优先只打「上次成功的域名」（单连接，大幅降低聚合并发压力）
  const cached=DOMAIN_CACHE[site.id];
  if(cached&&domains.includes(cached)){
    try{
      // 缓存域名给稍短超时快速验证；通过就直接用，不再惊动其他域名
      return await tryOne(cached,Math.min(timeoutSec,10));
    }catch(e){
      // 缓存域名失效：清掉，避免一直打到过期站
      try{ delete DOMAIN_CACHE[site.id]; _saveDomainCache(); }catch(_e){}
    }
  }
  // ② 没有可用缓存：并发竞速所有域名，谁先成功用谁，并把它记进缓存供下次单连接复用
  return new Promise((resolve,reject)=>{
    let pending=domains.length,lastErr='',settled=false,_cfSeen=false;
    domains.forEach(d=>{
      const base=d.replace(/\/+$/,''),u=base+path;
      req(u,timeoutSec,quiet,opts).then(h=>{
        if(settled)return;
        // 盾页 / 非 HTML 垃圾响应（连接失败的文本、空串等）都判失败，避免把错误文本当成列表页解析出 0 条。
        // flarum 站走 JSON 接口，不要求 HTML 文档结构。
        var _cfHit=/just a moment|cf-browser|cf-chl|access denied|sgcaptcha/i.test(h);
        var _needDoc=!(site&&site.type==='flarum');
        var _bad=!h || h.length<32 || _cfHit || (_needDoc && !/<html|<!doctype|<body[\s>]/i.test(h));
        if(!_bad){
          settled=true;
          if(DOMAIN_CACHE[site.id]!==d){DOMAIN_CACHE[site.id]=d;_saveDomainCache()}
          resolve({html:h,base});
        }
        else{
          if(_cfHit) _cfSeen=true;
          lastErr=_cfSeen?'源站被 Cloudflare/加速乐盾拦截（需配置可解盾代理或更换站源）':'响应被拦截或为空';
          if(--pending===0&&!settled)reject(new Error(_cfSeen?'源站被 Cloudflare/加速乐盾拦截（需配置可解盾代理或更换站源）':(lastErr||'全部域名失败')));
        }
      }).catch(e=>{
        if(settled)return;
        lastErr=e.message;
        if(--pending===0&&!settled)reject(new Error(_cfSeen?'源站被 Cloudflare/加速乐盾拦截（需配置可解盾代理或更换站源）':(lastErr||'全部域名失败')));
      });
    });
  });
}
function doc(h){return new DOMParser().parseFromString(h,'text/html')}
function imgUrl(u){
  if(!u)return'';
  u=u.replace(/^\/\//,'https://');
  let m=u.match(/^https?:\/\/image\.baidu\.com\/search\/down\?url=([^&]+)/i);
  return m?decodeURIComponent(m[1]):u
}
// 自动识别清晰度
function getQuality(text){
  if(/4K|2160/i.test(text))return'4K';
  if(/1080|1080P/i.test(text))return'1080P';
  if(/720|720P/i.test(text))return'720P';
  return'';
}

/* 从文件名/标题提取画质标签（详情资源第二行） */
function extractQualityFromName(name){
  const t=String(name||'');
  const tags=[];
  const push=s=>{ if(s&&tags.indexOf(s)<0) tags.push(s); };
  if(/\b8K\b|4320\s*[Pp]?/i.test(t)) push('8K');
  else if(/\b4K\b|2160\s*[Pp]?|UHD/i.test(t)) push('4K');
  else if(/1440\s*[Pp]?/i.test(t)) push('1440P');
  else if(/1080\s*[Pp]?|FHD/i.test(t)) push('1080P');
  else if(/720\s*[Pp]?/i.test(t)) push('720P');
  else if(/480\s*[Pp]?/i.test(t)) push('480P');
  if(/DoVi|Dolby\s*Vision|杜比视界/i.test(t)) push('杜比视界');
  else if(/HDR10\+?/i.test(t)) push('HDR10');
  else if(/\bHDR\b|高动态/i.test(t)) push('HDR');
  if(/REMUX/i.test(t)) push('REMUX');
  else if(/Blu-?Ray|蓝光原盘|原盘/i.test(t)) push('蓝光');
  else if(/WEB-?DL|WEBRip/i.test(t)) push('WEB-DL');
  if(/H\.?265|HEVC|x265/i.test(t)) push('H265');
  else if(/H\.?264|x264|AVC/i.test(t)) push('H264');
  if(/60\s*[Ff]ps|60帧/i.test(t)) push('60fps');
  if(/臻彩|真彩/i.test(t)) push('臻彩');
  return tags.slice(0,4).join(' · ');
}
/* 统一网盘类型 key，供配色 data-pan 使用 */
function panColorKey(typeOrUrl){
  const s=String(typeOrUrl||'').toLowerCase();
  if(!s) return 'other';
  if(s==='baidu'||s.includes('百度')||s.includes('pan.baidu')) return 'baidu';
  if(s==='quark'||s.includes('夸克')||s.includes('quark')) return 'quark';
  if(s==='aliyun'||s==='alipan'||s.includes('阿里')||s.includes('aliyun')||s.includes('alipan')) return 'aliyun';
  if(s==='xunlei'||s.includes('迅雷')||s.includes('xunlei')) return 'xunlei';
  if(s==='115'||s.includes('115')) return 'p115';
  if(s==='123'||/123(?:\d{2,4})?\.(?:com|cn|net)|123pan/.test(s)) return 'p123';
  if(s==='tianyi'||s.includes('天翼')||s.includes('cloud.189')) return 'tianyi';
  if(s==='mobile'||s.includes('移动')||s.includes('caiyun')||s.includes('139')) return 'mobile';
  if(s==='uc'||s.includes('uc')||s.includes('drive.uc')) return 'uc';
  if(s==='magnet'||s.includes('magnet')) return 'magnet';
  return 'other';
}

// 去除站源标题噪声：前缀（立即播放等）+ 后缀（下载/在线观看等）
// 部分站列表标题常带「xxx下载」后缀，会污染显示并导致 TMDB 匹配失败
function stripTitleNoise(t){
  const orig=String(t||'').trim();
  let r=orig;
  // 书名号：《片名》xxx → 只留片名；多个《》时取第一段
  const book=r.match(/《([^》]{1,80})》/);
  if(book&&book[1]&&book[1].trim().length>=1){
    r=book[1].trim();
  }else{
    // 半角/异体书名号
    const book2=r.match(/[「『]([^」』]{1,80})[」』]/);
    if(book2&&book2[1]&&book2[1].trim().length>=1) r=book2[1].trim();
  }
  // 去掉残留书名号字符
  r=r.replace(/[《》「」『』]/g,'');
  r=r
    // 吃瓜等：去掉「AI成人漫剧短剧」前缀
    .replace(/^AI\s*成人\s*短剧\s*/i,'')
    .replace(/^成人\s*AI\s*短剧\s*/i,'')
    .replace(/^AI\s*短剧\s*/i,'')
    .replace(/^Watch\s*video\s*/i,'')
    // 前缀
    .replace(/^[【\[]?(?:立即|立刻|马上|火速|超清|高清|蓝光)?(?:播放|观看|看片|点播|追剧)(?:[：:、\s]+)?/,'')
    .replace(/^(?:在线观看|在线播放|免费观看|免费播放)(?:[：:、\s]+)?/,'')
    // 后缀：下载 / 在线观看 / 高清完整版 等（保留片名主体）
    .replace(/(?:\s|·|—|–|-|_|\||\/)*(?:高清|超清|蓝光|4K|1080[Pp]?|720[Pp]?)?(?:完整版|完整)?(?:在线)?(?:免费)?(?:下载|观看|播放|点播)(?:专区|地址|链接)?\s*$/i,'')
    .replace(/[【\[\(（]?下载[】\]\)）]?\s*$/,'')
    .replace(/\s*下载\s*$/,'')
    .trim();
  // 保护：若清洗后为空，或剩余内容过短（≤1字，疑似把片名也吃掉了），则保留原标题（仍尽量去掉书名号）
  if(!r||r.length<=1){
    const fallback=orig.replace(/[《》「」『』]/g,'').trim();
    return fallback.length>=1?fallback:orig;
  }
  return r;
}
/* 网盘广告尾巴清洗：《片名》百度云网盘夸克下载.阿里云盘.中字 → 《片名》 */
function stripPanNoise(t){
  const orig=String(t||'').trim();
  let s=orig
    .replace(/(?:百度|阿里|夸克|迅雷|UC|115|123)?云?(?:网盘|云盘)(?:夸克|百度|阿里|迅雷)?/ig,'')
    .replace(/(?:网盘|云)?下载/g,'')
    .replace(/[.。·]{1,}/g,' ')
    .replace(/(?:中字|无字)/g,'')
    .replace(/[（(【\[]\s*[）)】\]]/g,'')
    .replace(/\s{2,}/g,' ')
    .replace(/[\s·\-—_、,，]+$/,'');
  s=s.replace(/[（(【\[]\s*$/,'').trim();
  return s&&s.length>=2?s:orig;
}
/* 详情页展示标题：只留正片名，不显示站源塞的尾巴
   - 人人：只取《》里面的片名
   - 云集：只取第一个竖杠（| / 丨 / ｜）前面的部分 */
function detailShowTitle(v,raw){
  const s=String(raw||'').trim();
  if(!s) return s;
  const sid=v&&(v.siteId||v.site||'');
  if(sid==='huban'){
    // 米字：只展示《》里的片名
    const m=s.match(/[《<「『【]([^》>」』】]{1,80})[》>」』】]/);
    if(m&&m[1].trim()) return m[1].trim();
    // 米字兜底：去掉 [夸克网盘] 前缀和（年份）后的尾巴
    return s.replace(/^\[[^\]]*\]/,'').replace(/^[\[【]?[^\]】]*(电影|电视剧|动漫|综艺|纪录片)[\]】]?/,'').replace(/（\d{4}）[\s\S]*$/,'').replace(/\(\d{4}\)[\s\S]*$/,'').trim()||s;
  }
  if(sid==='dyyjv'){
    const seg=s.split(/[丨｜|]/)[0].trim();
    return seg.length>=2?seg:s;
  }
  return s;
}
/* 弱图/占位图：站源默认蒙面、缺省封面等——当成无图，走 TMDB/跨站借图 */
function isWeakPic(u){
  if(!u)return true;
  const s=String(u).trim();
  if(!s||s==='null'||s==='undefined'||s==='none')return true;
  if(/data:image\/(?:gif|svg|png);base64,.{0,120}$/i.test(s))return true;
  if(/(?:placeholder|no[_-]?pic|noposter|default[_-]?(?:pic|cover|poster)|lazyload|blank\.(?:gif|png|jpg)|1x1\.(?:gif|png))/i.test(s))return true;
  if(/(?:logo|avatar|favicon|nopic|no[_-]?cover|default\.(?:jpg|png|webp)|load\.gif|loading\.(?:gif|png)|zwtp|nopic\.gif)/i.test(s))return true;
  if(/(?:\/static\/|\/template\/|\/assets\/|\/skin\/|\/images\/)(?:.*\/)?(?:default|cover|nopic|poster_default|noimg|lazy)/i.test(s))return true;
  if(/(?:ninja|mask|蒙面|touxiang|default_vod|vod_default|pic_default|cover_default|no[_-]?image|none_pic)/i.test(s))return true;
  try{
    const p=new URL(s,'https://x/').pathname||'';
    if(!p||p==='/'||p==='/#')return true;
  }catch(e){}
  return false;
}
/* 列表里同一 URL 出现多次 → 站源统一占位（蒙面图） */
function markSharedPlaceholderPics(list){
  if(!list||!list.length)return 0;
  const cnt=new Map();
  list.forEach(v=>{
    const p=v&&v.pic?String(v.pic).trim():'';
    if(!p||isWeakPic(p))return;
    cnt.set(p,(cnt.get(p)||0)+1);
  });
  let n=0;
  list.forEach(v=>{
    if(!v||!v.pic)return;
    if((cnt.get(v.pic)||0)>=2){ v.pic=''; n++; }
  });
  return n;
}
function posterPeerKey(v){
  if(!v||!v.title)return '';
  try{ return normName(toSimp(stripTitleNoise(v.title||'')))||''; }catch(e){ return ''; }
}
function stripHtmlTags(t){return String(t||'').replace(/<[^>]*>/g,'').trim()}
function cardFrom(el,base,site){
  let a=el.querySelector('a[href]')||el.closest('a[href]')||el,href=a.getAttribute('href')||'';
  let img=el.querySelector('img'),title=a.getAttribute('title')||img&&img.getAttribute('alt')||clean((el.querySelector('.module-item-title,.module-search-item-title,.video-title,.title,.card-tt')||{}).textContent)||clean(a.textContent);
  title=stripHtmlTags(title);   // 6V 等站搜索结果用 <font color='red'> 高亮关键词

  // 米字型：标题常带 [夸克网盘]国家电影《片名》（年份）类型 豆瓣x.x —— 只留《》内片名
  if(site&&site.id==='huban'){
    const raw=String(title||'');
    const m=raw.match(/《([^》]+)》/)||raw.match(/[「『【]([^」』】]+)[」』】]/);
    if(m) title=m[1].trim();
    else title=raw.replace(/^\[[^\]]*\]/,'').replace(/^[\[【]?[^\]】]*(电影|电视剧|动漫|综艺|纪录片)[\]】]?/,'').replace(/（\d{4}）[\s\S]*$/,'').replace(/\(\d{4}\)[\s\S]*$/,'').trim();
  }
  let picRaw=imgUrl(img&&(img.getAttribute('data-src')||img.getAttribute('data-original')||img.getAttribute('src'))||'');
  let pic=picRaw?abs(base,picRaw):'';
  // 先声明 remark，避免 TDZ
  let remark=clean((el.querySelector('.module-item-note,.module-search-item-note,.video-info,.note,.card-meta')||{}).textContent)||site.name;
  // bad.news：帖子卡片 data-tid → /t/id；封面优先 video poster / data-echo
  if(site&&site.id==='badnews'){
    const tid=(el.getAttribute&&el.getAttribute('data-tid'))||'';
    if(tid) href='/t/'+tid;
    else{
      const ta=el.querySelector('a[href*="/t/"]');
      if(ta) href=ta.getAttribute('href')||href;
    }
    let t='';
    const titleAs=[...el.querySelectorAll('a.title, h3 a, h3.title a')];
    for(const a0 of titleAs){
      const h0=String(a0.getAttribute('href')||'');
      if(/^\/tag\//.test(h0)||/^\/domain\//.test(h0)) continue; // 标签/来源链接不是标题
      const tt=clean(a0.textContent||'');
      if(tt && !/^Watch\s*video$/i.test(tt) && !/^twitter\.com$/i.test(tt)){ t=tt; break; }
    }
    if(!t){
      const h3=el.querySelector('h3.title, h3');
      t=clean((h3&&h3.textContent)||'');
      t=t.replace(/\bporn\b/ig,'').replace(/twitter\.com/ig,'').replace(/Watch\s*video/ig,'').trim();
    }
    if(!t){
      // bad.news 新版卡片无标题：用作者 + 时长拼一个可读标题，避免整卡被过滤
      const au=el.querySelector('a[href*="q-user:"] span.time, a[href*="q-user:"], .author');
      const dur=el.querySelector('.ct-time');
      const parts=[clean((au&&au.textContent)||''), clean((dur&&dur.textContent)||'')].filter(Boolean);
      t=parts.join(' · ')||(tid?('坏新闻 #'+tid):'');
    }
    if(t) title=t.slice(0,80);
    const v=el.querySelector('video[poster]');
    if(v&&v.getAttribute('poster')) pic=abs(base, v.getAttribute('poster'));
    if(!pic){
      const im=el.querySelector('img.lazy[data-echo],img[data-echo],img.lazy');
      if(im){
        const pr=imgUrl(im.getAttribute('data-echo')||im.getAttribute('data-src')||im.getAttribute('src')||'');
        if(pr) pic=abs(base,pr);
      }
    }
    const time=el.querySelector('time');
    if(time) remark=clean(time.textContent)||remark;
    const tag=el.querySelector('h4.label, a[href^="/tag/"]');
    if(tag){
      const tg=clean(tag.textContent||'');
      if(tg) remark=(tg+(remark?' · '+remark:'')).slice(0,40);
    }
  }
  // 麻豆社：WordPress excerpt — 标题在 h2，观看数在 .post-view
  if(site&&site.id==='madou'){
    const h2a=el.querySelector('h2 a[href]')||el.querySelector('h2');
    if(h2a){
      const t=clean(h2a.textContent||'');
      if(t) title=t;
      const href2=(h2a.getAttribute&&h2a.getAttribute('href'))||'';
      if(href2) href=href2;
    }
    const view=el.querySelector('.post-view');
    if(view) remark=clean(view.textContent)||remark;
  }

  // 放空有声书：a.item 内 序号 + 标题，.item-time / data-date 为更新时间
  if(site&&site.id==='fangkong'){
    const spans=[...el.querySelectorAll('span')].map(s=>clean(s.textContent)).filter(Boolean);
    let t='';
    for(const s of spans){
      if(s==='更新时间'||/^更新时间/.test(s)||/^\d{4}-\d{2}-\d{2}$/.test(s)||/^\d+$/.test(s)) continue;
      if(/更新时间/.test(s)) continue;
      t=s; break;
    }
    if(!t) t=clean(a.textContent||title).replace(/^\d+\s*/,'').replace(/更新时间[：:]?\s*[\d-]+/g,'').trim();
    title=t||title;
    const timeEl=el.querySelector('.item-time');
    if(timeEl) remark=clean(timeEl.textContent)||remark;
    else if(el.getAttribute&&el.getAttribute('data-date')) remark='更新时间：'+el.getAttribute('data-date');
  }
  // 米字：不显示右上角状态标签（分类/站名等）
  if(site&&site.id==='huban') remark='';
  // 标题再清一次「下载」等噪声（含 title/alt 混入的情况）
  const cleanTitle=stripTitleNoise(title.replace(/\s+/g,' ')).slice(0,60);
  return{
    title:cleanTitle,
    href:abs(base,href),
    pic,
    remark,
    siteId:site.id,
    siteName:site.name,
    quality:getQuality(cleanTitle+' '+remark),
    _noTmdb:!!(site&&site.noTmdb)
  }
}
// ====== 自动抓取站点真实分类 ======
function firstRealCat(cats){
  // 各站「剧集」命名不统一（剧集/电视剧/剧），有则默认锁在它上，不再锁到臻彩/热门
  const pref=(cats||[]).find(x=>x&&x[1]&&/剧集|电视剧/.test(x[1]));
  if(pref) return pref[0];
  const c=(cats||[]).find(x=>x[0]!=='history'&&x[0]!=='fav');
  return (c||cats[0]||['',''])[0]
}
// 二级分类（6V 等站）：一级只是分组（电影/剧集），真正请求落在子分类上
function catGroupOf(s,id){const g=(s&&s.catGroups)||{};for(const k in g){if((g[k]||[]).some(x=>x[0]===id))return k}return ''}
function resolveCat(s,id){const g=(s&&s.catGroups||{})[id];return (g&&g.length)?g[0][0]:id}
/** 锁定当前站第一个有效分类：切站源/空加载时保证有 tab 被选中且能拉到内容 */
function ensureActiveCatLocked(s){
  try{
    s=s||(typeof site==='function'?site():null);
    if(!s) return activeCat||'';
    const cats=(typeof effCats==='function')?effCats(s):((s.cats||[]).slice());
    if(!cats||!cats.length){ activeCat=activeCat||''; return activeCat; }
    const topIds=new Set(cats.map(function(c){ return c&&c[0]; }).filter(Boolean));
    const groups=(s.catGroups)||{};
    let ok=false;
    const cur=String(activeCat||'');
    if(cur){
      if(topIds.has(cur)) ok=true;
      else if((s.id==='miniyingshi'||s.type==='miniyingshi') && /^pl:/i.test(cur)) ok=true; // 迷你片单内浏览
      else {
        // 二级分类 id
        for(const k in groups){
          if((groups[k]||[]).some(function(x){ return x&&x[0]===cur; })){ ok=true; break; }
        }
      }
    }
    if(!ok){
      const first=(typeof firstRealCat==='function')?firstRealCat(cats):(cats[0]&&cats[0][0])||'';
      activeCat=(typeof resolveCat==='function')?resolveCat(s,first):first;
    }else if(topIds.has(cur) && groups[cur] && groups[cur].length){
      // 点在一级分组上 → 落到第一个子分类，避免空列表
      activeCat=groups[cur][0][0];
    }
    return activeCat;
  }catch(e){ return activeCat||''; }
}
function effCats(s){
  if(s&&s.id==='sese'&&!s._built){ try{ _buildSeseCats(); }catch(e){} }
  let cats=(CATS_CACHE[s.id]||s.cats||[]).slice();
  const mode=(typeof getNavMode==='function'&&getNavMode())||'dock';
  // 仅 id===history 视为本地观看记录；文案叫「最近」的真实页面分类（如旧 latest）不误伤
  const isHist=c=>c&&c[0]==='history';
  // 各站分类栏不再挂「观看记录」tab（避免和站点切换互相干扰）：
  // 顶栏模式自动加「最近」；底坞模式统一交给底部「最近观看」按钮（汇总全站记录，支持长按清空）。
  // 默认主页仍由 firstRealCat 跳过 history 锁定到第一个真实分类，互不冲突。
  if(mode==='top'){
    const idx=cats.findIndex(isHist);
    if(idx<0) cats=[['history','最近']].concat(cats);
    else if(idx>0){ const h=cats.splice(idx,1)[0]; cats.unshift(['history', h[1]||'最近']); }
  }else{
    // 底坞：各站分类栏去掉 history，统一放到底坞底部「最近观看」pill（汇总全站记录）
    cats=cats.filter(c=>!isHist(c));
  }
  // 短剧：整站随 IP 显隐；黄豆/黄果/黄雀/禁果均仅海外 IP 或 VPN 时显示
  if(s&&(s.id==='duanju'||s.type==='duanju')&&typeof _netShouldShowOverseas==='function'&&!_netShouldShowOverseas()){
    cats=cats.filter(c=>c&&c[0]!=='hd'&&c[0]!=='hga'&&c[0]!=='hq'&&c[0]!=='jg');
  }
  return cats;
}
// 从页面导航里解析出分类（苹果CMS 常见的 vodshow/vodtype/type/id 等链接）
function parseNavCats(d){
  const out=[],seen=new Set();
  const idFrom=(href)=>{
    let m;
    if(m=href.match(/\/vodshow\/(\d+)[-_\/.]/i))return m[1];
    if(m=href.match(/\/vodtype\/(\d+)/i))return m[1];
    if(m=href.match(/\/(?:type|show)\/id\/(\d+)/i))return m[1];
    if(m=href.match(/\/vod\/show\/id\/(\d+)/i))return m[1];
    if(m=href.match(/[?&](?:type|tid|id)=(\d+)/i))return m[1];
    if(m=href.match(/\/show\/(\d+)[-_\/.]/i))return m[1];
    // 宅男网盘等：/c/电影.html 中文分类名即 id
    if(m=href.match(/\/c\/([^\/?#]+?)(?:\.html)?(?:[?#]|$)/i)){
      try{return decodeURIComponent(m[1])}catch(e){return m[1]}
    }
    return '';
  };
  let anchors=[];
  const navSel=['.module-nav a','.stui-header__menu a','.nav-menu a','.navbar-nav a','.head-nav a','header nav a','#nav a','.nav a','.tb-nav a'];
  for(const sel of navSel){const els=d.querySelectorAll(sel);if(els.length){anchors=[...els];break}}
  if(!anchors.length)anchors=[...d.querySelectorAll('a[href]')];
  anchors.forEach(a=>{
    const href=a.getAttribute('href')||'';
    const id=idFrom(href);
    if(!id||seen.has(id))return;
    let name=clean(a.textContent);
    if(!name||name.length>8)return;
    if(/首页|排行|榜单|热门|最新|专题|留言|演员|明星|求片|公告|APP|下载|登录|注册|会员|搜索|关于|友情|链接/.test(name))return;
    seen.add(id);out.push([id,name]);
  });
  return out.slice(0,24);
}
// 切到某站时确保拿到真实分类（抓首页导航，按 siteId 缓存；失败回退硬编码）
function stripHuajuanPrefix(name){
  // 花卷站导航常写成「花卷电影」「花卷剧集」→ 统一去掉「花卷」只留类型名
  return String(name||'').replace(/^花卷\s*/,'').trim()||name;
}
async function ensureCats(s){
  if(CATS_CACHE[s.id])return CATS_CACHE[s.id];
  if(s.type==='maccms'){
    // 聚合真实分类（剧集类置顶→首页默认国产剧/电视剧）；浏览器无代理时聚合失败则回退仅「最新」
    try{
      const c=await maccmsCats(s);
      if(c&&c.length){ CATS_CACHE[s.id]=c; return c; }
    }catch(e){}
    const fb=[['latest','最新']]; CATS_CACHE[s.id]=fb; return fb;
  }
  if(s.type==='flarum'||s.type==='hdhive'||s.type==='miniyingshi'||s.noAutoCats){ CATS_CACHE[s.id]=s.cats; return s.cats; }
  if(s.id==='fangkong'||s.listStyle==='list'){ CATS_CACHE[s.id]=s.cats; return s.cats; }  // 放空等列表站：固定「最近」
  try{
    // 硬超时：分类探测只是「锦上添花」，不能因为首页请求慢/挂住就把整个站源切换卡死
    const r=await Promise.race([
      get(s,'/'),
      new Promise((_,rej)=>setTimeout(()=>rej(new Error('分类探测超时')),10000))
    ]);
    let cats=parseNavCats(doc(r.html));
    if(s.id==='huajuan'){
      cats=cats.map(c=>[c[0],stripHuajuanPrefix(c[1])]).filter(c=>c[1]);
    }
    if(cats.length>=2){
      const special=(s.cats||[]).filter(c=>c[0]==='history');
      const merged=special.concat(cats);
      CATS_CACHE[s.id]=merged;
      return merged;
    }
  }catch(e){}
  // 兜底：花卷硬编码分类也去掉「花卷」前缀
  let fallback=(s.cats||[]).slice();
  if(s.id==='huajuan') fallback=fallback.map(c=>[c[0],stripHuajuanPrefix(c[1])]);
  CATS_CACHE[s.id]=fallback;
  return fallback;
}
function renderTabs(){
  const row=$('#srcRow');
  if(!row)return;
  const _PAN_SITE_IDS=['wanou','muou','shandian','duoduo','zhainan','huajuan','dyyjv','xb6v','ouge','fangkong'];
  const _visSites=SITES.filter(s=>!s.hidden).sort((a,b)=>{
    const ga=a.type==='maccms'?0:(_PAN_SITE_IDS.indexOf(a.id)>=0?1:2);
    const gb=b.type==='maccms'?0:(_PAN_SITE_IDS.indexOf(b.id)>=0?1:2);
    return ga-gb;
  });
  const tabsHtml=_visSites.map(s=>`<button type="button" class="src-tab ${activeSite===s.id?'on':''}" data-id="${s.id}">${s.name}</button>`).join('');
  row.innerHTML=tabsHtml;
  // 顶栏模式专用站源横排：独立 class，避免继承底坞 .src-tab 收起态
  const rowTop=document.getElementById('srcRowTop');
  if(rowTop){
    rowTop.innerHTML=_visSites.map(s=>`<button type="button" class="src-tab-top ${activeSite===s.id?'on':''}" data-id="${s.id}">${s.name}</button>`).join('');
    rowTop.querySelectorAll('.src-tab-top').forEach(b=>{
      b.onclick=async(e)=>{
        e.stopPropagation();
        const same=b.dataset.id===activeSite;
        try{ closeNavPanels(); }catch(err){}
        if(same){
          // 同站：若正停在观看记录里，退出历史视图并回到本站默认分类（顶栏模式）
          if(_histMode || activeCat==='history' || activeCat==='history_all'){
            _histMode=false; _histRender=false;
            _catActive=true;
            const sSelf=site();
            page=1;
            try{ _searchGen++; _catGen++; _catSnapshot=null; }catch(err){}
            try{ const c0=firstRealCat(effCats(sSelf)); activeCat=(typeof resolveCat==='function')?resolveCat(sSelf,c0):c0; }
            catch(err){ activeCat=''; }
            try{ renderChips(); }catch(err){}
            loadCategory();
          }
          return;
        }
        _catActive=true;
        const targetId=b.dataset.id;
        const switchGen=++_siteSwitchGen;
        activeSite=targetId;
        try{ _histMode=false; }catch(err){}   // 切站源即离开历史视图，否则分类加载会被拦、仍停在观看记录
        try{ setMainScrollY(0); }catch(err){}
        renderTabs();
        try{ renderChipsSkeleton(); }catch(err){}
        try{ renderSkeleton(12); }catch(err){ try{ content.innerHTML=skeletonCards(12);}catch(_){}}
        const s=site();
        try{ await ensureCats(s); }catch(eC){}
        if(activeSite!==targetId || switchGen!==_siteSwitchGen) return;
        page=1;
        try{ ensureActiveCatLocked(s); }catch(eL){ activeCat=resolveCat(s,firstRealCat(effCats(s))); }
        renderChips();
        loadCategory();
      };
    });
  }

  /* ── 底坞收起/展开逻辑 ──
     收起态：点击整个坞 → 展开；展开态：点击某个 tab 切换站源 / 点击坞外 → 收起 */
  const _dock=document.getElementById('bottomDock');
  function collapse(){
    row.classList.remove('expanded');
    if(_dock)_dock.classList.remove('expanded');
    row.style.cursor='pointer';
    try{ if(typeof getNavMode==='function' && getNavMode()==='top' && typeof closeNavPanels==='function') closeNavPanels(); }catch(e){}
  }
  function expand(){
    row.classList.add('expanded');
    if(_dock)_dock.classList.add('expanded');
    row.style.cursor='default';
    // 让选中项滚入可视区
    const on=row.querySelector('.src-tab.on');
    if(on)try{on.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'})}catch(e){}
  }

  // 点击坞本体（收起态）→ 展开
  row.onclick=function(e){
    if(!row.classList.contains('expanded')){
      expand();
      e.stopPropagation();
      return;
    }
  };

  // 点击具体 tab（展开态）→ 切换站源 + 收起
  row.querySelectorAll('.src-tab').forEach(b=>b.onclick=async(e)=>{
    if(!row.classList.contains('expanded')){
      // 未展开：先展开，不切换
      expand();
      e.stopPropagation();
      return;
    }
    e.stopPropagation();
    if(b.dataset.id===activeSite){
      // 点「当前站」原本只收起坞。但若正停在观看记录里（进历史视图不改 activeSite），
      // 会被当成同站直接收起、页面还留在观看记录 → 这里显式退出历史视图、回到本站默认分类
      if(_histMode || activeCat==='history' || activeCat==='history_all'){
        _histMode=false; _histRender=false;
        collapse();
        _catActive=true;
        const sSelf=site();
        page=1;
        try{ _searchGen++; _catGen++; _catSnapshot=null; }catch(err){}
        try{ const c0=firstRealCat(effCats(sSelf)); activeCat=(typeof resolveCat==='function')?resolveCat(sSelf,c0):c0; }
        catch(err){ activeCat=''; }
        try{ renderChips(); }catch(err){}
        loadCategory();
        return;
      }
      collapse(); return;
    }
    _catActive=true;
    const targetId=b.dataset.id;
    const switchGen=++_siteSwitchGen;
    _reqGen++;   // 切源即作废上一个源所有在飞请求的状态栏更新
    activeSite=targetId;
    try{ _histMode=false; }catch(err){}   // 切站源即离开历史视图，否则点站源后仍停在观看记录
    collapse();            // 选完立刻收起
    renderTabs();          // 会重建 DOM，同时 collapse（默认不带 expanded）
    try{ if(typeof syncSearchPlaceholder==='function') syncSearchPlaceholder(); }catch(e){}
    renderChipsSkeleton();
    try{renderSkeleton(12)}catch(eSk){content.innerHTML='<div class="empty is-loading">加载中…</div>';}
    const s=site();
    try{ await ensureCats(s); }catch(eC){}
    // 等待期间又切了别的站 → 丢弃
    if(activeSite!==targetId || switchGen!==_siteSwitchGen) return;
    page=1;
    try{ ensureActiveCatLocked(s); }catch(eL){ activeCat=resolveCat(s,firstRealCat(effCats(s))); }
    renderChips();
    loadCategory();
  });

  // 点击坞外 → 收起（联体胶囊内的分隔线/搜索按钮不算坞外）
  const dock=document.getElementById('bottomDock');
  function outsideClick(e){
    if(!row.classList.contains('expanded'))return;
    if(!(dock||row).contains(e.target)){ collapse(); }
  }
  // 页面滚动 / 主区域滑动时自动收起（未选站源也收起；站源条内横向滑不收）
  function onPageScrollCollapse(e){
    if(!row.classList.contains('expanded')) return;
    const t=e&&e.target;
    // 站源条自身横向滚动不触发收起
    if(t&&(t===row||row.contains(t))) return;
    collapse();
  }
  function onTouchMoveCollapse(e){
    if(!row.classList.contains('expanded')) return;
    if((dock||row).contains(e.target)) return;
    collapse();
  }
  // 移除旧监听，防止叠加
  if(row._outsideClick) document.removeEventListener('click',row._outsideClick,true);
  if(row._scrollCollapse){
    window.removeEventListener('scroll',row._scrollCollapse,{capture:true});
  }
  if(row._touchCollapse) document.removeEventListener('touchmove',row._touchCollapse,{capture:true});
  row._outsideClick=outsideClick;
  row._scrollCollapse=onPageScrollCollapse;
  row._touchCollapse=onTouchMoveCollapse;
  document.addEventListener('click',outsideClick,true);
  window.addEventListener('scroll',onPageScrollCollapse,{passive:true,capture:true});
  document.addEventListener('touchmove',onTouchMoveCollapse,{passive:true,capture:true});
}
// 搜索代际计数器：每次「离开搜索结果页」就 +1，让仍在后台跑的旧搜索结果晚到也不会再去刷新当前页面
let _searchGen=0,_catGen=0;
/* 瞬时滚动到横滑容器可视区（就近原则，不用 smooth，避免与手指惯性抢滚动）
   修复：原先无条件把激活 chip 居中，导致首屏第一个分类（如「玩偶电影」）
   的左侧留白被顶出屏幕边缘（贴边裁切）。现改为：已完全可见则不滚动，
   只有超出可视区时才就近滚回，不再强制居中。 */
function centerChipInScroller(el){
  if(!el) return;
  let scroller=el.parentElement;
  while(scroller && scroller!==document.body){
    try{
      const st=getComputedStyle(scroller);
      if(/(auto|scroll)/.test(st.overflowX) && scroller.scrollWidth>scroller.clientWidth+1) break;
    }catch(e){ break; }
    scroller=scroller.parentElement;
  }
  if(!scroller || scroller===document.body) return;
  try{
    const er=el.getBoundingClientRect();
    const sr=scroller.getBoundingClientRect();
    const pad=6; /* 余量需小于容器左内边距 max(var(--gap),10px)，避免误滚动 */
    /* 已完全可见（含余量）→ 不滚动，保持首屏左侧留白完整 */
    if(er.left>=sr.left+pad && er.right<=sr.right-pad) return;
    /* 就近滚动：哪边超出就只滚回哪边 */
    if(er.left<sr.left+pad){
      scroller.scrollLeft += er.left-(sr.left+pad);
    }else{
      scroller.scrollLeft += er.right-(sr.right-pad);
    }
  }catch(e){}
}
/* iOS 风格横滑：锁定横向后接管手势 → 跟手 + 边缘橡皮筋 + 松手惯性衰减 */
function attachIOSLikeHScroll(scroller){
  if(!scroller || scroller._iosHScroll) return;
  scroller._iosHScroll=true;
  let ox=0, oy=0, oScroll=0, lastX=0, lastT=0, vx=0;
  let locked=null, rubber=0, raf=0, moving=false;
  const maxScroll=()=>Math.max(0, scroller.scrollWidth-scroller.clientWidth);
  const layer=()=>{
    // 优先平移内部 .chips；subchips 无包裹时给自身加一层偏移
    return scroller.querySelector('.chips') || scroller;
  };
  const setRubber=(v)=>{
    rubber=v;
    const el=layer();
    el.style.willChange='transform';
    el.style.transform=v?('translate3d('+v+'px,0,0)'):'';
  };
  const springRubber=()=>{
    if(!rubber){
      const el=layer();
      el.style.transform='';
      el.style.transition='';
      return;
    }
    const el=layer();
    const from=rubber;
    rubber=0;
    el.style.transition='transform .42s cubic-bezier(0.22,1,0.36,1)';
    el.style.transform='translate3d(0,0,0)';
    const done=()=>{
      el.style.transition='';
      el.style.transform='';
      el.style.willChange='';
      el.removeEventListener('transitionend', done);
    };
    el.addEventListener('transitionend', done);
    setTimeout(done, 480);
  };
  const momentum=()=>{
    cancelAnimationFrame(raf);
    // vx: px/ms，手指右滑为正 → scrollLeft 应减小 → 速度取反
    let v=-vx*16.67; // 换算约每帧位移
    if(Math.abs(v)<0.45 && !rubber){ springRubber(); return; }
    if(rubber){ springRubber(); }
    let prev=performance.now();
    const tick=(now)=>{
      const dt=Math.min(34, now-prev); prev=now;
      const max=maxScroll();
      let next=scroller.scrollLeft + v*(dt/16.67);
      if(next<0){ next=0; v=0; }
      else if(next>max){ next=max; v=0; }
      scroller.scrollLeft=next;
      // 接近 iOS 的指数摩擦
      v*=Math.pow(0.955, dt/16.67);
      if(Math.abs(v)>0.3) raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
  };
  scroller.addEventListener('touchstart',function(e){
    if(e.touches.length!==1) return;
    cancelAnimationFrame(raf);
    const t=e.touches[0];
    ox=t.clientX; oy=t.clientY; oScroll=scroller.scrollLeft;
    lastX=ox; lastT=performance.now(); vx=0;
    locked=null; moving=true; rubber=0;
    const el=layer();
    el.style.transition='';
    el.style.transform='';
  },{passive:true});
  scroller.addEventListener('touchmove',function(e){
    if(!moving || e.touches.length!==1) return;
    const t=e.touches[0];
    const dx=t.clientX-ox, dy=t.clientY-oy;
    if(locked==null && (Math.abs(dx)>5||Math.abs(dy)>5)){
      locked=Math.abs(dx)>Math.abs(dy)*1.1 ? 'h' : 'v';
    }
    if(locked!=='h') return;
    // 接管横向，避免与原生滚动叠加速度
    if(e.cancelable) e.preventDefault();
    const now=performance.now();
    const dt=now-lastT;
    if(dt>0){
      const inst=(t.clientX-lastX)/dt;
      vx=0.75*vx + 0.25*inst;
    }
    lastX=t.clientX; lastT=now;
    const max=maxScroll();
    let next=oScroll-dx;
    if(next<0){
      const over=-next;
      const resist=over/(1+over/56); // 越拉越难，Q 弹感
      scroller.scrollLeft=0;
      setRubber(resist);
    }else if(next>max){
      const over=next-max;
      const resist=over/(1+over/56);
      scroller.scrollLeft=max;
      setRubber(-resist);
    }else{
      scroller.scrollLeft=next;
      setRubber(0);
    }
  },{passive:false});
  scroller.addEventListener('touchend',function(){
    if(!moving) return;
    moving=false;
    if(locked==='h') momentum();
    else springRubber();
    locked=null;
  },{passive:true});
  scroller.addEventListener('touchcancel',function(){
    moving=false; locked=null; cancelAnimationFrame(raf); springRubber();
  },{passive:true});
}
function bindNavHScrolls(){
  try{
    const a=document.getElementById('navFilter');
    const b=document.getElementById('chipsSub');
    if(a) attachIOSLikeHScroll(a);
    if(b) attachIOSLikeHScroll(b);
  }catch(e){}
}
function renderChips(){
  let s=site();
  const cats=effCats(s);
  // 历史/最近观看视图：activeCat 是 history(_all)，不能锁回第一个真实分类，
  // 否则卡片渲染与「新增/删除后自动刷新」的判定都会错乱。
  const _inHist=(_histMode||activeCat==='history'||activeCat==='history_all');
  // 无匹配 tab 时强制锁到第一个有效分类（切站源空加载根因）
  try{ if(!_inHist) ensureActiveCatLocked(s); }catch(e0){
    if(!activeCat&&cats[0]) activeCat=resolveCat(s,cats[0][0]);
  }
  const grp=catGroupOf(s,activeCat);
  const inMysPlaylist=(s&&(s.id==='miniyingshi'||s.type==='miniyingshi')&&/^pl:/i.test(String(activeCat||'')));
  chips.innerHTML=cats.map(c=>{
    const hasSub=!!(s.catGroups&&s.catGroups[c[0]]);
    const isActive=(activeCat===c[0]||grp===c[0])||(inMysPlaylist&&c[0]==='playlist');
    return `<button class="chip ${isActive?'active':''}${hasSub?' has-sub':''}" data-id="${c[0]}" data-grp="${hasSub?c[0]:''}">${c[1]}</button>`;
  }).join('');
  chips.querySelectorAll('.chip').forEach(b=>{
    b.onclick=(e)=> onChipClick(e, b);
  });
  // 父分组 chip：若当前选中的分类属于它的二级 → 加 drop-open 高亮三角
  const parentGrp=catGroupOf(s,activeCat);
  chips.querySelectorAll('.chip.has-sub').forEach(b=>{
    b.classList.toggle('drop-open', b.dataset.grp===parentGrp);
  });
  let act=chips.querySelector('.chip.active');
  // 仍无高亮：兜底点亮第一个芯片并同步 activeCat（历史视图跳过，避免把 activeCat 改掉）
  if(!act && !_inHist && !inMysPlaylist && cats[0]){
    activeCat=resolveCat(s,cats[0][0]);
    const g2=catGroupOf(s,activeCat);
    chips.innerHTML=cats.map(c=>{
      const hasSub=!!(s.catGroups&&s.catGroups[c[0]]);
      return `<button class="chip ${(activeCat===c[0]||g2===c[0])?'active':''}${hasSub?' has-sub':''}" data-id="${c[0]}" data-grp="${hasSub?c[0]:''}">${c[1]}</button>`;
    }).join('');
    chips.querySelectorAll('.chip').forEach(b=>{
      b.onclick=(e)=> onChipClick(e, b);
    });
    act=chips.querySelector('.chip.active');
  }
  if(act) requestAnimationFrame(function(){ centerChipInScroller(act); });
  renderSubChips(s, catGroupOf(s,activeCat));
  // 色色入口：二级站点行下面直接常显当前站的二级分类行（不自动收起），点站切换分类
  if(s&&s.id==='sese'){ const row=$('#chipsSub'); if(row&&row.innerHTML){ row.hidden=false; row.classList.add('show'); stopSubRowTimer(); } }
  bindNavHScrolls();
  // 左侧站点面板刷新（分类保留在顶部 chips 横滑）
  applyCatPanelMode();
}
// 二级分类行：只在当前站源、当前分组有子分类时出现
function renderSubChips(s,grp){
  const row=$('#chipsSub'); if(!row)return;
  const items=(s&&s.catGroups&&grp)?(s.catGroups[grp]||[]):[];
  if(!items.length){ row.hidden=true; row.innerHTML=''; stopSubRowTimer(); return; }
  const cur=activeCat;
  // 二级分类渲染进内联滑动行（#chipsSub），取代原下拉面板
  row.innerHTML=items.map(c=>`<button type="button" class="chip ${cur===c[0]?'active':''}" data-id="${c[0]}" data-grp="${grp}">${c[1]}</button>`).join('');
  row.querySelectorAll('.chip').forEach(b=>{
    b.onclick=(e)=>{
      e.stopPropagation();
      activateCategory(b.dataset.id);
      hideSubRow();                          // 选中二级后立即收起滑动行
    };
  });
}
// ===== 二级分类：内联滑动行（取代原下拉面板）=====
// 点带二级的顶部分类 → 二级在下方一行横向滑出，停留数秒后自动收起；
// 点当前已选分类可手动收起/展开，选中二级或点空白处即收起。
let _subRowTimer=null;
function onChipClick(e, b){
  e.stopPropagation();
  const sv=site();
  const hasSub=b.classList.contains('has-sub');
  const g=b.dataset.grp;
  if(hasSub && sv.catGroups && sv.catGroups[g] && sv.catGroups[g].length){
    if(b.classList.contains('active')){
      toggleSubRow();                       // 点当前已选分类：切换显隐
    }else{
      activateCategory(b.dataset.id);       // 切换分类（renderChips 会刷新二级内容）
      showSubRow();                         // 滑出二级行 + 启动延时收起
    }
  }else{
    activateCategory(b.dataset.id);
    hideSubRow();
  }
}
function showSubRow(){
  const row=$('#chipsSub'); if(!row) return;
  row.hidden=false;
  void row.offsetWidth;                     // 强制 reflow，确保过渡生效
  row.classList.add('show');
  startSubRowTimer();
  document.removeEventListener('click', _subRowOutside, true);
  setTimeout(()=>document.addEventListener('click', _subRowOutside, true), 0);
}
function hideSubRow(){
  const row=$('#chipsSub'); if(!row) return;
  stopSubRowTimer();
  document.removeEventListener('click', _subRowOutside, true);
  row.classList.remove('show');
  setTimeout(()=>{ if(row && !row.classList.contains('show')) row.hidden=true; }, 320);
}
function toggleSubRow(){
  const row=$('#chipsSub'); if(!row) return;
  if(row.classList.contains('show') && !row.hidden) hideSubRow();
  else showSubRow();
}
function startSubRowTimer(){
  stopSubRowTimer();
  _subRowTimer=setTimeout(hideSubRow, 3500);  // 滑出后延时收起
}
function stopSubRowTimer(){ if(_subRowTimer){ clearTimeout(_subRowTimer); _subRowTimer=null; } }
function _subRowOutside(e){
  const row=$('#chipsSub');
  const nav=document.getElementById('navMain');
  if(!row || row.hidden || !row.classList.contains('show')) return;
  if(row.contains(e.target)) return;
  if(nav && nav.contains(e.target)) return;
  hideSubRow();
}
// 切换分类（点击胶囊 / 左右滑动都走这里）。slideDir：'l' 右滑出现下一类，'r' 左滑出现上一类
function activateCategory(id,slideDir){
  if(id==null)return;
  _catActive=true;
  id=resolveCat(site(),id);   // 分组（电影/剧集）→ 第一个子分类，避免出现空列表
  activeCat=id;page=1;_pendingSlide=slideDir||null;
  _histMode=(id==='history'||id==='history_all');
  renderChips();
  try{ setMainScrollY(0); }catch(e){}
  if(window._backTopReset) try{ _backTopReset(); }catch(e){}
  if(id==='history'||id==='history_all'){
    _searchGen++;_catGen++;_catSnapshot=null;
    renderHistView();
    try{ syncHistoryPill(); }catch(e){}
  }
  else if(id==='fav'){_searchGen++;_catGen++;_catSnapshot=null;activeCat=resolveCat(site(),firstRealCat(effCats(site())));renderChips();loadCategory();try{syncHistoryPill()}catch(e){}return}
  else { loadCategory(); try{syncHistoryPill()}catch(e){} }
}
// 渲染卡片：右上角显示站源抓取的更新状态（取代原收藏按钮），收藏态用整卡描边表示
// 左下角站源角标：仅聚合搜索出来的卡片显示（由 renderGrid 渲染期间置 _aggSearchRender），
// 普通分类浏览/历史/收藏卡片不再显示站源名称——整屏同源时那是冗余信息。
let _aggSearchRender=false;
function card(v,i){
  // 右上角只保留画质信息（4K / 1080P / HDR 等），更至N集、完结、分类等一律不显示
  function pickQualityBadge(item){
    if(!item) return '';
    const blob=[item.quality,item.title,item.remark]
      .concat((item.sources||[]).flatMap(s=>[s.quality,s.title,s.remark]))
      .filter(Boolean).join(' ');
    // 只取分辨率 + 动态范围，去掉编码/封装等非画质词
    let tags=[];
    try{
      const raw=String((typeof extractQualityFromName==='function'&&extractQualityFromName(blob))||'');
      tags=raw.split(/\s*[·|]\s*/).map(s=>s.trim()).filter(Boolean)
        .filter(t=>/^(8K|4K|1440P|1080P|720P|480P|HDR10\+?|HDR|杜比视界)$/i.test(t));
    }catch(e){}
    if(!tags.length && typeof getQuality==='function'){
      const q=getQuality(blob);
      if(q) tags=[q];
    }
    return tags.slice(0,2).join(' ');
  }
  const st = (v.siteId==='huban') ? '' : pickQualityBadge(v);
  const statusTag = st ? `<span class="status-badge" title="${esc(st)}">${esc(st)}</span>` : '';
  // 聚合时同一资源常被多个站收录（它们被合并进 v.sources）。
  // badge 显示「N 站」，标题下方再完整列出所有来源站名，让用户一眼看到资源有多全。
  const siteNames = v.sources ? [...new Set(v.sources.map(x=>x.siteName).filter(Boolean))] : [v.siteName].filter(Boolean);
  const multi = siteNames.length>1;
  const badgeText = multi ? (siteNames.length+'站') : (siteNames[0]||v.siteName||'');
  const srcLine = multi ? `<div class="srcline">${esc(siteNames.join(' · '))}</div>` : '';
  // 左下角站源角标只随聚合搜索结果出现，普通卡片不输出
  const badgeHtml = _aggSearchRender ? `<span class="badge">${esc(badgeText)}</span>` : '';
  // 历史/最近观看视图：卡片右上角给一个「删除这条记录」按钮
  const _isHistCard = _histRender || activeCat==='history' || activeCat==='history_all';
  const histDel = _isHistCard
    ? '<button class="hist-del" type="button" aria-label="删除这条记录" title="删除这条记录">×</button>' : '';
  // 历史视图：显示看到第几集（进度随播放实时写入 historyList，进页面即最新）
  let _epName = String(v._lastEpName||'').trim();
  if(!_epName && v._lastEpIndex!=null) _epName='第'+(Number(v._lastEpIndex)+1)+'集';
  const histEp = (_isHistCard && _epName)
    ? '<div class="hist-ep">看到 '+esc(_epName.replace(/^看到/,''))+'</div>' : '';
  return`
<article class="card" data-i="${i}" data-href="${esc(v.href)}">
  <div class="poster">
    ${(function(){
      const isHg=!!(v._hgEncCover||v.siteId==='huangguoai'||(v.href&&String(v.href).indexOf('huangguoai://')===0));
      const enc=v._sitePic||v._hgPosterEnc||v.pic||'';
      if(isHg&&enc&&!/^blob:/i.test(enc)&&!/^data:/i.test(enc)){
        // 先不挂加密地址（会裂图），等解密后由 huangguoaiHydrateCovers 写入
        return '<img loading="lazy" referrerpolicy="no-referrer" data-hg-poster="'+esc(enc)+'" style="opacity:0" onload="window._posterOk&&window._posterOk(this)" onerror="window._posterFail&&window._posterFail(this)">';
      }
      if(v.pic){
        const needGate=!!(v.siteId==='cg57'||v._chigua57Id||/chigua\.media/i.test(String(v.pic||'')));
        if(needGate){
          let src=v.pic;
          try{ src=(typeof chigua57GateUrl==='function'?chigua57GateUrl(v.pic,'image/*,*/*'):v.pic); }catch(eG){}
          // data-cg57-src 保留原地址，供 fm 就绪后二次代理
          return '<img loading="lazy" referrerpolicy="origin" data-cg57-src="'+esc(v.pic)+'" src="'+esc(src)+'" onload="window._posterOk&&window._posterOk(this)" onerror="window._posterFail&&window._posterFail(this)">';
        }
        if(v.siteId==='cg51'||v._chigua51Id){
          // 51吃瓜封面 CDN 返回 binary/octet-stream，<img> 直连拒显 → data-cg51-src 走 fetch+Blob 水合
          // 不用 loading="lazy"：加载时机由 chigua51HydrateAll（视口内立即 + IO）精确管理，
          // lazy 会把「已设好 blob src 但还在视口外」的图拦着不发请求，与预载策略相悖
          return '<img referrerpolicy="no-referrer" data-cg51-src="'+esc(v.pic)+'" onload="window._posterOk&&window._posterOk(this)" onerror="window._posterFail&&window._posterFail(this)">';
        }
        if(v._jable||v._av123||v._pornhub||v._xnxx||v._xhamster||v._picReferer){
          // Jable/123AV/Pornhub/XNXX 封面在海外 CDN，国内直连不通：App 壳走 fm.res，浏览器经采集代理输出
          let src=v.pic;
          try{
              const _ref=v._picReferer||(v._jable?'https://jable.tv/':v._av123?'https://123av.com/':v._pornhub?'https://www.pornhub.com/':v._xhamster?'https://xhamster.com/':'https://www.xnxx.com/');
              src=(typeof adult4GateUrl==='function'?adult4GateUrl(v.pic,_ref):v.pic)||v.pic;
          }catch(eG){}
          return '<img loading="lazy" referrerpolicy="no-referrer" data-adult4-src="'+esc(v.pic)+'" src="'+esc(src)+'" onload="window._posterOk&&window._posterOk(this)" onerror="window._posterFail&&window._posterFail(this)">';
        }
        return '<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(v.pic)+'" onload="window._posterOk&&window._posterOk(this)" onerror="window._posterFail&&window._posterFail(this)">';
      }
      return '<div class="noimg">溜溜</div>';
    })()}
    ${statusTag}
    ${badgeHtml}
    ${histDel}
    <span class="source-badge"></span>
  </div>
  <div class="meta">
    <div class="name">${esc(stripTitleNoise(v.title||''))}</div>
    ${srcLine}
    ${histEp}
  </div>
</article>`
}

// 类别骨架屏：分类尚未就绪（切站源/换域名/首启）时占住 chips 行，宽度伪随机分布更自然
function renderChipsSkeleton(n){
  n = n || 8;
  var html = '';
  var widths = [58, 44, 66, 50, 72, 44, 58, 50, 66, 44];   // 与真实胶囊宽度接近，首条略宽
  for(var i=0;i<n;i++){
    var w = widths[i % widths.length];
    html += '<span class="skel-chip" style="width:'+w+'px"></span>';
  }
  chips.innerHTML = html;
  var _sr=document.getElementById('chipsSub'); if(_sr){_sr.hidden=true;_sr.innerHTML='';}
}
function renderSkeleton(n){
  n = Math.max(6, Math.min(n || 12, 21));
  var html = '<div class="grid skeleton-grid" aria-busy="true" aria-label="加载中">';
  for(var i=0;i<n;i++){
    html += '<div class="skel-card"><div class="skel-poster"></div><div class="skel-meta"><div class="skel-line"></div><div class="skel-line short"></div></div></div>';
  }
  html += '</div>';
  content.innerHTML = html;
}

function renderListRows(list){
  return list.map((v,i)=>{
    const num=i+1;
    const time=v.remark||'';
    return `<div class="list-row" data-i="${i}" role="button" tabindex="0">
  <div class="list-row-top"><span class="list-num">${num}</span><span class="list-title">${esc(stripTitleNoise(v.title||''))}</span></div>
  ${time?`<div class="list-time">${esc(time)}</div>`:''}
</div>`;
  }).join('');
}

// 卡片/列表行点击：事件委托（content 上只绑一次，按 data-i 查 last），
// 取代旧实现里每次整屏渲染 + 每次追加都 querySelectorAll 全量重绑 onclick 的 O(n²) 开销
function _markImgLoaded(img){
  const done=()=>img.classList.add('loaded');
  if(img.complete&&img.naturalWidth) done();
  else{ img.addEventListener('load',done,{once:true}); img.addEventListener('error',done,{once:true}); }
}
function _onContentActivate(e){
  const isKey=e.type==='keydown';
  // 历史视图：卡片右上角「×」= 删除该条记录（不进详情）
  if(!isKey && e.target && e.target.closest){
    const del=e.target.closest('.hist-del');
    if(del){
      e.stopPropagation(); e.preventDefault();
      const cEl=del.closest('.card')||del.closest('.list-row');
      const i=parseInt(cEl&&cEl.dataset?cEl.dataset.i:NaN);
      const v=(!isNaN(i)&&last)?last[i]:null;
      if(v){ deleteHistory(v); toast('已删除该条记录'); }
      else{ try{ cEl.remove(); }catch(e2){} }
      return;
    }
  }
  const t=isKey?e.target:(e.target&&e.target.closest?e.target.closest('.card,.list-row'):null);
  if(!t) return;
  if(isKey && !(e.key==='Enter'||e.key===' ')) return;
  if(isKey) e.preventDefault();
  const i=parseInt(t.dataset.i);
  if(isNaN(i)) return;
  const v=last[i];
  if(v&&v._mysPlaylist&&v._mysPlaylistId){
    try{
      const pid='pl:'+v._mysPlaylistId;
      _catActive=true;
      activeCat=pid;
      page=1;
      _pendingSlide=null;
      try{ renderChips(); }catch(eC){}
      try{ setMainScrollY(0); }catch(eS){}
      if(typeof loadCategory==='function') loadCategory();
      else if(typeof activateCategory==='function') activateCategory(pid);
      try{ if(status) status.textContent='片单 · '+(v.title||''); }catch(eT){}
    }catch(e){
      console&&console.warn&&console.warn('[mys playlist]',e);
    }
    return;
  }
  if(v) openDetail(v);
}
function _ensureContentDelegation(){
  if(!content||content._cardDelegated) return;
  content.addEventListener('click',_onContentActivate);
  content.addEventListener('keydown',_onContentActivate);
  content._cardDelegated=true;
}

/* ===================== 无限滚动：预加载版 =====================
   旧实现的问题：哨兵只在「进入视口前 120px」时拉下一页，用户基本每次都能滑到
   正在请求的那段空白，于是出现「卡一下 → 出内容」的顿挫感；而且追加完如果哨兵
   仍留在视口内，IntersectionObserver 因相交状态没变化不会再回调，会直接卡住。

   新实现：
   1) 预取距离 = 2 屏起步，并按滚动速度动态放大（最高 4.5 屏），滑得越快提前越多；
   2) 滚动监听（rAF 节流）+ 大 rootMargin 哨兵双保险，任一命中都触发一次检查；
   3) 每次追加完立刻复检，底部缓冲没补满就继续往下预取，短页/快滑都能一直有货；
   4) 底部常驻提示条：预取中转圈、到底给终态、失败给可点击重试；
   5) 按 href 去重：源站越界后常把最后一页重复返回，不去重会无限灌重复卡片。
   ============================================================ */
const _inf={
  gen:0,          // 代际号：切分类/重渲染即 +1，让在飞的旧请求作废
  armed:false,    // 是否允许加载（首屏延迟武装，避免刚渲染完又立刻拉一页）
  loading:false,
  finished:false, // 已到底
  fails:0,        // 连续失败次数，用于退避
  nextRetryAt:0,
  chain:0,        // 连续自动预取次数（防短页无限连拉）
  startAt:0, moved:0, lastY:0, lastT:0, v:0,
  raf:0, rafScroll:0, obs:null, onScroll:null, armTimer:null
};
function teardownInfiniteScroll(){
  const I=_inf;
  I.gen++;                                  // 作废所有在飞请求
  I.armed=false; I.loading=false; I.finished=false;
  I.fails=0; I.nextRetryAt=0; I.chain=0;
  I.v=0; I.moved=0; I.lastT=0;
  if(I.obs){try{I.obs.disconnect()}catch(e){} I.obs=null}
  if(I.onScroll){
    try{
      window.removeEventListener('scroll',I.onScroll,{capture:true});
      window.removeEventListener('resize',I.onScroll);
    }catch(e){}
    I.onScroll=null;
  }
  if(I.armTimer){clearTimeout(I.armTimer);I.armTimer=null}
  if(I.raf){cancelAnimationFrame(I.raf);I.raf=0}
  if(I.rafScroll){cancelAnimationFrame(I.rafScroll);I.rafScroll=0}
  // 兼容旧引用
  if(window._infiniteObs){try{window._infiniteObs.disconnect()}catch(e){} window._infiniteObs=null}
  if(window._infiniteArmTimer){clearTimeout(window._infiniteArmTimer);window._infiniteArmTimer=null}
}
function _infSentinel(){ return document.getElementById('infiniteSentinel'); }
// 主流容器是 #content（overflow-y:auto），拿不到时退化到 document
function _infMetrics(){
  let st=0,vh=0,sh=0;
  if(content){ st=content.scrollTop||0; vh=content.clientHeight||0; sh=content.scrollHeight||0; }
  if(!vh){
    vh=window.innerHeight||document.documentElement.clientHeight||0;
    st=window.scrollY||document.documentElement.scrollTop||0;
    sh=Math.max(document.documentElement.scrollHeight||0,(document.body&&document.body.scrollHeight)||0);
  }
  return {vh:vh||1, rest:Math.max(0,sh-st-vh)};
}
function _infThreshold(vh){
  const I=_inf;
  if(Date.now()-I.lastT>400) I.v=0;                    // 停手了就把速度衰减掉
  const base=vh*2;                                     // 至少提前 2 屏开始预取
  const fast=Math.min(vh*4.5, base+Math.abs(I.v||0)*vh*1.1);  // 滑得快 → 提前更多
  return Math.max(420, base, fast);
}
function _infHint(state){
  const el=_infSentinel(); if(!el) return;
  if(state==='loading'){
    el.innerHTML='<div class="inf-hint"><span class="inf-spin"></span><span>正在加载更多…</span></div>';
  }else if(state==='end'){
    el.innerHTML='<div class="inf-hint">— 已经到底了 —</div>';
  }else if(state==='error'){
    el.innerHTML='<div class="inf-hint is-error"><span>这一页没加载出来</span><span class="inf-retry" role="button" tabindex="0">点此重试</span></div>';
    const btn=el.querySelector('.inf-retry');
    if(btn){
      const retry=()=>{ _inf.fails=0; _inf.nextRetryAt=0; _infMaybe('retry'); };
      btn.onclick=retry;
      btn.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();retry()}};
    }
  }else{
    el.innerHTML='';
  }
}
// 统一的「要不要再拉一页」判断，多处触发源共用，靠 loading/gen 保证幂等
function _infMaybe(reason){
  const I=_inf;
  if(!I.armed||I.loading||I.finished) return;
  if(!content||content.dataset.mode!=='category') return;
  const isUser=(reason==='scroll'||reason==='retry');
  if(isUser) I.chain=0;
  else if(I.chain>=8) return;                          // 连续自动预取上限
  if(Date.now()<I.nextRetryAt) return;
  const m=_infMetrics();
  if(m.rest<=_infThreshold(m.vh)){
    if(!isUser) I.chain++;
    _infLoad();
  }
}
// 追加新页后的海报增强：推迟到浏览器空闲帧执行，避免 TMDB 解析 + 图片替换抢在滚动帧里造成掉帧
function _infEnhance(list,startOffset){
  const run=()=>{ if(content&&content.dataset.mode==='category') enhanceGridPosters(list,startOffset); };
  if(typeof requestIdleCallback==='function'){ try{ requestIdleCallback(run,{timeout:1600}); return; }catch(e){} }
  run();
}
function _infLoad(){
  const I=_inf;
  if(I.loading||I.finished) return;
  const gen=I.gen;
  I.loading=true;
  _infHint('loading');
  const curPage=page, catAtStart=activeCat, siteAtStart=activeSite;
  page++;
  const s=site();
  fetchCatList(s,activeCat,page).then(newList=>{
    if(gen!==I.gen) return;                            // 期间切了分类/重渲染 → 作废
    if(activeCat!==catAtStart||activeSite!==siteAtStart){ page=curPage; I.loading=false; return; }
    if(!newList||!newList.length){ I.loading=false; I.finished=true; _infHint('end'); return; }
    // 去重：href + 站内 id（黄果/吃瓜等同站翻页偶发重复）
    const seen=new Set();
    function _itemKey(x){
      if(!x) return '';
      if(x._huangguoaiId) return 'hg:'+x._huangguoaiId;
      if(x._chigua57Id) return 'cg:'+x._chigua57Id;
      if(x._chigua51Id) return 'cg51:'+x._chigua51Id;
      if(x._huangdouVodId) return 'hd:'+x._huangdouVodId;
      return x.href||'';
    }
    last.forEach(x=>{ const k=_itemKey(x); if(k) seen.add(k); if(x&&x.href) seen.add(x.href); });
    const fresh=[];
    for(const x of newList){
      if(!x) continue;
      const k=_itemKey(x);
      if((k&&seen.has(k))||(x.href&&seen.has(x.href))) continue;
      if(k) seen.add(k);
      if(x.href) seen.add(x.href);
      fresh.push(x);
    }
    if(!fresh.length){ I.loading=false; I.finished=true; _infHint('end'); return; }
    I.fails=0;
    const startIdx=last.length;
    last=[...last,...fresh];
    const grid=content.querySelector('.grid');
    if(grid){
      grid.insertAdjacentHTML('beforeend',fresh.map((v,i)=>card(v,startIdx+i)).join(''));
      // 只给「本次新增」的卡绑图片加载态：grid.children 前 startIdx 张是旧的，切片即可，
      // 避免随页数增长退化成 O(n²)；卡片点击统一走 content 上的事件委托
      try{
        Array.from(grid.children).slice(startIdx).forEach(c=>{ const img=c.querySelector('img'); if(img) _markImgLoaded(img); });
      }catch(e){}
      _infEnhance(fresh,startIdx);
      // 黄果加密封面：翻页追加后必须再解密，否则第2页起只有占位无图
      try{
        if(fresh.some(function(v){return v&&(v._hgEncCover||v.siteId==='huangguoai');})){
          if(typeof huangguoaiHydrateCovers==='function') huangguoaiHydrateCovers(fresh, startIdx);
        }
      }catch(eHg){}
      try{ if(typeof chigua57HydrateCovers==='function') setTimeout(function(){ chigua57HydrateCovers(content); }, 40); }catch(eH){}
      try{ if(typeof chigua51HydrateAll==='function') setTimeout(function(){ chigua51HydrateAll(content); }, 45); }catch(eH3){}
    }else{
      // 列表式站源：旧实现只往 .grid 追加，列表视图其实一条都不会出现，这里整体重渲染保证序号连续
      const lv=content.querySelector('.list-view');
      if(lv){
        lv.innerHTML=renderListRows(last);
        // 列表行点击改由 content 上的事件委托统一处理，无需逐行重绑
      }
    }
    status.textContent=`${s.name} · 第 ${page} 页 · ${last.length} 条`;
    if(content.dataset.mode==='category')
      _catSnapshot={site:activeSite,cat:activeCat,list:last.slice(),page,scrollY:0,statusText:status.textContent};
    I.loading=false;
    _infHint('idle');
    // 追加完立刻复检：底部缓冲还没补满（这一页条目少 / 用户仍在快滑）就继续预取，
    // 顺带修掉「追加后哨兵仍在视口内 → IO 无新事件 → 卡住不加载」的老问题
    I.raf=requestAnimationFrame(()=>{ I.raf=0; if(gen===I.gen) _infMaybe('after-append'); });
  }).catch(()=>{
    if(gen!==I.gen) return;
    page=curPage;
    I.loading=false;
    I.fails++;
    I.nextRetryAt=Date.now()+Math.min(8000,1500*I.fails);   // 失败退避，别把底部钉死在转圈
    _infHint('error');
  });
}
function setupInfiniteScroll(){
  teardownInfiniteScroll();
  const sentinel=_infSentinel();
  if(!sentinel) return;
  const I=_inf;
  const gen=I.gen;
  I.startAt=Date.now();
  I.lastY=(content&&content.scrollTop)||0;
  I.lastT=0;
  _infHint('idle');
  // 首屏延迟武装：避免分类刚渲染完就紧接着再拉一页；若用户已经开始滑，提前武装
  I.armTimer=setTimeout(()=>{ I.armTimer=null; if(gen!==I.gen) return; I.armed=true; _infMaybe('arm'); },500);
  const onScroll=()=>{
    if(gen!==I.gen) return;
    if(I.rafScroll) return;
    I.rafScroll=requestAnimationFrame(()=>{
      I.rafScroll=0;
      if(gen!==I.gen) return;
      const y=(content&&content.scrollTop)||0;
      const t=Date.now();                                // 与 _infThreshold 里的判定同源，别混用 performance.now()
      if(I.lastT){ const dt=t-I.lastT; if(dt>0) I.v=(y-I.lastY)/dt; }
      I.moved+=Math.abs(y-I.lastY);
      I.lastY=y; I.lastT=t;
      if(!I.armed && I.moved>150) I.armed=true;         // 明确在滑动 → 立刻允许预取
      _infMaybe('scroll');
    });
  };
  I.onScroll=onScroll;
  window.addEventListener('scroll',onScroll,{passive:true,capture:true});
  window.addEventListener('resize',onScroll,{passive:true});
  // 双保险：哨兵进入「视口下方 1.5 屏」再检查一次，覆盖没触发 scroll 但布局变了的情况
  try{
    const vh=(content&&content.clientHeight)||window.innerHeight||600;
    I.obs=new IntersectionObserver(()=>{ if(gen===I.gen) _infMaybe('io'); },
      {root:content||null, rootMargin:'0px 0px '+Math.round(vh*1.5)+'px 0px'});
    I.obs.observe(sentinel);
  }catch(e){ I.obs=null; }
  window._infiniteObs=I.obs;
  window._infiniteArmTimer=I.armTimer;
  requestAnimationFrame(()=>{ if(gen===I.gen) _infMaybe('init'); });
}

function renderGzSections(sections,aggSearch){
  const cont=document.getElementById('content')||content;
  if(!cont) return;
  if(!sections||!sections.length){
    cont.innerHTML='<div class="empty">暂无内容</div>';
    return;
  }
  const flat=[];
  sections.forEach(sec=>{(sec.list||[]).forEach(c=>flat.push(c))});
  last=flat;
  _aggSearchRender=!!aggSearch;
  const parts=['<div class="gz-home">'];
  let idx=0;
  sections.forEach((sec,si)=>{
    const name=esc(sec.name||'推荐');
    const cards=sec.list||[];
    parts.push('<div class="gz-sec" data-sec="'+si+'">');
    parts.push('<div class="gz-sec-head"><div class="gz-sec-title">'+name+'</div></div>');
    parts.push('<div class="grid">');
    cards.forEach(v=>{
      parts.push(card(v, idx++));
    });
    parts.push('</div></div>');
  });
  parts.push('</div>');
  cont.innerHTML=parts.join('');
  cont.dataset.mode='category';
  _aggSearchRender=false;
  try{ cont.querySelectorAll('.card img').forEach(img=>_markImgLoaded(img)); }catch(e){}
  try{ _ensureContentDelegation(); }catch(e){}
  try{ if(flat.length) enhanceGridPosters(flat); }catch(e){}
}

function renderGrid(list,pager,aggSearch){
  last=list;
  if(window._backTopReset) _backTopReset();
  _aggSearchRender=!!aggSearch;   // 聚合搜索结果：卡片左下角才显示站源角标；分类/历史/收藏不显示
  content.dataset.mode = pager ? 'category' : 'search';
  // 滑动：只加 slide-*；点击分类：加 anim-enter 做一次错落入场。二者互斥，避免二次动画闪烁
  const isSlide=!!_pendingSlide;
  const gridExtra=isSlide?(' slide-'+_pendingSlide):' anim-enter';
  // MissAV 横版封面：竖屏 2 列 / 横屏 4 列起
  let landCls='';
  try{
    const n=list.length||0;
    const missN=(list||[]).filter(function(x){
      return x&&(x._miss||x._land||x._av321||x._liss||x._hg02||x._av18||x._rou07||x._hsex||x._av591
        ||(x.href&&/missav\.(ws|ai|live)|lissav\.(vip|net|pro)|321av\.net|18av\d*\.com|rou\d*\.com|hsex\d*\.com|591av\.net/i.test(String(x.href))));
    }).length;
    if(n && missN/n>=0.5) landCls=' grid-land';
  }catch(e){}
  const useList=site()&&site().listStyle==='list' && !aggSearch;
  if(useList){
    content.innerHTML=list.length
      ?`<div class="list-view">${renderListRows(list)}</div>${pager?'<div id="infiniteSentinel" style="min-height:1px;margin:0 0 4px"></div>':''}`
      :'<div class="empty">暂无内容<br><span style="opacity:.65;font-size:12px">换个分类或站源试试</span></div>';
    // 列表行点击改由 content 上的事件委托统一处理，无需逐行重绑
  } else
  content.innerHTML=list.length
    ?`<div class="grid${gridExtra}${landCls}">${list.map(card).join('')}</div>${pager?'<div id="infiniteSentinel" style="min-height:1px;margin:0 0 4px"></div>':''}`
    :'<div class="empty">暂无内容<br><span style="opacity:.65;font-size:12px">换个分类或站源试试</span></div>';
  _aggSearchRender=false;   // 只在本次同步渲染期间生效；无限加载追加的分类卡片同样不带站源角标
  try{ if(typeof chigua57HydrateCovers==='function') setTimeout(()=>chigua57HydrateCovers(content), 30); }catch(eH){}
  try{ if(typeof chigua51HydrateAll==='function') setTimeout(()=>chigua51HydrateAll(content), 40); }catch(eH2){}
  const g0=content.querySelector('.grid');
  if(isSlide){
    if(g0)g0.addEventListener('animationend',()=>g0.classList.remove('slide-l','slide-r'),{once:true});
    _pendingSlide=null;
  }else if(g0){
    // 入场结束后去掉 anim-enter，防止后续 DOM 变动再次套用动画
    const clearEnter=()=>g0.classList.remove('anim-enter');
    g0.addEventListener('animationend',clearEnter,{once:true});
    setTimeout(clearEnter,700);
    try{
      content.classList.remove('swap-in');
      void content.offsetWidth;
      content.classList.add('swap-in');
    }catch(e){}
  }
  // 海报加载完成后去掉骨架感（首屏一次性；后续追加由 _infLoad 只绑新增卡）
  try{
    content.querySelectorAll('.card img').forEach(img=>_markImgLoaded(img));
  }catch(e){}
  _ensureContentDelegation();
  // 无限加载：交给预加载模块（提前 2~4.5 屏取数据，追加后自动复检补货）
  if(pager) setupInfiniteScroll();
  else teardownInfiniteScroll();
  // 封面：先显示站源原图，再用 TMDB（api.tmdb.org 国内直连）匹配到的海报静默替换
  if(list.length)enhanceGridPosters(list);
  // 黄果：站源封面为 AES 加密图，需解密后再显示
  try{
    if(list.length && list.some(function(v){return v&&v._hgEncCover;})){
      huangguoaiHydrateCovers(list, 0);
    }
  }catch(eHg){}
}
/* 搜索结果增量更新：只追加新卡，不整屏 innerHTML 重绘，避免结果陆续到达时一闪一闪 */
function updateSearchGrid(list,aggSearch){
  last=list;
  _aggSearchRender=!!aggSearch;
  content.dataset.mode='search';
  const grid=content.querySelector('.grid:not(.skeleton-grid)');
  if(!grid||!list.length){
    renderGrid(list,false,aggSearch);
    return;
  }
  const prev=grid.querySelectorAll('.card').length;
  // 条数未增：仅状态文案变化，不动 DOM（合并 sources 时常见）
  if(list.length<=prev){
    _aggSearchRender=false;
    return;
  }
  // 去掉可能残留的入场 class，防止追加时整表再动画
  grid.classList.remove('anim-enter','slide-l','slide-r');
  grid.classList.add('search-append');
  const frag=document.createDocumentFragment();
  const tmp=document.createElement('div');
  for(let i=prev;i<list.length;i++){
    tmp.innerHTML=card(list[i],i);
    const el=tmp.firstElementChild;
    if(!el) continue;
    el.classList.add('is-new');
    frag.appendChild(el);
  }
  grid.appendChild(frag);
  _aggSearchRender=false;
  try{
    grid.querySelectorAll('.card.is-new img').forEach(img=>_markImgLoaded(img));
  }catch(e){}
  // 动画结束后清掉 is-new，避免后续误触发
  setTimeout(()=>{
    try{
      grid.querySelectorAll('.card.is-new').forEach(c=>c.classList.remove('is-new'));
      grid.classList.remove('search-append');
    }catch(e){}
  },450);
  _ensureContentDelegation();
  teardownInfiniteScroll();
  // 只增强新追加卡片的海报，不打断已显示卡片
  const added=list.slice(prev);
  if(added.length) enhanceGridPosters(added, prev);
  try{ if(added.length && added.some(function(v){return v&&v._hgEncCover;})) huangguoaiHydrateCovers(added, prev); }catch(eHg2){}
}
function catUrl(s,c,p){
  // 中文分类 id（如宅男 /c/电影.html）需要 URL 编码；玩偶二级「1---喜剧」只编码中文段
  let cid=String(c||'');
  if(/[\u0080-\uffff]/.test(cid)){
    cid=cid.replace(/[^\x00-\x7f]+/g, m=>encodeURIComponent(m));
  }
  // 放空有声书：只有「最近」，始终首页
  if(s.id==='fangkong') return '/';
  // bad.news：/sort-hot、/tag/porn、分页 /sort-hot/page-2、/tag/porn/page-2
  if(s.id==='badnews'){
    let cid=String(c||'sort-hot').replace(/^\/+/, '');
    if(!cid||cid==='home'||cid==='hot'||cid==='all') cid='sort-hot';
    const page=Math.max(1, p|0);
    if(page<=1) return '/'+cid;
    return '/'+cid+'/page-'+page;
  }
  if(s.categoryUrl){
    let u=s.categoryUrl.replace('{categoryId}',cid).replace('{page}',p);
    // 玩偶等 MacCMS：二级 class 已嵌在 categoryId（如 1---喜剧）时，去掉模板里多余的空段，避免多出 ----
    // 模板  {categoryId}--------{page}  + cid=1---喜剧  →  1---喜剧--------page 多了 3 个空段
    // 目标  1---喜剧-----page（class 后仍保留 5 个空段到 page）
    if(/---/.test(String(c||'')) && /--------/.test(s.categoryUrl||'')){
      u=u.replace(cid+'--------', cid+'-----');
    }
    // 游标分页（论坛 API 等）：{offset} = (页码-1)*每页条数
    if(u.indexOf('{offset}')>=0){
      const size=(s.pageSize||20)|0;
      u=u.replace('{offset}', String(Math.max(0,(((p|0)-1)*size))));
    }
    // WordPress（米字等）：第1页通常不带 /page/1/
    if((p|0)<=1){
      u=u.replace(/\/page\/1\/?$/,'/').replace(/\/page\/1\//,'/');
      // 帝国CMS（6V）：分页为 /栏目/index_2.html，不存在 index_1.html
      u=u.replace(/\/index_1\.html$/,'/');
    }
    return u;
  }
  return `/index.php/vod/show/id/${cid}/page/${p}.html`
}

/* ===== 电影云集（Flarum 论坛）JSON 列表适配 =====
   论坛首页/分类页是纯前端渲染的 SPA，抓 HTML 拿不到帖子，只能走它的公开 JSON 接口：
   /api/discussions?filter[tag]=Movie&page[limit]=20&page[offset]=0&include=firstPost
   include=firstPost 会带回帖子正文，里面既有封面图也有夸克/百度直链，省一次详情页请求。 */
function flarumExtract(text){
  const t=String(text||'').trim();
  if(t.charAt(0)==='{'){ try{ return JSON.parse(t); }catch(e){} }
  // 论坛页是前端渲染的 SPA，但会把接口结果整段塞进 #flarum-json-payload（搜索页 ?q= 也能拿到）
  const m=t.match(/<script id="flarum-json-payload"[^>]*>([\s\S]*?)<\/script>/i);
  if(m){
    try{ const o=JSON.parse(m[1]); if(o&&o.apiDocument) return o.apiDocument; }catch(e){}
  }
  return null;
}
function flarumCards(text, s, base){
  let data=null;
  try{ data=flarumExtract(text); }catch(e){ return []; }
  if(!data||!Array.isArray(data.data)) return [];
  const posts={};
  (data.included||[]).forEach(i=>{ if(i&&i.type==='posts'&&i.id!=null) posts[i.id]=i; });
  const out=[];
  data.data.forEach(x=>{
    const a=(x&&x.attributes)||{};
    const id=x&&x.id;
    // 云集标题形如「片名 (2013)丨纪录片丨英国电影丨豆瓣8.3分」：只保留第一个 丨/| 前面的正片名
    const _raw=String(a.title||'').replace(/\s+/g,' ').trim();
    const _seg=_raw.split(/[丨｜|]/)[0].trim();
    const title=stripTitleNoise(_seg.length>=2?_seg:_raw);
    if(!title||!id) return;
    const href=abs(base,'/d/'+id);
    // 封面：正文第一张图（帖子自带的 cover）；取不到就留空，交给 TMDB 兜底
    let pic='';
    const rel=(((x.relationships||{}).firstPost||{}).data)||{};
    const html=rel.id&&posts[rel.id]?String(((posts[rel.id].attributes)||{}).contentHtml||''):'';
    if(html){
      const m=html.match(/<img[^>]+src=["']([^"']+)["']/i);
      if(m) pic=imgUrl(m[1])||'';
    }
    const yr=(String(a.title||'').match(/(?:19|20)\d{2}/)||[])[0]||'';
    out.push({
      title:title.slice(0,60),
      href,
      pic,
      remark:yr||s.name,
      siteId:s.id,
      siteName:s.name,
      quality:getQuality(title+' '+(yr||'')),
      _noTmdb:!!s.noTmdb
    });
  });
  return out;
}
// 分类列表统一入口：论坛站走 JSON，其余站走原来的 HTML 解析

/* ===== 瓜子影视 gz360.tv：AES-CBC + 加密 API，在线 m3u8 ===== */
/* 多节点：优先国内可直连备用节点，失败自动切换并缓存成功节点 */
const GZ360_API_HOSTS=[
  'https://api.gudvxty.com',
  'https://apinew.uozvr.com',
  'https://api.rmedphk.com',
  'https://api.umygrx3.com',
  'https://api.6a7nnf7.com',
  'https://api.w32z7vtd.com',
  'https://haiwaiapi.1fc8ab0.com'
];
let _gzWorkingBase=null;
try{ _gzWorkingBase=localStorage.getItem('wo_gz360_api')||null; }catch(e){}
const GZ360_API_DEFAULT=(_gzWorkingBase&&GZ360_API_HOSTS.indexOf(_gzWorkingBase)>=0)?_gzWorkingBase:GZ360_API_HOSTS[0];
const GZ360_KEY_STR='181cc88340ae5b2b';
const GZ360_IV_STR='4423d1e2773476ce';
function gzHexFromBuf(buf){return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('')}
function gzBufFromHex(hex){const h=String(hex||'').replace(/\s/g,'');const a=new Uint8Array(h.length/2);for(let i=0;i<a.length;i++)a[i]=parseInt(h.substr(i*2,2),16);return a.buffer}
async function gzAesKey(usages){
  return crypto.subtle.importKey('raw', new TextEncoder().encode(GZ360_KEY_STR), {name:'AES-CBC'}, false, usages);
}
async function gzEncParams(obj){
  const key=await gzAesKey(['encrypt']);
  const iv=new TextEncoder().encode(GZ360_IV_STR);
  const data=new TextEncoder().encode(JSON.stringify(obj));
  const ct=await crypto.subtle.encrypt({name:'AES-CBC',iv}, key, data);
  return gzHexFromBuf(ct);
}
async function gzDecData(hex){
  if(!hex||typeof hex!=='string') return hex;
  const key=await gzAesKey(['decrypt']);
  const iv=new TextEncoder().encode(GZ360_IV_STR);
  const pt=await crypto.subtle.decrypt({name:'AES-CBC',iv}, key, gzBufFromHex(hex));
  const txt=new TextDecoder().decode(pt);
  try{ return JSON.parse(txt); }catch(e){ return txt; }
}
async function gzApiOnce(base, path, body, fm, timeoutSec){
  const url=base.replace(/\/+$/,'')+path;
  const to=Math.max(4, timeoutSec|0)||8;
  let data;
  if(fm&&fm.req){
    const r=await fm.req(url,{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://gz360.tv','Accept':'application/json'},body,responseType:'json',timeout:to});
    if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r&&r.status)));
    data=typeof r.body==='string'?JSON.parse(r.body):r.body;
  }else{
    const ac=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=ac?setTimeout(()=>{try{ac.abort()}catch(e){}}, to*1000):null;
    try{
      const resp=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://gz360.tv','Accept':'application/json'},body,signal:ac?ac.signal:undefined});
      if(!resp.ok) throw new Error('HTTP '+resp.status);
      data=await resp.json();
    }finally{ if(timer) clearTimeout(timer); }
  }
  if(data&&typeof data.data==='string'&&data.data.length>40){
    try{ data=Object.assign({},data,{data:await gzDecData(data.data)}); }catch(e){}
  }
  return data;
}
async function gzApi(s, path, obj){
  const body=JSON.stringify(obj==null?{}:{params:await gzEncParams(obj)});
  const fm=await fmReady();
  const preferred=(s&&s.apiBase)||_gzWorkingBase||GZ360_API_DEFAULT;
  const hosts=[preferred].concat(GZ360_API_HOSTS.filter(h=>h!==preferred));
  // 已有可用节点：只打该节点，超时 8s，失败再并行试其余
  if(_gzWorkingBase){
    try{
      return await gzApiOnce(_gzWorkingBase, path, body, fm, 8);
    }catch(e){ /* fall through to race */ }
  }
  // 并行竞速前 3 个节点（短超时），谁先成功用谁，避免串行等死节点拖到 12s×N
  const raceHosts=hosts.slice(0,3);
  const rest=hosts.slice(3);
  let lastErr=null;
  if(raceHosts.length){
    try{
      const data=await Promise.any(raceHosts.map(async base=>{
        const d=await gzApiOnce(base, path, body, fm, 6);
        return {base, data};
      }));
      if(data.base!==_gzWorkingBase){
        _gzWorkingBase=data.base;
        try{ localStorage.setItem('wo_gz360_api', data.base); }catch(e){}
      }
      return data.data;
    }catch(e){
      lastErr=(e&&e.errors&&e.errors[0])||e;
    }
  }
  for(const base of rest){
    try{
      const data=await gzApiOnce(base, path, body, fm, 6);
      if(base!==_gzWorkingBase){
        _gzWorkingBase=base;
        try{ localStorage.setItem('wo_gz360_api', base); }catch(e){}
      }
      return data;
    }catch(e){ lastErr=e; }
  }
  throw lastErr||new Error('瓜子接口全部节点不可用');
}
function gzAbsPic(pic){
  pic=String(pic||'').trim();
  if(!pic) return '';
  if(/^https?:\/\//i.test(pic)) return pic;
  if(pic.startsWith('//')) return 'https:'+pic;
  if(pic.startsWith('/')) return 'https://images.67c6c7a.com'+pic;
  return 'https://images.67c6c7a.com/'+pic.replace(/^\/+/,'');
}
function gzCleanTitle(raw){
  let title=clean(raw||'');
  // 若标题含装饰符，只保留符号前的正片名（「人性本兽❓犯罪惊悚」→「人性本兽」）
  const _gzCut=title.match(/^(.+?)[\s]*[✨🔥⚡❤️❓❔💎🖤🏆❗◆◇★☆●○♠♣♥♦†‡※◎◉◆]+/);
  if(_gzCut&&_gzCut[1]&&_gzCut[1].trim().length>=2) title=_gzCut[1].trim();
  try{
    title=title.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}❓❔◆◇★☆♠♣♥♦💎🖤🏆🔥✨⚡❤️❗❗️]+/gu,'');
  }catch(e){
    title=title.replace(/[✨🔥⚡❤️❓❔💎🖤🏆❗◆◇★☆●○♠♣♥♦]/g,'');
  }
  title=title.replace(/更新$/,'').replace(/\s{2,}/g,' ').trim();
  if(typeof stripTitleNoise==='function'){ try{ title=stripTitleNoise(title)||title; }catch(e){} }
  return title;
}
function gzToCard(it,s){
  const id=it.vod_id!=null?it.vod_id:(it.id!=null?it.id:'');
  // c_name 常带 emoji/问号/类型尾巴（如「人性本兽❓犯罪惊悚」「护肝人💎动作爽片」）
  let title=gzCleanTitle(it.vod_name||it.c_name||it.name||'');
  const pic=gzAbsPic(it.vod_pic||it.c_pic||it.pic||'');
  let remark='';
  if(it.vod_continu!=null&&String(it.vod_continu).trim()) remark=String(it.vod_continu).trim();
  else if(it.cf_name) remark=clean(it.cf_name);
  else if(it.vod_scroe) remark=String(it.vod_scroe);
  // 去掉标题里的「更新至N集」留给 remark
  const m=title.match(/^(.*?)[·\s]*更新至?\s*(\d+)\s*集?$/);
  if(m){ title=m[1].trim()||title; if(!remark) remark='更新至'+m[2]+'集'; }
  return {
    title:title.slice(0,60),
    href:'gz360://'+id,
    pic,
    remark:remark||'',
    siteId:s.id,
    siteName:s.name,
    quality:getQuality(title+' '+remark),
    _gzVodId:String(id),
    year:(String(it.vod_year||'').match(/(?:19|20)\d{2}/)||[])[0]||''
  };
}

/* ===== 短剧（https://hg.920410.xyz）===== */
const HUANGDOU_API_DEFAULT='https://hd.920410.xyz';
const HUANGDOU_TOKEN_DEFAULT='hd8f3a2c91b7e04d6a';
function huangdouToken(){
  try{ const t=localStorage.getItem('wo_huangdou_token'); if(t&&t.trim()) return t.trim(); }catch(e){}
  return HUANGDOU_TOKEN_DEFAULT;
}
function huangdouApiBase(s){
  return ((s&&s.apiBase)||HUANGDOU_API_DEFAULT).replace(/\/+$/,'');
}
async function huangdouReq(s, path, params){
  const base=huangdouApiBase(s);
  const q=Object.assign({}, params||{});
  if(!q.token) q.token=huangdouToken();
  const qs=Object.keys(q).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(q[k]==null?'':q[k])).join('&');
  const url=base+path+(qs?('?'+qs):'');
  const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=setTimeout(function(){ try{ ctrl&&ctrl.abort(); }catch(e){} }, 15000);
  try{
    const r=await fetch(url,{method:'GET',mode:'cors',credentials:'omit',signal:ctrl?ctrl.signal:undefined});
    clearTimeout(timer);
    if(!r.ok) throw new Error('http '+r.status);
    return await r.json();
  }catch(e){
    clearTimeout(timer);
    throw e;
  }
}
function huangdouToCard(it,s){
  const id=String((it&&it.vod_id)||'').trim();
  return {
    title:clean((it&&it.vod_name)||''),
    name:clean((it&&it.vod_name)||''),
    pic:String((it&&it.vod_pic)||'').trim(),
    remark:clean((it&&it.vod_remarks)||''),
    href:'huangdou://'+id,
    siteId:(s&&s.id)||'huangdou',
    siteName:(s&&s.name)||'黄豆',
    _huangdouVodId:id,
    _online:true,
    _noTmdb:true
  };
}
async function huangdouList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const tid=String(cat||'all');
  if(!tid||tid==='all'||tid==='home'){
    const r=await huangdouReq(s,'/api/home',{});
    return ((r&&r.data&&r.data.list)||[]).map(it=>huangdouToCard(it,s)).filter(x=>x.title&&x._huangdouVodId);
  }
  const r=await huangdouReq(s,'/api/category',{tid,page});
  return ((r&&r.data&&r.data.list)||[]).map(it=>huangdouToCard(it,s)).filter(x=>x.title&&x._huangdouVodId);
}
async function huangdouSearch(s,q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  const r=await huangdouReq(s,'/api/search',{wd:kw,page:1});
  return ((r&&r.data&&r.data.list)||[]).map(it=>huangdouToCard(it,s)).filter(x=>x.title&&x._huangdouVodId).slice(0,40);
}
function huangdouParsePlayUrls(playUrl, playFrom, siteName){
  const groups=String(playUrl||'').split('$$$');
  const flags=String(playFrom||'').split('$$$');
  const pans=[];
  groups.forEach((g,gi)=>{
    const flag=(flags[gi]||flags[0]||'黄豆超清').trim()||'黄豆超清';
    if(gi>0 && pans.length) return;
    String(g||'').split('#').forEach((ep,ei)=>{
      const i=ep.indexOf('$');
      if(i<0) return;
      const name=clean(ep.slice(0,i))||('第'+(ei+1)+'集');
      let url=ep.slice(i+1).trim();
      if(!url) return;
      try{
        if(/^\/api\/play/i.test(url)){
          url=huangdouApiBase(null)+url;
        }
        if(/hd\.920410\.xyz\/api\/play/i.test(url)||/\/api\/play\?/i.test(url)){
          const u=new URL(url, huangdouApiBase(null));
          u.searchParams.set('token', huangdouToken());
          url=u.toString();
        }
      }catch(e){}
      pans.push({
        name:name, title:name, url:url, type:'最高画质', flag:flag,
        siteName:siteName||'黄豆', _online:true, _huangdou:true
      });
    });
  });
  if(pans.length) pans.forEach(p=>{ p._allEpisodes=pans; });
  return pans;
}
const _huangdouWarmSet=new Set();
function huangdouWarmPlay(url, opts){
  try{
    url=String(url||'').trim();
    if(!url||!/\/api\/play/i.test(url)) return;
    if(_huangdouWarmSet.has(url)) return;
    _huangdouWarmSet.add(url);
    if(_huangdouWarmSet.size>80){
      const first=_huangdouWarmSet.values().next().value;
      _huangdouWarmSet.delete(first);
    }
    const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=setTimeout(function(){ try{ ctrl&&ctrl.abort(); }catch(e){} }, (opts&&opts.ms)||20000);
    fetch(url,{method:'GET',mode:'cors',credentials:'omit',redirect:'follow',signal:ctrl?ctrl.signal:undefined})
      .then(function(r){ try{ if(r&&r.body&&r.body.cancel) r.body.cancel(); }catch(e){} })
      .catch(function(){})
      .finally(function(){ clearTimeout(timer); });
  }catch(e){}
}
function huangdouWarmPans(pans, n){
  try{
    (pans||[]).filter(p=>p&&p.url).slice(0, Math.max(1, n||2)).forEach(function(p,i){
      setTimeout(function(){ huangdouWarmPlay(p.url); }, i*120);
    });
  }catch(e){}
}
async function huangdouDetail(v){
  const vodId=String((v&&(v._huangdouVodId||(String(v.href||'').replace(/^huangdou:\/\//,''))))||'').trim();
  if(!vodId) return {info:{title:v&&v.title||'',pic:v&&v.pic||'',desc:'',siteName:'黄豆'},pans:[]};
  const s=SITES.find(x=>x.id==='huangdou')||{apiBase:HUANGDOU_API_DEFAULT,name:'黄豆'};
  let info={title:v.title||'',pic:v.pic||'',desc:'',siteName:s.name||'黄豆'};
  let pans=[];
  try{
    const r=await huangdouReq(s,'/api/detail',{id:vodId});
    const vi=((r&&r.data&&r.data.list&&r.data.list[0])||(r&&r.data)||{});
    info={
      title:clean(vi.vod_name||v.title||''),
      pic:String(vi.vod_pic||v.pic||'').trim(),
      desc:clean(vi.vod_content||vi.vod_blurb||''),
      siteName:s.name||'黄豆',
      actor:clean(vi.vod_actor||''),
      director:clean(vi.vod_director||''),
      year:String(vi.vod_year||'').replace(/[^0-9]/g,'').slice(0,4),
      area:clean(vi.vod_area||''),
      remarks:clean(vi.vod_remarks||''),
      typeName:'短剧',
      cls:'短剧'
    };
    pans=huangdouParsePlayUrls(vi.vod_play_url||'', vi.vod_play_from||'', info.siteName);
    huangdouWarmPans(pans, 2);
  }catch(e){
    console&&console.warn&&console.warn('[huangdou detail]',e);
  }
  return {info,pans,filmTitle:info.title};
}

const HUANGGUOAI_API_DEFAULT='https://huangguoai.com';
/* 黄果封面 CDN 图 AES-CBC 加密，key/iv 与站源 py 一致 */
var HG_AES_KEY = "f5d965df75336270";
var HG_AES_IV = "97b60394abc2fbe1";
var _hgPosterCache = {};

/* 纯 JS AES-128-CBC（WebView 无 crypto.subtle / 非安全上下文时也能解封面） */
var _hgAesSbox = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
var _hgAesRcon = [0,1,2,4,8,16,32,64,128,27,54];
function _hgAesSubWord(w) {
  return (_hgAesSbox[(w >>> 24) & 255] << 24) | (_hgAesSbox[(w >>> 16) & 255] << 16) | (_hgAesSbox[(w >>> 8) & 255] << 8) | _hgAesSbox[w & 255];
}
function _hgAesRotWord(w) { return ((w << 8) | (w >>> 24)) >>> 0; }
function _hgAesKeyExpand(keyBytes) {
  var w = new Array(44), i, t;
  for (i = 0; i < 4; i++) w[i] = ((keyBytes[4*i] << 24) | (keyBytes[4*i+1] << 16) | (keyBytes[4*i+2] << 8) | keyBytes[4*i+3]) >>> 0;
  for (i = 4; i < 44; i++) {
    t = w[i-1];
    if (i % 4 === 0) t = (_hgAesSubWord(_hgAesRotWord(t)) ^ (_hgAesRcon[i/4] << 24)) >>> 0;
    w[i] = (w[i-4] ^ t) >>> 0;
  }
  return w;
}
function _hgAesInvSub(b) {
  // inverse sbox via table build once
  if (!_hgAesInvSbox) {
    _hgAesInvSbox = new Array(256);
    for (var i = 0; i < 256; i++) _hgAesInvSbox[_hgAesSbox[i]] = i;
  }
  return _hgAesInvSbox[b];
}
var _hgAesInvSbox = null;
function _hgAesMul(a, b) {
  var p = 0, i;
  for (i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    var hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p & 0xff;
}
function _hgAesDecryptBlock(input, w) {
  var s = new Array(16), i, r, c, t;
  for (i = 0; i < 16; i++) s[i] = input[i];
  // AddRoundKey 10
  for (i = 0; i < 4; i++) {
    var ww = w[40 + i];
    s[4*i] ^= (ww >>> 24) & 255;
    s[4*i+1] ^= (ww >>> 16) & 255;
    s[4*i+2] ^= (ww >>> 8) & 255;
    s[4*i+3] ^= ww & 255;
  }
  for (r = 9; r >= 0; r--) {
    // InvShiftRows
    t = [s[0],s[1],s[2],s[3], s[4],s[5],s[6],s[7], s[8],s[9],s[10],s[11], s[12],s[13],s[14],s[15]];
    s[0]=t[0]; s[1]=t[13]; s[2]=t[10]; s[3]=t[7];
    s[4]=t[4]; s[5]=t[1]; s[6]=t[14]; s[7]=t[11];
    s[8]=t[8]; s[9]=t[5]; s[10]=t[2]; s[11]=t[15];
    s[12]=t[12]; s[13]=t[9]; s[14]=t[6]; s[15]=t[3];
    // InvSubBytes
    for (i = 0; i < 16; i++) s[i] = _hgAesInvSub(s[i]);
    // AddRoundKey
    for (i = 0; i < 4; i++) {
      ww = w[r*4 + i];
      s[4*i] ^= (ww >>> 24) & 255;
      s[4*i+1] ^= (ww >>> 16) & 255;
      s[4*i+2] ^= (ww >>> 8) & 255;
      s[4*i+3] ^= ww & 255;
    }
    if (r > 0) {
      // InvMixColumns
      for (c = 0; c < 4; c++) {
        var a0 = s[4*c], a1 = s[4*c+1], a2 = s[4*c+2], a3 = s[4*c+3];
        s[4*c]   = (_hgAesMul(a0,14) ^ _hgAesMul(a1,11) ^ _hgAesMul(a2,13) ^ _hgAesMul(a3,9)) & 255;
        s[4*c+1] = (_hgAesMul(a0,9)  ^ _hgAesMul(a1,14) ^ _hgAesMul(a2,11) ^ _hgAesMul(a3,13)) & 255;
        s[4*c+2] = (_hgAesMul(a0,13) ^ _hgAesMul(a1,9)  ^ _hgAesMul(a2,14) ^ _hgAesMul(a3,11)) & 255;
        s[4*c+3] = (_hgAesMul(a0,11) ^ _hgAesMul(a1,13) ^ _hgAesMul(a2,9)  ^ _hgAesMul(a3,14)) & 255;
      }
    }
  }
  return s;
}
function hgAesCbcDecrypt(u8, keyStr, ivStr) {
  var key = new Uint8Array(16), iv = new Uint8Array(16), i;
  for (i = 0; i < 16; i++) {
    key[i] = keyStr.charCodeAt(i) & 255;
    iv[i] = ivStr.charCodeAt(i) & 255;
  }
  var w = _hgAesKeyExpand(key);
  var out = new Uint8Array(u8.length);
  var prev = iv;
  for (var off = 0; off + 16 <= u8.length; off += 16) {
    var block = u8.subarray(off, off + 16);
    var dec = _hgAesDecryptBlock(block, w);
    for (i = 0; i < 16; i++) out[off + i] = (dec[i] ^ prev[i]) & 255;
    prev = block;
  }
  return hgPkcs7Unpad(out);
}

function hgHttpBytes(url) {
  var headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "image/*,*/*;q=0.8"
  };
  // CDN 允许 CORS *，优先用浏览器原生拉二进制（比 fm.req 更稳）
  function viaFetch() {
    return fetch(url, { method: "GET", mode: "cors", credentials: "omit", headers: headers }).then(function (r) {
      if (!r.ok) throw new Error("fetch HTTP " + r.status);
      return r.arrayBuffer();
    });
  }
  function viaXhr() {
    return new Promise(function (resolve, reject) {
      try {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.responseType = "arraybuffer";
        xhr.timeout = 60000;
        try { xhr.setRequestHeader("Accept", "image/*,*/*"); } catch (eH) {}
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300 && xhr.response) resolve(xhr.response);
          else reject(new Error("xhr HTTP " + xhr.status));
        };
        xhr.onerror = function () { reject(new Error("xhr network")); };
        xhr.ontimeout = function () { reject(new Error("xhr timeout")); };
        xhr.send();
      } catch (e) { reject(e); }
    });
  }
  function viaFm(rt) {
    if (!(window.fm && fm.req)) return Promise.reject(new Error("no fm"));
    return fm.req(url, { method: "GET", responseType: rt || "arraybuffer", timeout: 60, headers: {
      "User-Agent": headers["User-Agent"],
      "Accept": headers["Accept"],
      "Referer": huangguoaiApiBase(null) + "/"
    }}).then(function (r) {
      if (!r || !r.ok) throw new Error("fm HTTP " + (r && r.status));
      var b = r.body != null ? r.body : r.data;
      if (b == null) throw new Error("fm empty body");
      return b;
    });
  }
  function viaFmRes() {
    if (!(window.fm && fm.res && fm.req)) return Promise.reject(new Error("no fm.res"));
    var gate = fm.res(url, { headers: { "Referer": huangguoaiApiBase(null) + "/", "Accept": "image/*" } });
    return fm.req(gate, { method: "GET", responseType: "arraybuffer", timeout: 60 }).then(function (r) {
      if (!r || !r.ok) throw new Error("fm.res HTTP " + (r && r.status));
      return r.body != null ? r.body : r.data;
    });
  }
  return viaFetch()
    .catch(function () { return viaXhr(); })
    .catch(function () { return viaFm("arraybuffer"); })
    .catch(function () { return viaFm("blob"); })
    .catch(function () { return viaFmRes(); });
}
function hgPkcs7Unpad(buf) {
  var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (!u8.length) return u8;
  var pad = u8[u8.length - 1];
  if (pad >= 1 && pad <= 16) {
    var ok = true, i;
    for (i = 0; i < pad; i++) if (u8[u8.length - 1 - i] !== pad) { ok = false; break; }
    if (ok) return u8.subarray(0, u8.length - pad);
  }
  var end = u8.length;
  while (end > 0 && u8[end - 1] === 0) end--;
  return u8.subarray(0, end);
}
function hgDetectMime(u8) {
  if (u8.length >= 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return "image/jpeg";
  if (u8.length >= 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return "image/png";
  if (u8.length >= 6 && u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) return "image/gif";
  if (u8.length >= 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46) return "image/webp";
  return "image/jpeg";
}
function hgIsPlainImage(u8) {
  if (!u8 || u8.length < 8) return false;
  return (u8[0] === 0xff && u8[1] === 0xd8) ||
    (u8[0] === 0x89 && u8[1] === 0x50) ||
    (u8[0] === 0x47 && u8[1] === 0x49) ||
    (u8[0] === 0x52 && u8[1] === 0x49);
}
function hgToU8(buf) {
  if (!buf) return new Uint8Array(0);
  if (buf instanceof ArrayBuffer) return new Uint8Array(buf);
  if (buf instanceof Uint8Array) return buf;
  if (typeof Blob !== "undefined" && buf instanceof Blob) {
    // 调用方需先 arrayBuffer；这里返回空提示走异步
    return new Uint8Array(0);
  }
  if (typeof buf === "object" && buf.data != null) return hgToU8(buf.data);
  if (buf.buffer && typeof buf.byteLength === "number") {
    return new Uint8Array(buf.buffer, buf.byteOffset || 0, buf.byteLength);
  }
  if (typeof buf === "string") {
    try {
      var s = buf.replace(/^data:[^;]+;base64,/, "");
      if (/^[A-Za-z0-9+/=\s]+$/.test(s) && s.length > 64) {
        var bin = atob(s.replace(/\s/g, ""));
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
    } catch (e) {}
    return new Uint8Array(0);
  }
  if (typeof buf.length === "number" && typeof buf !== "string") {
    try { return new Uint8Array(buf); } catch (e2) {}
  }
  return new Uint8Array(0);
}
function hgBufToU8Async(buf) {
  if (!buf) return Promise.resolve(new Uint8Array(0));
  if (typeof Blob !== "undefined" && buf instanceof Blob && buf.arrayBuffer) {
    return buf.arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }
  return Promise.resolve(hgToU8(buf));
}
var _hgDecQueue = [];
var _hgDecActive = 0;
var HG_DEC_MAX = 2;
function hgRunDecQueue() {
  while (_hgDecActive < HG_DEC_MAX && _hgDecQueue.length) {
    var job = _hgDecQueue.shift();
    _hgDecActive++;
    job.fn().then(function (v) {
      _hgDecActive--;
      try { job.resolve(v); } catch (e) {}
      hgRunDecQueue();
    }, function (err) {
      _hgDecActive--;
      try { job.resolve(""); } catch (e2) {}
      hgRunDecQueue();
    });
  }
}
function hgDecryptPoster(encUrl) {
  encUrl = String(encUrl || "").trim();
  if (!encUrl) return Promise.resolve("");
  if (/^blob:/i.test(encUrl)) return Promise.resolve(encUrl);
  if (_hgPosterCache[encUrl]) return Promise.resolve(_hgPosterCache[encUrl]);
  return new Promise(function (resolve) {
    _hgDecQueue.push({
      resolve: resolve,
      fn: function () {
        return hgHttpBytes(encUrl).then(function (buf) {
          return hgBufToU8Async(buf).then(function (raw) {
            if (!raw.length) throw new Error("empty image body");
            if (hgIsPlainImage(raw)) {
              var url0 = URL.createObjectURL(new Blob([raw], { type: hgDetectMime(raw) }));
              _hgPosterCache[encUrl] = url0;
              return url0;
            }
            function finish(plain) {
              var unpadded = hgPkcs7Unpad(plain);
              if (!hgIsPlainImage(unpadded) && hgIsPlainImage(plain)) unpadded = plain;
              if (!hgIsPlainImage(unpadded)) throw new Error("decrypt not image");
              var url = URL.createObjectURL(new Blob([unpadded], { type: hgDetectMime(unpadded) }));
              _hgPosterCache[encUrl] = url;
              return url;
            }
            // 1) 原生 subtle（快，约几十 ms） 2) 纯 JS（慢，大图数秒）
            function viaSubtle() {
              if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.reject(new Error("no subtle"));
              var keyBytes = new TextEncoder().encode(HG_AES_KEY);
              var ivBytes = new TextEncoder().encode(HG_AES_IV);
              return crypto.subtle.importKey("raw", keyBytes, { name: "AES-CBC" }, false, ["decrypt"])
                .then(function (key) {
                  return crypto.subtle.decrypt({ name: "AES-CBC", iv: ivBytes }, key, raw);
                })
                .then(function (plainBuf) { return finish(new Uint8Array(plainBuf)); });
            }
            function viaPure() {
              return new Promise(function (resolve, reject) {
                // 大图放到下一帧，避免卡死 UI
                setTimeout(function () {
                  try {
                    var pure = hgAesCbcDecrypt(raw, HG_AES_KEY, HG_AES_IV);
                    resolve(finish(pure instanceof Uint8Array ? pure : new Uint8Array(pure)));
                  } catch (e) { reject(e); }
                }, 0);
              });
            }
            return viaSubtle().catch(function () { return viaPure(); });
          });
        });
      }
    });
    hgRunDecQueue();
  });
}

function hgApplyPosterToDom(enc, url) {
  if (!enc || !url) return;
  try {
    var nodes = document.querySelectorAll("img[data-hg-poster]");
    for (var i = 0; i < nodes.length; i++) {
      var img = nodes[i];
      if (img.getAttribute("data-hg-poster") !== enc) continue;
      img.style.opacity = "1";
      img.style.display = "block";
      img.onload = function () {
        try {
          img.classList.add("is-ready");
          var ph = img.parentNode && img.parentNode.querySelector(".ph");
          if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
        } catch (e0) {}
      };
      img.src = url;
      img.setAttribute("data-hg-done", "1");
    }
  } catch (e) {}
}
function hgPrefetchPosters(list) {
  (list || []).forEach(function (it, idx) {
    var enc = (it && (it._hgPosterEnc || (it._hg && it.poster))) || "";
    if (!enc || /^blob:/i.test(enc) || /^data:/i.test(enc)) return;
    // 明文 CDN 不必预解密，卡片会直接用 hgCoverImgSrc 显示
    if (typeof hgLooksPlainCover === "function" && hgLooksPlainCover(enc)) return;
    setTimeout(function () {
      hgDecryptPoster(enc).then(function (url) {
        if (!url) return;
        it.poster = url;
        it._hgPosterEnc = enc;
        hgApplyPosterToDom(enc, url);
      }, function () {});
    }, idx * 60);
  });
}

/* 黄果封面是否为明文 CDN（jpg/png + auth_key），可直接 <img> 显示，不必走 AES 解密队列 */
function hgLooksPlainCover(u) {
  u = String(u || "").trim();
  if (!u || /^blob:/i.test(u) || /^data:/i.test(u)) return /^blob:|^data:/i.test(u);
  if (!/^https?:\/\//i.test(u)) return false;
  if (/auth_key=/i.test(u)) return true;
  if (/pic\.tkzdds\.cn|tkzdds/i.test(u)) return true;
  if (/\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(u)) return true;
  return false;
}
function hgCoverImgSrc(url) {
  url = String(url || "").trim();
  if (!url) return "";
  if (/^blob:|^data:/i.test(url)) return url;
  if (window.fm && fm.res) {
    try { return fm.res(url, { headers: { "Referer": huangguoaiApiBase(null) + "/", "Accept": "image/*" } }); } catch (e) {}
  }
  return url;
}


function huangguoaiDecryptCover(url){
  return hgDecryptPoster(String(url||'').trim());
}
function huangguoaiHydrateCovers(list, startOffset){
  if(!list||!list.length) return;
  const base=startOffset|0;
  (list||[]).forEach(function(v, local){
    if(!v) return;
    const isHg=!!(v._hgEncCover||v.siteId==='huangguoai'||(v.href&&String(v.href).indexOf('huangguoai://')===0));
    if(!isHg) return;
    const enc=v._sitePic||v._hgPosterEnc||'';
    if(!enc||/^blob:/i.test(enc)||/^data:/i.test(enc)) return;
    const i=base+local;
    const cardEl=typeof content!=='undefined'&&content?content.querySelector('.card[data-i="'+i+'"]'):null;
    const img=cardEl&&cardEl.querySelector('.poster img');
    if(img){
      img.setAttribute('data-hg-poster', enc);
      img.style.opacity='0';
    }
    function show(url){
      if(!url) return;
      v.pic=url; v._decPic=url; v._hgPosterEnc=enc;
      try{ hgApplyPosterToDom(enc, url); }catch(e){}
      if(img){
        img.setAttribute('data-hg-done','1');
        img.style.opacity='1';
        img.style.display='block';
        img.onerror=null;
        img.src=url;
        img.removeAttribute('data-failed');
        const poster=cardEl&&cardEl.querySelector('.poster');
        const ph=poster&&poster.querySelector('.noimg');
        if(ph) ph.remove();
        try{ window._posterOk&&window._posterOk(img); }catch(e){}
      }
    }
    if(typeof _hgPosterCache!=='undefined' && _hgPosterCache[enc]){
      show(_hgPosterCache[enc]);
      return;
    }
    setTimeout(function(){
      hgDecryptPoster(enc).then(function(url){
        if(url) show(url);
      }, function(){});
    }, local*40);
  });
}

function huangguoaiApiBase(s){
  return ((s&&s.apiBase)||HUANGGUOAI_API_DEFAULT).replace(/\/+$/,'');
}
function huangguoaiAbs(u, s){
  u=String(u||'').trim();
  if(!u) return '';
  if(/^https?:\/\//i.test(u)) return u;
  const base=huangguoaiApiBase(s);
  if(u.startsWith('//')) return 'https:'+u;
  if(u.startsWith('/')) return base+u;
  return base+'/'+u;
}

function huangguoaiToCard(it,s){
  if(!it) return null;
  const id=String((it.id!=null?it.id:it.vod_id)||'').trim();
  if(!id) return null;
  const title=(typeof clean==='function'?clean:function(x){return String(x||'').trim()})(it.title||it.vod_name||it.name||'');
  if(!title) return null;
  const rawCover=(it.cover||it.vod_pic||it.pic||it.poster||it.thumb||'');
  const pic=huangguoaiAbs(rawCover, s);
  const ep=it.episode_count||it.total_episodes||'';
  let remark='';
  if(it.is_finished) remark='全'+(ep||'')+'集';
  else if(ep) remark='更新至'+ep+'集';
  else if(it.score) remark='评分'+it.score;
  else if(it.remark) remark=String(it.remark);
  const tags=Array.isArray(it.tags)?it.tags.map(function(t){return String(t||'').trim()}).filter(Boolean):(it.tag?[String(it.tag)]:[]);
  return {
    title:title,
    name:title,
    pic:pic,
    _sitePic:pic,
    _noTmdb:true,
    _hgEncCover:!!pic,
    remark:remark,
    href:'huangguoai://'+id,
    siteId:(s&&s.id)||'huangguoai',
    siteName:(s&&s.name)||'黄果',
    _huangguoaiId:id,
    _online:true,
    _tags:tags
  };
}
async function huangguoaiReq(s, path, params){
  const base=huangguoaiApiBase(s);
  const q=params||{};
  const qs=Object.keys(q).filter(k=>q[k]!=null&&q[k]!=='').map(k=>encodeURIComponent(k)+'='+encodeURIComponent(q[k])).join('&');
  const url=base+path+(qs?('?'+qs):'');
  try{
    const fm=await fmReady();
    if(fm&&fm.req){
      const r=await fm.req(url,{method:'GET',headers:{'Accept':'application/json','Referer':base+'/'},responseType:'json',timeout:15});
      if(!r.ok) throw new Error(r.error||('HTTP '+r.status));
      return typeof r.body==='string'?JSON.parse(r.body):r.body;
    }
  }catch(eFm){}
  const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=setTimeout(function(){ try{ ctrl&&ctrl.abort(); }catch(e){} }, 15000);
  try{
    const r=await fetch(url,{
      method:'GET', mode:'cors', credentials:'omit',
      headers:{'Accept':'application/json','Referer':base+'/'},
      signal:ctrl?ctrl.signal:undefined
    });
    clearTimeout(timer);
    if(!r.ok) throw new Error('http '+r.status);
    return await r.json();
  }catch(e){
    clearTimeout(timer);
    throw e;
  }
}
/* 拉取官网 HTML 列表（分类页 SSR，与官网一致） */
async function huangguoaiFetchHtml(s, path){
  const base=huangguoaiApiBase(s);
  const url=base+path;
  let html='';
  // 1) 原生 fetch（官网 CORS 开放）
  try{
    const resp=await fetch(url,{method:'GET',mode:'cors',credentials:'omit',headers:{
      'Accept':'text/html,application/xhtml+xml',
      'Referer':base+'/'
    }});
    if(resp.ok){
      html=await resp.text();
      if(html&&html.length>500) return html;
    }
  }catch(e1){}
  // 2) fm.req
  try{
    const fm=await fmReady();
    if(fm&&fm.req){
      const r=await fm.req(url,{method:'GET',headers:{'Accept':'text/html','Referer':base+'/'},responseType:'text',timeout:20});
      if(r&&r.ok){
        html=typeof r.body==='string'?r.body:String(r.body||'');
        if(html&&html.length>500) return html;
      }
    }
  }catch(e2){}
  // 3) XHR
  try{
    html=await new Promise(function(resolve,reject){
      try{
        const xhr=new XMLHttpRequest();
        xhr.open('GET',url,true);
        xhr.timeout=20000;
        try{xhr.setRequestHeader('Accept','text/html');}catch(e){}
        xhr.onload=function(){ resolve(xhr.status>=200&&xhr.status<300?(xhr.responseText||''):''); };
        xhr.onerror=function(){ resolve(''); };
        xhr.ontimeout=function(){ resolve(''); };
        xhr.send();
      }catch(e){ resolve(''); }
    });
    if(html&&html.length>500) return html;
  }catch(e3){}
  return html||'';
}
function huangguoaiParseHtmlCards(html,s){
  /* 优先解析官网 JSON-LD ItemList（与频道页真实列表一致，不含顶部公共热门条） */
  const out=[]; const seen=new Set();
  const covers={};
  try{
    const reCover1=/href="(?:https?:\/\/[^"]*)?\/detail\/(\d+)\/?"[\s\S]{0,600}?data-src="(https:\/\/pic[^"]+)"/gi;
    let m;
    while((m=reCover1.exec(html))){ if(!covers[m[1]]) covers[m[1]]=m[2]; }
    const reCover2=/data-src="(https:\/\/pic[^"]+)"[\s\S]{0,400}?href="(?:https?:\/\/[^"]*)?\/detail\/(\d+)\/?"/gi;
    while((m=reCover2.exec(html))){ if(!covers[m[2]]) covers[m[2]]=m[1]; }
  }catch(eC){}
  try{
    const reLd=/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let lm;
    while((lm=reLd.exec(html))){
      let data=null;
      try{ data=JSON.parse(lm[1].trim()); }catch(eJ){ continue; }
      const nodes=[];
      if(data && Array.isArray(data['@graph'])) nodes.push.apply(nodes, data['@graph']);
      else if(data) nodes.push(data);
      for(let ni=0; ni<nodes.length; ni++){
        const node=nodes[ni];
        if(!node || node['@type']!=='ItemList') continue;
        const arr=node.itemListElement||[];
        for(let i=0;i<arr.length;i++){
          const it=arr[i]||{};
          const name=clean(it.name||'');
          const url=String(it.url||'');
          const mid=url.match(/\/detail\/(\d+)/);
          if(!mid || !name) continue;
          const id=mid[1];
          if(seen.has(id)) continue;
          seen.add(id);
          const card=huangguoaiToCard({id:id, title:name, cover:covers[id]||'', tags:[]}, s);
          if(card) out.push(card);
        }
      }
    }
  }catch(eLd){}
  if(out.length>=6) return out;
  /* 回退：HTML 卡片正则（可能含顶部公共热门，仍比空列表好） */
  try{
    const re=/href="(?:https?:\/\/[^"]*)?\/detail\/(\d+)\/?"[\s\S]{0,500}?data-src="(https:\/\/pic[^"]+)"[\s\S]{0,300}?alt="([^"]*)"/gi;
    let m;
    while((m=re.exec(html))){
      const id=m[1], cover=m[2], title=clean(m[3]||'');
      if(!id||seen.has(id)||!title) continue;
      seen.add(id);
      const card=huangguoaiToCard({id:id, title:title, cover:cover, tags:[]}, s);
      if(card) out.push(card);
    }
  }catch(e2){}
  if(out.length>=3) return out;
  /* 再兜底：title 链接 */
  try{
    const re3=/href="(?:https?:\/\/[^"]*)?\/detail\/(\d+)\/?"[^>]*>([^<]{2,40})/g;
    let m;
    while((m=re3.exec(html))){
      const id=m[1], title=clean(m[2]||'');
      if(!id||seen.has(id)||!title||title.length<2) continue;
      if(/^(首页|详情|更多|查看)/.test(title)) continue;
      seen.add(id);
      const card=huangguoaiToCard({id:id, title:title, cover:covers[id]||'', tags:[]}, s);
      if(card) out.push(card);
    }
  }catch(e3){}
  return out;
}
function huangguoaiTagMatch(it, tagName){
  const want=String(tagName||'').trim();
  if(!want) return true;
  const tags=Array.isArray(it&&it.tags)?it.tags:[];
  if(tags.some(t=>String(t).trim()===want)) return true;
  const SLUG2CN={dushi:'都市',xiandai:'现代',xiaoyuan:'校园',shunv:'熟女',haomen:'豪门',hougong:'后宫',luanlun:'乱伦',gufeng:'古风',qihuan:'奇幻',zhichang:'职场',yulequan:'娱乐圈',tianchong:'甜宠',nianxia:'年下',jiedi:'姐弟',dananzhu:'大男主',xuanhuan:'玄幻',lingyi:'灵异',wanghong:'网红',sm:'sm',chaonengli:'超能力',xingzhuan:'性转',chongsheng:'重生',xitong:'系统',chuanyue:'穿越'};
  const cn=SLUG2CN[want]||want;
  if(cn!==want && tags.some(t=>String(t).trim()===cn)) return true;
  return false;
}
/* 频道 HTML 路径映射（与官网主导航一致） */
const HUANGGUOAI_HTML_PATH={
  'ai-duanju':'/ai-duanju/',
  'ai-manju':'/ai-manju/',
  'ai-huanlian':'/ai-huanlian/',
  'ai-mogai':'/ai-mogai/',
  'rank':'/ranks/hot/',
  'ranks':'/ranks/hot/',
  'ranks/hot':'/ranks/hot/'
};

function huangguoaiDedupeCards(list){
  if(!list||!list.length) return list||[];
  const seen=new Set();
  const out=[];
  for(let i=0;i<list.length;i++){
    const x=list[i];
    if(!x) continue;
    const id=String(x._huangguoaiId||(String(x.href||'').replace(/^huangguoai:\/\//,''))||x.href||'');
    if(!id||seen.has(id)) continue;
    seen.add(id);
    out.push(x);
  }
  return out;
}
async function huangguoaiListByHtml(s, path){
  const html=await huangguoaiFetchHtml(s, path);
  return huangguoaiParseHtmlCards(html, s);
}
async function huangguoaiList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const tid=String(cat||'hot').trim();
  async function apiVideos(sort, p, pageSize){
    try{
      const r=await huangguoaiReq(s,'/api/videos',{page:p||page, page_size:pageSize||24, sort:sort||'hot'});
      return ((r&&r.data&&r.data.items)||[]).map(function(it){return huangguoaiToCard(it,s)}).filter(function(x){return x&&x.title});
    }catch(e){ return []; }
  }
  async function apiRank(p){
    try{
      const r=await huangguoaiReq(s,'/api/ranks/hot',{page:p||page});
      return ((r&&r.data&&r.data.items)||[]).map(function(it){return huangguoaiToCard(it,s)}).filter(function(x){return x&&x.title});
    }catch(e){ return []; }
  }
  // 排行榜
  if(tid==='rank'||tid==='ranks'||tid==='ranks/hot'){
    let items=await apiRank(page);
    if(items.length) return items;
    try{
      const cards=await huangguoaiListByHtml(s,'/ranks/hot/'+(page>1?('?page='+page):''));
      if(cards&&cards.length) return cards;
    }catch(e){}
    return await apiVideos('hot', page);
  }
  // 官网频道：优先 HTML（内容与官网一致），失败则 API 兜底（保证有内容）
  if(typeof HUANGGUOAI_HTML_PATH!=='undefined' && HUANGGUOAI_HTML_PATH[tid]){
    try{
      const path=HUANGGUOAI_HTML_PATH[tid]+(page>1?('?page='+page):'');
      const cards=await huangguoaiListByHtml(s, path);
      if(cards&&cards.length) return cards;
    }catch(e){ try{ console.warn('[huangguoai html]',tid,e); }catch(e2){} }
    // 换脸/魔改：标题过滤
    if(tid==='ai-huanlian'||tid==='ai-mogai'){
      const prefix=tid==='ai-huanlian'?'AI换脸':'AI魔改';
      const raw=[]; const seen={};
      for(let p=1; p<=10 && raw.length<page*24; p++){
        let batch=[];
        try{
          const r=await huangguoaiReq(s,'/api/videos',{page:p, page_size:40, sort:p%2?'new':'hot'});
          batch=(r&&r.data&&r.data.items)||[];
        }catch(e){ break; }
        for(let i=0;i<batch.length;i++){
          const it=batch[i]; const id=String(it.id||'');
          if(!id||seen[id]) continue;
          if(String(it.title||'').indexOf(prefix)<0) continue;
          seen[id]=1; raw.push(it);
        }
      }
      const mapped=raw.slice((page-1)*24, page*24).map(function(it){return huangguoaiToCard(it,s)}).filter(function(x){return x&&x.title});
      if(mapped.length) return mapped;
    }
    // 最终兜底：热门（总比空白强）
    return await apiVideos(tid==='ai-manju'?'new':'hot', page);
  }
  // 标签
  let tagSlug='';
  if(tid.indexOf('tag:')===0) tagSlug=tid.slice(4);
  else if(tid.indexOf('tag/')===0) tagSlug=tid.slice(4);
  if(tagSlug){
    try{
      const path='/tag/'+encodeURIComponent(tagSlug)+'/'+(page>1?('?page='+page):'');
      const cards=await huangguoaiListByHtml(s, path);
      if(cards&&cards.length>=4) return cards;
    }catch(e){}
    const SLUG2CN={dushi:'都市',xiandai:'现代',xiaoyuan:'校园',shunv:'熟女',haomen:'豪门',hougong:'后宫',luanlun:'乱伦',gufeng:'古风',qihuan:'奇幻',zhichang:'职场',yulequan:'娱乐圈',tianchong:'甜宠',nianxia:'年下',jiedi:'姐弟',dananzhu:'大男主',xuanhuan:'玄幻',lingyi:'灵异',wanghong:'网红',sm:'sm'};
    const cn=SLUG2CN[tagSlug]||tagSlug;
    const need=page*24;
    const raw=[]; const seen={};
    for(let p=1; p<=Math.min(12, page+6) && raw.length<need+4; p++){
      let items=[];
      try{
        const r=await huangguoaiReq(s,'/api/videos',{page:p, page_size:40, sort:p%2===0?'new':'hot'});
        items=((r&&r.data&&r.data.items)||[]);
      }catch(e){ break; }
      for(let i=0;i<items.length;i++){
        const it=items[i]; const id=String((it&&it.id)||'');
        if(!id||seen[id]) continue;
        if(typeof huangguoaiTagMatch==='function'){
          if(!huangguoaiTagMatch(it, cn) && !huangguoaiTagMatch(it, tagSlug)) continue;
        }
        seen[id]=1; raw.push(it);
      }
    }
    const mapped=raw.slice((page-1)*24, page*24).map(function(it){return huangguoaiToCard(it,s)}).filter(function(x){return x&&x.title});
    if(mapped.length) return mapped;
    return await apiVideos('hot', page);
  }
  // 热门 / 最新
  const sort=(tid==='new'||tid==='latest')?'new':'hot';
  let items=await apiVideos(sort, page);
  if(items.length) return items;
  // API 全挂时试首页 HTML
  try{
    const cards=await huangguoaiListByHtml(s, '/');
    if(cards&&cards.length) return cards;
  }catch(e){}
  return [];
}
async function huangguoaiSearch(s,q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  const out=[]; const seen=new Set();
  for(let page=1; page<=6 && out.length<40; page++){
    for(const sort of (page===1?['hot','new']:['hot'])){
      let items=[];
      try{
        const r=await huangguoaiReq(s,'/api/videos',{page:page, page_size:40, sort:sort});
        items=((r&&r.data&&r.data.items)||[]);
      }catch(e){ continue; }
      for(const it of items){
        const title=String(it.title||'');
        const desc=String(it.description||'');
        const tags=(Array.isArray(it.tags)?it.tags:[]).join(' ');
        if(title.indexOf(kw)<0 && desc.indexOf(kw)<0 && tags.indexOf(kw)<0) continue;
        const c=huangguoaiToCard(it,s);
        if(c&&c._huangguoaiId&&!seen.has(c._huangguoaiId)){ seen.add(c._huangguoaiId); out.push(c); }
      }
    }
  }
  return out.slice(0,40);
}

/* ===== 黄雀 FlickReels（www.flickreels.net）短剧：HTML/JSON-LD 解析，在线 m3u8 ===== */

/* ===== 黄雀 FlickReels：签名 API 列表 + JSON-LD 取 m3u8 ===== */
const FLICK_API='https://apiweb.flickreels.net';
const FLICK_HOSTS=['https://www.flickreels.net','https://flickreels.net'];
const FLICK_LOC='tc';
const FLICK_SIGN_SALT='nW8GqjbdSYRI';
const FLICK_LANG='4'; // 繁体
let _flickWorkingHost=null;
try{ _flickWorkingHost=localStorage.getItem('wo_flick_host')||null; }catch(e){}

/* tag_id 对照（官方 getCategoryList） */
const FLICK_TAGS={
  home:{id:'0',name:'All'},
  all:{id:'0',name:'All'},
  '甜宠':{id:'2111',name:'甜寵'},
  '霸总':{id:'2149',name:'霸總'},
  '重生':{id:'2087',name:'重生'},
  '穿越':{id:'2106',name:'穿越'},
  '复仇':{id:'2123',name:'復仇'},
  '都市':{id:'2120',name:'現代都市'},
  '现代都市':{id:'2120',name:'現代都市'},
  '古装':{id:'2119',name:'亞洲古裝'},
  '亚洲古装':{id:'2119',name:'亞洲古裝'},
  '爽剧':{id:'2283',name:'爽劇'},
  '浪漫':{id:'2130',name:'浪漫'},
  '大女主':{id:'2136',name:'大女主'},
  '豪门':{id:'2142',name:'豪門'},
  '逆袭':{id:'2112',name:'逆襲'}
};

function flickMd5(str){
  function md5cycle(x,k){var a=x[0],b=x[1],c=x[2],d=x[3];
    a=ff(a,b,c,d,k[0],7,-680876936);d=ff(d,a,b,c,k[1],12,-389564586);c=ff(c,d,a,b,k[2],17,606105819);b=ff(b,c,d,a,k[3],22,-1044525330);
    a=ff(a,b,c,d,k[4],7,-176418897);d=ff(d,a,b,c,k[5],12,1200080426);c=ff(c,d,a,b,k[6],17,-1473231341);b=ff(b,c,d,a,k[7],22,-45705983);
    a=ff(a,b,c,d,k[8],7,1770035416);d=ff(d,a,b,c,k[9],12,-1958414417);c=ff(c,d,a,b,k[10],17,-42063);b=ff(b,c,d,a,k[11],22,-1990404162);
    a=ff(a,b,c,d,k[12],7,1804603682);d=ff(d,a,b,c,k[13],12,-40341101);c=ff(c,d,a,b,k[14],17,-1502002290);b=ff(b,c,d,a,k[15],22,1236535329);
    a=gg(a,b,c,d,k[1],5,-165796510);d=gg(d,a,b,c,k[6],9,-1069501632);c=gg(c,d,a,b,k[11],14,643717713);b=gg(b,c,d,a,k[0],20,-373897302);
    a=gg(a,b,c,d,k[5],5,-701558691);d=gg(d,a,b,c,k[10],9,38016083);c=gg(c,d,a,b,k[15],14,-660478335);b=gg(b,c,d,a,k[4],20,-405537848);
    a=gg(a,b,c,d,k[9],5,568446438);d=gg(d,a,b,c,k[14],9,-1019803690);c=gg(c,d,a,b,k[3],14,-187363961);b=gg(b,c,d,a,k[8],20,1163531501);
    a=gg(a,b,c,d,k[13],5,-1444681467);d=gg(d,a,b,c,k[2],9,-51403784);c=gg(c,d,a,b,k[7],14,1735328473);b=gg(b,c,d,a,k[12],20,-1926607734);
    a=hh(a,b,c,d,k[5],4,-378558);d=hh(d,a,b,c,k[8],11,-2022574463);c=hh(c,d,a,b,k[11],16,1839030562);b=hh(b,c,d,a,k[14],23,-35309556);
    a=hh(a,b,c,d,k[1],4,-1530992060);d=hh(d,a,b,c,k[4],11,1272893353);c=hh(c,d,a,b,k[7],16,-155497632);b=hh(b,c,d,a,k[10],23,-1094730640);
    a=hh(a,b,c,d,k[13],4,681279174);d=hh(d,a,b,c,k[0],11,-358537222);c=hh(c,d,a,b,k[3],16,-722521979);b=hh(b,c,d,a,k[6],23,76029189);
    a=hh(a,b,c,d,k[9],4,-640364487);d=hh(d,a,b,c,k[12],11,-421815835);c=hh(c,d,a,b,k[15],16,530742520);b=hh(b,c,d,a,k[2],23,-995338651);
    a=ii(a,b,c,d,k[0],6,-198630844);d=ii(d,a,b,c,k[7],10,1126891415);c=ii(c,d,a,b,k[14],15,-1416354905);b=ii(b,c,d,a,k[5],21,-57434055);
    a=ii(a,b,c,d,k[12],6,1700485571);d=ii(d,a,b,c,k[3],10,-1894986606);c=ii(c,d,a,b,k[10],15,-1051523);b=ii(b,c,d,a,k[1],21,-2054922799);
    a=ii(a,b,c,d,k[8],6,1873313359);d=ii(d,a,b,c,k[15],10,-30611744);c=ii(c,d,a,b,k[6],15,-1560198380);b=ii(b,c,d,a,k[13],21,1309151649);
    a=ii(a,b,c,d,k[4],6,-145523070);d=ii(d,a,b,c,k[11],10,-1120210379);c=ii(c,d,a,b,k[2],15,718787259);b=ii(b,c,d,a,k[9],21,-343485551);
    x[0]=add32(a,x[0]);x[1]=add32(b,x[1]);x[2]=add32(c,x[2]);x[3]=add32(d,x[3]);}
  function cmn(q,a,b,x,s,t){a=add32(add32(a,q),add32(x,t));return add32((a<<s)|(a>>> (32-s)),b);}
  function ff(a,b,c,d,x,s,t){return cmn((b&c)|((~b)&d),a,b,x,s,t);}
  function gg(a,b,c,d,x,s,t){return cmn((b&d)|(c&(~d)),a,b,x,s,t);}
  function hh(a,b,c,d,x,s,t){return cmn(b^c^d,a,b,x,s,t);}
  function ii(a,b,c,d,x,s,t){return cmn(c^(b|(~d)),a,b,x,s,t);}
  function md51(s){var n=s.length,state=[1732584193,-271733879,-1732584194,271733878],i;
    for(i=64;i<=n;i+=64) md5cycle(state, md5blk(s.substring(i-64,i)));
    s=s.substring(i-64);var tail=Array(16).fill(0);
    for(i=0;i<s.length;i++) tail[i>>2]|=s.charCodeAt(i)<<((i%4)<<3);
    tail[i>>2]|=0x80<<((i%4)<<3);
    if(i>55){md5cycle(state,tail);tail=Array(16).fill(0);}
    tail[14]=n*8; md5cycle(state,tail); return state;}
  function md5blk(s){var md5blks=[],i; for(i=0;i<64;i+=4) md5blks[i>>2]=s.charCodeAt(i)+(s.charCodeAt(i+1)<<8)+(s.charCodeAt(i+2)<<16)+(s.charCodeAt(i+3)<<24); return md5blks;}
  function rhex(n){var s='',j; for(j=0;j<4;j++) s+=('0'+((n>>(j*8))&255).toString(16)).slice(-2); return s;}
  function add32(a,b){return (a+b)&0xFFFFFFFF;}
  return md51(str).map(rhex).join('');
}
function flickSignBody(obj){
  const a={};
  Object.keys(obj||{}).filter(k=>obj[k]!==undefined&&obj[k]!==null).sort().forEach(k=>{a[k]=obj[k]});
  const u=Object.keys(a).map(k=>k+'='+a[k]).join('&')+'&signSalt='+FLICK_SIGN_SALT;
  return {body:a, sign:flickMd5(u)};
}
function flickPicClean(u){
  u=String(u||'').trim();
  if(!u) return '';
  u=u.replace(/\?x-oss-process=[^&\s]+/i,'');
  if(u.startsWith('//')) u='https:'+u;
  return u;
}
function flickTitleToSlug(title){
  return String(title||'').replace(/[，,：:！!？?\s]/g,'').trim();
}
function flickApiToCard(it){
  if(!it) return null;
  const id=String(it.playlet_id||it.id||'').trim();
  if(!id) return null;
  const title=clean(it.title||it.name||'');
  const slug=flickTitleToSlug(title)||id;
  const pic=flickPicClean(it.cover||it.pic||it.poster||'');
  const num=it.upload_num||it.episode_num||it.total||'';
  return {
    title,
    href:'flickreels://'+id+'/'+encodeURIComponent(slug),
    pic,
    remark:num?('全'+num+'集'):'短剧',
    siteId:'flickreels',
    siteName:'黄雀',
    _flickId:id,
    _flickSlug:slug,
    _online:true,
    _noTmdb:true,
    quality:''
  };
}
async function flickApi(path, data){
  const {body, sign}=flickSignBody(Object.assign({language_id:FLICK_LANG}, data||{}));
  const headers={
    'Content-Type':'application/json',
    'Accept':'application/json',
    'sign':sign,
    'Web-System':'pc',
    'Origin':'https://www.flickreels.net',
    'Referer':'https://www.flickreels.net/'
  };
  const payload=JSON.stringify(body);
  const fm=await fmReady();
  const url=FLICK_API+path;
  let resp;
  if(fm&&fm.req){
    const r=await fm.req(url,{method:'POST',headers,body:payload,responseType:'json',timeout:12});
    if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r&&r.status)));
    resp=typeof r.body==='string'?JSON.parse(r.body):r.body;
  }else{
    const ac=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=ac?setTimeout(()=>{try{ac.abort()}catch(e){}},12000):null;
    try{
      const r=await fetch(url,{method:'POST',headers,body:payload,signal:ac?ac.signal:undefined});
      if(!r.ok) throw new Error('HTTP '+r.status);
      resp=await r.json();
    }finally{ if(timer) clearTimeout(timer); }
  }
  if(resp&&resp.status_code!==1&&resp.status_code!==0&&resp.status_code!==200){
    throw new Error(resp.msg||('业务错误 '+resp.status_code));
  }
  return resp;
}
async function flickFetchHtml(path, s){
  const hosts=[];
  if(_flickWorkingHost) hosts.push(_flickWorkingHost);
  (FLICK_HOSTS||[]).forEach(h=>{ if(hosts.indexOf(h)<0) hosts.push(h); });
  const fm=await fmReady();
  let lastErr=null;
  for(const base of hosts){
    try{
      const url=path.startsWith('http')?path:(base.replace(/\/+$/,'')+(path.startsWith('/')?path:'/'+path));
      const headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36','Accept-Language':'zh-TW,zh;q=0.9','Accept':'text/html','Referer':base+'/'};
      let html;
      if(fm&&fm.req){
        const r=await fm.req(url,{method:'GET',headers,responseType:'text',timeout:10});
        if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r&&r.status)));
        html=typeof r.body==='string'?r.body:String(r.body||'');
      }else{
        const r=await fetch(url,{method:'GET',headers,cache:'no-store'});
        if(!r.ok) throw new Error('HTTP '+r.status);
        html=await r.text();
      }
      if(base!==_flickWorkingHost){ _flickWorkingHost=base; try{ localStorage.setItem('wo_flick_host', base); }catch(e){} }
      return html;
    }catch(e){ lastErr=e; }
  }
  throw lastErr||new Error('黄雀源站不可达');
}
function flickResolveTag(cat){
  const tid=String(cat||'home');
  if(tid==='home'||tid==='hot'||tid==='all'||tid==='classify') return FLICK_TAGS.home;
  if(tid.indexOf('tag:')===0){
    const rest=tid.slice(4);
    if(FLICK_TAGS[rest]) return FLICK_TAGS[rest];
    // tag:甜宠:2111 or tag:2111
    const parts=rest.split(':');
    if(parts.length>=2) return {id:parts[parts.length-1], name:parts[0]};
    if(/^\d+$/.test(rest)) return {id:rest, name:rest};
  }
  if(FLICK_TAGS[tid]) return FLICK_TAGS[tid];
  return null;
}
async function flickreelsList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const tag=flickResolveTag(cat);
  try{
    if(tag){
      const r=await flickApi('/web/playlet_category/getPlayletList',{
        category_id:String(tag.id),
        page:page,
        page_size:24,
        language_id:FLICK_LANG
      });
      const items=((r&&r.data&&r.data.data)||(r&&r.data)||[]) ;
      const list=Array.isArray(items)?items:[];
      return list.map(flickApiToCard).filter(x=>x&&x.title&&x._flickId).slice(0,48);
    }
    // 未知分类：当搜索
    return await flickreelsSearch(s, String(cat||''));
  }catch(e){
    const msg=(e&&e.message)||String(e);
    throw new Error(/不可达|Failed to fetch|NetworkError|timeout|HTTP 5|HTTP 403|sign/i.test(msg)
      ?('黄雀源站不可达：'+msg)
      :msg);
  }
}
async function flickreelsSearch(s,q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  try{
    // 优先官方搜索页 HTML（封面齐全）
    const html=await flickFetchHtml('/'+FLICK_LOC+'/search?keyword='+encodeURIComponent(kw), s);
    const out=[]; const seen=new Set();
    const re=/<a[^>]+href="\/tc\/playlist\/([^/"#]+)\/(\d+)\/episode-1"[^>]*>[\s\S]{0,1200}?<img[^>]+(?:src|srcset)=["']([^"']+)["']/gi;
    let m;
    while((m=re.exec(html))){
      const slug=decodeURIComponent(m[1]);
      const id=String(m[2]);
      if(seen.has(id)) continue;
      seen.add(id);
      let pic=m[3].split(/\s*,\s*/)[0].trim().split(/\s+/)[0];
      pic=flickPicClean(pic);
      const title=clean(slug.replace(/[，]/g,' '));
      out.push({title,href:'flickreels://'+id+'/'+encodeURIComponent(slug),pic,remark:'短剧',siteId:'flickreels',siteName:'黄雀',_flickId:id,_flickSlug:slug,_online:true,_noTmdb:true});
    }
    if(out.length) return out.slice(0,40);
    // 兜底：用 API 全量第一页按标题过滤
    const r=await flickApi('/web/playlet_category/getPlayletList',{category_id:'0',page:1,page_size:40,language_id:FLICK_LANG});
    const items=((r&&r.data&&r.data.data)||[]);
    return items.map(flickApiToCard).filter(x=>x&&x.title&&x.title.indexOf(kw)>=0).slice(0,40);
  }catch(e){
    const msg=(e&&e.message)||String(e);
    throw new Error(/不可达|Failed to fetch|NetworkError|timeout|HTTP/i.test(msg)?('黄雀源站不可达：'+msg):msg);
  }
}
function flickExtractJsonLd(html){
  const blocks=[];
  const re=/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while((m=re.exec(html))){
    try{ blocks.push(JSON.parse(m[1])); }catch(e){
      // 有时内嵌转义
      try{ blocks.push(JSON.parse(m[1].replace(/&quot;/g,'"'))); }catch(e2){}
    }
  }
  return blocks;
}
async function flickResolveEpisodeUrl(slug, id, ep, s){
  const epn=Math.max(1, ep|0);
  const path='/'+FLICK_LOC+'/playlist/'+encodeURIComponent(slug)+'/'+id+'/episode-'+epn;
  const html=await flickFetchHtml(path, s);
  // 优先 JSON-LD contentUrl
  const lds=flickExtractJsonLd(html);
  for(const ld of lds){
    const u=ld&&(ld.contentUrl||(ld.encoding&&ld.encoding.contentUrl));
    if(u&&/\.m3u8/i.test(u)) return String(u);
  }
  // 兜底：正文里的 m3u8
  const m=html.match(/https?:\/\/[^"'\\\s]+playlet-hls[^"'\\\s]+\.m3u8[^"'\\\s]*/i);
  if(m) return m[0].replace(/\\u0026/g,'&').replace(/&amp;/g,'&');
  return '';
}
async function flickreelsDetail(v){
  const rawHref=String((v&&v.href)||'');
  let id=String((v&&v._flickId)||'');
  let slug=String((v&&v._flickSlug)||'');
  if((!id||!slug) && rawHref.indexOf('flickreels://')===0){
    const rest=rawHref.replace(/^flickreels:\/\//,'');
    const parts=rest.split('/');
    id=parts[0]||id;
    try{ slug=decodeURIComponent(parts.slice(1).join('/'))||slug; }catch(e){ slug=parts.slice(1).join('/')||slug; }
  }
  if(!id) return {info:{title:v&&v.title||'',pic:v&&v.pic||'',desc:'',siteName:'黄雀'},pans:[]};
  if(!slug) slug=id;
  const s=SITES.find(x=>x.id==='flickreels')||{name:'黄雀'};
  let info={title:v.title||slug,pic:v.pic||'',desc:'',siteName:s.name||'黄雀'};
  let total=0;
  try{
    const listPath='/'+FLICK_LOC+'/episodes-list/'+encodeURIComponent(slug)+'-'+id;
    const html=await flickFetchHtml(listPath, s);
    const t=html.match(/<title>([^<]+)<\/title>/i);
    if(t){
      let title=clean(t[1].replace(/\s*[|｜].*$/,'').replace(/完整劇集/g,'').replace(/完整剧集/g,''));
      if(title) info.title=title;
    }
    const d=html.match(/name=["']description["']\s+content=["']([^"']+)["']/i)
      || html.match(/content=["']([^"']+)["']\s+name=["']description["']/i);
    if(d){
      info.desc=clean(d[1]);
      const em=d[1].match(/(\d+)\s*集/);
      if(em) total=parseInt(em[1],10)||0;
    }
    // 页内出现的最大集号作为兜底
    let maxEp=0;
    html.replace(/episode-(\d+)/g,function(_,n){ const x=parseInt(n,10); if(x>maxEp) maxEp=x; });
    if(!total) total=maxEp;
    // 封面：详情页或沿用列表
    const img=html.match(/https:\/\/zshipubcf[^"'\s>]+\.jpe?g[^"'\s>]*/i);
    if(img) info.pic=flickPicClean(img[0]);
    else if(v.pic) info.pic=v.pic;
  }catch(e){
    try{ console.warn('[flickreels detail]',e); }catch(e2){}
  }
  if(!total||total<1) total=20;
  if(total>120) total=120; // 防护
  const pans=[];
  for(let i=1;i<=total;i++){
    pans.push({
      name:'第'+i+'集',
      title:'第'+i+'集',
      url:'flickreels-play://'+id+'/'+encodeURIComponent(slug)+'/'+i,
      type:'在线',
      flag:'黄雀',
      siteName:s.name||'黄雀',
      _online:true,
      _flickreels:true,
      _flickId:id,
      _flickSlug:slug,
      _flickEp:i
    });
  }
  // 全集挂到每条资源，播放页才能整表推送（对齐黄果）
  if(pans.length) pans.forEach(p=>{ p._allEpisodes=pans; });
  // 进详情：只等第 1 集真实 m3u8（秒开推送），其余全集后台高并发补
  async function flickResolveOne(e){
    try{
      if(!e || /\.m3u8/i.test(String(e.url||''))) return e&&e.url;
      const n=e._flickEp||1;
      const real=await flickResolveEpisodeUrl(e._flickSlug||slug, e._flickId||id, n, s);
      if(real){ e.url=real; e._online=true; e._flickreels=true; }
      return real||'';
    }catch(e1){ return ''; }
  }
  try{
    // 必须等第 1 集解析完再返回详情 → 点播放直接推正确地址
    if(pans[0]) await flickResolveOne(pans[0]);
  }catch(e){}
  // 其余集后台 10 路并发，不挡详情/首播
  const pending=pans.filter(e=>e&&!/\.m3u8/i.test(String(e.url||'')));
  if(pending.length){
    (async function flickWarmRest(){
      try{
        const queue=pending.slice();
        const workers=Array.from({length:Math.min(10, queue.length)}, async function(){
          while(queue.length){
            const e=queue.shift();
            if(e) await flickResolveOne(e);
          }
        });
        await Promise.all(workers);
      }catch(e2){}
    })();
  }
  return {info, pans, filmTitle:info.title};
}


/* ===== 禁果短剧（jinguoduanju.app）===== */
const JINGUO_API_DEFAULT='https://jinguoduanju.app';
var _jgToken='';
var _jgDevice='';
function jinguoBase(s){
  return String((s&&s.apiBase)||JINGUO_API_DEFAULT).replace(/\/+$/,'');
}
function jinguoUa(){
  return 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
}
function jinguoDeviceId(){
  if(_jgDevice) return _jgDevice;
  try{ _jgDevice=localStorage.getItem('wo_jg_device')||''; }catch(e){}
  if(!_jgDevice){
    _jgDevice='wo'+Math.random().toString(36).slice(2,10);
    try{ localStorage.setItem('wo_jg_device',_jgDevice); }catch(e2){}
  }
  return _jgDevice;
}
async function jinguoEnsureToken(s){
  if(_jgToken) return _jgToken;
  try{ _jgToken=localStorage.getItem('wo_jg_token')||''; }catch(e){}
  if(_jgToken) return _jgToken;
  const base=jinguoBase(s);
  const r=await req(base+'/api/v1/auth/device',16,false,{
    method:'POST',
    headers:{
      'Content-Type':'application/json',
      'User-Agent':jinguoUa(),
      'Origin':base,
      'Referer':base+'/',
      'Accept':'application/json'
    },
    body:JSON.stringify({deviceId:'h5:'+jinguoDeviceId(),platform:'h5'})
  });
  let body=r;
  try{ if(typeof r==='string') body=JSON.parse(r); }catch(e){}
  _jgToken=(body&&body.token)||'';
  if(!_jgToken) throw new Error('禁果无 token');
  try{ localStorage.setItem('wo_jg_token',_jgToken); }catch(e2){}
  return _jgToken;
}
async function jinguoApiGet(s, path, query){
  const base=jinguoBase(s);
  let qs='';
  if(query){
    const parts=[];
    Object.keys(query).forEach(function(k){
      if(query[k]==null||query[k]==='') return;
      parts.push(encodeURIComponent(k)+'='+encodeURIComponent(String(query[k])));
    });
    if(parts.length) qs='?'+parts.join('&');
  }
  async function once(tok){
    const r=await req(base+'/api/v1'+path+qs,16,false,{
      headers:{
        'User-Agent':jinguoUa(),
        'Origin':base,
        'Referer':base+'/',
        'Accept':'application/json',
        'Authorization':'Bearer '+tok
      }
    });
    try{ return typeof r==='string'?JSON.parse(r):r; }catch(e){ return r; }
  }
  let tok=await jinguoEnsureToken(s);
  try{
    return await once(tok);
  }catch(e){
    // token 失效时清缓存重取一次
    const msg=String((e&&e.message)||e||'');
    if(/401|403|token|授权|未登录/i.test(msg)){
      _jgToken='';
      try{ localStorage.removeItem('wo_jg_token'); }catch(e2){}
      tok=await jinguoEnsureToken(s);
      return await once(tok);
    }
    throw e;
  }
}
function jinguoAbs(s,u){
  u=String(u||'').trim();
  if(!u) return '';
  if(/^https?:\/\//i.test(u)) return u;
  const base=jinguoBase(s);
  if(u.charAt(0)==='/') return base+u;
  return base+'/'+u;
}
function jinguoToCard(it,s){
  if(!it) return null;
  const id=String(it.id||'');
  if(!id) return null;
  const ep=it.episodeCount||it.freeEpisodeCount||'';
  return {
    title:clean(it.title||id),
    href:'jinguo://'+id,
    pic:jinguoAbs(s, it.coverUrl||it.cover||''),
    remark:ep?('更新至'+ep+'集'):'禁果',
    siteId:(s&&s.id)||'jinguo',
    siteName:(s&&s.name)||'禁果',
    _jinguoId:id,
    _jg:true,
    _online:true,
    _noTmdb:true
  };
}
function jinguoCatQuery(cat){
  const c=String(cat||'heat');
  const q={page:1,pageSize:24};
  if(c==='heat'||c==='热度') q.sort='heat';
  else if(c==='latest'||c==='最新') q.sort='latest';
  else if(c==='landing'||c==='首页推荐') return {landing:true};
  else if(c==='nav_all'||c==='全部') q.navigationId=2;
  else if(c==='nav_original'||c==='原创精品') q.navigationId=7;
  else if(c==='nav_single'||c==='单体作品') q.navigationId=3;
  else if(c==='nav_anime'||c==='动漫改编') q.navigationId=6;
  else if(c==='nav_movie'||c==='影视改编') q.navigationId=5;
  else if(c==='len_multi'||c==='多集') q.length='multi';
  else if(c==='len_single'||c==='单集') q.length='single';
  else q.sort='heat';
  return q;
}
async function jinguoList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const meta=jinguoCatQuery(cat);
  if(meta.landing){
    const data=await jinguoApiGet(s,'/landing',{});
    let list=(data&&data.dramas)||[];
    if(!Array.isArray(list)) list=[];
    const size=24;
    return list.slice((page-1)*size, page*size).map(it=>jinguoToCard(it,s)).filter(Boolean);
  }
  const q=Object.assign({}, meta, {page:page, pageSize:24});
  const data=await jinguoApiGet(s,'/dramas',q);
  let list=Array.isArray(data)?data:((data&&(data.list||data.dramas||data.items))||[]);
  if(!Array.isArray(list)) list=[];
  // API 有时一次吐全量（>pageSize），本地按页切片；若已是分页结果则不再二次切片
  const size=24;
  if(list.length>size){
    list=list.slice((page-1)*size, page*size);
  }
  return list.map(it=>jinguoToCard(it,s)).filter(Boolean);
}
async function jinguoSearch(s,q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  try{
    const data=await jinguoApiGet(s,'/dramas',{page:1,pageSize:40,sort:'heat',q:kw});
    let list=Array.isArray(data)?data:((data&&(data.list||data.dramas))||[]);
    if(!Array.isArray(list)) list=[];
    // 无搜索接口时本地过滤热度列表
    list=list.filter(function(it){ return String(it.title||'').indexOf(kw)>=0; }).slice(0,40);
    return list.map(it=>jinguoToCard(it,s)).filter(Boolean);
  }catch(e){ return []; }
}
async function jinguoFetchPlay(s, episodeId){
  episodeId=String(episodeId||'').trim();
  if(!episodeId) return '';
  const play=await jinguoApiGet(s,'/episodes/'+encodeURIComponent(episodeId)+'/play');
  return String((play&&(play.videoUrl||play.url))||'').trim();
}
async function jinguoDetail(v){
  const id=String((v&&(v._jinguoId||v._jgId||String(v.href||'').replace(/^jinguo:\/\//,'')))||'').trim();
  const s=SITES.find(x=>x.id==='jinguo')||{apiBase:JINGUO_API_DEFAULT,name:'禁果'};
  let info={title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:'',siteName:s.name||'禁果',typeName:'短剧',cls:'短剧'};
  let pans=[];
  if(!id) return {info,pans,filmTitle:info.title};
  try{
    const data=await jinguoApiGet(s,'/dramas/'+encodeURIComponent(id));
    const drama=(data&&data.drama)||{};
    const eps=(data&&data.episodes)||[];
    info={
      title:clean(drama.title||v.title||id),
      pic:jinguoAbs(s, drama.coverUrl||v.pic||''),
      desc:clean((data&&data.description)||''),
      siteName:s.name||'禁果',
      typeName:'短剧',
      cls:'短剧',
      remarks:drama.episodeCount?('全'+drama.episodeCount+'集'):''
    };
    for(let i=0;i<eps.length;i++){
      const ep=eps[i];
      const n=ep.number||(i+1);
      pans.push({
        name:clean(ep.title||('第'+n+'集')),
        title:clean(ep.title||('第'+n+'集')),
        url:'jinguo-play://'+id+'/'+String(ep.id||''),
        type:'在线',
        flag:'禁果',
        siteName:'禁果',
        _online:true,
        _jg:true,
        _jinguo:true,
        _jinguoId:id,
        _jgEpId:String(ep.id||''),
        _jgEp:n
      });
    }
    if(!pans.length){
      pans.push({
        name:'第1集',title:'第1集',url:'jinguo-play://'+id+'/',
        type:'在线',flag:'禁果',siteName:'禁果',
        _online:true,_jg:true,_jinguo:true,_jinguoId:id,_jgEpId:'',_jgEp:1
      });
    }
    if(pans.length) pans.forEach(p=>{ p._allEpisodes=pans; });
    // 进详情预解析：先等第 1 集，其余后台
    async function resolveOne(e){
      try{
        if(!e||/^https?:\/\//i.test(String(e.url||''))) return;
        if(!e._jgEpId) return;
        const real=await jinguoFetchPlay(s, e._jgEpId);
        if(real){ e.url=real; e._online=true; }
      }catch(e1){}
    }
    if(pans[0]) await resolveOne(pans[0]);
    const pending=pans.filter(e=>e&&!/^https?:\/\//i.test(String(e.url||'')));
    if(pending.length){
      (async function(){
        try{
          const queue=pending.slice();
          const workers=Array.from({length:Math.min(8,queue.length)}, async function(){
            while(queue.length){
              const e=queue.shift();
              if(e) await resolveOne(e);
            }
          });
          await Promise.all(workers);
        }catch(e2){}
      })();
    }
  }catch(e){
    console&&console.warn&&console.warn('[jinguo detail]',e);
  }
  return {info,pans,filmTitle:info.title};
}


async function huangguoaiPlayUrl(s, vid, ep){
  const epn=ep||1;
  // 源站 play 接口通常只给一条 HLS；尝试带清晰度参数，有则取更优
  const attempts=[
    {ep:epn, quality:'1080'},
    {ep:epn, quality:'hd'},
    {ep:epn, definition:'high'},
    {ep:epn}
  ];
  let best='';
  for(let i=0;i<attempts.length;i++){
    try{
      const r=await huangguoaiReq(s,'/api/videos/'+encodeURIComponent(vid)+'/play', attempts[i]);
      const d=(r&&r.data)||{};
      const u=String(d.video_url||d.play_url||d.url||'').trim();
      if(!u) continue;
      // 优先带 1080/hd 字样或更长 auth 链（多为高码）
      if(!best) best=u;
      if(/1080|2160|hd|high/i.test(u) || u.length>best.length){ best=u; break; }
      // 第一次非空已够用时，若无清晰度参数命中则继续试
      if(i>=attempts.length-2 && best) break;
    }catch(e){}
  }
  return best;
}
async function huangguoaiDetail(v){
  const vodId=String((v&&(v._huangguoaiId||(String(v.href||'').replace(/^huangguoai:\/\//,''))))||'').trim();
  if(!vodId) return {info:{title:v&&v.title||'',pic:v&&v.pic||'',desc:'',siteName:'黄果'},pans:[]};
  const s=SITES.find(x=>x.id==='huangguoai')||{apiBase:HUANGGUOAI_API_DEFAULT,name:'黄果'};
  let info={title:v.title||'',pic:v.pic||v._sitePic||'',desc:'',siteName:s.name||'黄果'};
  let pans=[];
  try{
    const r=await huangguoaiReq(s,'/api/videos/'+encodeURIComponent(vodId));
    const d=(r&&r.data)||{};
    const cover=huangguoaiAbs(d.cover||v.pic||v._sitePic||'', s);
    info={
      title:clean(d.title||v.title||''),
      pic:cover,
      desc:clean(d.description||''),
      siteName:s.name||'黄果',
      actor:'',
      director:'',
      year:'',
      area:'',
      remarks:d.is_finished?('全'+(d.total_episodes||d.episode_count||'')+'集'):('更新至'+(d.episode_count||'')+'集'),
      typeName:(d.breadcrumb&&d.breadcrumb[0]&&d.breadcrumb[0].name)||'短剧',
      cls:(d.breadcrumb&&d.breadcrumb[0]&&d.breadcrumb[0].name)||'短剧',
      score:d.score||''
    };
    try{
      if(cover){
        v.pic=cover; v._sitePic=cover; v._noTmdb=true; v._hgEncCover=true;
        if(v._tmdbFull) delete v._tmdbFull;
        if(v._tmdbPoster) delete v._tmdbPoster;
        // 预解密详情封面
        huangguoaiDecryptCover(cover).then(u=>{
          if(u&&_currentDetailItem===v){
            v._decPic=u; v.pic=u;
            try{
              const bg=document.getElementById('detHeroBgA');
              if(bg) bg.style.backgroundImage='url("'+u+'")';
              const img=document.getElementById('detHeroImg');
              if(img){ img.src=u; img.classList.add('loaded'); }
            }catch(e){}
          }
        }).catch(()=>{});
      }
    }catch(eSync){}
    const eps=Array.isArray(d.episodes)?d.episodes:[];
    if(eps.length){
      for(const ep of eps){
        const n=ep.ep_num||ep.episode||1;
        const name=clean(ep.title||('第'+n+'集'))||('第'+n+'集');
        pans.push({
          name:name, title:name,
          url:'huangguoai-play://'+vodId+'/'+n,
          type:'最高画质', flag:'黄果', siteName:info.siteName,
          _online:true, _huangguoai:true, _huangguoaiId:vodId, _huangguoaiEp:n
        });
      }
    }else{
      const u=String(d.video_url||'').trim();
      if(u){
        pans.push({
          name:'第1集', title:'第1集', url:u, type:'最高画质', flag:'黄果',
          siteName:info.siteName, _online:true, _huangguoai:true, _huangguoaiId:vodId, _huangguoaiEp:1
        });
      }
    }
    if(pans.length>1) pans.forEach(p=>{ p._allEpisodes=pans; });
  }catch(e){
    console&&console.warn&&console.warn('[huangguoai detail]',e);
  }
  return {info,pans,filmTitle:info.title};
}


async function gz360List(s,cat,pg){
  const page=Math.max(1,pg|0);
  const id=String(cat||'p1');
  // 一级分类 p{pid}：返回多板块结构（官网首页样式）
  if(/^p\d+$/.test(id) || id==='hot' || id==='latest'){
    const parentId = id==='hot'||id==='latest' ? 1 : parseInt(id.slice(1),10);
    const r=await gzApi(s,'/Pc/Resource/ModuleInfo/ShowOnes',{parent_id:parentId,page:page,pageSize:page<=1?12:8});
    const sections=(r&&r.data&&r.data.list)||[];
    const outSections=[];
    const flat=[];
    const seen=new Set();
    sections.forEach(sec=>{
      const secName=clean(sec.type||sec.name||'')||'推荐';
      const cards=[];
      (sec.list||[]).forEach(it=>{
        const c=gzToCard(it,s);
        if(!c.title||!c._gzVodId||seen.has(c._gzVodId)) return;
        seen.add(c._gzVodId);
        c._section=secName;
        cards.push(c);
        flat.push(c);
      });
      if(cards.length) outSections.push({name:secName,list:cards});
    });
    // 「最新更新」改为不阻塞首屏：主列表返回后再后台补拉（避免多一次串行接口拖慢）
    // 已移除阻塞式 latestVideo 调用，首屏只依赖 ModuleInfo/ShowOnes
    // 带板块元数据的数组（兼容旧逻辑）
    const ret=flat.slice(0,120);
    ret._gzSections=outSections;
    ret._gzSectionMode=true;
    return ret;
  }
  // 二级类型 g{id}：按类型名搜索
  if(/^g\d+$/.test(id)){
    const gid=id.slice(1);
    let gname='';
    try{
      const groups=(s.catGroups)||{};
      Object.keys(groups).forEach(pk=>{
        (groups[pk]||[]).forEach(pair=>{
          if(String(pair[0])===id) gname=pair[1]||'';
        });
      });
    }catch(e){}
    const kw=gname||gid;
    const r=await gzApi(s,'/Pc/Search/GetList',{keywords:kw,page:page,page_size:24});
    const list=(r&&r.data&&r.data.list)||[];
    return list.map(it=>gzToCard(it,s)).filter(x=>x.title&&x._gzVodId).slice(0,60);
  }
  const r=await gzApi(s,'/Pc/Search/GetList',{keywords:String(cat||'剧'),page:page,page_size:24});
  const list=(r&&r.data&&r.data.list)||[];
  return list.map(it=>gzToCard(it,s)).filter(x=>x.title&&x._gzVodId).slice(0,60);
}
async function gz360Search(s,q){
  const r=await gzApi(s,'/Pc/Search/GetList',{keywords:String(q||'').trim(),page:1,page_size:40});
  const list=(r&&r.data&&r.data.list)||[];
  return list.map(it=>gzToCard(it,s)).filter(x=>x.title&&x._gzVodId).slice(0,40);
}
async function gz360Detail(v){
  const vodId=String((v&&(v._gzVodId||(String(v.href||'').replace(/^gz360:\/\//,''))))||'').trim();
  if(!vodId) return {info:{title:v&&v.title||'',pic:v&&v.pic||'',desc:'',siteName:'瓜子'},pans:[]};
  const s=SITES.find(x=>x.id==='gz360')||{apiBase:GZ360_API_DEFAULT,name:'瓜子'};
  let info={title:v.title||'',pic:v.pic||'',desc:'',siteName:s.name||'瓜子'};
  let pans=[];
  try{
    const r=await gzApi(s,'/Pc/Resource/GetVodInfo',{vod_id:String(vodId)});
    const vi=(r&&r.data&&r.data.vodInfo)||(r&&r.data)||{};
    info={
      title:gzCleanTitle(vi.vod_name||v.title||''),
      pic:gzAbsPic(vi.pic||v.pic||''),
      desc:clean(vi.vod_use_content||vi.vod_content||vi.vod_continu||vi.vod_blurb||''),
      siteName:s.name||'瓜子',
      actor:clean(vi.vod_actor||vi.actor||''),
      director:clean(vi.vod_director||vi.director||''),
      year:String(vi.vod_year||vi.year||'').replace(/[^0-9]/g,'').slice(0,4),
      area:clean(vi.vod_area||vi.area||''),
      lang:clean(vi.vod_lang||vi.lang||''),
      typeName:clean(vi.type_name||vi.vod_class||vi.class||''),
      cls:clean(vi.vod_class||vi.class||''),
      tag:clean(vi.vod_tag||vi.tag||''),
      remarks:clean(vi.vod_remarks||vi.remarks||vi.vod_continu||''),
      score:String(vi.vod_score||vi.score||vi.vod_douban_score||'')
    };
    // 详情里常带默认第1集 play_url
    if(vi.play_url&&/\.m3u8/i.test(vi.play_url)){
      pans.push({name:'1',title:info.title,url:vi.play_url,type:'最高画质',flag:'最高画质',siteName:info.siteName,_online:true});
    }
  }catch(e){}
  try{
    const r2=await gzApi(s,'/Pc/Resource/GetOnePlayList',{vod_id:String(vodId),pageSize:0,page:1});
    const urls=(r2&&r2.data&&r2.data.urls)||[];
    if(urls.length){
      const allEps=urls.map((u,i)=>({
        name:String(u.name||(i+1)),
        title:info.title,
        url:u.url,
        type:(u.resolution? (u.resolution+'P') : '最高画质'),
        flag:(u.resolution? (u.resolution+'P') : '最高画质'),
        siteName:info.siteName,
        _online:true
      })).filter(p=>p.url);
      // 每条都挂全集列表，播放时一次性推给原生播放器
      pans=allEps.map(ep=>Object.assign({},ep,{_allEpisodes:allEps}));
    }
  }catch(e){}
  return {info,pans,filmTitle:info.title};
}


/* ===== 金牌影院 ghw9zwp5.com：签名 API + 在线 m3u8（对齐瓜子模板）===== */
const JINPAI_API_DEFAULT='https://ghw9zwp5.com/api/mw-movie';
const JINPAI_SIGN_KEY='cb808529bae6b6be45ecfab29a4889bc';
let _jinpaiDeviceId=null;
function jinpaiDeviceId(){
  if(_jinpaiDeviceId)return _jinpaiDeviceId;
  try{_jinpaiDeviceId=localStorage.getItem('wo_jinpai_uuid')||''}catch(e){}
  if(!_jinpaiDeviceId){
    _jinpaiDeviceId='xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16)});
    try{localStorage.setItem('wo_jinpai_uuid',_jinpaiDeviceId)}catch(e){}
  }
  return _jinpaiDeviceId;
}
function jinpaiMd5(str){
  function cmn(q,a,b,x,s,t){a=a+q+x+t|0;return((a<<s)|(a>>>32-s))+b|0}
  function ff(a,b,c,d,x,s,t){return cmn((b&c)|(~b&d),a,b,x,s,t)}
  function gg(a,b,c,d,x,s,t){return cmn((b&d)|(c&~d),a,b,x,s,t)}
  function hh(a,b,c,d,x,s,t){return cmn(b^c^d,a,b,x,s,t)}
  function ii(a,b,c,d,x,s,t){return cmn(c^(b|~d),a,b,x,s,t)}
  function blks(s){const n=s.length,arr=[];for(let i=0;i<64;i+=4)arr[i>>2]=s.charCodeAt(i)|(s.charCodeAt(i+1)<<8)|(s.charCodeAt(i+2)<<16)|(s.charCodeAt(i+3)<<24);return arr}
  function cycle(x,k){let a=x[0],b=x[1],c=x[2],d=x[3];
    a=ff(a,b,c,d,k[0],7,-680876936);d=ff(d,a,b,c,k[1],12,-389564586);c=ff(c,d,a,b,k[2],17,606105819);b=ff(b,c,d,a,k[3],22,-1044525330);
    a=ff(a,b,c,d,k[4],7,-176418897);d=ff(d,a,b,c,k[5],12,1200080426);c=ff(c,d,a,b,k[6],17,-1473231341);b=ff(b,c,d,a,k[7],22,-45705983);
    a=ff(a,b,c,d,k[8],7,1770035416);d=ff(d,a,b,c,k[9],12,-1958414417);c=ff(c,d,a,b,k[10],17,-42063);b=ff(b,c,d,a,k[11],22,-1990404162);
    a=ff(a,b,c,d,k[12],7,1804603682);d=ff(d,a,b,c,k[13],12,-40341101);c=ff(c,d,a,b,k[14],17,-1502002290);b=ff(b,c,d,a,k[15],22,1236535329);
    a=gg(a,b,c,d,k[1],5,-165796510);d=gg(d,a,b,c,k[6],9,-1069501632);c=gg(c,d,a,b,k[11],14,643717713);b=gg(b,c,d,a,k[0],20,-373897302);
    a=gg(a,b,c,d,k[5],5,-701558691);d=gg(d,a,b,c,k[10],9,38016083);c=gg(c,d,a,b,k[15],14,-660478335);b=gg(b,c,d,a,k[4],20,-405537848);
    a=gg(a,b,c,d,k[9],5,568446438);d=gg(d,a,b,c,k[14],9,-1019803690);c=gg(c,d,a,b,k[3],14,-187363961);b=gg(b,c,d,a,k[8],20,1163531501);
    a=gg(a,b,c,d,k[13],5,-1444681467);d=gg(d,a,b,c,k[2],9,-51403784);c=gg(c,d,a,b,k[7],14,1735328473);b=gg(b,c,d,a,k[12],20,-1926607734);
    a=hh(a,b,c,d,k[5],4,-378558);d=hh(d,a,b,c,k[8],11,-2022574463);c=hh(c,d,a,b,k[11],16,1839030562);b=hh(b,c,d,a,k[14],23,-35309556);
    a=hh(a,b,c,d,k[1],4,-1530992060);d=hh(d,a,b,c,k[4],11,1272893353);c=hh(c,d,a,b,k[7],16,-155497632);b=hh(b,c,d,a,k[10],23,-1094730640);
    a=hh(a,b,c,d,k[13],4,681279174);d=hh(d,a,b,c,k[0],11,-358537222);c=hh(c,d,a,b,k[3],16,-722521979);b=hh(b,c,d,a,k[6],23,76029189);
    a=hh(a,b,c,d,k[9],4,-640364487);d=hh(d,a,b,c,k[12],11,-421815835);c=hh(c,d,a,b,k[15],16,530742520);b=hh(b,c,d,a,k[2],23,-995338651);
    a=ii(a,b,c,d,k[0],6,-198630844);d=ii(d,a,b,c,k[7],10,1126891415);c=ii(c,d,a,b,k[14],15,-1416354905);b=ii(b,c,d,a,k[5],21,-57434055);
    a=ii(a,b,c,d,k[12],6,1700485571);d=ii(d,a,b,c,k[3],10,-1894986606);c=ii(c,d,a,b,k[10],15,-1051523);b=ii(b,c,d,a,k[1],21,-2054922799);
    a=ii(a,b,c,d,k[8],6,1873313359);d=ii(d,a,b,c,k[15],10,-30611744);c=ii(c,d,a,b,k[6],15,-1560198380);b=ii(b,c,d,a,k[13],21,1309151649);
    a=ii(a,b,c,d,k[4],6,-145523070);d=ii(d,a,b,c,k[11],10,-1120210379);c=ii(c,d,a,b,k[2],15,718787259);b=ii(b,c,d,a,k[9],21,-343485551);
    x[0]=x[0]+a|0;x[1]=x[1]+b|0;x[2]=x[2]+c|0;x[3]=x[3]+d|0}
  str=unescape(encodeURIComponent(str));
  const n=str.length,state=[1732584193,-271733879,-1732584194,271733878];
  let i;for(i=64;i<=n;i+=64)cycle(state,blks(str.substring(i-64,i)));
  str=str.substring(i-64);const tail=new Array(16).fill(0);
  for(i=0;i<str.length;i++)tail[i>>2]|=str.charCodeAt(i)<<((i%4)<<3);
  tail[i>>2]|=0x80<<((i%4)<<3);
  if(i>55){cycle(state,tail);for(let j=0;j<16;j++)tail[j]=0}
  tail[14]=n*8;cycle(state,tail);
  let out='';for(i=0;i<4;i++)for(let j=0;j<4;j++)out+=('0'+((state[i]>>(j*8))&255).toString(16)).slice(-2);
  return out;
}
function jinpaiSha1Sync(str){
  function rotl(n,s){return(n<<s)|(n>>>32-s)}
  function toHex(i){let h='';for(let b=7;b>=0;b--)h+=((i>>(b*4))&0xf).toString(16);return h}
  str=unescape(encodeURIComponent(str));
  const words=[];
  for(let i=0;i<str.length;i++) words[i>>2]|=str.charCodeAt(i)<<((3-i%4)*8);
  const l=str.length*8;
  words[l>>5]|=0x80<<(24-l%32);
  words[((l+64>>9)<<4)+15]=l;
  let H0=0x67452301,H1=0xEFCDAB89,H2=0x98BADCFE,H3=0x10325476,H4=0xC3D2E1F0;
  const w=new Array(80);
  for(let i=0;i<words.length;i+=16){
    let a=H0,b=H1,c=H2,d=H3,e=H4;
    for(let j=0;j<80;j++){
      w[j]=j<16?words[i+j]|0:rotl(w[j-3]^w[j-8]^w[j-14]^w[j-16],1);
      let f,k;
      if(j<20){f=(b&c)|(~b&d);k=0x5A827999}
      else if(j<40){f=b^c^d;k=0x6ED9EBA1}
      else if(j<60){f=(b&c)|(b&d)|(c&d);k=0x8F1BBCDC}
      else{f=b^c^d;k=0xCA62C1D6}
      const temp=(rotl(a,5)+f+e+k+w[j])|0;
      e=d;d=c;c=rotl(b,30);b=a;a=temp;
    }
    H0=H0+a|0;H1=H1+b|0;H2=H2+c|0;H3=H3+d|0;H4=H4+e|0;
  }
  return toHex(H0)+toHex(H1)+toHex(H2)+toHex(H3)+toHex(H4);
}
async function jinpaiSha1(str){
  try{
    if(crypto&&crypto.subtle&&crypto.subtle.digest){
      const buf=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
    }
  }catch(e){}
  return jinpaiSha1Sync(str);
}
async function jinpaiApi(s,path,params,opts){
  opts=opts||{};
  // 播放地址接口返回的 m3u8 按请求 IP 签名（whip），必须在本机拉，禁止走 CORS 代理
  const isPlay=opts.play||/episode\/url/i.test(path||'');
  const bases=[];
  const hosts=(s&&s.apiHosts)||[];
  hosts.forEach(h=>{const b=String(h||'').replace(/\/+$/,''); if(b&&bases.indexOf(b)<0)bases.push(b)});
  const preferred=((s&&s.apiBase)||JINPAI_API_DEFAULT).replace(/\/+$/,'');
  if(bases.indexOf(preferred)<0) bases.unshift(preferred);
  ['https://ghw9zwp5.com/api/mw-movie','https://ghw9zwp5.com/mw-movie','https://ady.wxojcopfw.com/mw-movie'].forEach(b=>{if(bases.indexOf(b)<0)bases.push(b)});
  const t=String(Date.now());
  const clean={};
  Object.keys(params||{}).forEach(k=>{
    const v=params[k];
    if(v===undefined||v===null||v===''||v==='undefined'||v==='null')return;
    clean[k]=String(v);
  });
  const keys=Object.keys(clean).sort();
  const g=keys.map(k=>k+'='+clean[k]).join('&');
  const raw=g?(g+'&key='+JINPAI_SIGN_KEY+'&t='+t):('key='+JINPAI_SIGN_KEY+'&t='+t);
  const sign=await jinpaiSha1(jinpaiMd5(raw));
  const qs=keys.map(k=>encodeURIComponent(k)+'='+encodeURIComponent(clean[k])).join('&');
  const hdr={
    'Accept':'application/json',
    'client-type':'1',
    'deviceId':jinpaiDeviceId(),
    'sign':sign,
    't':t,
    'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Referer':'https://ghw9zwp5.com/',
    'Origin':'https://ghw9zwp5.com'
  };
  const fm=await fmReady();
  let lastErr='';
  for(const base of bases){
    const url=base+path+(qs?('?'+qs):'');
    // ① 原生桥接（本机 IP，播放链接才能用）
    if(fm&&fm.req){
      try{
        const r=await fm.req(url,{method:'GET',headers:hdr,responseType:'text',timeout:16});
        if(r&&r.ok){
          let body=r.body;
          if(body!=null&&typeof body!=='string') body=JSON.stringify(body);
          const data=body?JSON.parse(body):{};
          if(data&&data.code&&data.code!==200) throw new Error(data.msg||('code '+data.code));
          return data;
        }
        lastErr=(r&&(r.error||('HTTP '+r.status)))||'原生请求失败';
      }catch(e){ lastErr=(e&&e.message)||String(e); }
    }
    // ② 浏览器直连（非播放接口才允许；播放接口直连也会被 CORS 拦）
    if(!isPlay){
      try{
        const ac=new AbortController();
        const timer=setTimeout(()=>ac.abort(),16000);
        let resp;
        try{
          resp=await fetch(url,{method:'GET',headers:{'Accept':'application/json','client-type':'1','deviceId':hdr.deviceId,'sign':sign,'t':t},signal:ac.signal});
        }finally{clearTimeout(timer)}
        if(resp&&resp.ok){
          const data=await resp.json();
          if(data&&data.code&&data.code!==200) throw new Error(data.msg||('code '+data.code));
          return data;
        }
        lastErr=resp?('HTTP '+resp.status):'无响应';
      }catch(e){ lastErr=(e&&e.message)||String(e); }
    }
  }
  if(isPlay && !(fm&&fm.req))
    throw new Error('金牌播放需在 App 内打开（m3u8 按设备 IP 签名，浏览器/代理无法播放）');
  throw new Error(lastErr||'金牌接口请求失败');
}
function jinpaiToCard(it,s){
  const id=String(it.vodId||it.id||'');
  const title=clean(it.vodName||it.title||'');
  const pic=String(it.vodPic||it.pic||'').trim();
  const remark=clean(it.vodRemarks||it.vodSerial||it.vodClass||it.typeName||s.name||'金牌');
  return{title,href:'jinpai://'+id,pic,remark,siteId:s.id,siteName:s.name||'金牌',quality:getQuality(title+' '+remark),_jinpaiVodId:id,_online:true};
}
async function jinpaiList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const type1=String(cat||'1');
  // ① 优先 HTML 抓取（走通用 get：App 原生桥接最稳）
  try{
    let path='/vod/show/id/'+type1;
    if(page>1) path+='/page/'+page;
    const r=await get(s,path,16,true);
    const d=doc(r.html);
    const els=[...d.querySelectorAll('a.content-card')];
    if(els.length){
      const cards=els.map(el=>{
        const href=el.getAttribute('href')||'';
        const id=(href.match(/\/detail\/(\d+)/)||[])[1]||'';
        const img=el.querySelector('img');
        let title=clean((img&&(img.getAttribute('alt')||''))||'');
        if(!title){
          const tn=el.querySelector('.title-name,.title-names,.title');
          if(tn) title=clean(tn.textContent||'');
        }
        if(!title) title=clean(el.textContent||'');
        let pic='';
        if(img){
          pic=img.getAttribute('src')||img.getAttribute('data-src')||'';
          if(!pic){
            const ss=(img.getAttribute('srcset')||img.getAttribute('srcSet')||'').split(',')[0].trim().split(/\s+/)[0];
            if(ss) pic=ss;
          }
          if(!pic){
            const st=img.getAttribute('style')||'';
            const bm=st.match(/url\((['"]?)([^)'"]+)\1\)/);
            if(bm) pic=bm[2];
          }
        }
        title=stripTitleNoise(title).slice(0,60);
        if(!id||!title) return null;
        return{title,href:'jinpai://'+id,pic:pic||'',remark:s.name||'金牌',siteId:s.id,siteName:s.name||'金牌',quality:getQuality(title),_jinpaiVodId:id,_online:true};
      }).filter(Boolean).slice(0,60);
      if(cards.length) return cards;
    }
  }catch(eHtml){}
  // ② 签名 API 兜底
  const r=await jinpaiApi(s,'/anonymous/video/list',{type1,pageNum:page,pageSize:24,clientType:1});
  return(((r&&r.data&&r.data.list)||[]).map(it=>jinpaiToCard(it,s)).filter(x=>x.title&&x._jinpaiVodId).slice(0,60));
}
async function jinpaiSearch(s,q){
  const kw=String(q||'').trim();
  if(!kw)return[];
  const r=await jinpaiApi(s,'/anonymous/video/searchByWord',{keyword:kw,pageNum:1,pageSize:40});
  const list=((r&&r.data&&r.data.result&&r.data.result.list)||(r&&r.data&&r.data.list)||[]);
  return list.map(it=>jinpaiToCard(it,s)).filter(x=>x.title&&x._jinpaiVodId).slice(0,40);
}

function jinpaiOfficialPlayUrl(vodId,nid){
  vodId=String(vodId||'').trim(); nid=String(nid||'').trim();
  if(!vodId) return '';
  if(nid) return 'https://ghw9zwp5.com/vod/play/'+vodId+'/sid/'+nid;
  return 'https://ghw9zwp5.com/detail/'+vodId;
}
function jinpaiOpenOfficial(vodId,nid){
  const u=jinpaiOfficialPlayUrl(vodId,nid);
  if(!u) return false;
  try{
    if(window.fm&&fm.open){ fm.open(u); return true; }
  }catch(e){}
  try{ window.open(u,'_blank'); return true; }catch(e){}
  try{ location.href=u; return true; }catch(e){}
  return false;
}

function jinpaiPickBestUrl(list){
  const arr=(list||[]).filter(x=>x&&x.url);
  if(!arr.length)return null;
  // CDN 实测 needLogin 仅前端门禁，1080/720 直链可播 → 优先高分辨率
  arr.sort((a,b)=>(b.resolution|0)-(a.resolution|0));
  return arr[0];
}
async function jinpaiEpisodeUrl(s,vodId,nid){
  const r=await jinpaiApi(s,'/anonymous/v2/video/episode/url',{id:String(vodId),nid:String(nid),clientType:1},{play:true});
  const list=(r&&r.data&&r.data.list)||[];
  // 优先最高分辨率（1080>720>480）；needLogin 仅为官网前端限制，直链可播
  const best=jinpaiPickBestUrl(list);
  if(!best)return null;
  return{url:best.url,resolution:best.resolution,resolutionName:best.resolutionName||((best.resolution||'')+'P'),flag:!!best.flag,needLogin:!!best.needLogin};
}
/* 从详情 HTML 提取分集 nid（API 失败时的兜底，走通用 get） */
async function jinpaiScrapeEpisodes(s,vodId){
  const out=[];
  try{
    const r=await get(s,'/detail/'+vodId,16,true);
    const html=r.html||'';
    const seen=new Set();
    const re=/\/vod\/play\/(\d+)\/(?:sid\/|[^/\s"']*\/)?(\d+)/g;
    let m;
    while((m=re.exec(html))){
      if(String(m[1])!==String(vodId)) continue;
      const nid=String(m[2]);
      if(seen.has(nid)) continue;
      seen.add(nid);
      out.push({nid,name:String(out.length+1)});
    }
    // 名称：蓝光等
    try{
      const re2=/href="\/vod\/play\/\d+\/sid\/(\d+)"[^>]*>([^<]{1,20})</g;
      let m2; const names={};
      while((m2=re2.exec(html))){ names[m2[1]]=clean(m2[2]); }
      out.forEach(ep=>{ if(names[ep.nid]) ep.name=names[ep.nid]; });
    }catch(e){}
  }catch(e){}
  return out;
}
/* 相对分片 → 绝对地址，避免播放器 -1004 */
function jinpaiAbsM3u8(text, playlistUrl){
  if(!text||text.indexOf('#EXT')===-1) return '';
  return text.split(/\r?\n/).map(line=>{
    const t=String(line||'').trim();
    if(!t||t.charAt(0)==='#') return line;
    if(/^https?:\/\//i.test(t)) return t;
    try{ return new URL(t, playlistUrl).href; }catch(e){
      try{ return playlistUrl.replace(/\/[^\/\?]*(\?.*)?$/,'/')+t.replace(/^\//,''); }catch(e2){ return t; }
    }
  }).join('\n');
}
async function jinpaiPreparePlayUrl(rawUrl, hdr){
  const url=String(rawUrl||'').trim();
  if(!url) return {url,proxies:[url]};
  // 验证并绝对化
  try{
    const txt=await gzFetchText(url, hdr||{});
    if(txt&&txt.indexOf('#EXT')!==-1){
      const abs=jinpaiAbsM3u8(txt, url);
      if(abs&&abs.length>20){ /* playlist ok */ }
    }
  }catch(e){}
  const proxies=gzProxyM3u8(url, hdr||{});
  return {url,proxies};
}
async function jinpaiDetail(v){
  const vodId=String((v&&(v._jinpaiVodId||(String(v.href||'').replace(/^jinpai:\/\//,''))))||'').trim();
  if(!vodId) return {info:{title:v&&v.title||'',pic:v&&v.pic||'',desc:'',siteName:'金牌'},pans:[]};
  const s=SITES.find(x=>x.id==='jinpai')||{apiBase:JINPAI_API_DEFAULT,name:'金牌'};
  let info={title:v.title||'',pic:v.pic||'',desc:'',siteName:s.name||'金牌'};
  let episodeList=[];
  // ① 签名 API 详情
  try{
    const r=await jinpaiApi(s,'/anonymous/video/detail',{id:String(vodId)});
    const vi=(r&&r.data)||{};
    info={
      title:clean(vi.vodName||v.title||''),
      pic:String(vi.vodPic||v.pic||'').trim(),
      desc:clean(String(vi.vodContent||vi.vodBlurb||'').replace(/<[^>]+>/g,' ')),
      siteName:s.name||'金牌',
      actor:clean(vi.vodActor||''),
      director:clean(vi.vodDirector||''),
      year:String(vi.vodYear||'').replace(/[^0-9]/g,'').slice(0,4),
      area:clean(vi.vodArea||''),
      lang:clean(vi.vodLang||''),
      typeName:clean(vi.typeName||vi.vodClass||''),
      cls:clean(vi.vodClass||''),
      tag:clean(vi.vodTag||''),
      remarks:clean(vi.vodRemarks||vi.vodSerial||''),
      score:String(vi.vodScore||vi.vodDoubanScore||'')
    };
    episodeList=Array.isArray(vi.episodeList)?vi.episodeList.map(ep=>({nid:String(ep.nid||''),name:String(ep.name||ep.sort||'')})):[];
    episodeList=episodeList.filter(ep=>ep.nid&&ep.nid!==vodId); // 禁止用 vodId 冒充 nid
  }catch(e){ console&&console.warn&&console.warn('[jinpai detail api]',e); }
  // ② HTML 兜底抓 nid（API 挂了也能拿到分集号）
  if(!episodeList.length){
    try{
      const scraped=await jinpaiScrapeEpisodes(s,vodId);
      if(scraped.length) episodeList=scraped;
    }catch(e){}
  }
  if(!episodeList.length){
    // 没有任何 nid：无法请求播放地址
    return {info,pans:[],filmTitle:info.title};
  }
  // ③ 解析播放地址
  const slots=episodeList.slice(0,20).map((ep,i)=>({
    name:String(ep.name||(i+1)),
    title:info.title,
    url:'',
    type:'最高画质',
    flag:'最高画质',
    siteName:info.siteName,
    _online:true,
    _jinpai:true,
    _jinpaiVodId:vodId,
    _jinpaiNid:String(ep.nid)
  }));
  const queue=slots.slice();
  async function worker(){
    while(queue.length){
      const ep=queue.shift();
      if(!ep||!ep._jinpaiNid) continue;
      try{
        const play=await jinpaiEpisodeUrl(s, vodId, ep._jinpaiNid);
        if(play&&play.url){
          ep.url=play.url;
          // 名称带清晰度，type 固定「最高画质」保证走在线播放分支
          if(play.resolutionName) ep.name=String(ep.name||'')+(String(ep.name).indexOf(play.resolutionName)>=0?'':(' · '+play.resolutionName));
        }
      }catch(e){}
    }
  }
  await Promise.all([worker(),worker(),worker(),worker()]);
  // 再强拉第一条
  if(!slots.some(x=>x.url) && slots[0]){
    try{
      const play=await jinpaiEpisodeUrl(s, vodId, slots[0]._jinpaiNid);
      if(play&&play.url) slots[0].url=play.url;
    }catch(e){}
  }
  const withUrl=slots.filter(x=>x.url);
  // 无直链时仍保留分集（点播走官网 / 再取链），避免详情空白
  const useList=withUrl.length?withUrl:slots.filter(x=>x._jinpaiNid);
  if(!useList.length){
    return {info,pans:[],filmTitle:info.title};
  }
  // 无 url 时塞官网页作为可点链接，方便浏览器直接开
  useList.forEach(ep=>{
    if(!ep.url && ep._jinpaiVodId && ep._jinpaiNid){
      ep.url=jinpaiOfficialPlayUrl(ep._jinpaiVodId, ep._jinpaiNid);
      ep._official=true;
      ep.type='官网';
      ep.flag='官网';
    }
  });
  const pans=useList.map(ep=>Object.assign({},ep,{_allEpisodes:useList}));
  return {info,pans,filmTitle:info.title};
}




/* ===== 通用 MacCMS V10 provide/vod 采集解析（TVBox 同款接口，m3u8 在线播放）===== */
async function maccmsApi(s, qs){
  // qs: 查询串（不含前导 ?），如 'ac=list&pg=1'
  // 复用全局 req()：App 内走 fm.req 原生桥接；纯浏览器网页走「直连 → CORS 代理」兜底，
  // 与其它所有站源完全一致（这些 MacCMS 接口不返回 CORS 头，浏览器直连会被挡，必须靠代理层）。
  // 浏览器网页（非 App）且未配置任何代理时：直连必被 CORS 拦截，再试已失效的公共代理只会长时间
  // 假死（表现为「一直在刷新」）。同步判定（不等待 fmReady 的 4s 探测）后直接快速失败并给明确提示，
  // 不再把请求丢进 req() 的代理轮询。App 内 window.fm 通常早已注入，_fmNow 为真 → 跳过本拦截。
  const _fmNow=(typeof window!=='undefined')&&(window.fm||window.fongmiBridge||(typeof _discoverBridge==='function'&&_discoverBridge()));
  if(!_fmNow && !CF_PROXY){
    throw new Error('需在 App 壳内打开，或配置代理（wo_cf_proxy）才能访问该采集源');
  }
  const fm=await fmReady();
  const base=String(s.apiBase||'').replace(/\/+$/,'');
  const url=base+'?'+qs;
  let lastErr='';
  try{
    const body=await req(url,16,true);
    if(body!=null&&body!==''){
      let data=(typeof body==='string')?JSON.parse(body):body;
      if(data&&data.code===1) return data;
      lastErr='code '+(data&&data.code);
    }else{ lastErr='空响应'; }
  }catch(e){ lastErr=(e&&e.message)||String(e); }
  throw new Error(lastErr||'MacCMS 接口请求失败');
}

function maccmsToCard(it,s){
  const id=String(it.vod_id!=null?it.vod_id:(it.id!=null?it.id:'')).trim();
  let pic=String(it.vod_pic||it.pic||'').trim();
  const root=(s.domains&&s.domains[0])||'';
  if(pic&&pic.charAt(0)==='/'&&root) pic=root.replace(/\/$/,'')+pic;
  const title=clean(it.vod_name||it.title||'');
  const remark=clean(it.vod_remarks||it.vod_class||it.type_name||'');
  return {title,href:'maccms://'+s.id+'/'+id,pic,remark,siteId:s.id,siteName:s.name,quality:getQuality(title+' '+remark),_online:true,_maccms:true,_maccmsId:id};
}

async function maccmsList(s,cat,pg){
  const page=Math.max(1,pg|0);
  // 最新走 ac=list&pg=N；真实分类走 ac=list&t={type_id}&pg=N（t 为正确过滤参数，type= 会串类）
  const qs=(cat&&cat!=='latest')?('ac=list&t='+encodeURIComponent(cat)+'&pg='+page):('ac=list&pg='+page);
  const data=await maccmsApi(s,qs);
  const list=((data&&data.list)||[]);
  let cards=list.map(it=>maccmsToCard(it,s)).filter(x=>x.title&&x._maccmsId).slice(0,60);
  // ac=list 不返回 vod_pic，单独批取详情补封面（失败不影响列表展示）
  if(cards.length){
    try{
      const ids=cards.map(c=>c._maccmsId).join(',');
      const dd=await maccmsApi(s,'ac=detail&ids='+encodeURIComponent(ids));
      const map={};
      ((dd&&dd.list)||[]).forEach(it=>{ const id=String(it.vod_id!=null?it.vod_id:''); if(id) map[id]=String(it.vod_pic||'').trim(); });
      const root=(s.domains&&s.domains[0])||'';
      cards.forEach(c=>{ let p=map[c._maccmsId]||''; if(p&&p.charAt(0)==='/'&&root) p=root.replace(/\/$/,'')+p; if(p) c.pic=p; });
    }catch(e){}
  }
  return cards;
}

async function maccmsCats(s){
  // 聚合真实分类：① 列表前几页（有真实内容、最可靠）② ?ac=type 采样补充（确保国产/内地/电视剧不被漏）
  // 排序：国产剧/内地剧/电视剧/大陆剧 置顶 → 作为站点首页默认分类；其次其它剧；最后非剧（电影/综艺/动漫…）
  const seen={};
  const add=(tid,tnm)=>{ tid=String(tid!=null?tid:'').trim(); tnm=clean(tnm||''); if(tid&&tnm&&!seen[tid]) seen[tid]=tnm; };
  try{
    for(let pg=1; pg<=4; pg++){
      const data=await maccmsApi(s,'ac=list&pg='+pg);
      const list=((data&&data.list)||[]);
      for(const it of list) add(it.type_id, it.type_name);
      if(Object.keys(seen).length>=12) break;
    }
  }catch(e){}
  try{
    const t=await maccmsApi(s,'ac=type');
    for(const it of ((t&&t.list)||[])) add(it.type_id, it.type_name);
  }catch(e){}
  const real=Object.keys(seen).map(tid=>[tid, seen[tid]]);
  // 首页优先关键词（按优先级）：国产剧 > 内地剧 > 电视剧 > 大陆剧；其次任意「剧」；最后非剧
  const HOME=['国产剧','内地剧','电视剧','大陆剧'];
  const homeIdx=n=>{ for(let i=0;i<HOME.length;i++) if(n.indexOf(HOME[i])>=0) return i; return 99; };
  const rank=n=>(homeIdx(n)<99?0:(/剧/.test(n)?1:2));
  real.sort((a,b)=>{
    const ra=rank(a[1]), rb=rank(b[1]);
    if(ra!==rb) return ra-rb;
    if(ra===0) return homeIdx(a[1])-homeIdx(b[1]); // 国产剧优先于内地剧/电视剧/大陆剧
    return 0;
  });
  const drama=real.filter(c=>rank(c[1])<2);
  const other=real.filter(c=>rank(c[1])===2);
  // 站点主页默认 = 第一个国产/内地/电视剧类（没有则第一个剧，都没有才「最新」）
  return drama.concat([['latest','最新']]).concat(other);
}

async function maccmsSearch(s,q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  const data=await maccmsApi(s,'ac=search&wd='+encodeURIComponent(kw)+'&pg=1');
  const list=((data&&data.list)||[]);
  return list.map(it=>maccmsToCard(it,s)).filter(x=>x.title&&x._maccmsId).slice(0,40);
}

function maccmsParsePlayUrls(playUrl, playFrom, siteName, refBase){
  const groups=String(playUrl||'').split('$$$');
  const flags=String(playFrom||'').split('$$$');
  let pans=[];
  for(let gi=0; gi<groups.length; gi++){
    const g=groups[gi];
    if(!g||!g.trim()) continue;
    const flag=(flags[gi]||flags[0]||siteName||'在线').trim()||'在线';
    const eps=[];
    String(g).split('#').forEach((ep,ei)=>{
      const i=ep.indexOf('$');
      if(i<0) return;
      const name=clean(ep.slice(0,i))||('第'+(ei+1)+'集');
      let url=ep.slice(i+1).trim();
      if(!url || !/^https?:\/\//i.test(url)) return;
      eps.push({name:name,title:name,url:url,type:'在线',flag:flag,siteName:siteName,_online:true,_maccms:true,_maccmsRef:refBase});
    });
    if(eps.length){ pans=eps; break; }
  }
  // 带集下标：播放时即使 url/名匹配异常，也能按 _epIndex 精确定位到点选的那一集
  if(pans.length) pans.forEach((p,pi)=>{ p._allEpisodes=pans; if(p._epIndex==null) p._epIndex=pi; });
  return pans;
}

async function maccmsDetail(v){
  let siteId=String(v&&v.siteId||'').trim();
  // 从观看记录进来时站点信息可能不完整：用 href（maccms://<siteId>/<id>）反推，保证仍走采集详情
  if(!siteId){
    const ms=String(v&&v.href||'').match(/^maccms:\/\/([^/]+)\//);
    if(ms) siteId=ms[1];
  }
  let vodId=String((v&&(v._maccmsId||''))||'').trim();
  if(!vodId){
    const m=String(v&&v.href||'').match(/^maccms:\/\/[^/]+\/(\d+)/);
    if(m) vodId=m[1];
  }
  if(!vodId) return {info:{title:v&&v.title||'',pic:v&&v.pic||'',desc:'',siteName:v&&v.siteName||'资源'},pans:[]};
  const s=SITES.find(x=>x.id===siteId)||{apiBase:'',name:v&&v.siteName||'资源'};
  const refBase=(s.domains&&s.domains[0])||String(s.apiBase||'').replace(/\/api\.php\/provide\/vod.*$/,'')||'';
  let info={title:v.title||'',pic:v.pic||'',desc:'',siteName:s.name||'资源'};
  let pans=[];
  const applyVod=(vi)=>{
    if(!vi) return;
    let pic=String(vi.vod_pic||v.pic||'').trim();
    if(pic&&pic.charAt(0)==='/'&&refBase) pic=refBase.replace(/\/$/,'')+pic;
    info={
      title:clean(vi.vod_name||v.title||''),
      pic:pic,
      desc:clean(String(vi.vod_content||vi.vod_blurb||vi.vod_play_note||'').replace(/<[^>]+>/g,' ')),
      siteName:s.name||'资源',
      actor:clean(vi.vod_actor||''),
      director:clean(vi.vod_director||''),
      year:String(vi.vod_year||'').replace(/[^0-9]/g,'').slice(0,4),
      area:clean(vi.vod_area||''),
      lang:clean(vi.vod_lang||''),
      typeName:clean(vi.type_name||vi.vod_class||''),
      cls:clean(vi.vod_class||''),
      tag:clean(vi.vod_tag||''),
      remarks:clean(vi.vod_remarks||''),
      score:String(vi.vod_score||vi.vod_douban_score||'')
    };
    pans=maccmsParsePlayUrls(vi.vod_play_url||'', vi.vod_play_from||'', info.siteName, refBase);
  };
  try{
    const data=await maccmsApi(s,'ac=detail&ids='+encodeURIComponent(vodId));
    applyVod(((data&&data.list&&data.list[0])||{}));
  }catch(e){ console&&console.warn&&console.warn('[maccms detail]',e); }
  // 取到 0 集：接口偶发空 / 站点换过 id → 用片名回搜一次拿 id 再取。
  // 否则详情页空集会被盘搜顶替成一个同名网盘资源（现象：从观看记录点开却播夸克网盘）。
  if(!pans.length && String(v.title||'').trim()){
    try{
      const sd=await maccmsApi(s,'ac=search&wd='+encodeURIComponent(String(v.title).trim())+'&pg=1');
      const list=(sd&&sd.list)||[];
      const want=String(v.title||'').trim();
      const hit=list.find(it=>String(it.vod_name||'').trim()===want)||list[0];
      const nid=hit?String((hit.vod_id!=null?hit.vod_id:(hit.id!=null?hit.id:''))).trim():'';
      if(nid && nid!==String(vodId)){
        const d2=await maccmsApi(s,'ac=detail&ids='+encodeURIComponent(nid));
        applyVod(((d2&&d2.list&&d2.list[0])||{}));
        if(pans.length && String(v._maccmsId)!==nid) v._maccmsId=nid;
      }
    }catch(e){ console&&console.warn&&console.warn('[maccms detail 回搜]',e); }
  }
  return {info,pans,filmTitle:info.title};
}

/* ===== 321AV / rouAV（avcms）+ SuperPorn（tubex）在线播放 ===== */
function avcmsDecodeSs(raw){
  if(!raw) return null;
  let s=String(raw).replace(/\\u0026/g,'&').replace(/\\\//g,'/');
  try{ if(/%[0-9A-Fa-f]{2}/.test(s)) s=decodeURIComponent(s); }catch(e){}
  try{
    s=s.replace(/-/g,'+').replace(/_/g,'/');
    while(s.length%4) s+='=';
    const j=JSON.parse(atob(s));
    if(j&&Array.isArray(j.ss)&&j.ss[0]) return j.ss[0];
  }catch(e){}
  return null;
}
/* MissAV 页面里 packer 解出 surrit m3u8（321AV type0 同源） */
function missavUnpackSource(html){
  if(!html) return null;
  try{
    /* 匹配 packer 调用：return p}('...',15,15,'...'.split('|') */
    const m=html.match(/return p\}\('((?:\\'|[^'])*)',(\d+),(\d+),'((?:\\'|[^'])*)'\.split\('\|'\)/);
    if(m){
      let p=m[1], cc=parseInt(m[3],10);
      const k=m[4].split('|');
      const e=function(c){ return c.toString(36); };
      while(cc--){ if(k[cc]) p=p.replace(new RegExp('\\b'+e(cc)+'\\b','g'), k[cc]); }
      let sm=p.match(/source\s*=\s*\\?['"](https?:\/\/[^'"\\]+\.m3u8[^'"\\]*)/);
      if(sm) return sm[1];
      sm=p.match(/https?:\/\/surrit\.com\/[0-9a-fA-F\-\/]+\.m3u8/);
      if(sm) return sm[0];
    }
  }catch(e){}
  try{
    const direct=html.match(/https?:\/\/surrit\.com\/[0-9a-fA-F\-]{8,}\/playlist\.m3u8/i);
    if(direct) return direct[0];
  }catch(e2){}
  return null;
}
async function missavFetchM3u8BySlug(slug){
  slug=String(slug||'').replace(/^\/+/,'').replace(/^cn\//,'').trim();
  if(!slug) return null;
  const hosts=['https://www.missav03.net','https://www.missav08.com','https://www.missav06.com','https://www.missav01.net'];
  for(const host of hosts){
    try{
      const url=host.replace(/\/+$/,'')+'/cn/'+encodeURIComponent(slug).replace(/%2F/gi,'/');
      let html='';
      try{
        const fm=window.fm;
        if(fm&&fm.req){
          const r=await fm.req(url,{method:'GET',timeout:14,headers:{'Referer':host+'/'}});
          html=(r&&(typeof r.body==='string'?r.body:''))||'';
        }
      }catch(e0){}
      if(!html){
        try{
          const fake={id:'_missav',domains:[host]};
          const r=await get(fake, '/cn/'+slug, 14, true);
          html=r&&r.html||'';
        }catch(e1){}
      }
      if(!html) continue;
      const u=missavUnpackSource(html);
      if(u) return u;
    }catch(e){}
  }
  return null;
}
function avcmsParseCards(html, base, s){
  const d=doc(html);
  const out=[], seen=new Set();
  const links=[...d.querySelectorAll('a[href*="/vodplay/"]')];
  for(const a of links){
    let href=a.getAttribute('href')||'';
    if(!/\/vodplay\/\d+/.test(href)) continue;
    const key=href.replace(/#.*$/,'');
    if(seen.has(key)) continue;
    seen.add(key);
    let title=(a.getAttribute('title')||'').trim();
    let pic='';
    const root=a.closest('div,article,li,section,a')||a.parentElement||a;
    const img=(root&&root.querySelector&&root.querySelector('img'))||a.querySelector('img');
    if(img){
      pic=img.getAttribute('data-src')||img.getAttribute('data-original')||img.getAttribute('src')||'';
      if(/loading\.png|placeholder|blank\.|1x1/i.test(pic)) pic=img.getAttribute('data-src')||img.getAttribute('data-original')||'';
      if(!title) title=(img.getAttribute('alt')||'').trim();
    }
    if(!title){
      const t2=root&&root.querySelector&&root.querySelector('.title,.video-title,.name,h3,h2,p');
      if(t2) title=clean(t2.textContent||'');
    }
    if(!title) title=clean(a.textContent||'')||'未命名';
    title=stripHtmlTags(title).replace(/\s+/g,' ').trim().slice(0,90);
    if(!title) continue;
    out.push({
      title, href:abs(base,href), pic:pic?abs(base,pic):'',
      remark:s.name||'', siteId:s.id, siteName:s.name,
      _online:true, _avcms:true, _noTmdb:true
    });
    if(out.length>=48) break;
  }
  return out;
}
async function avcmsList(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  cat=String(cat||(s.cats&&s.cats[0]&&s.cats[0][0])||'1');
  let path;
  if(pg<=1) path='/vodtype/'+cat+'.html';
  else path='/vodtype/'+cat+'-'+pg+'.html';
  try{
    const r=await get(s, path);
    const list=avcmsParseCards(r.html, r.base, s);
    if(list.length) return list;
  }catch(e0){}
  /* 兜底：进 /enter 首页抓最新 */
  try{
    const r2=await get(s, '/enter');
    return avcmsParseCards(r2.html, r2.base, s);
  }catch(e1){}
  return [];
}
async function avcmsSearch(s, q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const path=(s.searchUrl||'/vod/search.html?wd={keyword}').replace('{keyword}',kw).replace('{page}','1');
  const r=await get(s, path.startsWith('/')?path:'/'+path);
  return avcmsParseCards(r.html, r.base, s);
}
async function avcmsExtractPlay(s, href){
  const r=await get(s, href);
  const html=r.html||'';
  const base=r.base||'';
  const m=html.match(/player_aaaa\s*=\s*(\{[\s\S]*?\});/);
  if(!m) return null;
  let rawUrl='';
  try{
    const um=m[1].match(/"url"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if(um) rawUrl=um[1].replace(/\\"/g,'"').replace(/\\\//g,'/');
  }catch(e){}
  const pair=avcmsDecodeSs(rawUrl);
  if(!pair) return null;
  const typ=pair[0], path=String(pair[1]||'');

  /* type3：/api/v/xxx → {video.videoUrl} HLS（rouAV） */
  if(path.indexOf('/api/')===0 || typ===3){
    try{
      const r2=await get(s, path, 14, true);
      let j=null;
      try{ j=JSON.parse(r2.html||''); }catch(eJ){}
      if(j&&j.video&&j.video.videoUrl) return String(j.video.videoUrl);
      if(j&&j.videoUrl) return String(j.videoUrl);
    }catch(e){}
  }

  /* type0：/cn/slug → MissAV 同源 m3u8（321AV） */
  if(typ===0 || /^\/cn\//i.test(path) || /^[a-z0-9-]+$/i.test(path)){
    let slug=path;
    if(/^https?:\/\//i.test(path)){
      const mm=path.match(/\/cn\/([^\/\?#]+)/i);
      if(mm) slug=mm[1];
    }else{
      slug=path.replace(/^\/cn\//i,'').replace(/^\/+/,'');
    }
    const m3=await missavFetchM3u8BySlug(slug);
    if(m3) return m3;
  }

  if(/^https?:\/\//i.test(path)) return path;
  return null;
}

// ===== 91Porn（替换原 OKXXX 位）=====
var _porn91LangReady=false;
async function porn91EnsureCnLang(s){
  if(_porn91LangReady) return;
  try{
    const site=s||{id:'okxxx',domains:['https://91porn.com']};
    // 站点默认 English，需 session_language=cn_CN 才返回中文标题
    await get(site, 'https://91porn.com/index.php', 3, true, {
      method:'POST',
      headers:{
        'Content-Type':'application/x-www-form-urlencoded',
        'Cookie':'language=cn_CN; lang=cn',
        'Accept-Language':'zh-CN,zh;q=0.9',
        'Origin':'https://91porn.com',
        'Referer':'https://91porn.com/'
      },
      body:'session_language=cn_CN'
    });
    _porn91LangReady=true;
  }catch(e){ _porn91LangReady=true; }
}
function porn91DecodeTitle(s){
  s=String(s||'');
  try{
    s=s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&apos;/g,"'");
    s=s.replace(/&#(x?[0-9a-fA-F]+);/g,function(_,n){
      try{
        if(n[0]==='x'||n[0]==='X') return String.fromCharCode(parseInt(n.slice(1),16));
        return String.fromCharCode(parseInt(n,10));
      }catch(e){ return _; }
    });
  }catch(e){}
  return s.replace(/\s+/g,' ').trim();
}
function porn91ParseList(html, base){
  const out=[], seen=new Set();
  if(!html) return out;
  const re=/href=["'](https?:\/\/(?:www\.)?91porn\.com\/view_video(?:_hd)?\.php\?viewkey=([a-zA-Z0-9]+)[^"']*)["']/gi;
  let m;
  while((m=re.exec(html))){
    const href=m[1], key=m[2];
    if(seen.has(key)) continue;
    seen.add(key);
    // 标题在链接后方 video-title，向前多看一点封面
    const body=html.slice(Math.max(0,m.index-40), m.index+1000);
    let pic='', title='';
    const im=body.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)
      || body.match(/src=["'](\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
    if(im){ pic=im[1]; if(pic.indexOf('//')===0) pic='https:'+pic; }
    const tm=body.match(/class=["'][^"']*video-title[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    if(tm) title=porn91DecodeTitle(stripHtmlTags(tm[1]));
    // 不要用通用 title= 回退：容易吃到英文无关属性
    if(!title) title='91 '+key.slice(0,8);
    out.push({
      vod_id:key, id:key, title:title, name:title,
      pic:pic||'', href:href.split('&')[0],
      remark:'91Porn', siteId:'okxxx', siteName:'91Porn',
      _online:true, _91porn:true, _land:true, _noTmdb:true, _viewkey:key
    });
  }
  return out;
}
async function porn91List(s, cat, pg){
  try{ await porn91EnsureCnLang(s); }catch(e){}
  pg=Math.max(1, parseInt(pg,10)||1);
  let c=String(cat||'hot').replace(/^okxxx:/,'').replace(/^91porn:/,'').replace(/^\/+/,'');
  const map={popular:'hot','most-popular':'hot','top-rated':'top',latest:'ori',new:'ori'};
  if(map[c]) c=map[c];
  if(!c || c==='okxxx' || c==='index') c='hot';
  let path='/v.php?category='+encodeURIComponent(c)+'&viewtype=basic';
  if(pg>1) path+='&page='+pg;
  // 超时 4s：91porn.com 大陆必被墙，长等只会拖慢首屏；失败即回落采集代理
  const r=await get(s||{id:'okxxx',domains:['https://91porn.com']}, path, 14, true, {headers:{'Cookie':'language=cn_CN; lang=cn','Accept-Language':'zh-CN,zh;q=0.9'}});
  return porn91ParseList(r&&r.html||'', (r&&r.base)||'https://91porn.com/');
}
async function porn91Search(s, q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  try{ await porn91EnsureCnLang(s); }catch(e){}
  const path='/search_result.php?search_id='+encodeURIComponent(kw)+'&search_type=search_videos&submit=Search';
  try{
    const r=await get(s||{id:'okxxx',domains:['https://91porn.com']}, path, 14, true, {headers:{'Cookie':'language=cn_CN; lang=cn','Accept-Language':'zh-CN,zh;q=0.9'}});
    const list=porn91ParseList(r&&r.html||'', (r&&r.base)||'https://91porn.com/');
    if(list.length) return list;
  }catch(e){}
  try{
    const all=await porn91List(s,'hot',1);
    const k=kw.toLowerCase();
    return (all||[]).filter(x=>String(x.title||'').toLowerCase().includes(k));
  }catch(e){ return []; }
}
function porn91ExtractPlay(html){
  if(!html) return null;
  const m=html.match(/strencode2\s*\(\s*["']([^"']+)["']\s*\)/i);
  if(m){
    try{
      let dec=m[1];
      try{ dec=decodeURIComponent(dec); }catch(e){}
      const sm=dec.match(/src\s*=\s*['"]([^'"]+)['"]/i) || dec.match(/(https?:\/\/[^\s"'<>]+\.mp4[^\s"'<>]*)/i);
      if(sm) return sm[1].replace(/&amp;/g,'&');
    }catch(e){}
  }
  const s1=html.match(/<source[^>]+src=["']([^"']+\.mp4[^"']*)["']/i);
  if(s1 && !/kwai|ad-|preroll|google/i.test(s1[1])) return s1[1].replace(/&amp;/g,'&');
  const all=[...String(html).matchAll(/https?:\/\/[^"'\\\s<>]+\.mp4[^"'\\\s<>]*/gi)].map(x=>x[0]);
  for(const u of all){
    if(/kwai|ad-|preroll|google|doubleclick/i.test(u)) continue;
    return u.replace(/&amp;/g,'&');
  }
  return null;
}

function tubexParseCards(html, base, s){
  const d=doc(html);
  const out=[], seen=new Set();
  const links=[...d.querySelectorAll('a[href*="/video/"]')];
  for(const a of links){
    let href=a.getAttribute('href')||'';
    if(!/\/video\/[A-Za-z0-9_-]+/.test(href)) continue;
    if(/\/video\/?\?|\/videos\/?$/i.test(href)) continue;
    const key=href.replace(/#.*$/,'').replace(/\/$/,'');
    if(seen.has(key)) continue;
    seen.add(key);
    let title=(a.getAttribute('title')||'').trim();
    let pic='';
    const root=a.closest('div,article,li,section')||a.parentElement||a;
    const img=root.querySelector('img');
    if(img){
      pic=img.getAttribute('data-src')||img.getAttribute('data-original')||img.getAttribute('src')||'';
      if(/loading\.png|placeholder|blank\.|1x1/i.test(pic)) pic=img.getAttribute('data-src')||img.getAttribute('data-original')||'';
      if(!title) title=(img.getAttribute('alt')||'').trim();
    }
    if(!title) title=clean(a.textContent||'');
    title=stripHtmlTags(title).replace(/\s+/g,' ').trim().slice(0,90);
    if(!title || title.length<2) continue;
    out.push({
      title, href:abs(base,href), pic:pic?abs(base,pic):'',
      remark:s.name||'', siteId:s.id, siteName:s.name,
      _online:true, _tubex:true, _noTmdb:true
    });
    if(out.length>=48) break;
  }
  return out;
}
async function tubexList(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  let path='/enter';
  if(s.id==='okxxx'){
    const cc=String(cat||'popular').replace(/^\/+|\/+$/g,'')||'popular';
    path=pg<=1?('/'+cc+'/'):('/'+cc+'/'+pg+'/');
  }
  const r=await get(s, path);
  return tubexParseCards(r.html, r.base, s);
}
async function tubexSearch(s, q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  let path=(s.id==='okxxx')?('/search/'+kw+'/'):('/search?q='+kw);
  const r=await get(s, path);
  return tubexParseCards(r.html, r.base, s);
}
function tubexExtractMp4(html, base){
  if(!html) return null;
  const sources=[...html.matchAll(/<source[^>]+src=["']([^"']+)["']/gi)].map(m=>m[1]);
  const mp4s=sources.filter(u=>/\.mp4(\?|$)/i.test(u)||/\/get_file\//i.test(u)||/\/jmpres\//i.test(u)||/\/videos\//i.test(u));
  if(mp4s.length){
    const best=mp4s.find(u=>!/_360p/i.test(u))||mp4s[mp4s.length-1];
    try{ return new URL(best, base||'https://cn.superporn.ws/').href; }catch(e){ return best; }
  }
  const m3=html.match(/https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/i);
  if(m3) return m3[0];
  return null;
}
// OKXXX：/get_file/.../xxx.mp4/ 看着是 mp4，302 后其实是 HLS 主播放列表
// （content-type: application/vnd.apple.mpegurl，但 URL 后缀仍像 .mp4）。
// 蜂蜜影视(Fongmi)等内置播放器不会嗅探 content-type，拿到这种地址会按「直连 mp4」
// 处理而打不开；外调播放器会嗅探，所以能播。
// 这里解析主播放列表，取出真正的 .m3u8 变体地址，让内置/外调/浏览器都能识别为 HLS。
async function okxxxPickVariant(manifestUrl){
  try{
    if(!manifestUrl) return null;
    const r=await get({id:'okxxx',domains:['https://okxxxx.net']}, manifestUrl, 14, true);
    const text=String((r&&r.html)||'');
    if(!/#EXTM3U/.test(text)) return null;   // 不是 HLS 清单就保持原地址
    const lines=text.split(/\r?\n/), variants=[];
    for(let i=0;i<lines.length;i++){
      if(!/^#EXT-X-STREAM-INF:/i.test(lines[i])) continue;
      const nxt=(lines[i+1]||'').trim();
      if(!/^https?:\/\/\S+\.m3u8/i.test(nxt)) continue;
      const bw=parseInt((/BANDWIDTH=(\d+)/i.exec(lines[i])||[])[1]||'0',10)||0;
      const res=(/RESOLUTION=(\d+)x(\d+)/i.exec(lines[i])||[]);
      variants.push({url:nxt, bw:bw, h:parseInt(res[2]||'0',10)||0});
    }
    if(!variants.length) return null;
    // 取最高码率（同码率时取分辨率更高的）
    variants.sort(function(a,b){ return (b.bw-a.bw)||(b.h-a.h); });
    return variants[0].url;
  }catch(e){ return null; }
}


/* ===== 里番：Xanimu + Hanime + CartoonPorno（合并站源，对齐麻豆结构）===== */
function lifanAbs(base, u){
  try{ return new URL(u, base).href; }catch(e){ return u||''; }
}
function lifanParseXanimu(html, base){
  const out=[], seen=new Set();
  // 优先按 video-block 块解析（含封面 + 标题 + 详情链）
  const blockRe=/<div[^>]*class="[^"]*video-block[^"]*"[^>]*data-post-id="(\d+)"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
  let bm;
  while((bm=blockRe.exec(html))){
    const id=bm[1];
    if(seen.has(id) || parseInt(id,10)<1000) continue;
    const blk=bm[2]||'';
    const hm=blk.match(/href="((?:https?:\/\/[^"]+)?\/zh-CN\/\d{3,}[^"]*)"/i);
    if(!hm) continue;
    seen.add(id);
    const href=lifanAbs(base, hm[1]);
    let title='';
    const tm=blk.match(/<span[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/span>/i)
      || blk.match(/aria-label="([^"]+)"/i)
      || blk.match(/alt="([^"]+)"/i);
    if(tm) title=stripHtmlTags(tm[1]||'');
    if(!title){
      try{
        const slug=(href.match(/\/zh-CN\/\d+-([^/?#]+)/i)||[])[1]||'';
        title=decodeURIComponent(String(slug).replace(/\/$/,'').replace(/-/g,' ')).replace(/\+/g,' ');
      }catch(e){ title=''; }
    }
    let pic='';
    const im=blk.match(/data-src="((?:https?:)?\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i)
      || blk.match(/src="((?:https?:)?\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i)
      || blk.match(/src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    if(im) pic=im[1]||'';
    if(pic && pic.indexOf('//')===0) pic='https:'+pic;
    out.push({title:stripHtmlTags(title).slice(0,90)||('Xanimu '+id), href:href, pic:pic?lifanAbs(base,pic):'',
      remark:'Xanimu', siteId:'lifan', siteName:'里番', _online:true, _lifan:'xanimu', _noTmdb:true});
    if(out.length>=48) break;
  }
  // 兜底：仅靠详情链接
  if(out.length<8){
    const re=/href="((?:https?:\/\/(?:www\.)?xanimu\.(?:one|art))?\/zh-CN\/(\d{3,})-([^"]+))"/gi;
    let m;
    while((m=re.exec(html))){
      const id=m[2];
      if(seen.has(id) || parseInt(id,10)<1000) continue;
      seen.add(id);
      const href=lifanAbs(base, m[1]);
      let title='';
      try{ title=decodeURIComponent(String(m[3]||'').replace(/\/$/,'').replace(/-/g,' ')).replace(/\+/g,' '); }catch(e){}
      let pic='';
      const idx=m.index;
      const blk=html.slice(Math.max(0,idx-500), idx+700);
      const im=blk.match(/data-src="((?:https?:)?\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i)
        || blk.match(/src="((?:https?:)?\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
      if(im) pic=im[1]||'';
      if(pic && pic.indexOf('//')===0) pic='https:'+pic;
      out.push({title:stripHtmlTags(title).slice(0,90)||('Xanimu '+id), href:href, pic:pic?lifanAbs(base,pic):'',
        remark:'Xanimu', siteId:'lifan', siteName:'里番', _online:true, _lifan:'xanimu', _noTmdb:true});
      if(out.length>=48) break;
    }
  }
  return out;
}
function lifanParseHanime(html, base){
  const out=[], seen=new Set();
  const re=/href="((?:https?:\/\/[^"]+)?\/watch\?v=(\d+))"/gi;
  let m;
  while((m=re.exec(html))){
    const id=m[2];
    if(seen.has(id)) continue;
    seen.add(id);
    const href=lifanAbs(base, m[1]);
    let title='', pic='';
    const idx=html.indexOf(m[0]);
    const blk=html.slice(Math.max(0,idx-200), idx+800);
    const tm=blk.match(/title="([^"]+)"/);
    if(tm) title=tm[1];
    const im=blk.match(/data-src="([^"]+)"|src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    if(im) pic=im[1]||im[2]||'';
    if(!title){
      const t2=blk.match(/<div[^>]*class="[^"]*title[^"]*"[^>]*>([^<]+)/i);
      if(t2) title=t2[1];
    }
    title=stripHtmlTags(title||('Hanime '+id)).slice(0,90);
    out.push({title, href, pic:pic?lifanAbs(base,pic):'', remark:'Hanime', siteId:'lifan', siteName:'里番',
      _online:true, _lifan:'hanime', _hanimeId:id, _noTmdb:true});
    if(out.length>=48) break;
  }
  return out;
}
function lifanParseCartoon(html, base){
  const out=[], seen=new Set();
  // data-s='/v/' data-i='id' data-u='/slug'（属性间可有其它字段）
  const re=/data-s=['"](\/v\/)['"][^>]*?data-i=['"](\d+)['"][^>]*?data-u=['"]([^'"]+)['"][^>]*>/gi;
  let m;
  while((m=re.exec(html))){
    const id=m[2];
    if(seen.has(id)) continue;
    seen.add(id);
    const href=lifanAbs(base, m[1]+id+m[3]+'?hl=zh');
    const tagStart=html.lastIndexOf('<a', m.index);
    const tagEnd=html.indexOf('>', m.index);
    const aTag=(tagStart>=0 && tagEnd>tagStart)?html.slice(tagStart, tagEnd+1):m[0];
    let title='';
    const tm=aTag.match(/title=["']([^"']+)["']/i);
    if(tm) title=tm[1];
    if(!title){
      try{ title=decodeURIComponent(String(m[3]||'').replace(/^\//,'').replace(/-/g,' ')); }catch(e){ title=''; }
    }
    title=stripHtmlTags(title||('Cartoon '+id)).slice(0,90);
    // 封面：data-src 协议相对 //cdn...；不要用 zero.png / data-mp4
    let pic='';
    const blk=html.slice(m.index, m.index+900);
    const im=blk.match(/data-src=["']((?:https?:)?\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)
      || blk.match(/data-src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)
      || blk.match(/src=["']((?:https?:)?\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
    if(im) pic=im[1]||'';
    if(pic && pic.indexOf('//')===0) pic='https:'+pic;
    out.push({title, href, pic:pic?lifanAbs(base,pic):'', remark:'Cartoon', siteId:'lifan', siteName:'里番',
      _online:true, _lifan:'cartoon', _noTmdb:true});
    if(out.length>=48) break;
  }
  if(out.length<8){
    const re2=/href=["']((?:https?:\/\/[^"']+)?\/v\/(\d+)\/[^"'?]+(?:\?[^"']*)?)["']/gi;
    while((m=re2.exec(html))){
      const id=m[2];
      if(seen.has(id)) continue;
      seen.add(id);
      let pic='', title='Cartoon '+id;
      const blk=html.slice(Math.max(0,m.index-80), m.index+700);
      const tm=blk.match(/title=["']([^"']+)["']/i);
      if(tm) title=stripHtmlTags(tm[1]).slice(0,90);
      const im=blk.match(/data-src=["']((?:https?:)?\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)
        || blk.match(/src=["']((?:https?:)?\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
      if(im) pic=im[1]||'';
      if(pic && pic.indexOf('//')===0) pic='https:'+pic;
      out.push({title, href:lifanAbs(base,m[1]), pic:pic?lifanAbs(base,pic):'', remark:'Cartoon', siteId:'lifan', siteName:'里番',
        _online:true, _lifan:'cartoon', _noTmdb:true});
      if(out.length>=48) break;
    }
  }
  return out;
}
async function lifanList(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  const c=String(cat||'hanime:最新上市');
  // 18AV 动画分区（与麻豆下 18AV 实拍分区内容不同）
  if(c.indexOf('av18')===0 || c==='av18'){
    const slug=(c==='av18'||c==='av18:')?'animation_random':String(c).replace(/^av18:/,'');
    const s18={id:'av18',name:'18AV',domains:['https://18av02.com','https://www.18av02.com'],type:'av18'};
    const list=await av18List(s18, slug||'animation_random', pg);
    return (list||[]).map(function(x){
      x.siteId='lifan'; x.siteName='里番'; x._av18=true; x._lifan=true; x._land=true; x._noTmdb=true;
      x.remark='18AV动画';
      return x;
    });
  }
  if(c.indexOf('hanime')===0 || c==='hanime'){
    const g=(c.indexOf(':')>=0?c.slice(c.indexOf(':')+1):'最新上市')||'最新上市';
    let path='/search?sort='+encodeURIComponent(g);
    if(g && g!=='最新上市' && !/最新/.test(g)) path='/search?genre='+encodeURIComponent(g);
    if(pg>1) path+='&page='+pg;
    const r=await get({id:'hanime',domains:['https://www.hanime102.com','https://www.hanime101.com']}, path);
    return lifanParseHanime(r.html, r.base||'https://www.hanime102.com');
  }
  if(c.indexOf('cartoon')===0 || c==='cartoon'){
    const g=(c.indexOf(':')>=0?c.slice(c.indexOf(':')+1):'new')||'new';
    let path='/';
    if(g==='hentai') path='/categories/hentai';
    else if(g==='anime') path='/categories/anime';
    else path='/?hl=zh';
    if(pg>1) path+=(path.indexOf('?')>=0?'&':'?')+'page='+pg;
    const r=await get({id:'cartoon',domains:['https://www.cartoonporno.cc']}, path);
    return lifanParseCartoon(r.html, r.base||'https://www.cartoonporno.cc');
  }
  // 默认 Hanime
  const r=await get({id:'hanime',domains:['https://www.hanime102.com','https://www.hanime101.com']}, '/search?sort='+encodeURIComponent('最新上市'));
  return lifanParseHanime(r.html, r.base||'https://www.hanime102.com');
}
async function lifanSearch(s, q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  const out=[], seen=new Set();
  try{
    const r=await get({id:'hanime',domains:['https://www.hanime102.com','https://www.hanime101.com']}, '/search?q='+encodeURIComponent(kw));
    for(const c of lifanParseHanime(r.html, r.base||'https://www.hanime102.com')){
      if(c.href&&!seen.has(c.href)){ seen.add(c.href); out.push(c); }
    }
  }catch(e){}
  try{
    const r=await get({id:'cartoon',domains:['https://www.cartoonporno.cc']}, '/search?q='+encodeURIComponent(kw)+'&hl=zh');
    for(const c of lifanParseCartoon(r.html, r.base||'https://www.cartoonporno.cc')){
      if(c.href&&!seen.has(c.href)){ seen.add(c.href); out.push(c); }
    }
  }catch(e){}
  return out.slice(0,80);
}
function lifanExtractMp4(html, base, kind){
  if(!html) return null;
  const raw=String(html).replace(/\\\//g,'/');
  const pickAbs=(u)=>{
    if(!u) return null;
    let s=String(u).trim().replace(/^["']|["']$/g,'');
    if(!s || /trailer\.mp4/i.test(s) || /\/previews\//i.test(s) || /\.vtt(\?|$)/i.test(s)) return null;
    if(s.indexOf('//')===0) s='https:'+s;
    try{ return new URL(s, base||'https://xanimu.one/').href; }catch(e){ return /^https?:\/\//i.test(s)?s:null; }
  };
  const list=[], seen=new Set();
  const push=(u)=>{ const a=pickAbs(u); if(a&&!seen.has(a)){ seen.add(a); list.push(a); } };
  const jsh=raw.match(/videoHigh\s*=\s*["']([^"']+)["']/i);
  const jsl=raw.match(/videoLow\s*=\s*["']([^"']+)["']/i);
  if(jsh) push(jsh[1]);
  if(jsl) push(jsl[1]);
  [...raw.matchAll(/<source[^>]+src=["']([^"']+)["']/gi)].forEach(x=>push(x[1]));
  [...raw.matchAll(/<video[^>]+src=["']([^"']+)["']/gi)].forEach(x=>push(x[1]));
  [...raw.matchAll(/https?:\/\/(?:[\w.-]+\.)?(?:nosofiles\.com|xcdn\d*\.nosofiles\.com)[^"'\\\s<>]*\.mp4[^"'\\\s<>]*/gi)].forEach(x=>push(x[0]));
  [...raw.matchAll(/https?:\/\/(?:www\.)?cartoonporno\.(?:cc|xxx)\/jmpres\/[^"'\\\s<>]+/gi)].forEach(x=>push(x[0]));
  if(!list.length){
    const m3=raw.match(/https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/i);
    return m3?m3[0]:null;
  }
  const prefer=list.find(u=>/_high\.mp4/i.test(u)&&/[?&]verify=/i.test(u))
    || list.find(u=>/_high\.mp4|1080|2160|\/high/i.test(u))
    || list.find(u=>/[?&]verify=/i.test(u)&&!/_low\.mp4/i.test(u))
    || list.find(u=>!/(?:360|480|_low|\/low|trailer)/i.test(u))
    || list[0];
  return prefer||null;
}



/* ===== 18AV（18av02.com）===== */
function av18Abs(base, u){
  try{ return new URL(u, base||'https://18av02.com/').href; }catch(e){ return u||''; }
}
function av18ParseList(html, base){
  const out=[], seen=new Set();
  if(!html) return out;
  const re=/href=["'](https?:\/\/(?:www\.)?18av\d*\.com\/zh\/([a-zA-Z0-9_-]+)_content\/(\d+)\/([^"'?]+\.html))["']/gi;
  let m;
  while((m=re.exec(html))){
    const href=m[1], id=m[3], file=m[4];
    if(seen.has(id)) continue;
    seen.add(id);
    let title='';
    try{ title=decodeURIComponent(String(file).replace(/\.html$/i,'')); }catch(e){ title=String(file).replace(/\.html$/i,''); }
    let pic='';
    const idx=m.index;
    const blk=html.slice(Math.max(0, idx-80), idx+700);
    const im=blk.match(/<img[^>]+src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)
      || blk.match(/src=["'](https?:\/\/stimg[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)
      || blk.match(/src=["'](https?:\/\/[^"']*18avmmcg[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
    if(im) pic=im[1];
    const tblk=html.slice(idx, idx+900);
    const tm=tblk.match(/_content\/\d+\/[^"']+\.html["'][^>]*>([^<]{2,80})</i);
    if(tm){ const t=stripHtmlTags(tm[1]).trim(); if(t&&t.length>1&&!/more|img/i.test(t)) title=t; }
    out.push({
      title:stripHtmlTags(title).slice(0,90)||('18AV '+id),
      href:href,
      pic:pic?av18Abs(base,pic):'',
      remark:'18AV', siteId:'av18', siteName:'18AV',
      _online:true, _av18:true, _land:true, _av18Id:id, _noTmdb:true
    });
    if(out.length>=48) break;
  }
  return out;
}
async function av18List(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  let c=String(cat||'chinese_random').replace(/^av18:/,'');
  if(!c || c==='av18') c='chinese_random';
  let path='/zh/'+c+'/all/index.html';
  if(pg>1) path='/zh/'+c+'/all/'+pg+'.html';
  const r=await get(s||{id:'av18',domains:['https://18av02.com','https://www.18av02.com']}, path);
  return av18ParseList(r.html, r.base||'https://18av02.com');
}
async function av18Search(s, q){
  const raw=String(q||'').trim();
  if(!raw) return [];
  const kw=encodeURIComponent(raw);
  const paths=['/zh/chinese_list/all/'+kw+'.html','/zh/censored_list/all/'+kw+'.html','/zh/chinese_random/all/index.html'];
  const out=[], seen=new Set();
  for(const path of paths){
    try{
      const r=await get(s||{id:'av18',domains:['https://18av02.com']}, path);
      for(const c of av18ParseList(r.html, r.base||'https://18av02.com')){
        if(c.href&&!seen.has(c.href)){
          if(path.indexOf('random')>=0 && c.title && c.title.toLowerCase().indexOf(raw.toLowerCase())<0) continue;
          seen.add(c.href); out.push(c);
        }
      }
      if(out.length>=12) break;
    }catch(e){}
  }
  return out.slice(0,48);
}
function av18BuildOfficialPan(src, title){
  const href=src.href||src.pageUrl||'';
  return {name:'打开网页播放',title:title||src.title||'18AV',url:href,type:'官网',flag:'官网',siteName:'18AV',pageUrl:href,_online:true,_official:true,_av18:true,siteId:'av18'};
}
// 18AV 播放器：先 radix+XOR 解出 Base64，再 AES-128-CBC 得到 play.php 的 id
function av18Decrypto(enc, hcdeed, hadeed){
  try{
    let base=parseInt(hcdeed,10)||17;
    if(base>25) base=base%25;
    if(base<2) base=17;
    const delim=String.fromCharCode(base+97);
    const xor=parseInt(hadeed,10)||0;
    const parts=String(enc||'').split(delim);
    let out='';
    for(let i=0;i<parts.length;i++){
      if(!parts[i]) continue;
      let k=parseInt(parts[i], base);
      if(isNaN(k)) continue;
      k=k^xor;
      out+=String.fromCharCode(k);
    }
    return out;
  }catch(e){ return ''; }
}
async function av18AesDecryptB64(b64, keyStr, ivStr){
  try{
    if(!b64||!keyStr||!ivStr) return '';
    const enc=new TextEncoder();
    const keyData=enc.encode(String(keyStr));
    const iv=enc.encode(String(ivStr));
    // 兼容：CryptoJS Utf8.parse 把字符串当 UTF-8 字节（16 字节 = AES-128）
    if(!(window.crypto&&window.crypto.subtle)) return '';
    const key=await crypto.subtle.importKey('raw', keyData, {name:'AES-CBC'}, false, ['decrypt']);
    const raw=Uint8Array.from(atob(b64), c=>c.charCodeAt(0));
    const plain=await crypto.subtle.decrypt({name:'AES-CBC', iv:iv}, key, raw);
    return new TextDecoder().decode(plain);
  }catch(e){ try{console.warn('[av18 aes]',e)}catch(e2){} return ''; }
}
function av18PickVars(html){
  const pick=(re)=>{ const m=String(html||'').match(re); return m?m[1]:''; };
  // g252 对应 1080 播放组（与 decr_sun 使用的 hadeedg252/hcdeedg252/argdeqweqweqwe/hdddedg252 一致）
  return {
    hadeed: pick(/hadeedg252\s*=\s*(\d+)/i) || pick(/hadeedd252\s*=\s*(\d+)/i) || '11',
    hcdeed: pick(/hcdeedg252\s*=\s*(\d+)/i) || pick(/hcdeedd252\s*=\s*(\d+)/i) || '17',
    key: pick(/var\s+argdeqweqweqwe\s*=\s*['"]([^'"]+)['"]/i) || pick(/argdeqweqweqwe\s*=\s*['"]([^'"]+)['"]/i),
    iv: pick(/var\s+hdddedg252\s*=\s*['"]([^'"]+)['"]/i) || pick(/hdddedg252\s*=\s*['"]([^'"]+)['"]/i)
  };
}
function av18PickMvarrEnc(html){
  // 加密串只含 0-9a-f + 分隔字母，避免 iframe HTML 里的逗号干扰
  function tryKey(key){
    const re=new RegExp("mvarr\\[['\"]"+key+"['\"]\\]\\s*=\\s*\\[\\s*\\[\\s*['\"]([^'\"]+)['\"]\\s*,\\s*['\"]([0-9a-zA-Z]+)['\"]","i");
    const m=String(html||'').match(re);
    if(!m) return null;
    const prefixM=String(html||'').match(/play\.php\?numresolution=(\d+)&id=/i);
    const prefix='//18av02.com/js/player/play.php?numresolution=1080&id=';
    return {iframeId:m[1], enc:m[2], prefix:prefix, suffix:''};
  }
  return tryKey('10_1')||tryKey('11_1')||tryKey('10_2')||tryKey('11_2');
}
function av18ExtractM3u8FromPlayer(html){
  if(!html) return null;
  const sources=[];
  const re=/\{src:\s*['\"]([^'\"]+\.m3u8[^'\"]*)['\"][^}]*size:\s*(\d+)/gi;
  let m;
  while((m=re.exec(html))){
    let u=m[1];
    if(u.indexOf('//')===0) u='https:'+u;
    sources.push({url:u, size:parseInt(m[2],10)||0});
  }
  if(sources.length){
    // 只要 1080；没有 1080 再退到最高
    const only1080=sources.filter(function(x){return x.size>=1080;});
    const pool=only1080.length?only1080:sources.slice().sort(function(a,b){return b.size-a.size;});
    pool.sort(function(a,b){return b.size-a.size;});
    return pool[0].url;
  }
  const bare=[...String(html).matchAll(/https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/gi)].map(x=>x[0]);
  if(bare.length) return bare[0];
  const proto=[...String(html).matchAll(/\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/gi)].map(x=>'https:'+x[0]);
  if(proto.length) return proto[0];
  return null;
}
async function av18ExtractPlay(html, pageUrl){
  if(!html) return null;
  // 1) 页面明文 m3u8（几乎没有）
  const direct=av18ExtractM3u8FromPlayer(html);
  // 2) 解密 play.php id → 拉播放器页 → 取 m3u8
  try{
    const vars=av18PickVars(html);
    const mv=av18PickMvarrEnc(html);
    if(mv&&mv.enc&&vars.key&&vars.iv){
      const b64=av18Decrypto(mv.enc, vars.hcdeed, vars.hadeed);
      if(b64){
        const id=await av18AesDecryptB64(b64, vars.key, vars.iv);
        if(id){
          let playUrl='//18av02.com/js/player/play.php?numresolution=1080&id='+id+(mv.suffix||'');
          if(playUrl.indexOf('//')===0) playUrl='https:'+playUrl;
          if(playUrl.indexOf('http')!==0) playUrl='https://18av02.com'+playUrl;
          try{
            const r=await get({id:'av18_player',domains:['https://18av02.com','https://www.18av02.com']}, playUrl, 14, true);
            const m3=av18ExtractM3u8FromPlayer(r&&r.html||'');
            if(m3) return m3;
          }catch(eFetch){ try{console.warn('[av18 play.php]',eFetch)}catch(e2){} }
          // 退而求其次：返回 play.php 地址（部分壳可播）
          return playUrl;
        }
      }
    }
  }catch(eDec){ try{console.warn('[av18 decrypt]',eDec)}catch(e2){} }
  if(direct) return direct;
  return null;
}

/* ===== 黄果02（huangguo02.net Streamit）===== */
function hg02Abs(base, u){
  try{ return new URL(u, base||'https://lissav.vip/').href; }catch(e){ return u||''; }
}
function hg02ParseList(html, base){
  const out=[], seen=new Set();
  if(!html) return out;
  // 按 data-video-uid 卡片切分
  const parts=html.split(/(?=<div class="streamit-video-card\b)/i);
  for(let pi=0; pi<parts.length; pi++){
    const body=parts[pi];
    if(body.indexOf('streamit-video-card')<0) continue;
    const hrefM=body.match(/href=["'](\/asian\/zh-CN\/video\/cid\/([a-zA-Z0-9_-]+))["']/i);
    if(!hrefM) continue;
    const code=hrefM[2];
    if(!code || code.indexOf('__')===0 || seen.has(code)) continue;
    seen.add(code);
    const href=hg02Abs(base, hrefM[1]);
    const uidM=body.match(/data-video-uid=["']([^"']+)["']/i);
    const uid=uidM?uidM[1]:'';
    let pic='';
    const posterM=body.match(/data-poster=["'](https?:\/\/[^"']+)["']/i);
    const imgM=body.match(/<img[^>]+src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)
      || body.match(/src=["'](https?:\/\/spic[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
    if(posterM) pic=posterM[1];
    else if(imgM) pic=imgM[1];
    else pic='https://spic2-110.7132p.cc/'+code+'/cover-t.jpg';
    let title=code.toUpperCase();
    const titleM=body.match(/data-title=["']([^"']+)["']/i) || body.match(/alt=["']([^"']+)["']/i);
    if(titleM){
      let t=titleM[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&quot;/g,'"');
      t=stripHtmlTags(t).trim();
      if(t) title=t.slice(0,90);
    }
    out.push({
      title:title, href:href, pic:pic,
      remark:'LissAV', siteId:'hg02', siteName:'LissAV',
      _online:true, _hg02:true, _liss:true, _land:true, _hg02Code:code, _hg02Uid:uid, _noTmdb:true
    });
    if(out.length>=48) break;
  }
  if(out.length<8){
    const re=/href=["'](\/asian\/zh-CN\/video\/cid\/([a-zA-Z0-9_-]+))["']/gi;
    let m;
    while((m=re.exec(html))){
      const code=m[2];
      if(!code||code.indexOf('__')===0||seen.has(code)) continue;
      seen.add(code);
      const blk=html.slice(Math.max(0,m.index-900), m.index+700);
      let pic='', title=code.toUpperCase(), uid='';
      const im=blk.match(/src=["'](https?:\/\/spic[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
      pic=im?im[1]:('https://spic2-110.7132p.cc/'+code+'/cover-t.jpg');
      const um=blk.match(/data-video-uid=["']([^"']+)["']/i);
      if(um) uid=um[1];
      const tm=blk.match(/data-title=["']([^"']+)["']/i)||blk.match(/alt=["']([^"']{2,90})["']/i);
      if(tm) title=stripHtmlTags(tm[1]).slice(0,90);
      out.push({title, href:hg02Abs(base,m[1]), pic, remark:'LissAV', siteId:'hg02', siteName:'LissAV',
        _online:true, _hg02:true, _liss:true, _land:true, _hg02Code:code, _hg02Uid:uid, _noTmdb:true});
      if(out.length>=48) break;
    }
  }
  return out;
}
async function hg02List(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  let c=String(cat||'videos/new-releases').replace(/^hg02:/,'');
  if(!c || c==='hg02') c='videos/new-releases';
  if(c.indexOf('videos/')!==0 && c.indexOf('video/')!==0) c='videos/'+c;
  let path='/asian/zh-CN/'+c.replace(/^\//,'');
  if(pg>1){
    path=path.replace(/\/page\/\d+\/?/,'');
    path=path.replace(/\/$/,'')+'/page/'+pg;
  }
  const baseDom=(s&&s.domains&&s.domains[0])||'https://lissav.vip';
  const r=await get(s||{id:'lissav',domains:['https://lissav.vip','https://lissav.net']}, path);
  return hg02ParseList(r.html, r.base||baseDom).map(function(x){ x._land=true; x._liss=true; if(!x.siteId||x.siteId==='hg02'){x.siteId='lissav';x.siteName='LissAV';x.remark='LissAV';} return x; });
}
async function hg02Search(s, q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const r=await get(s||{id:'lissav',domains:['https://lissav.vip','https://lissav.net']}, '/asian/zh-CN/videos/search/'+kw);
  return hg02ParseList(r.html, r.base||'https://lissav.vip').map(function(x){ x._land=true; x._liss=true; x.siteId='lissav'; x.siteName='LissAV'; return x; });
}
async function hg02StreamByUid(uid, s){
  if(!uid) return null;
  const api='/asian/zh-CN/api/video/stream?video_uid='+encodeURIComponent(uid);
  try{
    const r=await get(s||{id:'lissav',domains:['https://lissav.vip','https://lissav.net']}, api, 14, true);
    let data=null;
    try{ data=typeof r.html==='string'?JSON.parse(r.html):r.html; }catch(e){ data=null; }
    const pl=(data&&data.playlist)||[];
    for(const it of pl){ if(it&&it.url&&/\.m3u8/i.test(it.url)) return it.url; }
    for(const it of pl){ if(it&&it.url) return it.url; }
  }catch(e){}
  return null;
}
async function hg02ExtractPlay(html, pageUrl, s, uidHint){
  let uid=uidHint||'';
  if(!uid && html){
    const m1=html.match(/data-streamit-page-video-uid=["']([^"']+)["']/i);
    const m2=html.match(/var\s+videoUid\s*=\s*["']([^"']+)["']/i);
    if(m1) uid=m1[1]; else if(m2) uid=m2[1];
  }
  if(uid){
    const u=await hg02StreamByUid(uid, s);
    if(u) return u;
  }
  if(html){
    const m3=html.match(/https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/i);
    if(m3) return m3[0];
  }
  return null;
}


/* ===== 肉视频 rou07.com ===== */
function rou07Abs(base,u){ try{ return new URL(u, base||'https://rou07.com/').href; }catch(e){ return u||''; } }
function rou07ParseList(html, base){
  const out=[], seen=new Set();
  if(!html) return out;
  // 优先解析卡片块：<a href="/v/id" class="group block">…img…title…
  const cardRe=/<a[^>]+href=["'](\/v\/([a-z0-9]+))["'][^>]*class=["'][^"']*group[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while((m=cardRe.exec(html))){
    const path=m[1], id=m[2], body=m[3]||'';
    if(seen.has(id)) continue;
    seen.add(id);
    const href=rou07Abs(base, path);
    let title='', pic='';
    const im=body.match(/src=["'](https?:\/\/spic[^"']+)["']/) || body.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
    if(im) pic=im[1];
    const tm=body.match(/clamp-2[^>]*>([^<]{2,120})</) || body.match(/>([^<]{4,90})</);
    if(tm) title=stripHtmlTags(tm[1]).trim();
    if(!title) title='肉视频 '+id.slice(0,10);
    out.push({title:title.slice(0,90), href, pic:pic||'', remark:'肉视频', siteId:'rou07', siteName:'肉视频',
      _online:true, _rou07:true, _rou07Id:id, _land:true, _noTmdb:true});
    if(out.length>=48) break;
  }
  // 兜底：任意 /v/ 链接（扩大后方窗口以抓封面）
  if(out.length<12){
    const re=/href=["'](\/v\/([a-z0-9]+))["']/gi;
    while((m=re.exec(html))){
      const path=m[1], id=m[2];
      if(seen.has(id)) continue;
      seen.add(id);
      const href=rou07Abs(base, path);
      const idx=m.index;
      const blk=html.slice(Math.max(0,idx-200), idx+1800);
      let title='', pic='';
      const tm=blk.match(/clamp-2[^>]*>([^<]{2,120})</) || blk.match(/title=["']([^"']{2,120})["']/);
      if(tm) title=stripHtmlTags(tm[1]).trim();
      const im=blk.match(/src=["'](https?:\/\/spic[^"']+)["']/) || blk.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
      if(im) pic=im[1];
      if(!title) title='肉视频 '+id.slice(0,10);
      out.push({title:title.slice(0,90), href, pic:pic||'', remark:'肉视频', siteId:'rou07', siteName:'肉视频',
        _online:true, _rou07:true, _rou07Id:id, _land:true, _noTmdb:true});
      if(out.length>=48) break;
    }
  }
  return out;
}
async function rou07List(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  let c=String(cat||'home').replace(/^rou07:/,'');
  let path='/home';
  if(c==='series' || c.indexOf('series')===0) path='/'+c.replace(/^\//,'');
  else if(c && c!=='home') path='/'+c.replace(/^\//,'');
  if(pg>1) path+=(path.indexOf('?')>=0?'&':'?')+'page='+pg;
  const r=await get(s||{id:'rou07',domains:['https://rou07.com']}, path);
  return rou07ParseList(r.html, r.base||'https://rou07.com');
}
async function rou07Search(s, q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const r=await get(s||{id:'rou07',domains:['https://rou07.com']}, '/search?q='+kw);
  return rou07ParseList(r.html, r.base||'https://rou07.com');
}
async function rou07ResolveHlsUrl(apiOrId){
  // /api/hls/{id} 会 302 到伪装成 .jpg 的真实 m3u8；尽量解析出最终地址再播
  let api=String(apiOrId||'');
  if(!api) return null;
  if(!/^https?:\/\//i.test(api)) api='https://rou07.com/api/hls/'+api.replace(/^\/+/,'');
  try{
    const fm=await fmReady();
    if(fm&&fm.req){
      // 不自动跟随，读 Location
      const r=await fm.req(api,{method:'GET',headers:{'Referer':'https://rou07.com/','Accept':'*/*'},redirect:'manual',timeout:12});
      const loc=(r&&(r.headers&&(r.headers.location||r.headers.Location)))||r.location||'';
      if(loc&&/^https?:\/\//i.test(loc)) return loc;
      // 若已跟随并返回 playlist 文本
      if(r&&r.ok&&typeof r.body==='string'&&/#EXTM3U/i.test(r.body)&&r.url&&r.url!==api) return r.url;
      if(r&&r.url&&/#EXTM3U/i.test(String(r.body||''))) return r.url;
    }
  }catch(e){}
  try{
    const resp=await fetch(api,{method:'GET',redirect:'follow',headers:{'Referer':'https://rou07.com/'},credentials:'omit'});
    if(resp&&resp.url&&resp.url!==api) return resp.url;
    const t=await resp.text();
    if(/#EXTM3U/i.test(t)&&resp.url) return resp.url;
  }catch(e){}
  return api; // 仍返回 api，交给播放器跟 302
}
async function rou07ExtractPlay(html, pageUrl, id){
  id=id||'';
  if(!id && pageUrl){ const m=String(pageUrl).match(/\/v\/([a-z0-9]+)/); if(m) id=m[1]; }
  let api=null;
  // 详情 SSR：ev.d + ev.k 解密得到 /api/hls/{id}
  if(html){
    try{
      const em=html.match(/ev:\$R\[\d+\]=\{d:"([A-Za-z0-9+/=]+)",k:(\d+)\}/)
        || html.match(/\{d:"([A-Za-z0-9+/=]{20,})",k:(\d+)\}/);
      if(em){
        const b64=em[1], k=parseInt(em[2],10)||0;
        const raw=atob(b64);
        let dec='';
        for(let i=0;i<raw.length;i++) dec+=String.fromCharCode(raw.charCodeAt(i)-k);
        const data=JSON.parse(dec);
        if(data&&data.videoUrl){
          let u=data.videoUrl;
          if(u.indexOf('/')===0) u='https://rou07.com'+u;
          api=u;
        }
      }
    }catch(e){}
    if(!api){
      const hm=html.match(/\/api\/hls\/([a-z0-9]+)/);
      if(hm) api='https://rou07.com/api/hls/'+hm[1];
    }
  }
  if(!api && id) api='https://rou07.com/api/hls/'+id;
  if(!api) return null;
  try{
    const finalUrl=await rou07ResolveHlsUrl(api);
    return finalUrl||api;
  }catch(e){ return api; }
}

/* ===== HSEX hsex01.com ===== */
function hsexAbs(base,u){ try{ return new URL(u, base||'https://hsex01.com/').href; }catch(e){ return u||''; } }
function hsexParseList(html, base){
  const out=[], seen=new Set();
  if(!html) return out;
  const re=/href=["'](video-(\d+)\.htm)["']/gi;
  let m;
  while((m=re.exec(html))){
    const rel=m[1], id=m[2];
    if(seen.has(id)) continue;
    seen.add(id);
    const href=hsexAbs(base, rel);
    const idx=m.index;
    const blk=html.slice(Math.max(0,idx-80), idx+500);
    let title='', pic='';
    const tm=blk.match(/title=["']([^"']{2,120})["']/);
    if(tm) title=stripHtmlTags(tm[1]).trim();
    const im=blk.match(/background-image:\s*url\(['"]?(https?:\/\/[^'")\s]+)['"]?\)/i)
      || blk.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
    if(im) pic=im[1];
    if(!title) title='HSEX '+id;
    out.push({title:title.slice(0,90), href, pic, remark:'HSEX', siteId:'hsex', siteName:'HSEX',
      _online:true, _hsex:true, _hsexId:id, _land:true, _noTmdb:true});
    if(out.length>=48) break;
  }
  return out;
}




// ===== 肉视频 rou.video =====
// 站内 /api/hls 为 PNG 包装流，普通播放器只有十几秒预览。
// 完整播放必须走视频 ref 外链（ppp.porn / 91pinse 等）的真实 m3u8。
function rouvidDecrypt(d, k){
  try{
    const raw=atob(String(d||''));
    let s='';
    const n=parseInt(k,10)||0;
    for(let i=0;i<raw.length;i++) s+=String.fromCharCode(raw.charCodeAt(i)-n);
    return JSON.parse(s);
  }catch(e){ return null; }
}
function rouvidFmtDur(sec){
  sec=Math.round(Number(sec)||0);
  if(sec<=0) return '';
  const h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60), s=sec%60;
  if(h>0) return h+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
  return m+':'+String(s).padStart(2,'0');
}
function rouvidPickM3u8(html){
  if(!html) return null;
  const all=[...String(html).matchAll(/https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/gi)].map(x=>x[0]);
  const prefer=[];
  for(const u of all){
    if(/preview/i.test(u)) continue;
    if(/\.m3u8\.jpg/i.test(u)) continue;
    if(/\.jpg(\?|$)/i.test(u)) continue;
    if(/\/stream\/|cdnlab|jmpres|get_file|\.m3u8(\?|$)/i.test(u)) prefer.push(u);
  }
  if(prefer.length) return prefer[0];
  for(const u of all){
    if(/preview|\.jpg/i.test(u)) continue;
    return u;
  }
  return null;
}
async function rouvidExtractFromRef(ref){
  if(!ref||!/^https?:\/\//i.test(String(ref))) return null;
  try{
    // 绝对 URL 直请求，不依赖域名池
    const r=await get({id:'rouvid_ref',domains:['https://rou.video']}, String(ref), 14, true);
    const u=rouvidPickM3u8(r&&r.html||'');
    if(u) return u;
  }catch(e){}
  return null;
}
function rouvidCard(it){
  const id=it.id;
  const title=it.nameZh||it.name||id;
  const dur=Number(it.duration)||0;
  const pic=it.coverImageUrl||it.pic||'';
  const ref=it.ref||it._rouRef||'';
  return {
    vod_id:id, id:id, title:title, name:title,
    pic:pic, href:'https://rou.video/v/'+id,
    remark:rouvidFmtDur(dur)||((it.tags&&it.tags[0])||'肉视频'),
    siteId:'hsex', siteName:'肉视频',
    _online:true, _rouvid:true, _hsex:true, _land:true, _noTmdb:true,
    _rouId:id, _duration:dur, _rouRef:ref
  };
}
function rouvidParseJsonList(arr){
  const out=[], seen=new Set();
  if(!Array.isArray(arr)) return out;
  for(const it of arr){
    if(!it||!it.id) continue;
    if(seen.has(it.id)) continue;
    const dur=Number(it.duration)||0;
    if(dur>0 && dur<30) continue;
    seen.add(it.id);
    out.push(rouvidCard(it));
  }
  return out;
}
// SSR 列表：字段顺序 id,vid,name,...,ref,...,duration,...,coverImageUrl
// 站点改版后字段顺序/有无 ref 都会变，改为按 id 切块后逐字段提取，不依赖顺序
function rouvidParseHtmlList(html){
  const out=[], seen=new Set();
  if(!html) return out;
  const starts=[];
  const idRe=/id:"(cm[a-z0-9]+)"/gi;
  let im;
  while((im=idRe.exec(html))) starts.push({id:im[1], at:im.index});
  for(let k=0;k<starts.length;k++){
    const id=starts[k].id;
    if(seen.has(id)) continue;
    const blk=html.slice(starts[k].at, k+1<starts.length?starts[k+1].at:starts[k].at+4000);
    if(!/vid:/.test(blk.slice(0,80))) continue; // 只认视频对象（紧跟 vid:），跳过剧集对象
    const nm=blk.match(/name:"([^"]+)"/);
    const dm=blk.match(/duration:([\d.]+)/);
    const pm=blk.match(/coverImageUrl:"([^"]+)"/);
    if(!nm||!pm) continue;
    const dur=dm?parseFloat(dm[1])||0:0;
    if(dur>0 && dur<30) continue;
    const rm=blk.match(/ref:"([^"]+)"/);
    seen.add(id);
    out.push(rouvidCard({id:id, name:nm[1], duration:dur, coverImageUrl:pm[1], ref:rm?rm[1]:''}));
    if(out.length>=60) break;
  }
  return out;
}
function rouvidParseSeriesList(html){
  const out=[], seen=new Set();
  if(!html) return out;
  // 宽松匹配剧集卡
  const re=/id:"(cm[a-z0-9]+)",name:"([^"]+)",status:"([^"]*)",episodeCount:(\d+),totalEpisodes:(\d+)([\s\S]{0,900}?)(?=id:"cm[a-z0-9]+",name:|$)/gi;
  let m;
  while((m=re.exec(html))){
    const sid=m[1], title=m[2], epCount=m[4], block=m[6]||'';
    if(seen.has(sid)) continue;
    const picm=block.match(/coverImageUrl:"([^"]+)"/);
    const epl=block.match(/epLabel:"([^"]*)"/);
    const fem=block.match(/firstEpisodeId:"(cm[a-z0-9]+)"/);
    if(!picm) continue;
    const firstEp=fem?fem[1]:'';
    seen.add(sid);
    out.push({
      vod_id:sid, id:sid, title:title, name:title,
      pic:picm[1], href:'https://rou.video/s/'+sid,
      remark:(epl&&epl[1])||('全'+epCount+'集'),
      siteId:'hsex', siteName:'肉视频',
      _online:true, _rouvid:true, _hsex:true, _land:true, _noTmdb:true,
      _rouSeries:true, _rouSeriesId:sid, _rouId:firstEp||sid, _rouFirstEp:firstEp,
      _episodeCount:parseInt(epCount,10)||0
    });
    if(out.length>=48) break;
  }
  // 兜底：只有 name + episodeCount + cover
  if(out.length<3){
    const re2=/id:"(cm[a-z0-9]+)",name:"([^"]+)"[\s\S]{0,120}?episodeCount:(\d+)[\s\S]{0,500}?coverImageUrl:"([^"]+)"[\s\S]{0,200}?firstEpisodeId:"(cm[a-z0-9]+)"/gi;
    while((m=re2.exec(html))){
      if(seen.has(m[1])) continue;
      seen.add(m[1]);
      out.push({
        vod_id:m[1], id:m[1], title:m[2], name:m[2],
        pic:m[4], href:'https://rou.video/s/'+m[1],
        remark:'全'+m[3]+'集',
        siteId:'hsex', siteName:'肉视频',
        _online:true, _rouvid:true, _hsex:true, _land:true, _noTmdb:true,
        _rouSeries:true, _rouSeriesId:m[1], _rouId:m[5], _rouFirstEp:m[5],
        _episodeCount:parseInt(m[3],10)||0
      });
      if(out.length>=48) break;
    }
  }
  return out;
}
function rouvidParseEpisodes(html){
  const eps=[], seen=new Set();
  if(!html) return eps;
  const re=/id:"(cm[a-z0-9]+)",vid:(?:null|"[^"]*"),name:"([^"]+)"[\s\S]{0,300}?episode:(\d+)[\s\S]{0,300}?duration:([\d.]+)/gi;
  let m;
  while((m=re.exec(html))){
    const id=m[1];
    if(seen.has(id)) continue;
    seen.add(id);
    const win=html.slice(m.start, m.start+600);
    const refm=win.match(/ref:"(https?:\/\/[^"]+)"/);
    eps.push({
      id:id, episode:parseInt(m[3],10)||0,
      duration:parseFloat(m[4])||0,
      title:m[2],
      ref:refm?refm[1]:''
    });
  }
  eps.sort((a,b)=> (a.episode||0)-(b.episode||0));
  return eps;
}async function rouvidResolvePlay(html, refHint){
  // 只走外链真实 m3u8，不用站内 PNG 流（避免 15 秒预览）
  let ref=refHint||'';
  if(!ref && html){
    const m=html.match(/ref:"(https?:\/\/[^"]+)"/) || html.match(/ref:"(\/[^"]+)"/);
    if(m) ref=m[1];
  }
  if(ref && ref.indexOf('/')===0) ref='https://rou.video'+ref;
  if(ref){
    const u=await rouvidExtractFromRef(ref);
    if(u) return {url:u, pageUrl:ref, via:'ref'};
  }
  return null;
}

async function rouvidPlayViaHuangguo(refOrUrl, ep){
  // ref: https://huangguoai.com/video/10710/
  try{
    const m=String(refOrUrl||'').match(/huangguoai\.com\/video\/(\d+)/i);
    if(!m) return null;
    const vid=m[1];
    const s=SITES.find(x=>x.id==='huangguoai')||{apiBase:'https://huangguoai.com',name:'黄果'};
    if(typeof huangguoaiPlayUrl==='function'){
      const u=await huangguoaiPlayUrl(s, vid, ep||1);
      if(u) return u;
    }
    // 直请求兜底
    const base=(s.apiBase||'https://huangguoai.com').replace(/\/+$/,'');
    const r=await get({id:'huangguoai',domains:[base]}, base+'/api/videos/'+vid+'/play?ep='+(ep||1), 12, true, {headers:{'Accept':'application/json','Referer':base+'/'}});
    let d=null;
    try{ d=JSON.parse(r.html||'{}'); }catch(e){ d={}; }
    const data=(d&&d.data)||d||{};
    return String(data.video_url||data.play_url||data.url||'').trim()||null;
  }catch(e){ return null; }
}
async function rouvidHuangguoEpisodes(refOrUrl){
  try{
    const m=String(refOrUrl||'').match(/huangguoai\.com\/video\/(\d+)/i);
    if(!m) return [];
    const vid=m[1];
    const base='https://huangguoai.com';
    const r=await get({id:'huangguoai',domains:[base]}, base+'/api/videos/'+vid, 12, true, {headers:{'Accept':'application/json','Referer':base+'/'}});
    let d=null;
    try{ d=JSON.parse(r.html||'{}'); }catch(e){ d={}; }
    const data=(d&&d.data)||{};
    const eps=data.episodes||[];
    return (eps||[]).map(function(ep){
      return {
        episode:ep.ep_num||ep.episode||0,
        title:ep.title||('第'+(ep.ep_num||'')+'集'),
        duration:ep.duration||0,
        huangguoVid:vid
      };
    }).filter(x=>x.episode>0);
  }catch(e){ return []; }
}
async function hsexList(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  let c=String(cat||'watching').replace(/^hsex:/,'').replace(/^rouvid:/,'');
  if(/^list-|^hot_list|^top|^5min|^long_list/i.test(c)) c='watching';
  // 繁简分类名兼容
  const tagMap={
    '国产AV':'國產AV','国産AV':'國產AV','麻豆传媒':'麻豆傳媒','麻豆':'麻豆傳媒',
    '自拍流出':'自拍流出','日本':'日本','探花':'探花','OnlyFans':'OnlyFans'
  };
  try{
    if(c==='series' || c==='剧集' || c==='s'){
      const path=pg>1?('/series?page='+pg):'/series';
      const r=await get({id:'hsex',domains:['https://rou.video']}, 'https://rou.video'+path, 12, true);
      return rouvidParseSeriesList(r.html||'');
    }
    if(c==='watching' || c==='hot' || c==='热播'){
      const r=await get({id:'hsex',domains:['https://rou.video']}, 'https://rou.video/api/v/watching', 12, true, {headers:{'Accept':'application/json','Content-Type':'application/json'}});
      let arr=[];
      try{ arr=JSON.parse(r.html||'[]'); }catch(e){ arr=[]; }
      return rouvidParseJsonList(arr);
    }
    if(c==='home' || c==='首页'){
      const r=await get({id:'hsex',domains:['https://rou.video']}, 'https://rou.video/home', 12, true);
      return rouvidParseHtmlList(r.html||'');
    }
    if(c.indexOf('t:')===0 || c.indexOf('tag:')===0){
      let tag=c.replace(/^t:/,'').replace(/^tag:/,'');
      if(tagMap[tag]) tag=tagMap[tag];
      const path='/t/'+encodeURIComponent(tag)+(pg>1?('?page='+pg):'');
      const r=await get({id:'hsex',domains:['https://rou.video']}, 'https://rou.video'+path, 12, true);
      return rouvidParseHtmlList(r.html||'');
    }
    // 直接标签名
    if(tagMap[c] || /自拍|日本|探花|國產|国产|麻豆|OnlyFans/i.test(c)){
      let tag=tagMap[c]||c;
      const path='/t/'+encodeURIComponent(tag)+(pg>1?('?page='+pg):'');
      const r=await get({id:'hsex',domains:['https://rou.video']}, 'https://rou.video'+path, 12, true);
      return rouvidParseHtmlList(r.html||'');
    }
    const r=await get({id:'hsex',domains:['https://rou.video']}, 'https://rou.video/api/v/watching', 12, true, {headers:{'Accept':'application/json','Content-Type':'application/json'}});
    let arr=[];
    try{ arr=JSON.parse(r.html||'[]'); }catch(e){ arr=[]; }
    return rouvidParseJsonList(arr);
  }catch(e){
    try{console.warn('[rouvid list]',e)}catch(_){}
    // 透传真实错误（如 Cloudflare 拦截/采集代理不可达）：让 UI 显示原因而非「暂无内容」
    // xsiteList 的 hsex 分支会再包一层「肉视频：」前缀
    throw e;
  }
}
async function hsexSearch(s, q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  try{
    const r=await get({id:'hsex',domains:['https://rou.video']}, 'https://rou.video/search?q='+encodeURIComponent(kw), 12, true);
    let list=rouvidParseHtmlList(r.html||'');
    if(list.length) return list;
    const all=await hsexList(s,'watching',1);
    const k=kw.toLowerCase();
    return (all||[]).filter(x=>String(x.title||'').toLowerCase().includes(k));
  }catch(e){ return []; }
}
function hsexExtractPlay(html){
  // 禁止返回站内 /api/hls（15秒预览）
  return null;
}
function hsexPlayCandidates(html){
  return [];
}

/* ===== 591AV 591av.net ===== */
function av591Abs(base,u){ try{ return new URL(u, base||'https://591av.net/').href; }catch(e){ return u||''; } }
function av591ParseList(html, base){
  const out=[], seen=new Set();
  if(!html) return out;
  // 按卡片切分
  const chunks=html.split(/(?=<div class="item card-video)/i);
  for(let ci=0; ci<chunks.length; ci++){
    const body=chunks[ci];
    if(body.indexOf('card-video')<0) continue;
    const hm=body.match(/href=["'](https?:\/\/(?:www\.)?591av\.net\/v\/([a-z0-9]+)\/)["']/i)
      || body.match(/href=["'](\/v\/([a-z0-9]+)\/)["']/i);
    if(!hm) continue;
    const slug=hm[2];
    if(seen.has(slug)) continue;
    seen.add(slug);
    const href=hm[1].indexOf('http')===0?hm[1]:av591Abs(base, hm[1]);
    let pic='', title='';
    const im=body.match(/data-src=["'](https?:\/\/[^"']+)["']/i);
    if(im && !/placeholder/i.test(im[1])) pic=im[1];
    if(!pic){
      const im2=body.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
      if(im2 && !/placeholder/i.test(im2[1])) pic=im2[1];
    }
    // 标题：卡片内文本（去掉空白）
    const tm=body.match(/card-video__title[^>]*>\s*([\s\S]*?)<\//i)
      || body.match(/class="[^"]*title[^"]*"[^>]*>\s*([^<]{4,100})</i);
    if(tm) title=stripHtmlTags(tm[1]).replace(/\s+/g,' ').trim();
    if(!title){
      // 取卡片里较长中文/混合文本
      const texts=body.match(/>([^<]{6,80})</g)||[];
      for(const t of texts){
        const s=stripHtmlTags(t.slice(1)).replace(/\s+/g,' ').trim();
        if(s.length>=4 && !/^(热门|最新|总览|影片|本周|本月|\d+)$/i.test(s) && !/^\d+x\d+$/i.test(s) && !/^\d{1,2}:\d{2}(:\d{2})?$/i.test(s)){
          title=s; break;
        }
      }
    }
    if(!title) title=slug;
    out.push({title:title.slice(0,90), href, pic, remark:'591AV', siteId:'av591', siteName:'591AV',
      _online:true, _av591:true, _av591Slug:slug, _land:true, _noTmdb:true});
    if(out.length>=48) break;
  }
  if(out.length<8){
    const re=/href=["'](https?:\/\/(?:www\.)?591av\.net\/v\/([a-z0-9]+)\/)["']/gi;
    let m;
    while((m=re.exec(html))){
      const slug=m[2];
      if(seen.has(slug)) continue;
      seen.add(slug);
      const blk=html.slice(Math.max(0,m.index-100), m.index+1000);
      let pic='', title=slug;
      const im=blk.match(/data-src=["'](https?:\/\/[^"']+)["']/i);
      if(im && !/placeholder/i.test(im[1])) pic=im[1];
      const texts=blk.match(/>([^<]{6,80})</g)||[];
      for(const t of texts){
        const s=stripHtmlTags(t.slice(1)).replace(/\s+/g,' ').trim();
        if(s.length>=4 && !/placeholder|热门|最新/i.test(s)){ title=s; break; }
      }
      out.push({title:title.slice(0,90), href:m[1], pic, remark:'591AV', siteId:'av591', siteName:'591AV',
        _online:true, _av591:true, _av591Slug:slug, _land:true, _noTmdb:true});
      if(out.length>=48) break;
    }
  }
  return out;
}
async function av591List(s, cat, pg){
  pg=Math.max(1, parseInt(pg,10)||1);
  let c=String(cat||'pp1/').replace(/^av591:/,'');
  if(!c.endsWith('/') && c.indexOf('?')<0 && !/\.\w+$/.test(c)) c=c+'/';
  let path='/'+c.replace(/^\//,'');
  if(pg>1){
    // /pp1/hot/2/
    path=path.replace(/\/\d+\/?$/,'/');
    path=path.replace(/\/?$/,'/')+pg+'/';
  }
  const r=await get(s||{id:'av591',domains:['https://591av.net']}, path);
  return av591ParseList(r.html, r.base||'https://591av.net');
}
async function av591Search(s, q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const r=await get(s||{id:'av591',domains:['https://591av.net']}, '/search/?q='+kw);
  return av591ParseList(r.html, r.base||'https://591av.net');
}
function av591ExtractPlay(html){
  if(!html) return null;
  // 正片 m3u8（排除 preview.m3u8.jpg）
  const all=[...String(html).matchAll(/https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*/gi)].map(x=>x[0]);
  for(const u of all){
    if(/preview\.m3u8\.jpg/i.test(u)) continue;
    if(/\.m3u8\.jpg/i.test(u)) continue;
    if(/jmpres|stream/i.test(u) || /\.m3u8(\?|$)/i.test(u)) return u;
  }
  for(const u of all){ if(!/\.jpg/i.test(u)) return u; }
  return null;
}


/* ===== 短剧：黄豆 / 黄果 / 黄雀 / 禁果 合并（一级源、二级各自分类）===== */
function _duanjuParseCat(cat){
  const c=String(cat||'').trim();
  if(c.indexOf('hd:')===0) return {src:'hd', id:c.slice(3)||'all'};
  if(c.indexOf('hga:')===0) return {src:'hga', id:c.slice(4)||'hot'};
  if(c.indexOf('hq:')===0) return {src:'hq', id:c.slice(3)||'home'};
  if(c.indexOf('jg:')===0) return {src:'jg', id:c.slice(3)||'heat'};
  if(c==='hd') return {src:'hd', id:'all'};
  if(c==='hga') return {src:'hga', id:'hot'};
  if(c==='hq') return {src:'hq', id:'home'};
  if(c==='jg') return {src:'jg', id:'heat'};
  return {src:'hd', id:c||'all'};
}
async function duanjuList(s, cat, pg){
  const parsed=_duanjuParseCat(cat);
  if((parsed.src==='hd'||parsed.src==='hga'||parsed.src==='hq')&&typeof _netShouldShowOverseas==='function'&&!_netShouldShowOverseas()){
    return [];
  }
  if(parsed.src==='hd'){
    const sub=SITES.find(x=>x.id==='huangdou')||{id:'huangdou',type:'huangdou',apiBase:'https://hd.920410.xyz',name:'黄豆'};
    try{
      const list=await huangdouList(sub, parsed.id, pg)||[];
      return list.map(c=>{ c.siteId=c.siteId||'huangdou'; c.siteName=c.siteName||'黄豆'; c._noTmdb=true; return c; });
    }catch(e){ return []; }
  }
  if(parsed.src==='hga'){
    const sub=SITES.find(x=>x.id==='huangguoai')||{id:'huangguoai',type:'huangguoai',apiBase:'https://huangguoai.com',name:'黄果'};
    try{
      let list=await huangguoaiList(sub, parsed.id, pg)||[];
      if(typeof huangguoaiDedupeCards==='function') list=huangguoaiDedupeCards(list);
      return list.map(c=>{ c.siteId=c.siteId||'huangguoai'; c.siteName=c.siteName||'黄果'; c._noTmdb=true; return c; });
    }catch(e){ return []; }
  }
  if(parsed.src==='hq'){
    const sub=SITES.find(x=>x.id==='flickreels')||{id:'flickreels',type:'flickreels',apiBase:'https://www.flickreels.net',name:'黄雀'};
    try{
      const list=await flickreelsList(sub, parsed.id, pg)||[];
      return list.map(c=>{ c.siteId=c.siteId||'flickreels'; c.siteName=c.siteName||'黄雀'; c._noTmdb=true; return c; });
    }catch(e){ return []; }
  }
  if(parsed.src==='jg'){
    const sub=SITES.find(x=>x.id==='jinguo')||{id:'jinguo',type:'jinguo',apiBase:'https://jinguoduanju.app',name:'禁果'};
    try{
      const list=await jinguoList(sub, parsed.id, pg)||[];
      return list.map(c=>{ c.siteId=c.siteId||'jinguo'; c.siteName=c.siteName||'禁果'; c._noTmdb=true; return c; });
    }catch(e){ return []; }
  }
  return [];
}
async function duanjuSearch(s, q){
  const hd=SITES.find(x=>x.id==='huangdou');
  const hga=SITES.find(x=>x.id==='huangguoai');
  const hq=SITES.find(x=>x.id==='flickreels');
  const jg=SITES.find(x=>x.id==='jinguo');
  const allowOs=(typeof _netShouldShowOverseas==='function')?_netShouldShowOverseas():false;
  const tasks=[];
  if(allowOs&&hd){
    tasks.push((async()=>{
      try{
        const list=await huangdouSearch(hd,q)||[];
        return list.map(c=>{ c.siteId=c.siteId||'huangdou'; c.siteName=c.siteName||'黄豆'; c._noTmdb=true; return c; });
      }catch(e){ return []; }
    })());
  }
  if(allowOs&&hga){
    tasks.push((async()=>{
      try{
        let list=await huangguoaiSearch(hga,q)||[];
        if(typeof huangguoaiDedupeCards==='function') list=huangguoaiDedupeCards(list);
        return list.map(c=>{ c.siteId=c.siteId||'huangguoai'; c.siteName=c.siteName||'黄果'; c._noTmdb=true; return c; });
      }catch(e){ return []; }
    })());
  }
  if(allowOs&&hq){
    tasks.push((async()=>{
      try{
        const list=await flickreelsSearch(hq,q)||[];
        return list.map(c=>{ c.siteId=c.siteId||'flickreels'; c.siteName=c.siteName||'黄雀'; c._noTmdb=true; return c; });
      }catch(e){ return []; }
    })());
  }
  if(jg){
    tasks.push((async()=>{
      try{
        const list=await jinguoSearch(jg,q)||[];
        return list.map(c=>{ c.siteId=c.siteId||'jinguo'; c.siteName=c.siteName||'禁果'; c._noTmdb=true; return c; });
      }catch(e){ return []; }
    })());
  }
  const parts=await Promise.all(tasks);
  const out=[]; const seen=new Set();
  for(const list of parts){
    for(const c of (list||[])){
      const k=c.href||c.title||'';
      if(!k||seen.has(k)) continue;
      seen.add(k);
      out.push(c);
    }
  }
  return out.slice(0,80);
}

async function fetchCatList(s,cat,pg){
  if(s.id==='nostr') return nostrFetchList(cat,pg);
  if(s.type==='avcms'||s.id==='av321'||s.id==='rouav') return avcmsList(s,cat,pg);
  if(s.type==='tubex') return tubexList(s,cat,pg);
  if(s.type==='91porn'||s.id==='okxxx') return porn91List(s,cat,pg);
  if(s.type==='lifan'||s.id==='lifan') return lifanList(s,cat,pg);
  if(s.type==='av18'||s.id==='av18') return av18List(s,cat,pg);
  if(s.type==='rou07'||s.id==='rou07') return rou07List(s,cat,pg);
  if(s.type==='hsex'||s.type==='rouvid'||s.id==='hsex') return hsexList(s,cat,pg);
  if(s.type==='av591'||s.id==='av591') return av591List(s,cat,pg);
  if(s.type==='hg02'||s.id==='hg02'||s.type==='liss'||s.id==='lissav') return hg02List(s,cat,pg);
  if(s.type==='gz360'||s.id==='gz360') return gz360List(s,cat,pg);
  if(s.type==='jinpai'||s.id==='jinpai') return jinpaiList(s,cat,pg);
  if(s.type==='duanju'||s.id==='duanju') return duanjuList(s,cat,pg);
  if(s.type==='huangdou'||s.id==='huangdou') return huangdouList(s,cat,pg);
  if(s.type==='huangguoai'||s.id==='huangguoai') return huangguoaiList(s,cat,pg).then(function(list){return typeof huangguoaiDedupeCards==='function'?huangguoaiDedupeCards(list):list;});
  if(s.type==='flickreels'||s.id==='flickreels') return flickreelsList(s,cat,pg);
  if(s.type==='jinguo'||s.id==='jinguo') return jinguoList(s,cat,pg);
  if(s.type==='xsite'||s.id==='xsite') return xsiteList(s,cat,pg);
  if(s.type==='adultx'||(s.id==='madou'&&s.type==='adultx')) return adultxList(s,cat,pg);
  if(s.type==='chigua57'||s.id==='cg57') return chigua57List(s,cat,pg);
  if(s.type==='maccms') return maccmsList(s,cat,pg);
  if(s.type==='jable'||s.id==='jable') return jableList(s,cat,pg);
  if(s.type==='av123'||s.id==='av123') return av123List(s,cat,pg);
  if(s.type==='pornhub'||s.id==='pornhub') return pornhubList(s,cat,pg);
  if(s.type==='xnxx'||s.id==='xnxx') return xnxxList(s,cat,pg);
  if(s.type==='xhamster'||s.id==='xhamster') return xhamsterList(s,cat,pg);
  if(s.type==='sese'||s.id==='sese') return seseList(s,cat,pg);
  if(s.type==='hdhive') return hdhiveList(s,cat,pg);
  if(s.type==='miniyingshi'||s.id==='miniyingshi') return miniyingshiList(s,cat,pg);
  const r=await get(s,catUrl(s,cat,pg));
  if(s.type==='flarum') return flarumCards(r.html,s,r.base).slice(0,60);
  const d=doc(r.html);
  let els=[...d.querySelectorAll(s.listSelector||'.module-item')];
  // 放空兜底：若主选择器没命中，再试 a.item[data-date] / .list a.item
  if(!els.length && s.id==='fangkong'){
    els=[...d.querySelectorAll('a.item[data-date], .list a.item, a.item[href*="/d/"]')];
  }
  return els.map(e=>cardFrom(e,r.base,s)).filter(x=>x.href&&x.title).slice(0,60);
}
async function loadCategory(){
  _searchGen++;   // 离开搜索结果页：旧 search() 哪怕还在后台跑，结果回来了也不再生效
  _reqGen++;      // 作废仍在重试的旧请求链：它们回来后不再改写状态栏（修复切源后状态栏卡在旧源URL）
  const gen=++_catGen;   // 本次分类请求的代际号：之后任何「又切了别的分类」都会让它失效，慢请求晚到不再覆盖新内容
  // 历史/最近观看视图期间：任何迟到的分类请求都不得覆盖历史列表（否则看记录会被分类卡片冲掉）
  // 双保险：必须确实是历史视图（_histMode 且 activeCat 仍是 history*），切站后不会被误拦
  if(_histMode && (activeCat==='history'||activeCat==='history_all')) return;
  try{ _posterEnhGen++; }catch(e){}  // 立刻作废上一批海报增强，防止串贴
  try{ setMainScrollY(0); }catch(e){}
  if(window._backTopReset) try{ _backTopReset(); }catch(e){}
  // 立刻停掉上一分类的无限滚动，避免旧哨兵回调再拉一页叠到新分类上
  try{teardownInfiniteScroll()}catch(e){}
  if(location.hash==='#search') history.replaceState({wo:'home'},'',location.pathname+location.search);
  _clearSearchUI();
  try{renderSkeleton(12)}catch(eSk){content.innerHTML='<div class="empty is-loading">加载中…</div>';}
  let s=site();
  try{ ensureActiveCatLocked(s); }catch(eLock){}
  let cat=activeCat,pg=page;
  // 仍无有效分类：不再请求，避免空加载白屏
  if(!cat){
    try{ renderChips(); }catch(eR){}
    content.innerHTML='<div class="empty">暂无分类，请切换站源或点选一个分类</div>';
    return;
  }
  try{
    let list=await fetchCatList(s,cat,pg);
    if(gen!==_catGen)return;   // 等待期间又切到了别的分类，这份结果作废，避免覆盖已显示的新内容
    if(list&&list._gzSectionMode&&list._gzSections&&list._gzSections.length){
      renderGzSections(list._gzSections);
      // 板块模式关闭无限滚动（官网板块为定长）
      try{teardownInfiniteScroll()}catch(e){}
    }else{
      renderGrid(list,true);
      if(!(list&&list.length)){
        try{
          if(!content.querySelector('.empty')){
            content.innerHTML='<div class="empty">暂无内容<br><span style="opacity:.65;font-size:12px">试试其他分类或站源</span></div>';
          }
        }catch(eE){}
      }
    }
    const st=`${s.name} · 第 ${pg} 页 · ${(list&&list.length)||0} 条`;
    status.textContent=st;
    // 记录当前分类状态，作为之后“从搜索返回”的还原快照
    _catSnapshot={site:activeSite,cat:cat,list:last.slice(),page:pg,scrollY:0,statusText:st};
  }catch(e){if(gen===_catGen)content.innerHTML='<div class="empty">分类失败：'+esc(e.message)+'<br><span style="opacity:.65;font-size:12px">源站可能不可达，请换网络/代理或其它站源</span></div>'}
}
// ===== 搜索地址自适应 =====
// 各站搜索 URL 格式各不相同（伪静态规则不同），过去只给“玩偶”配了 searchUrl、
// 其余站统一套用一个默认路径，导致服务器不认这个路径的站搜不出结果。
// 这里改为：未显式配置 searchUrl 的站，依次尝试多种常见 MacCMS 搜索格式，
// 谁能返回结果就用谁，并把命中的格式持久化缓存，下次直接命中、不再逐个试。
const SEARCH_URL_TEMPLATES=[
  '/index.php/vod/search/page/{p}/wd/{kw}.html', // MacCMS10 标准伪静态
  '/vodsearch/-------------.html?wd={kw}&page={p}', // 参数走 query（玩偶式）
  '/index.php/vod/search/wd/{kw}.html',          // 不带 page
  '/vodsearch/{kw}----------{p}---.html',        // 关键词嵌在路径里
  '/index.php/vod/search.html?wd={kw}',          // 纯动态
  '/search.html?wd={kw}'                          // 简化动态
];
// 命中格式缓存（按 siteId），持久化到 localStorage，跨会话复用
const SEARCH_URL_CACHE=(()=>{try{return JSON.parse(localStorage.getItem('wo_search_url_cache')||'{}')}catch(e){return {}}})();
function _saveSearchUrlCache(){try{localStorage.setItem('wo_search_url_cache',JSON.stringify(SEARCH_URL_CACHE))}catch(e){}}
// 搜索结果项多选择器兜底：不同模板的结果项 class 不一定是 .module-search-item
function _pickSearchEls(d,s){
  const sels=[s.searchListSelector,'.module-search-item','.module-items .module-item',
    '.module-list .module-item','.stui-vodlist__media','ul.stui-vodlist > li',
    '.stui-vodlist li','.search-list li','.vodlist li','a.card','.grid .card','.module-item'].filter(Boolean);
  for(const sel of sels){const els=[...d.querySelectorAll(sel)];if(els.length)return els}
  return [];
}
async function searchSite(s,q,timeoutSec=16){
  if(s.id==='nostr') return nostrFetchList('all',1,String(q||'').trim());
  if(s.type==='avcms'||s.id==='av321'||s.id==='rouav') return avcmsSearch(s,q);
  if(s.type==='tubex') return tubexSearch(s,q);
  if(s.type==='91porn'||s.id==='okxxx') return porn91Search(s,q);
  if(s.type==='lifan'||s.id==='lifan') return lifanSearch(s,q);
  if(s.type==='av18'||s.id==='av18') return av18Search(s,q);
  if(s.type==='rou07'||s.id==='rou07') return rou07Search(s,q);
  if(s.type==='hsex'||s.type==='rouvid'||s.id==='hsex') return hsexSearch(s,q);
  if(s.type==='av591'||s.id==='av591') return av591Search(s,q);
  if(s.type==='hg02'||s.id==='hg02'||s.type==='liss'||s.id==='lissav') return hg02Search(s,q);
  if(s.type==='tubex'||s.id==='superporn') return tubexSearch(s,q);
  if(s.type==='lifan'||s.id==='lifan') return lifanSearch(s,q);
  if(s.type==='gz360'||s.id==='gz360') return gz360Search(s,q);
  if(s.type==='jinpai'||s.id==='jinpai') return jinpaiSearch(s,q);
  if(s.type==='duanju'||s.id==='duanju') return duanjuSearch(s,q);
  if(s.type==='huangdou'||s.id==='huangdou') return huangdouSearch(s,q);
  if(s.type==='huangguoai'||s.id==='huangguoai') return huangguoaiSearch(s,q).then(function(list){return typeof huangguoaiDedupeCards==='function'?huangguoaiDedupeCards(list):list;});
  if(s.type==='flickreels'||s.id==='flickreels') return flickreelsSearch(s,q);
  if(s.type==='jinguo'||s.id==='jinguo') return jinguoSearch(s,q);
  if(s.type==='xsite'||s.id==='xsite') return xsiteSearch(s,q);
  if(s.type==='adultx'||(s.id==='madou'&&s.type==='adultx')) return adultxSearch(s,q);
  if(s.type==='chigua57'||s.id==='cg57') return chigua57Search(s,q);
  if(s.type==='maccms') return maccmsSearch(s,q);
  if(s.type==='jable'||s.id==='jable') return jableSearch(s,q);
  if(s.type==='av123'||s.id==='av123') return av123Search(s,q);
  if(s.type==='pornhub'||s.id==='pornhub') return pornhubSearch(s,q);
  if(s.type==='xnxx'||s.id==='xnxx') return xnxxSearch(s,q);
  if(s.type==='xhamster'||s.id==='xhamster') return xhamsterSearch(s,q);
  if(s.type==='sese'||s.id==='sese') return seseSearch(s,q);
  if(s.type==='hdhive') return hdhiveSearchList(s,q);
  if(s.type==='miniyingshi'||s.id==='miniyingshi') return miniyingshiSearchList(s,q);
  const ekw=encodeURIComponent(q);
  // 论坛站：走公开 JSON 接口（/?q= 是前端渲染，抓 HTML 搜不到东西）
  if(s.type==='flarum'&&s.searchUrl){
    // ① /?q= 搜索页：HTML 里内嵌了接口结果（/api/discussions?filter[q]= 对游客常被限流 403）
    let list=[];
    try{
      const r=await get(s,s.searchUrl.replace('{keyword}',ekw),timeoutSec,true);
      list=flarumCards(r.html,s,r.base);
    }catch(e){ list=[]; }
    // ② 兜底：直接打搜索接口
    if(!list.length){
      try{
        const r2=await get(s,'/api/discussions?filter%5Bq%5D='+ekw+'&page%5Blimit%5D=20&include=firstPost',timeoutSec,true);
        list=flarumCards(r2.html,s,r2.base);
      }catch(e){ if(!list.length) throw e; }
    }
    return list.slice(0,20);
  }
  // 帝国CMS（6V）：搜索只认表单提交，GET 一律返回「没有搜索到相关的内容」
  if(s.searchMethod==='post'&&s.searchUrl){
    const body=String(s.searchBody||'').replace(/\{keyword\}/g,encodeURIComponent(q)).replace(/\{page\}/g,String(1));
    const r=await get(s,s.searchUrl,timeoutSec,true,{method:'POST',body});
    const els=_pickSearchEls(doc(r.html),s);
    return els.map(e=>cardFrom(e,r.base,s)).filter(x=>x.href&&x.title).slice(0,20);
  }
  // 候选格式：显式配置 > 该站已缓存命中 > 全套模板逐个试
  let templates;
  if(s.searchUrl){
    templates=[s.searchUrl.replace('{keyword}','{kw}').replace('{page}','{p}')];
  }else if(SEARCH_URL_CACHE[s.id]){
    // 缓存命中的放最前，但保留兜底（万一站点改了规则，仍能自动重新发现）
    templates=[SEARCH_URL_CACHE[s.id],...SEARCH_URL_TEMPLATES.filter(t=>t!==SEARCH_URL_CACHE[s.id])];
  }else{
    // 未知格式：聚合模式下并发压力大，只试最常见的前 2 种，避免单个站串行试一长串拖垮整体；
    // 单站模式没有并发竞争，可以把全套格式都试一遍，尽量搜全。
    templates=aggregate?SEARCH_URL_TEMPLATES.slice(0,2):SEARCH_URL_TEMPLATES;
  }
  let lastErr=null,anyOk=false;
  for(const tpl of templates){
    const path=tpl.replace(/\{kw\}/g,ekw).replace(/\{p\}/g,'1');
    let r;
    try{r=await get(s,path,timeoutSec,true)}
    catch(e){lastErr=e;continue}      // 这个地址请求失败（404/超时/拦截），换下一种格式
    anyOk=true;
    const d=doc(r.html);
    const els=_pickSearchEls(d,s);
    let list=els.map(e=>cardFrom(e,r.base,s)).filter(x=>x.href&&x.title).slice(0,20);
    // 宅男等站：搜索页直接出网盘资源（无影片列表），合成一条可进详情的结果
    // 注意：页面里是 /go.php?k= 与 data-k，通常不含 pan.quark.cn 直链
    if(!list.length && /pan\.(?:baidu|quark)|aliyundrive|alipan|xunlei|115\.com|123(?:pan)?\.|cloud\.189|drive\.uc|magnet:|\/go\.php\?k=|data-k\s*=|res-it/i.test(r.html||'')){
      const t=clean((d.querySelector('.pg-hd h1,h1,.res[data-title]')||{}).textContent||'')
        .replace(/^搜索[：:]\s*/,'') || q;
      const href=abs(r.base, path);
      list=[{title:t,href,pic:'',remark:s.name,siteId:s.id,siteName:s.name,quality:getQuality(t)}];
    }
    if(list.length){
      if(!s.searchUrl&&SEARCH_URL_CACHE[s.id]!==tpl){SEARCH_URL_CACHE[s.id]=tpl;_saveSearchUrlCache()}
      return list;
    }
    // 请求成功但没解析到结果：可能这词真没有，也可能格式不对，继续试其他格式
  }
  if(!anyOk&&lastErr)throw lastErr; // 所有格式都网络层失败 → 抛错，让聚合搜索的重试机制接手
  return [];                         // 请求通了但确实没搜到
}
function normName(t){
  let s=clean(t).replace(/[《》\[\]【】（）()\s·.\-_:：|\/]/g,'');
  s=s.replace(/第[一二三四五六七八九十\d]+季|Season\s*\d+/ig,'');
  // 忽略版本/画质/规格/语言等后缀，使同一部片的不同版本（蓝光/4K/臻彩/国语…）归一到同一个名字。
  // 复合词放前面，避免「臻彩视界」被「臻彩」先匹配后残留「视界」。
  s=s.replace(/臻彩视界|臻彩|杜比视界|杜比全景声|杜比|导演剪辑版|未删减版|加长版|完整版|收藏版|纪念版|国际版|蓝光原盘|蓝光|原盘|remastered|bluray|blu-ray|remux|2160p|1080p|720p|4k|2160|1080|hdr10\+?|hdr|sdr|dovi|dolby|hevc|h\.?265|h\.?264|x265|x264|国粤双语|国粤|国语|粤语|中英双语|中英|双语|中字|英语|高清|超清|高码/ig,'');
  return s.toLowerCase();
}
// 从标题/备注里提取年份（19xx/20xx），排除 1080/2160 等分辨率数字；用于按年份合并与过滤
function extractYear(x){
  // 备注里「2026已上映/更新至」等状态词不当作作品年份，避免 TMDB 被错误年份滤空
  let blob=String((x&&((x.title||'')+' '+(x.remark||'')))||'');
  blob=blob.replace(/(?:19|20)\d{2}\s*(?:已上映|上映|待映|即将上映)/g,' ');
  blob=blob.replace(/(?:更新至?|更至|更新)\s*(?:19|20)?\d{0,4}/g,' ');
  return (blob.match(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/)||[])[1]||'';
}
// ===== 简繁通搜：单字对照（原词始终参与搜索，转换仅用于扩大召回）=====
const _ST_S='们这个来国时会说过现还后经发对开关门问间见觉学实样应该让认识话语读书笔记词议论试课讲谁请谢谈译证评诉询详误谣谓爱万与丑专业丛东丝丢两严丧临为丽举义乌乐乔习乡买乱争亏亚产亩亲亿仅从仑仓仪价众优伛伞伟传伤伥伦伧伪体余佣侠侣侥侦侧侨侩侪侬俣俦俨俩俪俭债倾偬偻偾偿傥傧储傩儿兑兖党兰兴兹养兽冁内冈册写军农冯冲决况冻净凄准凉减凑凛几凤凫凭凯击凼凿刍划刘则刚创删别刬刭刹刽剀剂剐剑剥剧劝办务劢动励劲劳势勋勚匀匦匮区医华协单卖卢卤卫却卷厂厅历厉压厌厍厐厕厢厣厦厨厩县叁参叆双变叙叠叶号叹叽吁吓吕吗吣吨听启吴呒呓呕呖呗员呙呛呜咏咙咛咝响哑哒哓哔哕哗哙哜哝哟唛唝唠唡唢唤啧啬啭啮啰啴啸喷喽喾嗫嗳嘘嘤嘱噜嚣团园围囵图圆圣场坂坏块坚坛坜坝坞坟坠垄垅垦垩垫垭垲垴埘埙埚堑堕墙壮声壳壶壸处备复够头夸夹夺奁奂奋奖奥妆妇妈妩妪妫姗姹娄娅娆娇娈娱娲娴婳婴婵婶媪嫒嫔嫱嬷孙孪宁宝宠审宪宫宽宾寝寻导寿将尔尘尝尧尴尸层屃屉届属屡屦屿岁岂岖岗岘岙岚岛岭岽岿峄峡峣峤峥峦崂崃崄崭嵘嵚嵝巅巩巯币帅师帏帐帘帜带帧帮帱帻帼幂并幺广庄庆庐庑库庙庞废廪异弃张弥弪弯弹强归当录彝彦彻径徕忆忏忧忾怀态怂怃怅怆怜总怼怿恋恒恳恶恸恹恺恻恼恽悦悫悬悭悯惊惧惨惩惫惬惭惮惯愠愤愦愿慑懑懒懔戆戋戏戗战戬户扑执扩扪扫扬扰抚抛抟抠抡抢护报担拟拢拣拥拦拧拨择挂挚挛挜挝挞挟挠挡挢挣挤挥挦损捡换捣据掳掴掷掸掺掼揽揿搀搁搂搅携摄摅摆摇摈摊撄撑撵撷撸撺擞攒敌敛数斋斓斗斩断无旧旷旸昙昼昽显晋晒晓晔晕晖暂暧术机杀杂权杆条杨杩杰极构枞枢枣枥枧枨枪枫枭柜柠柽栀栈栉栊栋栌栎栏树栖栾桠桡桢档桤桥桦桧桩梦梼梾检棁棂椁椟椠椤椭楼榄榇榈榉槚槛槟槠横樯樱橥橱橹橼檩欢欤欧歼殁殇残殒殓殚殡殴毁毂毕毙毡毵氇气氢氩氲汇汉污汤汹沟没沣沤沥沦沧沩沪泞注泪泶泷泸泺泻泼泽泾洁洒洼浃浅浆浇浈浊测浍济浏浑浒浓浔涛涝涞涟涠涡涢涣涤润涧涨涩淀渊渌渍渐渑渔渖渗温游湾湿溃溅溆滗滚滞滟滠满滢滤滥滦滨滩漓潆潇潋潍澜濑濒灏灭灯灵灾灿炀炉炖炜炝点炼炽烁烂烃烛烟烦烧烨烩烫烬热焕焖焘煴爷牍牦牵牺犊状犷犸犹狈狍狝狞独狭狮狯狰狱狲猃猎猕猡猪猫献獭玑玛玮环玱玺珐珑珰珲琏琐琼瑶瑷璎瓒瓮瓯电画畅畴疖疗疟疠疡疬疮疯疱疴痈痉痒痖痨痪痫瘅瘗瘘瘪瘫瘾瘿癞癣癫皑皱皲盏盐监盖盗盘眍眦眬着睁睐睑瞒瞩矫矶矾矿砀码砖砗砚砜砺砻砾础硁硕硖硗硙确碍碜碱礼祃祎祢祯祷祸禀禄禅离秃秆种积称秽税稆稣稳穑穷窃窍窎窜窝窥窦窭竖竞笃笋笕笺笼笾筑筚筛筜筝筹签简箓箦箧箨箩箪箫篑篓篮篱簖籁籴类籼粜粝粤粪粮糁糇紧絷纟纠纡红纣纤纥约级纨纩纪纫纬纭纯纰纱纲纳纵纶纷纸纹纺纻纼纽纾线绀绁绂练组绅细织终绉绊绋绌绍绎绑绒结绔绕绖绗绘给绚绛络绝绞统绠绡绢绣绤绥绦继绨绩绪绫续绮绯绰绱绲绳维绵绶绷绸绹绺绻综绽绾绿缀缁缂缃缄缅缆缇缈缉缊缋缌缍缎缏缐缑缒缓缔缕编缗缘缙缚缛缜缝缞缟缠缡缢缣缤缥缦缧缨缩缪缫缬缭缮缯缰缱缲缳缴缵罂网罗罚罢罴羁羟翘耢耧耸耻聂聋职聍联聩聪肃肠肤肮肴肾肿胀胁胆胜胧胨胪胫脉脍脏脐脑脓脔脚脱脶脸腊腌腭腻腼腽腾膑臜舆舍舣舰舱舻艰艳艺节芈芗芜芦苁苍苎苏苹范茎茏茑茔茕茧荆荐荙荚荛荜荝荞荟荠荡荣荤荥荦荧荨荩荪荫荬荭荮药莅莱莲莳莴莶获莸莹莺萝萤营萦萧萨葱蒇蒉蒋蒌蓝蓟蓠蓣蓥蓦蔂蔷蔹蔺蔼蕲蕴薮藓蘖虏虑虚虫虬虱虽虾虿蚀蚁蚂蚃蚕蚬蛊蛎蛏蛮蛰蛱蛲蛳蛴蜕蜗蜡蝇蝈蝉蝼蝾螀螨蟏衅衔补衬衮袄袅袆袜袯装裆裈裢裣裤裥褛褴观觃规觅视觇览觊觋觌觍觎觏觐觑觞觯誉誊讠计订讣讥讦讧讨讪讫训讯讱讳讴讵讶讷许讹讻讼讽设访诀诂诃诅诇诈诊诋诌诎诏诒诓诔诖诗诘诙诚诛诜诞诟诠诡诣诤诧诨诩诫诬诮诰诱诲诳诵诶诸诹诺诼诽诿谀谂调谄谅谆谇谊谋谌谍谎谏谐谑谒谔谕谖谗谘谙谚谛谜谝谞谟谠谡谤谥谦谧谨谩谪谫谬谭谮谯谰谱谲谳谴谵谶贝贞负贠贡财责贤败账货质贩贪贫贬购贮贯贰贱贲贳贴贵贶贷贸费贺贻贼贽贾贿赀赁赂赃资赅赆赇赈赉赊赋赌赍赎赏赐赑赒赓赔赕赖赗赘赙赚赛赜赝赞赟赠赡赢赣赪赵赶趋趱趸跃跄跖跞践跷跸跹跻踊踌踪踬踯蹑蹒蹰蹿躏躯车轧轨轩轪轫转轭轮软轰轱轲轳轴轵轶轷轸轹轺轻轼载轾轿辁辂较辄辅辆辇辈辉辊辋辌辍辎辏辐辑辒输辔辕辖辗辘辙辚辞辩辫边辽达迁迈运进远违连迟迩迳迹适选逊递逦逻遗遥邓邝邬邮邹邺邻郏郐郑郓郦郧郸酂酦酱酽酾酿释里鉴銮錾钅钆钇针钉钊钋钌钍钎钏钐钒钓钔钕钖钗钘钙钚钛钜钝钞钟钠钡钢钣钤钥钦钧钨钩钪钫钬钭钮钯钰钱钲钳钴钵钶钷钸钹钺钻钼钽钾钿铀铁铂铃铄铅铆铇铈铉铊铋铌铍铎铏铐铑铒铓铔铕铖铗铘铙铚铛铜铝铞铟铠铡铢铣铤铥铦铧铨铩铪铫铬铭铮铯铰铱铲铳铴铵银铷铸铹铺铻铼铽链铿销锁锂锃锄锅锆锇锈锉锊锋锌锍锎锏锐锑锒锓锔锕锖锗错锚锛锝锞锟锡锢锣锤锥锦锧锨锩锪锫锬锭键锯锰锱锲锳锴锵锶锷锸锹锺锻锼锽锾锿镀镁镂镃镄镅镆镇镈镉镊镋镌镍镎镏镐镑镒镓镔镖镗镘镙镚镛镜镝镞镟镠镡镢镣镤镥镦镧镨镩镪镫镬镭镮镯镰镱镲镳镴镵镶长闩闪闫闬闭闯闰闱闲闳闵闶闷闸闹闺闻闼闽闾闿阀阁阂阃阄阅阆阇阈阉阊阋阌阍阎阏阐阑阒阓阔阕阖阗阘阙阚阛队阳阴阵阶际陆陇陈陉陕陧陨险随隐隶隽难雏雠雳雾霁霉霭靓静面靥鞑鞒鞯韦韧韨韩韪韫韬韵页顶顷顸项顺须顼顽顾顿颀颁颂颃预颅领颇颈颉颊颋颌颍颎颏颐频颒颓颔颕颖颗题颙颚颛颜额颞颟颠颡颢颤颥颦颧风飏飐飑飒飓飔飕飖飗飘飙飚飞飨餍饣饤饥饦饧饨饩饪饫饬饭饮饯饰饱饲饳饴饵饶饷饸饹饺饻饼饽饾饿馀馁馂馃馄馅馆馇馈馉馊馋馌馍馎馏馐馑馒馓馔馕马驭驮驯驰驱驲驳驴驵驶驷驸驹驺驻驼驽驾驿骀骁骂骃骄骅骆骇骈骉骊骋验骍骎骏骐骑骒骓骔骕骖骗骘骙骚骛骜骝骞骟骠骡骢骣骤骥骦骧髅髋髌鬓魇魉鱼鱽鱾鱿鲀鲁鲂鲄鲅鲆鲇鲈鲉鲊鲋鲌鲍鲎鲏鲐鲑鲒鲓鲔鲕鲖鲗鲘鲙鲚鲛鲜鲝鲞鲟鲠鲡鲢鲣鲤鲥鲦鲧鲨鲩鲪鲫鲬鲭鲮鲯鲰鲱鲲鲳鲴鲵鲶鲷鲸鲹鲺鲻鲼鲽鲾鲿鳀鳁鳂鳃鳄鳅鳆鳇鳈鳉鳊鳋鳌鳍鳎鳏鳐鳑鳒鳓鳔鳕鳖鳗鳘鳙鳚鳛鳜鳝鳞鳟鳠鳡鳢鸟鸠鸡鸢鸣鸤鸥鸦鸧鸨鸩鸪鸫鸬鸭鸮鸯鸰鸱鸲鸳鸴鸵鸶鸷鸸鸹鸺鸻鸼鸽鸾鸿鹀鹁鹂鹃鹄鹅鹆鹇鹈鹉鹊鹋鹌鹍鹎鹏鹐鹑鹒鹔鹕鹖鹗鹘鹙鹚鹛鹜鹝鹞鹟鹠鹡鹢鹣鹤鹥鹦鹧鹨鹩鹪鹫鹬鹭鹮鹯鹰鹱鹲鹳鹴鹾麦麸黄黉黡黩黪黾鼋鼌鼍鼹齐齑齿龀龁龂龃龄龅龆龇龈龉龊龋龌龙龚龛龟';
const _ST_T='們這個來國時會說過現還後經發對開關門問間見覺學實樣應該讓認識話語讀書筆記詞議論試課講誰請謝談譯證評訴詢詳誤謠謂愛萬與醜專業叢東絲丟兩嚴喪臨為麗舉義烏樂喬習鄉買亂爭虧亞產畝親億僅從侖倉儀價眾優傴傘偉傳傷倀倫傖偽體餘傭俠侶僥偵側僑儈儕儂俁儔儼倆儷儉債傾傯僂僨償儻儐儲儺兒兌兗黨蘭興茲養獸囅內岡冊寫軍農馮沖決況凍淨淒準涼減湊凜幾鳳鳧憑凱擊氹鑿芻劃劉則剛創刪別剗剄剎劊剴劑剮劍剝劇勸辦務勱動勵勁勞勢勛勩勻匭匱區醫華協單賣盧鹵衛卻捲廠廳歷厲壓厭厙龐廁廂厴廈廚廄縣叄參靉雙變敘疊葉號嘆嘰籲嚇呂嗎唚噸聽啟吳嘸囈嘔嚦唄員咼嗆嗚詠嚨嚀噝響啞噠嘵嗶噦嘩噲嚌噥喲嘜嗊嘮啢嗩喚嘖嗇囀嚙囉嘽嘯噴嘍嚳囁噯噓嚶囑嚕囂團園圍圇圖圓聖場阪壞塊堅壇壢壩塢墳墜壟壠墾堊墊埡塏堖塒塤堝塹墮牆壯聲殼壺壼處備復夠頭誇夾奪奩奐奮獎奧妝婦媽嫵嫗媯姍奼婁婭嬈嬌孌娛媧嫻嫿嬰嬋嬸媼嬡嬪嬙嬤孫孿寧寶寵審憲宮寬賓寢尋導壽將爾塵嘗堯尷屍層屭屜屆屬屢屨嶼歲豈嶇崗峴嶴嵐島嶺崬巋嶧峽嶢嶠崢巒嶗崍嶮嶄嶸嶔嶁巔鞏巰幣帥師幃帳簾幟帶幀幫幬幘幗冪並么廣莊慶廬廡庫廟龐廢廩異棄張彌弳彎彈強歸當錄彞彥徹徑徠憶懺憂愾懷態慫憮悵愴憐總懟懌戀恆懇惡慟懨愷惻惱惲悅愨懸慳憫驚懼慘懲憊愜慚憚慣慍憤憒願懾懣懶懍戇戔戲戧戰戩戶撲執擴捫掃揚擾撫拋摶摳掄搶護報擔擬攏揀擁攔擰撥擇掛摯攣掗撾撻挾撓擋撟掙擠揮撏損撿換搗據擄摑擲撣摻摜攬撳攙擱摟攪攜攝攄擺搖擯攤攖撐攆擷擼攛擻攢敵斂數齋斕鬥斬斷無舊曠暘曇晝曨顯晉曬曉曄暈暉暫曖術機殺雜權桿條楊榪傑極構樅樞棗櫪梘棖槍楓梟櫃檸檉梔棧櫛櫳棟櫨櫟欄樹棲欒椏橈楨檔榿橋樺檜樁夢檮棶檢梲欞槨櫝槧欏橢樓欖櫬櫚櫸檟檻檳櫧橫檣櫻櫫櫥櫓櫞檁歡歟歐殲歿殤殘殞殮殫殯毆毀轂畢斃氈毿氌氣氫氬氳匯漢汙湯洶溝沒灃漚瀝淪滄溈滬濘註淚澩瀧瀘濼瀉潑澤涇潔灑窪浹淺漿澆湞濁測澮濟瀏渾滸濃潯濤澇淶漣潿渦溳渙滌潤澗漲澀澱淵淥漬漸澠漁瀋滲溫遊灣濕潰濺漵潷滾滯灩灄滿瀅濾濫灤濱灘灕瀠瀟瀲濰瀾瀨瀕灝滅燈靈災燦煬爐燉煒熗點煉熾爍爛烴燭煙煩燒燁燴燙燼熱煥燜燾熅爺牘氂牽犧犢狀獷獁猶狽麅獮獰獨狹獅獪猙獄猻獫獵獼玀豬貓獻獺璣瑪瑋環瑲璽琺瓏璫琿璉瑣瓊瑤璦瓔瓚甕甌電畫暢疇癤療瘧癘瘍癧瘡瘋皰痾癰痙癢瘂癆瘓癇癉瘞瘺癟癱癮癭癩癬癲皚皺皸盞鹽監蓋盜盤瞘眥矓著睜睞瞼瞞矚矯磯礬礦碭碼磚硨硯碸礪礱礫礎硜碩硤磽磑確礙磣鹼禮禡禕禰禎禱禍稟祿禪離禿稈種積稱穢稅穭穌穩穡窮竊竅窵竄窩窺竇窶豎競篤筍筧箋籠籩築篳篩簹箏籌簽簡籙簀篋籜籮簞簫簣簍籃籬籪籟糴類秈糶糲粵糞糧糝餱緊縶糹糾紆紅紂纖紇約級紈纊紀紉緯紜純紕紗綱納縱綸紛紙紋紡紵紖紐紓線紺紲紱練組紳細織終縐絆紼絀紹繹綁絨結絝繞絰絎繪給絢絳絡絕絞統綆綃絹繡綌綏絛繼綈績緒綾續綺緋綽緔緄繩維綿綬繃綢綯綹綣綜綻綰綠綴緇緙緗緘緬纜緹緲緝縕繢緦綞緞緶線緱縋緩締縷編緡緣縉縛縟縝縫縗縞纏縭縊縑繽縹縵縲纓縮繆繅纈繚繕繒韁繾繰繯繳纘罌網羅罰罷羆羈羥翹耮耬聳恥聶聾職聹聯聵聰肅腸膚骯餚腎腫脹脅膽勝朧腖臚脛脈膾髒臍腦膿臠腳脫腡臉臘醃齶膩靦膃騰臏臢輿捨艤艦艙艫艱豔藝節羋薌蕪蘆蓯蒼苧蘇蘋範莖蘢蔦塋煢繭荊薦薘莢蕘蓽萴蕎薈薺蕩榮葷滎犖熒蕁藎蓀蔭蕒葒葤藥蒞萊蓮蒔萵薟獲蕕瑩鶯蘿螢營縈蕭薩蔥蕆蕢蔣蔞藍薊蘺蕷鎣驀虆薔蘞藺藹蘄蘊藪蘚櫱虜慮虛蟲虯蝨雖蝦蠆蝕蟻螞蠁蠶蜆蠱蠣蟶蠻蟄蛺蟯螄蠐蛻蝸蠟蠅蟈蟬螻蠑螿蟎蠨釁銜補襯袞襖裊褘襪襏裝襠褌褳襝褲襇褸襤觀覎規覓視覘覽覬覡覿覥覦覯覲覷觴觶譽謄訁計訂訃譏訐訌討訕訖訓訊訒諱謳詎訝訥許訛訩訟諷設訪訣詁訶詛詗詐診詆謅詘詔詒誆誄詿詩詰詼誠誅詵誕詬詮詭詣諍詫諢詡誡誣誚誥誘誨誑誦誒諸諏諾諑誹諉諛諗調諂諒諄誶誼謀諶諜謊諫諧謔謁諤諭諼讒諮諳諺諦謎諞諝謨讜謖謗謚謙謐謹謾謫譾謬譚譖譙讕譜譎讞譴譫讖貝貞負貟貢財責賢敗賬貨質販貪貧貶購貯貫貳賤賁貰貼貴貺貸貿費賀貽賊贄賈賄貲賃賂贓資賅贐賕賑賚賒賦賭齎贖賞賜贔賙賡賠賧賴賵贅賻賺賽賾贗贊贇贈贍贏贛赬趙趕趨趲躉躍蹌蹠躒踐蹺蹕躚躋踴躊蹤躓躑躡蹣躕躥躪軀車軋軌軒軑軔轉軛輪軟轟軲軻轤軸軹軼軤軫轢軺輕軾載輊轎輇輅較輒輔輛輦輩輝輥輞輬輟輜輳輻輯轀輸轡轅轄輾轆轍轔辭辯辮邊遼達遷邁運進遠違連遲邇逕跡適選遜遞邐邏遺遙鄧鄺鄔郵鄒鄴鄰郟鄶鄭鄆酈鄖鄲酇醱醬釅釃釀釋裡鑒鑾鏨釒釓釔針釘釗釙釕釷釺釧釤釩釣鍆釹鍚釵鈃鈣鈈鈦鉅鈍鈔鐘鈉鋇鋼鈑鈐鑰欽鈞鎢鉤鈧鈁鈥鈄鈕鈀鈺錢鉦鉗鈷缽鈳鉕鈽鈸鉞鑽鉬鉭鉀鈿鈾鐵鉑鈴鑠鉛鉚鉋鈰鉉鉈鉍鈮鈹鐸鉶銬銠鉺鋩錏銪鋮鋏鋣鐃銍鐺銅鋁銱銦鎧鍘銖銑鋌銩銛鏵銓鎩鉿銚鉻銘錚銫鉸銥鏟銃鐋銨銀銣鑄鐒鋪鋙錸鋱鏈鏗銷鎖鋰鋥鋤鍋鋯鋨鏽銼鋝鋒鋅鋶鐦鐧銳銻鋃鋟鋦錒錆鍺錯錨錛鍀錁錕錫錮鑼錘錐錦鑕鍁錈鍃錇錟錠鍵鋸錳錙鍥鍈鍇鏘鍶鍔鍤鍬鍾鍛鎪鍠鍰鎄鍍鎂鏤鎡鐨鎇鏌鎮鎛鎘鑷钂鐫鎳鎿鎦鎬鎊鎰鎵鑌鏢鏜鏝鏍鏰鏞鏡鏑鏃鏇鏐鐔钁鐐鏷鑥鐓鑭鐠鑹鏹鐙鑊鐳鐶鐲鐮鐿鑔鑣鑞鑱鑲長閂閃閆閈閉闖閏闈閑閎閔閌悶閘鬧閨聞闥閩閭闓閥閣閡閫鬮閱閬闍閾閹閶鬩閿閽閻閼闡闌闃闠闊闋闔闐闒闕闞闤隊陽陰陣階際陸隴陳陘陝隉隕險隨隱隸雋難雛讎靂霧霽黴靄靚靜麵靨韃鞽韉韋韌韍韓韙韞韜韻頁頂頃頇項順須頊頑顧頓頎頒頌頏預顱領頗頸頡頰頲頜潁熲頦頤頻頮頹頷頴穎顆題顒顎顓顏額顳顢顛顙顥顫顬顰顴風颺颭颮颯颶颸颼颻飀飄飆飈飛饗饜飠飣飢飥餳飩餼飪飫飭飯飲餞飾飽飼飿飴餌饒餉餄餎餃餏餅餑餖餓餘餒餕餜餛餡館餷饋餶餿饞饁饃餺餾饈饉饅饊饌饢馬馭馱馴馳驅馹駁驢駔駛駟駙駒騶駐駝駑駕驛駘驍罵駰驕驊駱駭駢驫驪騁驗騂駸駿騏騎騍騅騌驌驂騙騭騤騷騖驁騮騫騸驃騾驄驏驟驥驦驤髏髖髕鬢魘魎魚魛魢魷魨魯魴魺鮁鮃鯰鱸鮋鮓鮒鮊鮑鱟鮍鮐鮭鮚鮳鮪鮞鮦鯽鮜鱠鱭鮫鮮鮺鯗鱘鯁鱺鰱鰹鯉鰣鰷鯀鯊鯇鮶鯽鯒鯖鯪鯕鯫鯡鯤鯧鯝鯢鯰鯛鯨鰺蝨鯔鱝鰈鰏鱨鯷鰮鰃鰓鱷鰍鰒鰉鰁鱂鯿鰠鰲鰭鰨鰥鰩鰟鰜鰳鰾鱈鱉鰻鰵鱅䲁鰼鱖鱔鱗鱒鱯鱤鱧鳥鳩雞鳶鳴鳲鷗鴉鶬鴇鴆鴣鶇鸕鴨鴞鴦鴒鴟鴝鴛鷽鴕鷥鷙鴯鴰鵂鴴鵃鴿鸞鴻鵐鵓鸝鵑鵠鵝鵒鷳鵜鵡鵲鶓鵪鵾鵯鵬鵮鶉鶊鷫鶘鶡鶚鶻鶖鶿鶥鶩鷊鷂鶲鶹鶺鷁鶼鶴鷖鸚鷓鷚鷯鷦鷲鷸鷺䴉鸇鷹鸌鸏鸛鸘鹺麥麩黃黌黶黷黲黽黿鼂鼉鼴齊齏齒齔齕齗齟齡齙齠齜齦齬齪齲齷龍龔龕龜';
const _s2t={},_t2s={};
for(let i=0;i<_ST_S.length;i++){_s2t[_ST_S[i]]=_ST_T[i];if(!(_ST_T[i] in _t2s))_t2s[_ST_T[i]]=_ST_S[i];}
function toSimp(s){let o='';for(const c of String(s||''))o+=(_t2s[c]||c);return o}
async function search(q,opts){
  opts=opts||{};
  const targetYear=opts.year?String(opts.year):'';   // 从联想点击带入的年份；用于过滤掉明确属于其它年份的结果
  const aggMode=aggregate;   // 记录本次搜索是否聚合：只有聚合搜索结果卡片左下角才显示站源角标
  addSearchKwHistory(q);
  _catActive=false;
  const gen=++_searchGen;   // 本次搜索的代际号；之后任何「离开搜索页」的操作都会让它失效
  _reqGen++;                // 同上：旧分类/旧源的请求链回来后不再改写状态栏
  // 进入搜索前，若当前在分类浏览态，快照分类内容/滚动位置，供返回时秒级还原
  if(content.dataset.mode==='category'&&last.length){
    _catSnapshot={site:activeSite,cat:activeCat,list:last.slice(),page,scrollY:getMainScrollY(),statusText:status.textContent};
  }
  _enterSearchHistory();
  if(navrowEl) navrowEl.classList.add('blurred');
  if(searchOverlayEl) searchOverlayEl.classList.add('show');
  if(appEl) appEl.classList.add('searching');
  await new Promise(r=>setTimeout(r,0));
  try{renderSkeleton(12)}catch(eSk){content.innerHTML='<div class="empty">聚合搜索中…</div>';}
  const map=new Map();
  let arr=[],done=0,shown=false,flushTimer=null;
  function mergeOne(list){
    // 若用户从联想点了带年份的条目（targetYear），过滤掉「明确标了其它年份」的结果；
    // 没标年份的一律保留，避免把该年份但站点没标年份的资源误杀。
    if(targetYear){
      list=list.filter(x=>{const yr=extractYear(x);return !yr||yr===targetYear});
    }
    if(aggregate){
      // 不同站各自成卡；同站 + 同片名(忽略版本后缀) + 同年份 才合并成一张卡，
      // 同站同片的多个版本收进同一张卡的 sources，点开后在详情页按网盘线路分开列。
      // 年份不同（如《迷墙》1982 与 2026）分成两张。
      list.forEach(x=>{
        let yr=extractYear(x);
        let k=x.siteId+'|'+normName(toSimp(x.title))+'|'+yr;
        if(!map.has(k))map.set(k,Object.assign({},x,{sources:[x]}));else map.get(k).sources.push(x)
      });
    }else{
      list.forEach(x=>{let k=x.href||normName(toSimp(x.title));if(!map.has(k))map.set(k,x)});
    }
  }
  function reveal(){
    if(shown)return;shown=true;
    _clearSearchUI();
    const hb=document.getElementById('searchHistory');
    if(hb) hb.classList.remove('show');
    kw.blur();
  }
  function flush(total,extra){
    if(gen!==_searchGen)return;   // 已经离开搜索页（点返回/切分类等），旧搜索结果作废，不再刷新当前页面
    arr=[...map.values()];
    // 首批完整渲染（含入场）；后续只追加新卡，避免整屏重绘导致闪烁
    if(!shown) renderGrid(arr,false,aggMode);
    else updateSearchGrid(arr,aggMode);
    reveal();
    let st = done<total
      ? `搜索：${q} · ${arr.length} 条 · 加载中 ${done}/${total}…`
      : `搜索：${q} · ${arr.length} 条`;
    if(extra)st+=extra;
    status.textContent = st;
  }
  // 聚合模式下站源很多，不再一次性把全部请求炸出去（互相抢占原生桥接/带宽，
  // 慢站容易超时失败而被静默吞掉），改用并发池限流，失败的任务记下来，
  // 第一轮跑完后用更长超时单独重试一次。
  // 注意：每个站源只生成一个任务（不再叠加简繁变体），避免同一站源被并发重复打多次而触发限流。
  // 聚合：跳过监控离线站；有域名缓存的健康站优先，更快出首批结果
  const jobs = aggregate
    ? SITES.filter(s=>!s.hidden&&!s._monitorOffline).sort((a,b)=>(DOMAIN_CACHE[a.id]?0:1)-(DOMAIN_CACHE[b.id]?0:1)).map(s=>({site:s,q}))
    : [{site:site(),q}];
  const total=jobs.length;
  const AGG_CONCURRENCY=6;
  const siteCounts={};   // 诊断：记录每个站各自搜到几条（'✕'=请求失败/超时）
  async function runJob(job,timeoutSec,failBucket){
    try{
      const _list=await searchSite(job.site,job.q,timeoutSec);
      siteCounts[job.site.id]=_list.length;   // 成功：记录条数（0 表示请求通了但没结果）
      mergeOne(_list);
    }catch(e){
      // 记录失败的具体原因，便于区分「被拦截(CF盾)/超时/连不上/地址错」
      const msg=String((e&&e.message)||'');
      let tag='✕';
      if(/拦截|just a moment|cf-browser|access denied|无响应|为空/i.test(msg))tag='✕盾';
      else if(/abort|timeout|超时/i.test(msg))tag='✕超时';
      else if(/HTTP\s*4|HTTP\s*5|not found|404|403|503/i.test(msg))tag='✕'+(msg.match(/\d{3}/)||['错'])[0];
      else if(/failed|network|fetch|connect|无法|失败/i.test(msg))tag='✕断';
      siteCounts[job.site.id]=tag;
      failBucket.push(job);
    }finally{
      done++;
      if(done===total){flush(total);return}      // 最后一个站源：无论有没有结果都要收尾
      if(map.size===0)return;                     // 还没有任何结果，继续等，避免提前显示「暂无内容」
      if(!shown){flush(total)}                     // 第一批有效结果，立刻展示
      else if(!flushTimer)flushTimer=setTimeout(()=>{flushTimer=null;flush(total)},700);
    }
  }
  async function runPool(list,timeoutSec,failBucket,conc){
    let i=0;
    async function worker(){while(i<list.length){await runJob(list[i++],timeoutSec,failBucket)}}
    await Promise.all(Array.from({length:Math.min(conc||AGG_CONCURRENCY,list.length)||1},worker));
  }
  let failed=[];
  // 首轮 14s：健康站很快返回；死站不再空等 20s+
  await runPool(jobs,14,failed);
  if(flushTimer){clearTimeout(flushTimer);flushTimer=null}
  if(gen!==_searchGen)return;   // 搜索期间已经离开了搜索页：到这里直接收手，不再动 DOM、不再关加载动画
  if(failed.length){
    // 第二次机会：优先重试「有缓存域名」的站（更可能是偶发超时），减少对死站的长时间重试
    const retryJobs=failed.filter(j=>!!DOMAIN_CACHE[j.site.id] || (j.site.domains||[]).length<=2);
    failed=[];
    if(retryJobs.length){
      done=total-retryJobs.length;
      await runPool(retryJobs,18,failed,3);
      if(flushTimer){clearTimeout(flushTimer);flushTimer=null}
      if(gen!==_searchGen)return;
    }
  }
  const failedNames=[...new Set(failed.map(j=>j.site.name))];
  flush(total, failedNames.length?` · ${failedNames.join('、')}超时未返回`:'');
  reveal();   // 兜底：万一全程零结果也要把加载动画关掉
  content.classList.remove('searching');
  // 后台逐张验证：抓详情判断有没有网盘，把确认没网盘的空卡淡出隐藏（聚合模式才做）。
  if(aggregate && gen===_searchGen && arr.length) verifyAndHideEmpty(arr.slice(), gen);
}
function panType(u){
  u=String(u||'').toLowerCase();
  if(u==='baidu'||u.includes('pan.baidu')||u.includes('百度'))return'百度';
  if(u==='quark'||u.includes('quark')||u.includes('夸克'))return'夸克';
  if(u==='ali'||u==='aliyun'||u==='alipan'||u.includes('aliyun')||u.includes('alipan')||u.includes('阿里'))return'阿里';
  if(u==='xunlei'||u.includes('xunlei')||u.includes('迅雷'))return'迅雷';
  if(u==='115'||u.includes('115.com')||u.includes('115cdn'))return'115';
  // 123网盘官方域名较多且常变化（123684/123865/123912/123pan等），
  // 用域名模式匹配而非裸数字"123"，避免站源自家域名/广告链接被误判
  if(u==='123'||/123(?:\d{2,4})?\.(?:com|cn|net)|123pan\.(?:com|cn)/.test(u))return'123';
  if(u==='tianyi'||u.includes('cloud.189')||u.includes('天翼'))return'天翼';
  if(u==='mobile'||u.includes('caiyun')||u.includes('139')||u.includes('移动'))return'移动';
  if(u==='uc'||u.includes('drive.uc.cn')||u.includes('uc123')||/(?:^|[.\/])uc\.cn/.test(u))return'UC';
  if(u==='magnet'||u.includes('magnet')||u.includes('磁力'))return'磁力';
  if(u==='pikpak'||u.includes('pikpak'))return'PikPak';
  return'网盘'
}
// ========== TMDB 海报获取 ==========
const TMDB_KEY='d7040155454e7fdf547c4d889ebbcca7';
// 用 api.tmdb.org（非官方 api.themoviedb.org，后者在国内被 DNS 污染，需代理才通）
// 大部分地区可直连，无需代理；image.tmdb.org 一般可直接访问
const TMDB_API='https://api.tmdb.org/3';
// ===== Nostr（TMDB 聚合源）=====
// 为什么单独做这个源：2026-10 实测，所有公共 CORS 代理都已失效
// （allorigines.win 522、corsproxy.io 401 要 key、corsproxy.org 域名被卖、cors.eu.org 429），
// 纯浏览器打开时其余站源全部卡在「加载中」。TMDB API 自带 CORS 头，
// 因此把它做成一个不依赖代理、浏览器/App 都能直接显示的聚合源。
const NOSTR_TMDB_BASE=TMDB_API;
const NOSTR_TMDB_KEY=TMDB_KEY;
const NOSTR_IMG='https://image.tmdb.org/t/p/w342';
const NOSTR_CATS={
  all:{sources:[{path:'trending/all/day',params:{},mediaType:'all'},{path:'discover/movie',params:{sort_by:'popularity.desc'},mediaType:'movie'},{path:'discover/tv',params:{sort_by:'popularity.desc'},mediaType:'tv'}]},
  'movie':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc'},mediaType:'movie'}]},
  'tv':{sources:[{path:'discover/tv',params:{sort_by:'first_air_date.desc'},mediaType:'tv'},{path:'tv/on_the_air',params:{},mediaType:'tv'}]},
  'variety':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_genres:'10767'},mediaType:'tv'}]},
  'short':{sources:[{path:'discover/tv',params:{sort_by:'first_air_date.desc',with_type:'2'},mediaType:'tv'}]},
  // ===== 二级分类（catGroups 子项，id 前缀区分一级类型）=====
  'movie:all':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc'},mediaType:'movie'}]},
  'movie:hot':{sources:[{path:'trending/movie/week',params:{},mediaType:'movie'}]},
  'movie:new':{sources:[{path:'discover/movie',params:{sort_by:'primary_release_date.desc'},mediaType:'movie'}]},
  'movie:top':{sources:[{path:'discover/movie',params:{sort_by:'vote_average.desc',vote_count_gte:200},mediaType:'movie'}]},
  'movie:cn':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_original_language:'zh'},mediaType:'movie'}]},
  'movie:us':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_original_language:'en'},mediaType:'movie'}]},
  'movie:jpkr':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_original_language:'ja|ko'},mediaType:'movie'}]},
  'movie:comedy':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_genres:'35'},mediaType:'movie'}]},
  'movie:action':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_genres:'28'},mediaType:'movie'}]},
  'movie:scifi':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_genres:'878'},mediaType:'movie'}]},
  'movie:love':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_genres:'10749'},mediaType:'movie'}]},
  'movie:anim':{sources:[{path:'discover/movie',params:{sort_by:'popularity.desc',with_genres:'16'},mediaType:'movie'}]},
  'tv:hot':{sources:[{path:'trending/tv/week',params:{},mediaType:'tv'}]},
  'tv:new':{sources:[{path:'discover/tv',params:{sort_by:'first_air_date.desc'},mediaType:'tv'},{path:'tv/on_the_air',params:{},mediaType:'tv'}]},
  'tv:all':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc'},mediaType:'tv'}]},
  'tv:top':{sources:[{path:'discover/tv',params:{sort_by:'vote_average.desc',vote_count_gte:100},mediaType:'tv'}]},
  'tv:cn':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_original_language:'zh'},mediaType:'tv'}]},
  'tv:us':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_original_language:'en'},mediaType:'tv'}]},
  'tv:jpkr':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_original_language:'ja|ko'},mediaType:'tv'}]},
  'tv:anim':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_genres:'16'},mediaType:'tv'}]},
  'variety:hot':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_genres:'10767'},mediaType:'tv'}]},
  'variety:new':{sources:[{path:'discover/tv',params:{sort_by:'first_air_date.desc',with_genres:'10767'},mediaType:'tv'}]},
  'variety:cn':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_genres:'10767',with_original_language:'zh'},mediaType:'tv'}]},
  'variety:global':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_genres:'10767',with_original_language:'en|ko|ja'},mediaType:'tv'}]},
  'short:hot':{sources:[{path:'discover/tv',params:{sort_by:'popularity.desc',with_type:'2'},mediaType:'tv'}]},
  'short:new':{sources:[{path:'discover/tv',params:{sort_by:'first_air_date.desc',with_type:'2'},mediaType:'tv'}]}
};
async function nostrRequest(path,params,page){
  const u=new URL(NOSTR_TMDB_BASE+'/'+path);
  u.searchParams.set('api_key',NOSTR_TMDB_KEY);u.searchParams.set('language','zh-CN');u.searchParams.set('include_adult','false');
  Object.entries(params||{}).forEach(([k,v])=>{u.searchParams.set(k.replace(/_lte$/,'.lte').replace(/_gte$/,'.gte'),v)});
  if(page)u.searchParams.set('page',String(page));
  const ctl=typeof AbortController!=='undefined'?new AbortController():null;const timer=ctl?setTimeout(()=>ctl.abort(),16000):null;
  try{const r=await fetch(u.toString(),{signal:ctl?ctl.signal:undefined,headers:{'Accept':'application/json'}});if(!r.ok)throw new Error('TMDB请求失败：HTTP '+r.status);return await r.json()}finally{if(timer)clearTimeout(timer)}
}
function nostrNormalizeItem(it,cat,index,forcedType){
  const type=it.media_type||(forcedType&&forcedType!=='all'?forcedType:null)||(it.title||it.original_title?'movie':'tv');
  const title=it.title||it.name||it.original_title||it.original_name||'未命名';
  const date=it.release_date||it.first_air_date||'';
  const pic=it.poster_path?(NOSTR_IMG+it.poster_path):'';
  const id=String(it.id||'');
  return {title,href:'nostr://'+type+'/'+id,pic,remark:date.slice(0,4),year:date.slice(0,4),siteId:'nostr',siteName:'Nostr',quality:'',
    _nostr:{id,type,overview:it.overview||'',backdrop:it.backdrop_path?'https://image.tmdb.org/t/p/original'+it.backdrop_path:'',rating:it.vote_average||0,date,cat},_nostrIndex:index};
}
async function nostrFetchList(cat,pg,keyword){
  if(cat==='history')return historyList.slice().map(x=>Object.assign({},x,{siteName:x.siteName||'Nostr'}));
  if(cat==='fav')return favList.slice().map(x=>Object.assign({},x,{siteName:x.siteName||'Nostr'}));
  let groups=[];
  if(keyword){
    const body=await nostrRequest('search/multi',{query:keyword,include_adult:'false'},pg||1);
    groups=[{items:body.results||[],mediaType:'all'}];
  }else{
    const list=NOSTR_CATS[cat]||NOSTR_CATS.all;
    const srcs=list.sources||[];
    groups=await Promise.all(srcs.map(src=>nostrRequest(src.path,src.params,pg||1)
      .then(body=>({items:body.results||[],mediaType:src.mediaType||list.mediaType||'all'}))
      .catch(()=>({items:[],mediaType:src.mediaType||list.mediaType||'all'}))));
  }
  // 多来源交叉混排 + 按 TMDB ID 去重
  const iterators=groups.map(g=>({items:g.items||[],i:0,mediaType:g.mediaType}));
  const merged=[];let any=true;
  while(any){any=false;for(const g of iterators){if(g.i<g.items.length){const it=g.items[g.i++];any=true;if(!it||!it.poster_path||it.media_type==='person')continue;const normalized=nostrNormalizeItem(it,cat,merged.length,g.mediaType);const conf=NOSTR_CATS[cat];if(conf&&conf.excludeOriginalLanguage&&conf.excludeOriginalLanguage.includes(it.original_language||''))continue;merged.push(normalized);}}}
  const seen=new Set();return merged.filter(x=>{const k=x.href;if(seen.has(k))return false;seen.add(k);return true});
}
const TMDB_IMG_LIST='https://image.tmdb.org/t/p/w342';      // 首页卡片网格：小图，省流量
const TMDB_IMG_FULL='https://image.tmdb.org/t/p/original';  // 详情页大图：最高原始画质
const TMDB_IMG_LOGO='https://image.tmdb.org/t/p/w500';  // 片名 logo：透明 PNG，w500 清晰且省流量
// TMDB 官方徽标（从 themoviedb.org 官方品牌资产拉取的内联 SVG，自带品牌渐变 #90cea1→#3cbec9→#00b3e5）。
// 内联而非 <img> 指向 www.themoviedb.org：该域名在国内常被 DNS 污染，外链 logo 加载不出；内联保证离线/直连均可见。
const TMDB_BADGE_SVG='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 190.24 81.52" role="img" aria-label="The Movie Database (TMDB)"><defs><linearGradient id="tmdbLogoGrad" y1="40.76" x2="190.24" y2="40.76" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#90cea1"/><stop offset="0.56" stop-color="#3cbec9"/><stop offset="1" stop-color="#00b3e5"/></linearGradient></defs><path fill="url(#tmdbLogoGrad)" d="M105.67,36.06h66.9A17.67,17.67,0,0,0,190.24,18.4h0A17.67,17.67,0,0,0,172.57.73h-66.9A17.67,17.67,0,0,0,88,18.4h0A17.67,17.67,0,0,0,105.67,36.06Zm-88,45h76.9A17.67,17.67,0,0,0,112.24,63.4h0A17.67,17.67,0,0,0,94.57,45.73H17.67A17.67,17.67,0,0,0,0,63.4H0A17.67,17.67,0,0,0,17.67,81.06ZM10.41,35.42h7.8V6.92h10.1V0H.31v6.9h10.1Zm28.1,0h7.8V8.25h.1l9,27.15h6l9.3-27.15h.1V35.4h7.8V0H66.76l-8.2,23.1h-.1L50.31,0H38.51ZM152.43,55.67a15.07,15.07,0,0,0-4.52-5.52,18.57,18.57,0,0,0-6.68-3.08,33.54,33.54,0,0,0-8.07-1h-11.7v35.4h12.75a24.58,24.58,0,0,0,7.55-1.15A19.34,19.34,0,0,0,148.11,77a16.27,16.27,0,0,0,4.37-5.5,16.91,16.91,0,0,0,1.63-7.58A18.5,18.5,0,0,0,152.43,55.67ZM145,68.6A8.8,8.8,0,0,1,142.36,72a10.7,10.7,0,0,1-4,1.82,21.57,21.57,0,0,1-5,.55h-4.05v-21h4.6a17,17,0,0,1,4.67.63,11.66,11.66,0,0,1,3.88,1.87A9.14,9.14,0,0,1,145,59a9.87,9.87,0,0,1,1,4.52A11.89,11.89,0,0,1,145,68.6Zm44.63-.13a8,8,0,0,0-1.58-2.62A8.38,8.38,0,0,0,185.63,64a10.31,10.31,0,0,0-3.17-1v-.1a9.22,9.22,0,0,0,4.42-2.82,7.43,7.43,0,0,0,1.68-5,8.42,8.42,0,0,0-1.15-4.65,8.09,8.09,0,0,0-3-2.72,12.56,12.56,0,0,0-4.18-1.3,32.84,32.84,0,0,0-4.62-.33h-13.2v35.4h14.5a22.41,22.41,0,0,0,4.72-.5,13.53,13.53,0,0,0,4.28-1.65,9.42,9.42,0,0,0,3.1-3,8.52,8.52,0,0,0,1.2-4.68A9.39,9.39,0,0,0,189.66,68.47ZM170.21,52.72h5.3a10,10,0,0,1,1.85.18,6.18,6.18,0,0,1,1.7.57,3.39,3.39,0,0,1,1.22,1.13,3.22,3.22,0,0,1,.48,1.82,3.63,3.63,0,0,1-.43,1.8,3.4,3.4,0,0,1-1.12,1.2,4.92,4.92,0,0,1-1.58.65,7.51,7.51,0,0,1-1.77.2h-5.65Zm11.72,20a3.9,3.9,0,0,1-1.22,1.3,4.64,4.64,0,0,1-1.68.7,8.18,8.18,0,0,1-1.82.2h-7v-8h5.9a15.35,15.35,0,0,1,2,.15,8.47,8.47,0,0,1,2.05.55,4,4,0,0,1,1.57,1.18,3.11,3.11,0,0,1,.63,2A3.71,3.71,0,0,1,181.93,72.72Z"/></svg>';
function tmdbCnNum(s){
  s=String(s||'').trim();
  if(/^\d+$/.test(s)) return parseInt(s,10)||0;
  const map={零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
  if(s in map) return map[s];
  if(s==='十') return 10;
  if(/^十[一二三四五六七八九]$/.test(s)) return 10+(map[s[1]]||0);
  if(/^[一二三四五六七八九]十$/.test(s)) return (map[s[0]]||0)*10;
  if(/^[一二三四五六七八九]十[一二三四五六七八九]$/.test(s)) return (map[s[0]]||0)*10+(map[s[2]]||0);
  return 0;
}
/* 季/部/续作编号：用于同系列不同季换海报、区分「加勒比海盗5」这类续作 */
function extractSeasonInfo(title){
  const raw=String(title||'');
  let season=0, part=0, sequel=0;
  let explicitSeason=false;
  // 仅「第N季 / Season N / S0N」视为剧集季；片名末尾数字默认当电影续作（玩具总动员5、速度与激情7）
  let m=raw.match(/第\s*([一二三四五六七八九十百零〇两\d]{1,4})\s*季/);
  if(m){ season=tmdbCnNum(m[1]); explicitSeason=true; }
  m=raw.match(/第\s*([一二三四五六七八九十百零〇两\d]{1,4})\s*部/);
  if(m){ part=tmdbCnNum(m[1]); if(part>=1) sequel=part; }
  m=raw.match(/Season\s*(\d{1,2})/i);
  if(m){ season=parseInt(m[1],10)||season; explicitSeason=true; }
  m=raw.match(/(?:^|[^A-Za-z0-9])S(\d{1,2})(?:[^A-Za-z0-9]|$)/i);
  if(m && !season){ season=parseInt(m[1],10)||0; if(season) explicitSeason=true; }
  if(!season){
    m=raw.match(/季\s*([0-9]{1,2})(?!\d)/);
    if(m){ const n=parseInt(m[1],10); if(n>=1&&n<=40){ season=n; explicitSeason=true; } }
  }
  // 片名末尾数字：默认 sequel（电影续作），绝不当 season，否则「玩具总动员5」会被去数字后全匹配成同一部
  if(!sequel && !explicitSeason){
    m=raw.match(/([\u4e00-\u9fffA-Za-z])\s*([1-9]|1[0-9]|20)(?=\s*$|[\s|\/／]|[（(\[【]|第)/);
    if(m){
      const n=parseInt(m[2],10);
      if(n>=1 && n<=20) sequel=n;
    }
  }
  if(!sequel && !explicitSeason){
    m=raw.match(/([\u4e00-\u9fff]{2,})\s*([1-9]|1[0-9]|2[0-9]|30)\s*[:：]/);
    if(m){
      const n=parseInt(m[2],10);
      if(n>=1 && n<=30) sequel=n;
    }
  }
  if(!sequel && !explicitSeason){
    m=raw.match(/([\u4e00-\u9fff]{2,})([2-9]|1[0-9]|2[0-9]|30)(?=\s*$|\s*[:：]|[（(\[【])/);
    if(m){
      const n=parseInt(m[2],10);
      if(n>=2 && n<=30) sequel=n;
    }
  }
  // 中文数字续作：「玩具总动员五」
  if(!sequel && !explicitSeason){
    m=raw.match(/([\u4e00-\u9fff]{2,})([二三四五六七八九十])(?=\s*$|\s*[:：]|[（(\[【])/);
    if(m){
      const n=tmdbCnNum(m[2]);
      if(n>=2 && n<=30) sequel=n;
    }
  }
  return {season:season||0, part:part||0, sequel:sequel||0};
}
function tmdbCleanTitle(t){
  let s=clean(t||'');
  // 先剥语言/配音版本后缀（「xxx国语版」「xxx粤语」），否则 TMDB 搜不到
  s=s.replace(/(?:国粤|中英)?(?:双语)?(?:国语|粤语|英语|日语|韩语|法语|德语|俄语|西语|泰语|印地语)?(?:中字|无字)?(?:版|配音|配)?\s*$/i,'');
  s=s.replace(/(?:国语版|粤语版|国粤版|台配版|国配|粤配|国粤双语|国粤|国语|粤语|中英双语|中英|双语|中字|英语版|日语版|韩语版)/ig,'');
  s=s.replace(/(?:更新至|更新|更至)?第?\s*[0-9一二三四五六七八九十百零〇两]+\s*[集话回期]/g,'');
  s=s.replace(/(?:全\s*)?[0-9一二三四五六七八九十百]+\s*集(?:全|完)?/g,'');
  s=s.replace(/(?:完结|已完结|连载中|更新中|全集|完结版)/ig,'');
  s=s.replace(/[（(【\[]\s*((?:19|20)\d{2})\s*[）)】\]]/g,' ');
  s=s.replace(/[（(【\[][^）)】\]]*(?:真彩|臻彩|臻彩视界|臻选|原盘|蓝光|超清|高清|4K|UHD|HDR|REMUX|WEB|杜比|国语|粤语|中字|双语)[^）)】\]]*[）)】\]]/ig,' ');
  s=s.replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g,'');
  s=s.replace(/[\[\]【】()（）]/g,'');
  s=s.replace(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/g,function(m,y){ return m.replace(y,''); });
  s=s.replace(/(19|20)\d{2}/g,'');
  // 站源标题里常塞「百度云网盘夸克下载.阿里云盘.中字」这类长尾，TMDB 带这些词搜不到
  s=stripPanNoise(s);
  s=s.replace(/臻彩视界|臻彩|真彩|臻选|杜比视界|杜比全景声|杜比|蓝光原盘|蓝光|原盘|高码率?|超清|高清|未删减版|加长版|完整版|导演剪辑版|4K|UHD|HDR10?\+?|HDR|REMUX|Blu-?Ray|WEB-?DL/ig,'');
  s=s.replace(/第[一二三四五六七八九十百零〇两\d]+[季部]/ig,'');
  s=s.replace(/Season\s*\d+/ig,'');
  s=s.replace(/(?:^|[^A-Za-z0-9])S\d{1,2}(?=[^A-Za-z0-9]|$)/ig,' ');
  // 残留的「版」尾巴（如 国语被删后留下的「版」）
  s=s.replace(/(?:普通话|粤语|国语)?版\s*$/,'');
  // 论坛/站源标题常见「片名 (2013)丨纪录片丨英国电影丨豆瓣8.3分」：只留「丨」前面的正片名
  if(/[丨｜]/.test(s)){
    const seg=s.split(/[丨｜]/).map(x=>x.trim()).filter(Boolean);
    if(seg.length&&seg[0].length>=2) s=seg[0];
  }
  s=s.replace(/[，,、|｜/／]\s*/g,' ');
  s=s.replace(/\s{2,}/g,' ');
  s=s.replace(/[\s·\-—_、。.]+$/,'');
  s=s.replace(/[:：]\s*$/,'');
  return s.trim();
}
/* 从条目提取年份：优先备注/独立 year 字段，再扫标题里的 19xx/20xx（支持粘连 xxx2026） */
function extractYearStrict(x){
  if(!x)return '';
  if(x.year && /^(19|20)\d{2}$/.test(String(x.year))) return String(x.year);
  let blob=String((x.title||'')+' '+(x.remark||'')+' '+(x.note||''));
  // 状态角标年份不算作品年
  blob=blob.replace(/(?:19|20)\d{2}\s*(?:已上映|上映|待映|即将上映)/g,' ');
  blob=blob.replace(/(?:更新至?|更至|更新)\s*(?:19|20)?\d{0,4}/g,' ');
  let m=blob.match(/[（(【\[]\s*((?:19|20)\d{2})\s*[）)】\]]/);
  if(m) return m[1];
  m=blob.match(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/);
  if(m) return m[1];
  return '';
}
/* 从备注猜测地区码（TMDB origin_country） */
function extractRegionHint(x){
  const t=String((x&&((x.remark||'')+' '+(x.title||'')+' '+(x.note||'')))||'');
  if(/美国|英美|好莱坞|美剧|USA|U\.S/i.test(t)) return ['US'];
  if(/英国|英剧|BBC/i.test(t)) return ['GB'];
  if(/日本|日剧|日影|アニメ/i.test(t)) return ['JP'];
  if(/韩国|韩剧|韓/i.test(t)) return ['KR'];
  if(/泰国|泰剧/i.test(t)) return ['TH'];
  if(/印度/i.test(t)) return ['IN'];
  if(/法国|法剧/i.test(t)) return ['FR'];
  if(/德国/i.test(t)) return ['DE'];
  if(/台湾|臺湾|台剧/i.test(t)) return ['TW'];
  if(/香港|港片|港剧/i.test(t)) return ['HK'];
  if(/大陆|国产|中国|内地|华语/i.test(t)) return ['CN'];
  return null;
}

// TMDB 请求：优先走原生桥接 fm.req（App 内可直连 api.tmdb.org，绕过 WebView fetch 限制），
// 无桥接时用带超时的 fetch；连续失败熔断，避免拖慢界面
let _tmdbDead=false,_tmdbFail=0,_tmdbDeadAt=0;
async function tmdbJSON(url,timeoutSec=4){
  if(_tmdbDead){
    if(Date.now()-_tmdbDeadAt>30000){ _tmdbDead=false; _tmdbFail=0; }
    else throw new Error('tmdb-skip');
  }
  const fm=await fmReady();
  try{
    let data;
    if(fm&&fm.req){
      const r=await fm.req(url,{method:'GET',headers:{},responseType:'text',timeout:timeoutSec});
      if(!r||!r.ok)throw new Error((r&&r.error)||('HTTP '+(r?r.status:'?')));
      data=JSON.parse(r.body);
    }else{
      const ac=new AbortController();const t=setTimeout(()=>ac.abort(),timeoutSec*1000);
      try{const r=await fetch(url,{signal:ac.signal});data=await r.json()}finally{clearTimeout(t)}
    }
    _tmdbFail=0;
    return data;
  }catch(e){
    if(String(e&&e.message||e)!=='tmdb-skip'){
      if(++_tmdbFail>=12){ _tmdbDead=true; _tmdbDeadAt=Date.now(); }
    }
    throw e;
  }
}
// 标题归一化：去空格/标点，转小写，用于相似度比较
function tmdbNormForMatch(s){
  return (s||'').toLowerCase().replace(/[\s·:：\-—_、,，。.！!?？'"“”‘’()（）\[\]【】]/g,'');
}
/* 标题中的有效数字（排除年份），用于「海盗5」vs「海盗4」、季数对齐 */
function tmdbTitleNums(s){
  const t=String(s||'');
  const years=new Set();
  t.replace(/(?:19|20)\d{2}/g, y=>{ years.add(y); return ''; });
  const nums=[];
  String(t).replace(/\d{1,3}/g, n=>{
    if(years.has(n)) return;
    if(n.length===4) return;
    const v=parseInt(n,10);
    if(v>=1 && v<=99) nums.push(v);
  });
  return nums;
}
function tmdbStripSeasonTail(s, season){
  if(!s||!season) return s||'';
  let t=String(s);
  const n=String(season);
  t=t.replace(new RegExp('([\u4e00-\u9fffA-Za-z])\s*'+n+'\s*$'),'$1');
  t=t.replace(new RegExp('\s+'+n+'(?=\s|$)'),' ');
  return t.replace(/\s{2,}/g,' ').trim();
}
/* 取冒号前主标题，忽略站源/TMDB 副标题差异（定点动作 vs 死点） */
function tmdbMainTitle(s){
  return String(s||'').replace(/[:：].*$/,'').replace(/[-—–].*$/,'').trim();
}
/* 系列核心名：去掉续作数字，用于「坠落2」≈「坠落」同系列判断 */
function tmdbSeriesCore(s){
  let t=tmdbMainTitle(s);
  t=t.replace(/[\s]*[0-9０-９]{1,2}$/,'');
  t=t.replace(/[\s]*[一二三四五六七八九十]+$/,'');
  return tmdbNormForMatch(t);
}
function tmdbTitleMatches(query,candidate,opts){
  opts=opts||{};
  let qRaw=String(query||''), cRaw=String(candidate||'');
  // 仅剧集季：比对时去掉季序号；电影续作数字绝不能剥掉
  if(opts.season>0 && !(opts.sequel>0)){
    qRaw=tmdbStripSeasonTail(qRaw, opts.season);
    cRaw=tmdbStripSeasonTail(cRaw, opts.season);
  }
  const qMain=tmdbNormForMatch(tmdbMainTitle(qRaw));
  const cMain=tmdbNormForMatch(tmdbMainTitle(cRaw));
  const q=tmdbNormForMatch(qRaw),c=tmdbNormForMatch(cRaw);
  if(!q||!c)return false;
  // 续作数字：必须双向一致，防止「玩具总动员」「玩具总动员5」互配成同一海报
  const qn=tmdbTitleNums(tmdbMainTitle(query));
  const cn=tmdbTitleNums(tmdbMainTitle(candidate));
  const wantSequel=opts.sequel>0 ? opts.sequel : (qn.length===1 ? qn[0] : 0);
  if(wantSequel>0){
    // 查询带续作号 → 候选必须含同一数字
    if(cn.indexOf(wantSequel)===-1) return false;
  } else if(!(opts.season>0) && qn.length){
    if(!qn.every(n=>cn.indexOf(n)!==-1)) return false;
  } else if(!(opts.season>0) && !qn.length && cn.length){
    // 查询无数字、候选有续作号 → 不当精确命中（避免全集被最新一部海报顶掉）
    // 仍允许完全相等的主标题走下面分支；此处不直接 return true
  }
  if(q===c||qMain===cMain){
    // 主标题归一后相等时，仍要核对续作号
    if(wantSequel>0 && cn.indexOf(wantSequel)===-1) return false;
    if(!(opts.season>0) && qn.length && cn.length && !qn.every(n=>cn.indexOf(n)!==-1)) return false;
    if(!(opts.season>0) && !qn.length && cn.length) return false;
    return true;
  }
  if(q.length<=2||c.length<=2){
    if(q===c||qMain===cMain){
      if(!(opts.season>0) && !qn.length && cn.length) return false;
      return true;
    }
    return false;
  }
  if(wantSequel>0 || (!(opts.season>0) && qn.length)){
    if(qn.length && !qn.every(n=>cn.indexOf(n)!==-1)) return false;
    if(wantSequel>0 && cn.indexOf(wantSequel)===-1) return false;
    const qs=tmdbSeriesCore(query), cs=tmdbSeriesCore(candidate);
    if(qs && cs && (qs===cs || qs.includes(cs) || cs.includes(qs))) return true;
  }
  // 无续作冲突时才允许包含匹配
  if(!(opts.season>0) && ((qn.length && cn.length && !qn.every(n=>cn.indexOf(n)!==-1)) || (!qn.length && cn.length) || (qn.length && !cn.length))){
    // 数字不对齐：禁止互相包含匹配
  } else {
    // 纯中文短名：禁止「韩国制造」误配「韩国制造的我」这类超集片名
    const pureCJK=s=>/^[一-鿿]+$/.test(s||'');
    const cjkSoft=(a,b)=>{
      if(!a||!b) return false;
      if(a===b) return true;
      if(!(pureCJK(a)&&pureCJK(b))) return a.includes(b)||b.includes(a);
      // 仅允许带分隔后缀的扩展（：副标题），不允许直接粘连更多汉字
      return false;
    };
    if(cjkSoft(qMain,cMain)||cjkSoft(q,c)) return true;
  }
  const qs2=tmdbSeriesCore(query), cs2=tmdbSeriesCore(candidate);
  if(qs2 && cs2 && qs2.length>=2 && (qs2===cs2 || qs2.includes(cs2) || cs2.includes(qs2))){
    // 系列核心相同：数字必须一致（都没有，或都有且相同）
    // 但候选明显更长（多出主角名等，如「死侍与金刚狼」）不算同一部
    const qn2=tmdbNormForMatch(qs2), cn2=tmdbNormForMatch(cs2);
    if(cn2.length>=qn2.length+2 && cn2.includes(qn2) && cn2!==qn2) return false;
    if(qn2.length>=cn2.length+2 && qn2.includes(cn2) && qn2!==cn2 && !(wantSequel>0)) {
      // 查询更长且无续作号时也不用短名硬配
    }
    if(!qn.length && !cn.length) return true;
    if(qn.length && cn.length && qn.every(n=>cn.indexOf(n)!==-1) && cn.every(n=>qn.indexOf(n)!==-1)) return true;
    if(wantSequel>0 && cn.indexOf(wantSequel)!==-1) return true;
  }
  return false;
}
function tmdbScoreCandidate(query, x, year){
  const names=[x.title,x.name,x.original_title,x.original_name].filter(Boolean).map(String);
  let best=0;
  const qn=tmdbNormForMatch(query);
  const qMain=tmdbNormForMatch(tmdbMainTitle(query));
  const qNums=tmdbTitleNums(tmdbMainTitle(query));
  for(const n of names){
    const cn=tmdbNormForMatch(n);
    const cMain=tmdbNormForMatch(tmdbMainTitle(n));
    if(!cn) continue;
    const cNums=tmdbTitleNums(tmdbMainTitle(n));
    if(cn===qn||cMain===qMain) best=Math.max(best,100);
    else if(qMain && cMain && qMain===cMain) best=Math.max(best,100);
    else if(qMain && cMain && (qMain.includes(cMain)||cMain.includes(qMain))){
      // 「金刚狼」被「死侍与金刚狼」包含：只给弱分，并在后面再扣超集罚分
      const longer=cMain.length>=qMain.length?cMain:qMain;
      const shorter=cMain.length>=qMain.length?qMain:cMain;
      if(longer!==shorter && longer.includes(shorter) && (longer.length-shorter.length)>=2){
        best=Math.max(best,42);
      } else {
        best=Math.max(best,85);
      }
    } else if(qn && cn && (qn.includes(cn)||cn.includes(qn))){
      const longer=cn.length>=qn.length?cn:qn;
      const shorter=cn.length>=qn.length?qn:cn;
      if(longer!==shorter && longer.includes(shorter) && (longer.length-shorter.length)>=2){
        best=Math.max(best,38);
      } else {
        best=Math.max(best,70);
      }
    }
    if(tmdbTitleMatches(query,n)) best=Math.max(best,90);
    // 续作数字对齐加分，错配重罚（玩具总动员5 不能被 玩具总动员 最新热度顶掉）
    if(qNums.length && cNums.length){
      if(qNums.every(n=>cNums.indexOf(n)!==-1) && cNums.every(n=>qn.indexOf(n)!==-1)) best+=40;
      else best-=60;
    } else if(qNums.length && !cNums.length){
      best-=50;
    } else if(!qNums.length && cNums.length){
      best-=30;
    }
    // 超集片名重罚：查询「金刚狼」候选「死侍与金刚狼」
    if(cMain && qMain && cMain!==qMain && cMain.includes(qMain) && cMain.length>=qMain.length+2){
      best-=55;
    }
    if(cn && qn && cn!==qn && cn.includes(qn) && cn.length>=qn.length+2){
      best-=40;
    }
  }
  const y=String(x.release_date||x.first_air_date||'').slice(0,4);
  const yi=parseInt(y,10)||0;
  if(year && y===year) best+=30;
  else if(year && yi && Math.abs(yi-parseInt(year,10))<=1) best+=12;
  if(x.poster_path) best+=5;
  // 热度权重：续作数字/副标题时大幅降低，避免《X战警97》热度盖过「X战警：天启」
  const pop=Number(x.popularity)||0;
  const hasColon=/[:：]/.test(String(query||''));
  const popW=qNums.length ? 0.25 : (hasColon ? 0.35 : 0.8);
  best+=Math.min(hasColon||qNums.length?22:36, pop * popW);
  if(x.vote_count) best+=Math.min(15, Math.log10((x.vote_count||0)+1)*5);
  // 无站源年份时：近年加分，过老减分（短标题尤其重要）
  if(!year && yi){
    const nowY=(new Date()).getFullYear();
    if(yi>=nowY-3) best+=28;
    else if(yi>=2015) best+=18;
    else if(yi>=2005) best+=8;
    else if(yi>=1995) best+=0;
    else if(yi>=1980) best-=10;
    else best-=25;
  }
  // 短通用名（≤4字）无年份：进一步惩罚冷门老片
  if(!year && qMain.length>0 && qMain.length<=4){
    if(pop<8) best-=35;
    if(yi && yi<2000) best-=40;
  }
  return best;
}
// 返回 TMDB 匹配到的完整条目（附带 _season 供季海报）
async function tmdbMatchItem(title,year,regionHint){
  if(!year){
    const m=String(title||'').match(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/);
    if(m) year=m[1];
  }
  year=year?String(year):'';
  const seasonInfo=extractSeasonInfo(title);
  let q=tmdbCleanTitle(title);
  if(!q)return null;
  const matchOpts={season:seasonInfo.season||0, sequel:seasonInfo.sequel||0};
  // 季播：搜索用去掉末尾季号的主名（「购物中心2」→「购物中心」）
  if(seasonInfo.season>0 && !seasonInfo.sequel){
    q=tmdbStripSeasonTail(q, seasonInfo.season)||q;
  }
  try{
    // 多路搜索：优先全名（含副标题），再主标题。切勿先搜主名就 break，否则「X战警：天启」会停在「X战警」结果里被热门动画《X战警97》抢走
    const mainQ=(q.replace(/[:：].*$/,'').trim()||q).slice(0,28);
    const subQ=((q.match(/[:：]\s*(.+)$/)||[])[1]||'').trim();
    const hasSub=!!(subQ && subQ.length>=2);
    const seriesQ=(mainQ.replace(/[\s]*[0-9０-９]{1,2}$/,'').replace(/[\s]*[一二三四五六七八九十]+$/,'').trim())||mainQ;
    const queries=[];
    function addQ(s){ s=(s||'').trim(); if(s&&queries.indexOf(s)===-1) queries.push(s); }
    addQ(q.slice(0,28));       // 全名优先
    if(hasSub) addQ(mainQ+' '+subQ);
    addQ(mainQ);
    if(seriesQ!==mainQ) addQ(seriesQ);
    let results=[], seenId=new Set();
    for(let qi=0; qi<queries.length; qi++){
      try{
        const d=await tmdbJSON(`${TMDB_API}/search/multi?api_key=${TMDB_KEY}&language=zh-CN&query=${encodeURIComponent(queries[qi])}`);
        (d.results||[]).forEach(x=>{
          if(!x||!(x.media_type==='movie'||x.media_type==='tv'||x.title||x.name)) return;
          if(seenId.has(x.id)) return;
          seenId.add(x.id);
          results.push(x);
        });
        // 仅当「全名」已搜到精确标题命中才提前结束；主名搜索绝不 break
        if(qi===0 && hasSub && results.some(x=>{
          const names=[x.title,x.name,x.original_title,x.original_name].filter(Boolean);
          return names.some(n=>tmdbNormForMatch(n)===tmdbNormForMatch(q) || tmdbNormForMatch(tmdbMainTitle(n))===tmdbNormForMatch(q));
        })) break;
      }catch(e){}
    }
    // 带副标题时：候选必须标题里也带上该副标题（防「天启」配成「X战警97」）
    if(hasSub){
      const subN=tmdbNormForMatch(subQ);
      const withSub=results.filter(x=>{
        const names=[x.title,x.name,x.original_title,x.original_name].filter(Boolean);
        return names.some(n=>{
          const nn=tmdbNormForMatch(n);
          return nn.includes(subN) || tmdbNormForMatch(tmdbMainTitle(n)).includes(subN);
        });
      });
      if(withSub.length) results=withSub;
    }
    if(seasonInfo.season>0){
      const tvs=results.filter(x=>x.media_type==='tv'||x.first_air_date);
      if(tvs.length) results=tvs.concat(results.filter(x=>tvs.indexOf(x)<0));
    }
    const yearOf=(x)=>String(x.release_date||x.first_air_date||'').slice(0,4);
    const regionsOf=(x)=>{
      if(Array.isArray(x.origin_country)&&x.origin_country.length) return x.origin_country;
      if(Array.isArray(x.production_countries)) return x.production_countries.map(c=>c.iso_3166_1).filter(Boolean);
      return [];
    };
    const regionOk=(x)=>{
      if(!regionHint||!regionHint.length) return true;
      const rs=regionsOf(x);
      if(!rs.length) return false;
      return regionHint.some(h=>rs.indexOf(h)!==-1);
    };
    let titleMatched=results.filter(x=>{
      const names=[x.title,x.name,x.original_title,x.original_name].filter(Boolean);
      return names.some(n=>tmdbTitleMatches(q,n,matchOpts));
    });
    // 优先有海报的；都没有海报时仍保留匹配（徽标/剧情仍可用）
    if(titleMatched.some(x=>x.poster_path)){
      const withPic=titleMatched.filter(x=>x.poster_path);
      if(withPic.length) titleMatched=withPic;
    }
    // ===== 统一评分制：年份/地区只加分，不硬淘汰（卡片与详情共用同一结果）=====
    if(seasonInfo.season>0){
      const tvs=titleMatched.filter(x=>x.media_type==='tv'||!!x.first_air_date);
      if(tvs.length) titleMatched=tvs;
    }
    // 续作数字：有则优先对齐；电影续作对不上才放弃
    if(seasonInfo.sequel>0){
      const seq=seasonInfo.sequel;
      const exactSeq=titleMatched.filter(x=>{
        const names=[x.title,x.name,x.original_title,x.original_name].filter(Boolean);
        return names.some(n=>tmdbTitleNums(tmdbMainTitle(n)).indexOf(seq)!==-1);
      });
      if(exactSeq.length) titleMatched=exactSeq;
      else if(titleMatched.some(x=>x.media_type==='movie'||x.release_date)){
        // 电影续作数字对不上 → 不要错海报
        return null;
      }
    }
    if(!titleMatched.length){
      // 标题未命中时：仅当「唯一同年有海报」才救一次（防完全空）
      if(year){
        const byYear=results.filter(x=>x.poster_path&&yearOf(x)===year);
        if(byYear.length===1) titleMatched=byYear;
      }
    }
    if(!titleMatched.length) return null;

    const qMainLen=tmdbNormForMatch(tmdbMainTitle(q)).length;
    const nowY=(new Date()).getFullYear();
    const yWant=year?parseInt(year,10):0;

    function scoreAll(x){
      let s=tmdbScoreCandidate(q,x,year||'');
      const yi=parseInt(yearOf(x),10)||0;
      const isTv=x.media_type==='tv'||!!x.first_air_date;
      // 地区加分（无地区信息不扣分）
      if(regionHint&&regionHint.length){
        if(regionOk(x)) s+=25;
      }
      // 年份：软加分，绝不因差一年判死刑
      if(yWant && yi){
        const dy=Math.abs(yi-yWant);
        if(dy===0) s+=35;
        else if(dy===1) s+=22;
        else if(dy<=3) s+=10;
        else if(seasonInfo.season>0 && isTv && dy<=8) s+=6; // 第N季本季年 vs 首播年
        else if(dy>15) s-=20;
      }
      // 季播偏好 TV；带电影式副标题（无「第N季」）则偏好电影，压动画剧集热度
      if(seasonInfo.season>0 && isTv) s+=18;
      if(seasonInfo.season>0 && !isTv) s-=40;
      if(hasSub && !(seasonInfo.season>0)){
        if(!isTv) s+=28;
        else s-=35;
      }
      // 全名精确命中大幅加分；超集片名（多字包含）重罚
      const names=[x.title,x.name,x.original_title,x.original_name].filter(Boolean);
      const qnFull=tmdbNormForMatch(q);
      if(names.some(n=>tmdbNormForMatch(n)===qnFull)) s+=55;
      else if(names.some(n=>{
        const cn=tmdbNormForMatch(n);
        return cn!==qnFull && cn.includes(qnFull) && cn.length>=qnFull.length+2;
      })) s-=50;
      // 短通用名无年份：压低老冷门
      if(!year && qMainLen>0 && qMainLen<=4){
        const pop=Number(x.popularity)||0;
        const votes=Number(x.vote_count)||0;
        if(pop<25 && votes<500) s-=50;
        if(yi && yi<2000) s-=60;
        if(yi && yi<nowY-25 && pop<30) s-=30;
      }
      return s;
    }

    titleMatched.sort((a,b)=>scoreAll(b)-scoreAll(a));
    const best=titleMatched[0];
    const bestScore=scoreAll(best);
    {
      const yi=parseInt(yearOf(best),10)||0;
      if(!year && qMainLen<=4){
        if(bestScore<70) return null;
        if(yi && yi<2000) return null;
      }
      if(bestScore<40) return null;
    }
    if(seasonInfo.season>0) best._season=seasonInfo.season;
    if(seasonInfo.part>0) best._part=seasonInfo.part;
    if(seasonInfo.sequel>0) best._sequel=seasonInfo.sequel;
    return best;
  }catch(e){}
  return null;
}
// 匹配缓存（按清洗后标题+季+年做 key，避免不同季串海报）
const tmdbMatchCache=new Map();
// 缓存键只认「清洗标题+季/部/续作」：卡片与详情共享同一匹配结果，避免一边有图一边 null
function tmdbMatchCached(title,year,regionHint){
  const ct=tmdbCleanTitle(title);
  if(!ct)return Promise.resolve(null);
  if(!year){
    const m=String(title||'').match(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/);
    if(m) year=m[1];
  }
  const si=extractSeasonInfo(title);
  const key=ct+'|s'+(si.season||0)+'|p'+(si.part||0)+'|q'+(si.sequel||0);
  if(tmdbMatchCache.has(key))return tmdbMatchCache.get(key);
  // 首次匹配时把 year/region 传入做评分加分；结果挂到标题键上供两边复用
  const p=tmdbMatchItem(title,year,regionHint);
  tmdbMatchCache.set(key,p);
  return p;
}
/* 统一海报包：list 给卡片、full 给详情，并写回条目对象供互相填补 */
async function resolvePosterBundle(title,year,regionHint){
  try{
    const item=await tmdbMatchCached(title,year||'',regionHint||null);
    if(!item) return null;
    const list=item.poster_path?(TMDB_IMG_LIST+item.poster_path):null;
    const full=item.poster_path?(TMDB_IMG_FULL+item.poster_path):(item.backdrop_path?(TMDB_IMG_FULL+item.backdrop_path):null);
    const backdrop=item.backdrop_path?(TMDB_IMG_FULL+item.backdrop_path):null;
    return {item,list,full,backdrop};
  }catch(e){ return null; }
}
function attachPosterBundle(v,bundle){
  if(!v||!bundle) return;
  try{
    v._tmdbItem=bundle.item||null;
    v._tmdbPoster=bundle.list||'';
    v._tmdbFull=bundle.full||bundle.backdrop||'';
    if(bundle.list && (!v.pic || isWeakPic(v.pic))) v.pic=bundle.list;
    const best=bundle.full||bundle.list||bundle.backdrop||'';
    if(best && !isWeakPic(best)){
      v._playPic=best;
      try{ if(typeof stampItemPoster==='function') stampItemPoster(v, best); }catch(e2){}
    }
  }catch(e){}
}
function pickAttachedPoster(v,preferFull){
  if(!v) return '';
  if(preferFull){
    if(v._tmdbFull) return v._tmdbFull;
    if(v._tmdbPoster) return String(v._tmdbPoster).replace('/w342/','/original/').replace('/w500/','/original/');
  }else{
    if(v._tmdbPoster) return v._tmdbPoster;
    if(v._tmdbFull) return v._tmdbFull;
  }
  const p=v.pic||'';
  if(p && !isWeakPic(p)) return p;
  return '';
}
/* 播放页海报：尽量推高清 TMDB / 详情图 / 当前详情底图，避免空 pic */
function _extractBgUrl(bg){
  if(!bg) return '';
  const m=String(bg).match(/url\(\s*["']?([^"')]+)["']?\s*\)/i);
  return m?String(m[1]||'').trim():'';
}
function _currentHeroPosterUrl(){
  try{
    const A=document.getElementById('detHeroBgA');
    const B=document.getElementById('detHeroBgB');
    const aOp=A?parseFloat(A.style.opacity||'0'):0;
    const bOp=B?parseFloat(B.style.opacity||'0'):0;
    const cur=(bOp>aOp)?B:A;
    let u=_extractBgUrl(cur&&cur.style&&cur.style.backgroundImage);
    if(u) return u;
    u=_extractBgUrl(A&&A.style&&A.style.backgroundImage)||_extractBgUrl(B&&B.style&&B.style.backgroundImage);
    if(u) return u;
    const heroImg=document.getElementById('detHeroImg');
    if(heroImg){
      const d=heroImg.dataset&&heroImg.dataset.curUrl;
      if(d&&!isWeakPic(d)) return String(d).trim();
      if(heroImg.src&&!isWeakPic(heroImg.src)) return String(heroImg.src).trim();
    }
    const frost=getComputedStyle(document.documentElement).getPropertyValue('--det-frost-url').trim();
    u=_extractBgUrl(frost);
    if(u) return u;
  }catch(e){}
  return '';
}

/* 把已确认可用的海报写回条目，保证播放页/历史/二次进入都能读到 */
function stampItemPoster(item, url){
  if(!item||!url) return;
  const s=String(url||'').trim();
  if(!s||isWeakPic(s)) return;
  try{
    item._playPic=s;
    if(!item._tmdbFull || isWeakPic(item._tmdbFull)) item._tmdbFull=s;
    if(!item._tmdbPoster || isWeakPic(item._tmdbPoster)) item._tmdbPoster=s;
    if(!item.pic || isWeakPic(item.pic)) item.pic=s;
    if(!item._sitePic || isWeakPic(item._sitePic)){
      // 非 TMDB 图记为站源图
      if(!/(?:image|images)\.tmdb\.org/i.test(s)) item._sitePic=s;
    }
  }catch(e){}
}
/* 从当前列表卡片 DOM 抓一张已显示的海报（增强后的 TMDB 图可能只在 img 上） */
function captureListCardPoster(item){
  if(!item) return '';
  try{
    const href=String(item.href||'');
    const title=String(item.title||item.name||'');
    const titleClean=(typeof stripTitleNoise==='function'?stripTitleNoise(title):title).trim();
    const cards=document.querySelectorAll('#content .card, .grid .card, #content .list-row');
    // 优先：data-i 对应 last[] 同一引用
    try{
      if(typeof last!=='undefined' && Array.isArray(last)){
        for(let i=0;i<cards.length;i++){
          const c=cards[i];
          const di=c.getAttribute('data-i');
          if(di==null||di==='') continue;
          const idx=+di;
          if(idx>=0 && last[idx]===item){
            const img=c.querySelector('.poster img, img');
            if(img){
              const src=String(img.currentSrc||img.src||img.getAttribute('data-src')||'').trim();
              if(src && !isWeakPic(src) && !/^data:image\/(?:gif|svg)/i.test(src)){
                stampItemPoster(item, src);
                item._listPic=src;
                return src;
              }
            }
          }
        }
      }
    }catch(e0){}
    for(let i=0;i<cards.length;i++){
      const c=cards[i];
      const ch=c.getAttribute('data-href')||'';
      const ct=(c.querySelector('.name')&&c.querySelector('.name').textContent||c.querySelector('.list-title')&&c.querySelector('.list-title').textContent||'').trim();
      const ctClean=(typeof stripTitleNoise==='function'?stripTitleNoise(ct):ct).trim();
      // href 优先精确/归一匹配
      let hrefOk=false;
      if(href && ch){
        hrefOk = (href===ch) || (typeof _posterHrefKey==='function' && _posterHrefKey(href)===_posterHrefKey(ch));
      }
      // 标题：原始或清洗后任一相等
      let titleOk=false;
      if(title && ct){
        titleOk = (ct===title) || (ctClean && titleClean && ctClean===titleClean);
      }
      if(href && ch && !hrefOk){
        // href 都有但不匹配 → 跳过（除非标题强匹配且无其它候选）
        if(!titleOk) continue;
      }else if(!hrefOk && !titleOk){
        continue;
      }
      const img=c.querySelector('.poster img, img');
      if(!img) continue;
      const src=String(img.currentSrc||img.src||img.getAttribute('data-src')||img.getAttribute('data-original')||'').trim();
      if(src && !isWeakPic(src) && !/^data:image\/(?:gif|svg)/i.test(src)){
        stampItemPoster(item, src);
        item._listPic=src;
        return src;
      }
    }
  }catch(e){}
  return '';
}

function resolvePlayPoster(item,p){
  item=item||{}; p=p||{};
  const meta=(item._detailInfo)||{};
  const cands=[
    item._playPic,
    item._tmdbFull,
    item._tmdbPoster&&String(item._tmdbPoster).replace('/w342/','/original/').replace('/w500/','/original/'),
    item._tmdbPoster,
    item._listPic,
    item._sitePic,
    meta.pic,
    item.pic,
    p.pic,
    p.poster,
    p.cover,
    p.vod_pic,
    _currentHeroPosterUrl()
  ];
  for(const u of cands){
    const s=String(u||'').trim();
    if(s && !isWeakPic(s) && /^https?:\/\//i.test(s)) return s;
  }
  for(const u of cands){
    const s=String(u||'').trim();
    if(s && !isWeakPic(s)) return s;
  }
  return '';
}
/* 播放前兜底：条目尚未挂上 TMDB 时再匹配一次（短超时），写回条目供后续复用 */
async function ensurePlayPoster(item,p,titleHint,yearHint){
  item=item||{};
  // 先从列表卡 DOM 补一张（卡片已显示但条目字段被清空/未写回的情况）
  try{ if(!resolvePlayPoster(item,p)) captureListCardPoster(item); }catch(e){}
  let pic=resolvePlayPoster(item,p);
  if(pic){ stampItemPoster(item, pic); return pic; }
  const title=String(titleHint||item.title||item.name||(p&&(p.title||p.name))||'').trim();
  if(!title) return '';
  let year=String(yearHint||item.year||(item._detailInfo&&item._detailInfo.year)||'').trim();
  if(!/^(19|20)\d{2}$/.test(year)){
    try{ year=extractYearStrict(item)||extractYear(item)||''; }catch(e){ year=''; }
  }
  try{
    const bundle=await Promise.race([
      resolvePosterBundle(title, year, typeof extractRegionHint==='function'?extractRegionHint(item):null),
      new Promise(r=>setTimeout(()=>r(null), 3200))
    ]);
    if(bundle){
      attachPosterBundle(item, bundle);
      pic=resolvePlayPoster(item,p);
      if(!pic){
        if(bundle.full&&!isWeakPic(bundle.full)) pic=bundle.full;
        else if(bundle.list&&!isWeakPic(bundle.list)) pic=bundle.list;
        else if(bundle.backdrop&&!isWeakPic(bundle.backdrop)) pic=bundle.backdrop;
      }
      if(pic){ stampItemPoster(item, pic); return pic; }
    }
  }catch(e){}
  pic=resolvePlayPoster(item,p)||'';
  if(pic) stampItemPoster(item, pic);
  return pic;
}
/* 海报排序：竖版无字优先（iso_639_1 为空 = textless），其次中文/英文，再按评分 */
function pickTmdbPosters(list, opts){
  opts=opts||{};
  const preferTextless=opts.preferTextless!==false;
  const arr=(list||[]).filter(b=>b&&b.file_path).slice();
  const score=p=>{
    const lang=(p.iso_639_1||'').toLowerCase();
    let s=0;
    if(!lang) s+=preferTextless?80:30; // 无字海报（官方 textless）
    else if(lang==='zh'||lang==='cn'||lang==='zh-cn'||lang==='zh-tw') s+=18;
    else if(lang==='en') s+=8;
    else s+=2;
    // 竖版：接近 2:3（TMDB poster 默认竖版；仍按宽高比微调）
    const ar=(p.aspect_ratio||0);
    if(ar>0){
      if(ar>=0.55 && ar<=0.75) s+=12;      // 典型竖版海报
      else if(ar<0.55) s+=4;
      else s-=8;                           // 偏横的降权
    }
    s+=(p.vote_average||0)*2.5;
    s+=Math.min(10,(p.vote_count||0)/40);
    return s;
  };
  arr.sort((a,b)=>score(b)-score(a));
  return arr;
}
const tmdbPosterPathCache=new Map();
async function tmdbBestPosterPath(item, preferTextless){
  if(!item||!item.id) return item&&item.poster_path||null;
  const type=(item.media_type==='tv'||item.first_air_date)?'tv':'movie';
  const season=item._season||0;
  const ck=type+'|'+item.id+'|s'+season+'|tl'+(preferTextless?1:0);
  if(tmdbPosterPathCache.has(ck)) return tmdbPosterPathCache.get(ck);
  const p=(async()=>{
    try{
      // 精准季海报
      if(season>0 && type==='tv'){
        try{
          const se=await tmdbJSON(`${TMDB_API}/tv/${item.id}/season/${season}?api_key=${TMDB_KEY}&language=zh-CN`);
          if(se && se.poster_path) return se.poster_path;
        }catch(e){}
        try{
          const sd=await tmdbJSON(`${TMDB_API}/tv/${item.id}/season/${season}/images?api_key=${TMDB_KEY}&include_image_language=null,zh,zh-CN,zh-TW,en`);
          const sp=pickTmdbPosters(sd.posters||[],{preferTextless:!!preferTextless});
          if(sp.length) return sp[0].file_path;
        }catch(e){}
      }
      // 影片/剧集全部海报：把 null（无字）放进 include_image_language 才能拿到 textless
      const d=await tmdbJSON(`${TMDB_API}/${type}/${item.id}/images?api_key=${TMDB_KEY}&include_image_language=null,zh,zh-CN,zh-TW,en`);
      const posters=pickTmdbPosters(d.posters||[],{preferTextless:!!preferTextless});
      if(posters.length){
        // 详情页优先无字；若无无字再退回评分最高的竖版
        if(preferTextless){
          const tl=posters.find(x=>!(x.iso_639_1));
          if(tl) return tl.file_path;
        }
        return posters[0].file_path;
      }
    }catch(e){}
    return item.poster_path||null;
  })();
  tmdbPosterPathCache.set(ck,p);
  return p;
}
async function tmdbPathCached(title,year,regionHint){
  const item=await tmdbMatchCached(title,year,regionHint);
  if(!item) return null;
  // 列表：优先搜索结果自带 poster_path（不额外打 /images，避免熔断）
  if(item._season>0 && (item.media_type==='tv'||item.first_air_date)){
    try{
      const se=await tmdbJSON(`${TMDB_API}/tv/${item.id}/season/${item._season}?api_key=${TMDB_KEY}&language=zh-CN`);
      if(se && se.poster_path) return se.poster_path;
    }catch(e){}
  }
  if(item.poster_path) return item.poster_path;
  try{ return await tmdbBestPosterPath(item, true); }catch(e){ return item.poster_path||null; }
}
async function tmdbSeasonPosterPath(tvId, season){
  if(!tvId||!season) return null;
  const d=await tmdbJSON(`${TMDB_API}/tv/${tvId}/season/${season}/images?api_key=${TMDB_KEY}&include_image_language=null,zh,zh-CN,zh-TW,en`);
  const posters=pickTmdbPosters(d.posters||[],{preferTextless:true});
  return posters.length?posters[0].file_path:null;
}
// 首页卡片网格用：小图
async function tmdbPosterCached(title,year,regionHint){
  const path=await tmdbPathCached(title,year,regionHint);
  return path?TMDB_IMG_LIST+path:null;
}
/* 列表专用：宽松匹配，有 poster_path 就用，尽量避免空海报 */
async function tmdbPosterSimple(title,year){
  // 列表海报：只按片名搜，年份仅作排序加分，绝不作为硬过滤（避免「2026已上映」把结果滤空）
  const q=tmdbCleanTitle(title||'');
  if(!q) return null;
  try{
    const url=`${TMDB_API}/search/multi?api_key=${TMDB_KEY}&language=zh-CN&query=${encodeURIComponent(q)}`;
    const d=await tmdbJSON(url,12);
    const results=(d&&d.results)||[];
    let hits=results.filter(x=>x&&x.poster_path&&(x.media_type==='movie'||x.media_type==='tv'||x.title||x.name));
    if(!hits.length) return null;
    const yearOf=x=>String(x.release_date||x.first_air_date||'').slice(0,4);
    // 排序：标题能对上 > 同年 > 有热度
    const score=x=>{
      let s=0;
      const names=[x.title,x.name,x.original_title,x.original_name].filter(Boolean);
      try{ if(names.some(n=>tmdbTitleMatches(q,n))) s+=100; }catch(e){}
      try{
        const qn=tmdbNormForMatch(q);
        if(names.some(n=>tmdbNormForMatch(n)===qn)) s+=40;
        if(names.some(n=>tmdbNormForMatch(n).includes(qn)||qn.includes(tmdbNormForMatch(n)))) s+=20;
      }catch(e){}
      if(year && yearOf(x)===String(year)) s+=30;
      s+=(Number(x.popularity)||0)/10;
      return s;
    };
    hits.sort((a,b)=>score(b)-score(a));
    return TMDB_IMG_LIST+hits[0].poster_path;
  }catch(e){ return null; }
}

// 详情页大图用：最高原始画质 + 竖版无字优先
async function tmdbPosterFullCached(title,year,regionHint){
  const item=await tmdbMatchCached(title,year,regionHint);
  if(!item) return null;
  if(item._season>0 && (item.media_type==='tv'||item.first_air_date)){
    try{
      const se=await tmdbJSON(`${TMDB_API}/tv/${item.id}/season/${item._season}?api_key=${TMDB_KEY}&language=zh-CN`);
      if(se&&se.poster_path) return TMDB_IMG_FULL+se.poster_path;
    }catch(e){}
  }
  if(item.poster_path) return TMDB_IMG_FULL+item.poster_path;
  const path=await tmdbBestPosterPath(item, true);
  return path?TMDB_IMG_FULL+path:null;
}

// 详情页主海报：横屏 backdrop / 竖屏无字竖版海报；支持地区提示与季海报
async function tmdbDetailHeroCached(title,year,regionHint){
  const item=await tmdbMatchCached(title,year,regionHint);
  if(!item) return null;
  const isLandscape=window.innerWidth>=window.innerHeight;
  // 有明确季号时优先该季海报
  if(!isLandscape && item._season>0 && (item.media_type==='tv'||item.first_air_date)){
    try{
      const se=await tmdbJSON(`${TMDB_API}/tv/${item.id}/season/${item._season}?api_key=${TMDB_KEY}&language=zh-CN`);
      if(se&&se.poster_path) return TMDB_IMG_FULL+se.poster_path;
    }catch(e){}
  }
  if(isLandscape){
    if(item.backdrop_path) return TMDB_IMG_FULL+item.backdrop_path;
    const p=await tmdbPathCached(title,year,regionHint);
    if(p) return TMDB_IMG_FULL+p;
    return item.poster_path?(TMDB_IMG_FULL+item.poster_path):null;
  }else{
    const path=await tmdbBestPosterPath(item, true);
    if(path) return TMDB_IMG_FULL+path;
    if(item.poster_path) return TMDB_IMG_FULL+item.poster_path;
    if(item.backdrop_path) return TMDB_IMG_FULL+item.backdrop_path;
    return null;
  }
}

// 片名 logo：拉取 TMDB 影片官方标题 logo（logos 图类型，透明 PNG），用于替代纯文字标题
const tmdbLogoCache=new Map();
async function tmdbLogoCached(title,year){
  const item=await tmdbMatchCached(title,year);
  if(!item||!item.id)return null;
  const type=(item.media_type==='tv'||item.first_air_date)?'tv':'movie';
  const ck=type+item.id;
  if(tmdbLogoCache.has(ck))return tmdbLogoCache.get(ck);
  const p=(async()=>{
    try{
      const d=await tmdbJSON(`${TMDB_API}/${type}/${item.id}/images?api_key=${TMDB_KEY}`);
      const logos=(d.logos||[]).filter(b=>b.file_path);
      if(!logos.length)return null;
      // 优先中文 logo（简体/繁体均可），其次英文，再任意带语言，最后无语言
      const score=(l)=>(l.iso_639_1==='zh'?4:(l.iso_639_1==='en'?3:(l.iso_639_1?2:1)));
      logos.sort((a,b)=>score(b)-score(a)||(b.vote_average||0)-(a.vote_average||0));
      return TMDB_IMG_LOGO+logos[0].file_path;
    }catch(e){return null}
  })();
  tmdbLogoCache.set(ck,p);
  return p;
}
// 详情页海报轮播图源：横屏取无字横版剧照(backdrops)，竖屏取无字竖版海报(posters 无语言版)
const TMDB_IMG_THUMB='https://image.tmdb.org/t/p/w780';   // 轮播缩略图：先出图，避免黑屏等待
const tmdbImagesCache=new Map();
async function tmdbImagesCached(title,year){
  const item=await tmdbMatchCached(title,year);
  if(!item||!item.id)return [];
  const type=(item.media_type==='tv'||item.first_air_date)?'tv':'movie';
  const isLandscape=window.innerWidth>=window.innerHeight;
  const orientKey=isLandscape?'L':'P';   // L=横屏取 backdrops，P=竖屏取 posters
  const ck=type+item.id+orientKey;
  if(tmdbImagesCache.has(ck))return tmdbImagesCache.get(ck);
  const p=(async()=>{
    try{
      const d=await tmdbJSON(`${TMDB_API}/${type}/${item.id}/images?api_key=${TMDB_KEY}`);
      let arr;
      if(isLandscape){
        // 横屏：取无字横版剧照(backdrops)，无 backdrop 才退回海报
        arr=(d.backdrops||[]).filter(b=>b.file_path);
        if(!arr.length) arr=(d.posters||[]).filter(b=>b.file_path);
      }else{
        // 竖屏：优先无字竖版海报(poster 无语言版)，退回任意海报，最后退回 backdrops
        let posters=(d.posters||[]).filter(b=>b.file_path&&!b.iso_639_1);  // 无语言=无字
        if(!posters.length) posters=(d.posters||[]).filter(b=>b.file_path);
        arr=posters.length?posters:(d.backdrops||[]).filter(b=>b.file_path);
      }
      arr.sort((a,b)=>(b.vote_average||0)-(a.vote_average||0));   // 高分图排前
      // 每张图返回 {thumb:w780, full:original}，先 thumb 消除黑屏，full 后台静默替换
      return arr.slice(0,2).map(b=>({thumb:TMDB_IMG_THUMB+b.file_path, full:TMDB_IMG_FULL+b.file_path}));
    }catch(e){return []}
  })();
  tmdbImagesCache.set(ck,p);
  return p;
}
// 海报轮播：两图层 A/B 交替 crossfade；淡出时露出的是 detHeroBg 深色底，不会露主页
let _bgRot={timer:null,active:'A',seq:0};
function stopBgRotation(){ if(_bgRot.timer){clearInterval(_bgRot.timer);_bgRot.timer=null;} _bgRot.seq++; }

/** 同步资源栏磨砂底图：用海报 URL，filter:blur 在任意 WebView 都能出雾 */
let _detFrostCur=null;        // 当前已写入的磨砂底图（去重用，同值不再重写，避免 blur 重复光栅化导致磨砂层闪烁）
let _detFrostPending=null;    // 资源胶囊展开/收起动画期间暂存的待写入底图
let _detCollapseOpenAnim=false; // 资源胶囊是否正处于展开/收起过渡中
let _detCollapseAnimTimer=null;
function _applyFrost(u){
  try {
    document.documentElement.style.setProperty("--det-frost-url", u);
    var nodes = document.querySelectorAll(".det-collapse");
    for(var i=0;i<nodes.length;i++){
      if(nodes[i].style.getPropertyValue("--det-frost-url") !== u)
        nodes[i].style.setProperty("--det-frost-url", u);   // 逐节点按需写入，省去无变化节点的额外重排
    }
  } catch(e) {}
}
function _applyPendingFrost(){
  if(_detFrostPending){ var p=_detFrostPending; _detFrostPending=null; _applyFrost(p); }
}
function syncDetFrost(url){
  if(!url) return;
  var u = String(url).trim();
  if(!u) return;
  if(u.indexOf("url(") !== 0) u = 'url("' + u.replace(/"/g, "") + '")';
  if(u === _detFrostCur) return;                 // 去重：同一张图不重复写入
  _detFrostCur = u;
  if(_detCollapseOpenAnim){ _detFrostPending=u; return; }   // 资源胶囊正在展开/收起：暂存，等动画结束再写入，避免磨砂层 mid-动画重光栅化闪烁
  _applyFrost(u);
}

// 预加载图片后执行回调；seq 确保已停止的轮播不再触发
function _bgPreload(url,seq,cb){
  const img=new Image();
  img.onload=()=>{ if(_bgRot.seq===seq) cb(url); };
  img.onerror=()=>{ if(_bgRot.seq===seq) cb(url); };
  img.src=url;
}
// 渐进式加载：先显示 thumb（快速出图），再后台替换 full（高清无缝）
function _bgProgressiveSet(layer,entry,seq){
  const thumb=entry&&entry.thumb?entry.thumb:(typeof entry==='string'?entry:null);
  const full=entry&&entry.full?entry.full:thumb;
  if(!thumb)return;
  // 优先直接用 full，减少 thumb→full 换图闪烁；full 失败再回退 thumb
  const primary=full||thumb;
  const fallback=(full&&full!==thumb)?thumb:null;
  _bgPreload(primary,seq,u=>{
    if(_bgRot.seq!==seq)return;
    const next='url("'+String(u).replace(/"/g,'')+'")';
    if(layer.style.backgroundImage!==next){
      layer.style.backgroundImage=next;
    }
    layer.style.opacity='1';
    try{ syncDetFrost(u); }catch(eF){}
  });
  // primary 失败时由 _bgPreload onerror 仍回调 url；若需 fallback 可再补
  if(fallback){
    // 静默预热 fallback，仅在 primary 长期未显示时不强制切换，避免二次闪
  }
}
/* 51吃瓜：全屏海报区左右切换轮播（箭头居中/触摸滑动），计数移到底部栏 */
let _cg51HeroRot={timer:null,active:'A',seq:0};
function _initCg51HeroCarousel(entries){
  if(_initCg51HeroCarousel._inited) return;
  _initCg51HeroCarousel._inited=true;
  try{
    stopBgRotation();
    const mySeq=_bgRot.seq;
    const A=document.getElementById('detHeroBgA'),B=document.getElementById('detHeroBgB');
    const bg=document.getElementById('detHeroBg');
    const hero=document.getElementById('detHero');
    if(!A||!B||!entries||!entries.length||!hero) return;
    if(bg){bg.classList.add('show');bg.dataset.bd='1';}
    // 控制层挂在 hero 内（在 sheet 上层，能收到触摸事件）
    let _ctl=document.getElementById('cg51HeroCtl');
    if(_ctl){_ctl.remove();}
    _ctl=document.createElement('div');
    _ctl.id='cg51HeroCtl';
    _ctl.className='cg51-hero-ctl';
    hero.appendChild(_ctl);
    // 左右箭头：居中竖排
    let _prev=document.getElementById('cg51HeroPrev'),_next=document.getElementById('cg51HeroNext');
    if(_prev)_prev.remove();if(_next)_next.remove();
    _prev=document.createElement('button');
    _prev.id='cg51HeroPrev';_prev.className='cg51-hero-arrow prev';_prev.innerHTML='&#8249;';
    _ctl.appendChild(_prev);
    _next=document.createElement('button');
    _next.id='cg51HeroNext';_next.className='cg51-hero-arrow next';_next.innerHTML='&#8250;';
    _ctl.appendChild(_next);
    const n=entries.length;
    let _curIdx=0;
    // 海报浏览模式：用户主动切换海报时，自动隐藏标题/简介/播放按钮（纯净看海报），
    // 停手 3.5s 后或点海报空白处自动恢复显示
    let _browseTimer=null;
    function _exitPosterBrowse(){
      clearTimeout(_browseTimer);
      const sh=$('#sheet'); if(sh) sh.classList.remove('cg51-poster-browse');
    }
    function _enterPosterBrowse(){
      const sh=$('#sheet'); if(sh) sh.classList.add('cg51-poster-browse');
      clearTimeout(_browseTimer);
      _browseTimer=setTimeout(_exitPosterBrowse,3500);
    }
    function go(i,fromUser){
      const cur=_bgRot.active==='A'?A:B, nxt=_bgRot.active==='A'?B:A;
      const nextActive=_bgRot.active==='A'?'B':'A';
      const idx=((i%n)+n)%n;
      _curIdx=idx;
      const u=entries[idx];
      // 加载成功才铺图；单张失败保持当前海报，不把裂图/空白铺上
      const probe=new Image();
      probe.onload=function(){
        if(_bgRot.seq!==mySeq)return;
        nxt.style.backgroundImage=`url("${String(u).replace(/"/g,'')}")`;
        nxt.style.opacity='1';cur.style.opacity='0';
        _bgRot.active=nextActive;
        try{ syncDetFrost(u); }catch(eF){}
      };
      probe.onerror=function(){ /* 单张失败：维持当前显示的海报 */ };
      probe.src=u;
      // 更新底部计数
      const cnt=document.getElementById('cg51HeroCount');
      if(cnt) cnt.textContent=(idx+1)+'/'+n;
      // 仅用户主动切换才进入浏览模式；初始 go(0) 保持内容可见
      if(fromUser) _enterPosterBrowse();
    }
    _prev.addEventListener('click',function(e){e.stopPropagation();go(_curIdx-1,true);});
    _next.addEventListener('click',function(e){e.stopPropagation();go(_curIdx+1,true);});
    // 点海报空白处（非箭头、非拖动）：立即恢复标题/简介/播放按钮
    _ctl.addEventListener('click',function(e){
      if(moved){ moved=false; return; }
      if(e.target.closest('.cg51-hero-arrow')) return;
      _exitPosterBrowse();
    });
    // 触摸滑动切换（在 hero 上，不会阻塞页面滚动）
    let sx=0,sy=0,dragging=false,moved=false;
    _ctl.addEventListener('touchstart',function(e){const t=e.touches[0];sx=t.clientX;sy=t.clientY;dragging=true;moved=false;},{passive:true});
    _ctl.addEventListener('touchend',function(e){
      if(!dragging)return;dragging=false;
      const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;
      if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)){moved=true;go(dx<0?_curIdx+1:_curIdx-1,true);}
    });
    _ctl.addEventListener('mousedown',function(e){sx=e.clientX;dragging=true;moved=false;});
    _ctl.addEventListener('mouseup',function(e){
      if(!dragging)return;dragging=false;
      const dx=e.clientX-sx;
      if(Math.abs(dx)>50){moved=true;go(dx<0?_curIdx+1:_curIdx-1,true);}
    });
    // 键盘快捷键
    document.addEventListener('keydown',function(e){
      if(!hero.closest('.sheet.active'))return;
      if(e.key==='ArrowLeft')go(_curIdx-1,true);
      else if(e.key==='ArrowRight')go(_curIdx+1,true);
    });
    go(0);
    // 初始化底部计数
    const cntEl=document.getElementById('cg51HeroCount');
    if(cntEl) cntEl.textContent='1/'+n;
    _cg51HeroRot.seq=mySeq;
    const sheet=$('#sheet');
    if(sheet){
      sheet.classList.remove('cg51-poster-browse');   // 重新打开详情：内容默认可见
      const _obs=new MutationObserver(function(){
        if(!sheet.classList.contains('active')){
          _initCg51HeroCarousel._inited=false;
          _obs.disconnect();
          _exitPosterBrowse();   // 离开详情：清掉浏览态与定时器
        }
      });
      _obs.observe(sheet,{attributes:true,attributeFilter:['class']});
    }
  }catch(e){}
}
function setBackdrops(entries){
  stopBgRotation();   // 自增 seq，作废上一批所有游离回调
  const mySeq=_bgRot.seq;
  const A=document.getElementById('detHeroBgA'),B=document.getElementById('detHeroBgB');
  if(!A||!B||!entries||!entries.length)return;
  const pos=window.innerWidth>=window.innerHeight?'center 12%':'center 28%';   // 横版偏上、竖版海报居中偏上
  A.style.backgroundPosition=pos;B.style.backgroundPosition=pos;
  // 第一张：预加载后一次到位，避免多次换图闪烁
  _bgProgressiveSet(A,entries[0],mySeq);
  if(B.style.opacity!=='0') B.style.opacity='0';
  _bgRot.active='A';
  if(entries.length>1){
    let idx=0;
    _bgRot.timer=setInterval(()=>{
      idx=(idx+1)%entries.length;
      const cur=_bgRot.active==='A'?A:B, nxt=_bgRot.active==='A'?B:A;
      const nextActive=_bgRot.active==='A'?'B':'A';
      // 预加载下一张 thumb，加载完交叉淡入；full 在 nxt 显示后后台替换
      const entry=entries[idx];
      const thumbUrl=entry&&entry.thumb?entry.thumb:(typeof entry==='string'?entry:'');
      _bgPreload(thumbUrl,mySeq,u=>{
        nxt.style.backgroundImage=`url("${u}")`;
        nxt.style.opacity='1';cur.style.opacity='0';
        _bgRot.active=nextActive;
        // 切换完成后后台替换高清图
        const fullUrl=entry&&entry.full?entry.full:u;
        if(fullUrl&&fullUrl!==u) _bgPreload(fullUrl,mySeq,fu=>{ nxt.style.backgroundImage=`url("${fu}")`; });
      });
    },6500);
  }
}
// TMDB 类型(genre) ID→中文名（合并 movie 与 tv 两套），用于标题下方的影视类型标签
const TMDB_GENRES={28:'动作',12:'冒险',16:'动画',35:'喜剧',80:'犯罪',99:'纪录',18:'剧情',10751:'家庭',14:'奇幻',36:'历史',27:'恐怖',10402:'音乐',9648:'悬疑',10749:'爱情',878:'科幻',10770:'电视电影',53:'惊悚',10752:'战争',37:'西部',10759:'动作冒险',10762:'儿童',10763:'新闻',10764:'真人秀',10765:'科幻奇幻',10766:'肥皂剧',10767:'脱口秀',10768:'战争政治'};
const TMDB_COUNTRY_ZH={
  CN:'中国',HK:'中国香港',TW:'中国台湾',US:'美国',GB:'英国',JP:'日本',KR:'韩国',
  FR:'法国',DE:'德国',IT:'意大利',ES:'西班牙',RU:'俄罗斯',IN:'印度',TH:'泰国',
  CA:'加拿大',AU:'澳大利亚',NZ:'新西兰',BR:'巴西',MX:'墨西哥',AR:'阿根廷',
  SE:'瑞典',NO:'挪威',DK:'丹麦',FI:'芬兰',NL:'荷兰',BE:'比利时',CH:'瑞士',
  AT:'奥地利',PL:'波兰',CZ:'捷克',IE:'爱尔兰',PT:'葡萄牙',GR:'希腊',TR:'土耳其',
  ID:'印尼',MY:'马来西亚',SG:'新加坡',PH:'菲律宾',VN:'越南',PH:'菲律宾',
  ZA:'南非',EG:'埃及',IL:'以色列',SA:'沙特',AE:'阿联酋',UA:'乌克兰',
  HU:'匈牙利',RO:'罗马尼亚',BG:'保加利亚',HR:'克罗地亚',RS:'塞尔维亚',
  IR:'伊朗',IQ:'伊拉克',PK:'巴基斯坦',BD:'孟加拉',LK:'斯里兰卡',NP:'尼泊尔',
  KH:'柬埔寨',LA:'老挝',MM:'缅甸',MN:'蒙古',KZ:'哈萨克斯坦',UZ:'乌兹别克斯坦',
  PE:'秘鲁',CL:'智利',CO:'哥伦比亚',VE:'委内瑞拉',CU:'古巴',PR:'波多黎各',
  IS:'冰岛',LU:'卢森堡',MC:'摩纳哥',MT:'马耳他',CY:'塞浦路斯',EE:'爱沙尼亚',
  LV:'拉脱维亚',LT:'立陶宛',SK:'斯洛伐克',SI:'斯洛文尼亚',GE:'格鲁吉亚',AM:'亚美尼亚',
  BY:'白俄罗斯',MD:'摩尔多瓦',AL:'阿尔巴尼亚',BA:'波黑',MK:'北马其顿',ME:'黑山',
  NG:'尼日利亚',KE:'肯尼亚',MA:'摩洛哥',TN:'突尼斯',DZ:'阿尔及利亚',GH:'加纳',
  XX:'未知'
};
function tmdbCountryZh(code){
  if(!code) return '';
  const c=String(code).toUpperCase();
  return TMDB_COUNTRY_ZH[c]||c;
}
/** 详情页标签：年份 · 地区 · 类型（类型最多 3 个） */
async function tmdbGenresText(title,year){
  const item=await tmdbMatchCached(title,year);
  if(!item) return '';
  const parts=[];
  // 年份：优先入参，否则 TMDB 日期
  let y=year?String(year).slice(0,4):'';
  if(!/^(19|20)\d{2}$/.test(y)){
    y=String(item.release_date||item.first_air_date||'').slice(0,4);
  }
  if(/^(19|20)\d{2}$/.test(y)) parts.push(y);
  // 地区：origin_country / production_countries；搜索结果常缺省时再拉详情一次
  let codes=[];
  if(Array.isArray(item.origin_country)&&item.origin_country.length) codes=item.origin_country.slice();
  else if(Array.isArray(item.production_countries))
    codes=item.production_countries.map(c=>c&&(c.iso_3166_1||c)).filter(Boolean);
  if(!codes.length && item.id){
    try{
      let type=item.media_type;
      if(type!=='movie'&&type!=='tv')
        type=item.release_date&&!item.first_air_date?'movie':(item.first_air_date?'tv':'movie');
      const d=await tmdbJSON(`${TMDB_API}/${type}/${item.id}?api_key=${TMDB_KEY}&language=zh-CN`);
      if(d){
        if(Array.isArray(d.origin_country)&&d.origin_country.length) codes=d.origin_country.slice();
        else if(Array.isArray(d.production_countries))
          codes=d.production_countries.map(c=>c&&c.iso_3166_1).filter(Boolean);
        if(!/^(19|20)\d{2}$/.test(y)){
          const dy=String(d.release_date||d.first_air_date||'').slice(0,4);
          if(/^(19|20)\d{2}$/.test(dy)){ y=dy; parts.unshift(y); }
        }
      }
    }catch(e){}
  }
  const regions=[...new Set(codes.map(tmdbCountryZh).filter(Boolean))].slice(0,2);
  if(regions.length) parts.push(regions.join('/'));
  // 类型
  if(Array.isArray(item.genre_ids)){
    const gs=item.genre_ids.map(id=>TMDB_GENRES[id]).filter(Boolean).slice(0,3);
    if(gs.length) parts.push(...gs);
  }
  return parts.join(' · ');
}
/* TMDB 详情元数据：主演/导演/年份/地区/类型/简介/评分 → 补全播放页 */
const _tmdbMetaCache=new Map();
async function tmdbDetailMeta(title,year){
  const key=String(title||'')+'|'+(year||'');
  if(_tmdbMetaCache.has(key)) return _tmdbMetaCache.get(key);
  const p=(async()=>{
    try{
      const item=await tmdbMatchCached(title,year);
      if(!item||!item.id) return null;
      let type=item.media_type;
      if(type!=='movie'&&type!=='tv')
        type=item.release_date&&!item.first_air_date?'movie':(item.first_air_date?'tv':'movie');
      const d=await tmdbJSON(`${TMDB_API}/${type}/${item.id}?api_key=${TMDB_KEY}&language=zh-CN&append_to_response=credits`);
      if(!d) return null;
      const credits=d.credits||{};
      const cast=(credits.cast||[]).slice(0,8).map(c=>c&&c.name).filter(Boolean);
      const directors=(credits.crew||[]).filter(c=>c&&(c.job==='Director'||c.job==='导演')).map(c=>c.name).filter(Boolean);
      // 电视剧用 created_by 兜底
      if(!directors.length && Array.isArray(d.created_by))
        d.created_by.forEach(c=>{ if(c&&c.name) directors.push(c.name); });
      let y=year?String(year).slice(0,4):'';
      if(!/^(19|20)\d{2}$/.test(y))
        y=String(d.release_date||d.first_air_date||'').slice(0,4);
      const areas=[];
      if(Array.isArray(d.origin_country)) areas.push(...d.origin_country.map(tmdbCountryZh).filter(Boolean));
      if(Array.isArray(d.production_countries))
        d.production_countries.forEach(c=>{ const n=tmdbCountryZh(c&&c.iso_3166_1); if(n&&areas.indexOf(n)<0) areas.push(n); });
      const genres=(d.genres||[]).map(g=>g&&g.name).filter(Boolean);
      return {
        actor:cast.join(','),
        director:directors.slice(0,3).join(','),
        year:/^(19|20)\d{2}$/.test(y)?y:'',
        area:areas.slice(0,2).join('/'),
        cls:genres.slice(0,4).join(','),
        typeName:genres[0]||'',
        tag:genres.join(','),
        desc:clean(d.overview||''),
        score:d.vote_average?String(Math.round(d.vote_average*10)/10):'',
        title:clean(d.title||d.name||'')
      };
    }catch(e){ return null; }
  })();
  _tmdbMetaCache.set(key,p);
  return p;
}
function mergePlayMeta(siteMeta, tmdbMeta, item){
  siteMeta=siteMeta||{}; tmdbMeta=tmdbMeta||{}; item=item||{};
  const pick=(...vals)=>{
    for(const v of vals){
      const s=String(v==null?'':v).trim();
      if(s) return s;
    }
    return '';
  };
  return {
    actor:pick(siteMeta.actor, item.actor, tmdbMeta.actor),
    director:pick(siteMeta.director, item.director, tmdbMeta.director),
    year:pick(siteMeta.year, item.year, tmdbMeta.year),
    area:pick(siteMeta.area, item.area, tmdbMeta.area),
    lang:pick(siteMeta.lang, item.lang, tmdbMeta.lang),
    cls:pick(siteMeta.cls, siteMeta.typeName, item.cls, tmdbMeta.cls),
    typeName:pick(siteMeta.typeName, siteMeta.cls, item.cls, tmdbMeta.typeName, tmdbMeta.cls),
    tag:pick(siteMeta.tag, item.tag, tmdbMeta.tag),
    remarks:pick(siteMeta.remarks, item.remarks, item.remark),
    score:pick(siteMeta.score, item.score, tmdbMeta.score),
    desc:pick(siteMeta.desc, item.desc, tmdbMeta.desc),
    siteName:pick(
      siteMeta.siteName,
      item.siteName,
      (item.siteId&&typeof SITES!=='undefined'&&(SITES.find(s=>s.id===item.siteId)||{}).name),
      siteMeta.from
    )
  };
}
// ===== TMDB 官方更新状态（连载中/已完结/更新至第N集），取代原先的「N条资源」角标 =====
const tmdbStatusCache=new Map();
async function tmdbStatusText(title,year){
  const key=tmdbCleanTitle(title)+'|'+(year||'');
  if(!tmdbCleanTitle(title))return null;
  if(tmdbStatusCache.has(key))return tmdbStatusCache.get(key);
  const p=(async()=>{
    try{
      const item=await tmdbMatchCached(title,year);
      if(!item||!item.id)return null;
      // 以 media_type 为准；缺省时用 release_date / first_air_date 推断，避免电影被当成剧集刷「更新至第N集」
      let type=item.media_type;
      if(type!=='movie'&&type!=='tv'){
        type=item.release_date&&!item.first_air_date?'movie':(item.first_air_date?'tv':'movie');
      }
      const url=`${TMDB_API}/${type}/${item.id}?api_key=${TMDB_KEY}&language=zh-CN`;
      const d=await tmdbJSON(url);
      // 电影：不显示「xx年已上映」类角标
      if(type==='movie') return null;
      // 剧集：统一简写「更至N集」，不省略
      if(d.in_production && (d.status==='Returning Series'||d.status==='In Production')){
        const last=d.last_episode_to_air;
        return last&&last.episode_number?('更至'+last.episode_number+'集'):'连载中';
      }
      if(d.status==='Ended'||d.status==='Canceled')return '已完结';
      // 其它剧集状态：若有最新集数仍用更至N集
      try{
        const last=d.last_episode_to_air;
        if(last&&last.episode_number) return '更至'+last.episode_number+'集';
      }catch(e){}
      return d.status?tmdbStatusZh(d.status):null;
    }catch(e){return null}
  })();
  tmdbStatusCache.set(key,p);
  return p;
}
function tmdbStatusZh(s){
  // 电影「已上映」不展示；剧集保留连载/完结
  return ({Released:null,'Post Production':null,Planned:null,
    'In Production':'连载中',Rumored:null,'Returning Series':'连载中',
    Ended:'已完结',Canceled:'已完结'})[s]||null;
}
/** 统一剧集更新文案：更新至第7集 / 更新至07 / 第12集 → 更至12集；电影已上映类清空 */
function formatCardStatus(raw){
  let s=String(raw||'').trim();
  if(!s) return '';
  // 电影上映类：不显示
  if(/(?:19|20)\d{2}\s*已上映|已上映|待映|即将上映/.test(s) && !/集|季|话|回/.test(s)) return '';
  if(/^已上映$/.test(s)) return '';
  // 更新至第N集 / 更新至N集 / 更至第N集 / 第N集 → 更至N集
  let m=s.match(/(?:更新至|更至|更新)?\s*第?\s*(\d{1,4})\s*集/);
  if(m) return '更至'+parseInt(m[1],10)+'集';
  m=s.match(/(?:更新至|更至|更新)\s*第?\s*([一二三四五六七八九十百零〇两\d]+)\s*集/);
  if(m){
    const n=parseInt(m[1],10);
    if(!isNaN(n)) return '更至'+n+'集';
    return '更至'+m[1]+'集';
  }
  // 完结保留简短
  if(/已完结|完结/.test(s) && !/集/.test(s)) return '已完结';
  return s;
}
// 站源内容（标题/链接/资源等）保持不变，只异步替换卡片封面图
// ===== 封面兜底链：原图正常则保留；缺图/裂图才依次尝试 TMDB → 站源详情页大图 → 占位 =====
const _posterAltHost=(u)=> u.indexOf('://image.tmdb.org')!==-1 ? u.replace('://image.tmdb.org','://images.tmdb.org')
                  : u.indexOf('://images.tmdb.org')!==-1 ? u.replace('://images.tmdb.org','://image.tmdb.org') : u;
// 预加载 url，成功才把第 i 张卡封面换成它；href 防止异步返回时卡片已被新列表替换
function _posterHrefKey(h){
  try{
    h=String(h||'').trim();
    if(!h) return '';
    // 只比路径主体，忽略协议/域名/query 顺序差异
    const u=h.replace(/^https?:\/\//i,'').replace(/[?#].*$/,'').replace(/\/+$/,'');
    return u.toLowerCase();
  }catch(e){ return String(h||''); }
}
function posterTrySet(i,url,href){
  return new Promise(resolve=>{
    if(!url){resolve(false);return}
    const want=_posterHrefKey(href);
    const getCard=()=>{
      const c=content.querySelector(`.card[data-i="${i}"]`);
      if(!c) return null;
      // 分类切换后 data-i 会复用：必须对上 href，防止旧 TMDB 结果贴到新卡（海报串位）
      if(want){
        const got=_posterHrefKey(c.getAttribute('data-href')||'');
        if(got && got!==want) return null;
      }
      return c;
    };
    if(!getCard()){resolve(false);return}
    const probe=new Image();let triedAlt=false;
    let probeUrl=url;
    let rp='no-referrer';
    try{
      if(/chigua\.media/i.test(String(url||''))){
        if(typeof chigua57GateUrl==='function') probeUrl=chigua57GateUrl(url,'image/*,*/*')||url;
        rp='origin';
      }
    }catch(e){}
    probe.referrerPolicy=rp;
    probe.onload=()=>{
      const card=getCard(); if(!card){resolve(false);return}
      const poster=card.querySelector('.poster'); if(!poster){resolve(false);return}
      let img=poster.querySelector('img');
      if(img){
        img.src=probe.src;img.style.display='';img.style.opacity='1';img.classList.add('loaded');
        try{ if(img.getAttribute('data-cg57-src')) img.setAttribute('data-cg57-done','1'); }catch(e){}
      }else{
        img=document.createElement('img');
        img.loading='lazy';img.referrerPolicy=rp;
        img.src=probe.src;img.classList.add('loaded');
        poster.insertBefore(img,poster.firstChild);
      }
      const noimg=poster.querySelector('.noimg'); if(noimg)noimg.remove();
      resolve(true);
    };
    probe.onerror=()=>{ if(!triedAlt){triedAlt=true;const a=_posterAltHost(url);if(a!==url){probe.src=a;return}} resolve(false) };
    probe.src=probeUrl;
  });
}
// 二级兜底：到该卡对应站源的详情页抓大图
async function posterFromDetail(v){
  const src=(v&&v.sources&&v.sources[0])||v;
  if(!src||!src.href)return'';
  const s=SITES.find(x=>x.id===src.siteId)||site();
  const r=await get(s,src.href),d=doc(r.html);
  const el=d.querySelector('.module-info-poster img,.detail-pic img,.module-item-pic img,img');
  if(!el)return'';
  let pic=el.getAttribute('data-original')||el.getAttribute('data-src')||el.getAttribute('src')||'';
  pic=imgUrl(pic); if(!pic)return'';
  pic=abs(r.base,pic);
  if(isWeakPic(pic))return '';
  return pic===v.pic ? '' : pic;      // 与已失败的列表图相同就不必再试
}
// 对第 i 张卡执行兜底链（自带去重，避免重复触发）
async function posterFallback(i){
  const poster=content.querySelector(`.card[data-i="${i}"] .poster`);
  if(!poster||poster.dataset.fb)return; poster.dataset.fb='1';
  const v=(last||[])[i]; if(!v||!v.title)return;
  // 黄果：只用站源封面，失败也不用 TMDB（会货不对板）
  if(v._noTmdb || v.siteId==='huangguoai' || v.siteId==='flickreels' || v.siteId==='jinguo' || v.siteId==='cg57' || v.siteId==='huangdou' || v.siteId==='madou' || v.siteId==='badnews' || (v.href&&(String(v.href).indexOf('huangguoai://')===0||String(v.href).indexOf('__removed_mj://')===0||String(v.href).indexOf('__removed_hg://')===0||String(v.href).indexOf('huangdou://')===0||String(v.href).indexOf('flickreels://')===0||String(v.href).indexOf('jinguo://')===0||String(v.href).indexOf('chigua57://')===0))){
    const sitePic=(v._sitePic||v.pic||v._hgPosterEnc||'').trim();
    if(sitePic && !isWeakPic(sitePic)){
      try{
        // 黄果封面是 AES 加密图，必须先解密再贴
        if(v.siteId==='huangguoai'||v._hgEncCover||(v.href&&String(v.href).indexOf('huangguoai://')===0)){
          if(typeof huangguoaiHydrateCovers==='function'){
            huangguoaiHydrateCovers([v], i);
          }else if(typeof huangguoaiDecryptCover==='function'){
            const u=await huangguoaiDecryptCover(sitePic);
            if(u) await posterTrySet(i, u, v.href);
          }
        }else{
          await posterTrySet(i, sitePic, v.href);
        }
      }catch(e){}
    }
    return;
  }
  try{
    let u=null;
    try{
      const bundle=await resolvePosterBundle(v.title||'','',null);
      if(bundle){
        attachPosterBundle(v, bundle);
        u=bundle.list||'';
      }
    }catch(e){}
    if(!u){ try{ u=await tmdbPosterSimple(v.title||'',''); }catch(e){} }
    if(u) await posterTrySet(i,u,v.href);
  }catch(e){}
}
window._posterOk=function(img){
  if(!img||img.dataset.failed||img.dataset.ok)return;
  if(img.naturalWidth&&img.naturalHeight&&img.naturalWidth<50&&img.naturalHeight<50){window._posterFail(img);return}
  img.dataset.ok='1';
  // 列表卡海报加载成功 → 写回条目，供详情/播放页复用（全站源通用）
  try{
    const card=img.closest('.card, .list-row');
    if(!card) return;
    const src=String(img.currentSrc||img.src||'').trim();
    if(!src||/^data:image\/(?:gif|svg)/i.test(src)) return;
    if(typeof isWeakPic==='function'&&isWeakPic(src)) return;
    let item=null;
    const di=card.getAttribute('data-i');
    if(di!=null&&di!==''&&typeof last!=='undefined'&&Array.isArray(last)){
      const idx=+di;
      if(idx>=0&&last[idx]) item=last[idx];
    }
    if(!item){
      const href=card.getAttribute('data-href')||'';
      if(href&&typeof last!=='undefined'&&Array.isArray(last)){
        item=last.find(function(x){return x&&(x.href===href||(typeof _posterHrefKey==='function'&&_posterHrefKey(x.href)===_posterHrefKey(href)));})||null;
      }
    }
    if(item){
      if(typeof stampItemPoster==='function') stampItemPoster(item, src);
      else { item._playPic=src; if(!item.pic) item.pic=src; }
      item._listPic=src;
    }
  }catch(e){}
};
window._posterFail=function(img){
  if(!img||img.dataset.failed)return;
  // 黄果加密封面：等解密，不立刻占位/TMDB
  if(img.getAttribute('data-hg-poster') && img.getAttribute('data-hg-done')!=='1') return;
  // 吃瓜：等 Referer 代理，禁止立刻换成「溜溜」（否则封面先出再闪掉）
  if(img.getAttribute('data-cg51-src') && img.dataset.cg51Done!=='1' && !img.getAttribute('src')) return;
  if(img.getAttribute('data-cg57-src') && img.getAttribute('data-cg57-done')!=='1'){
    img.style.opacity='0';
    try{ if(typeof chigua57HydrateCovers==='function') setTimeout(function(){ chigua57HydrateCovers(img.closest('.card')||document); }, 40); }catch(e){}
    return;
  }
  img.dataset.failed='1';
  const card=img.closest('.card'); if(!card)return;
  const poster=card.querySelector('.poster'); if(!poster)return;
  img.style.display='none';
  if(!poster.querySelector('.noimg')){const ph=document.createElement('div');ph.className='noimg';ph.textContent='溜溜';poster.insertBefore(ph,poster.firstChild)}
  const i=parseInt(card.dataset.i);
  if(!isNaN(i))posterFallback(i);
};
let _posterEnhGen=0;
async function enhanceGridPosters(list, startOffset){
  // 与详情页同一套 TMDB 匹配；代际号防止切分类后旧结果串贴到新卡
  if(!list||!list.length)return;
  const gen=++_posterEnhGen;
  const base=startOffset|0;
  const CONCURRENCY=5;
  let idx=0;
  function stillValid(){ return gen===_posterEnhGen; }
  function applyStatus(i,text,href){
    if(!stillValid())return;
    const card=content.querySelector(`.card[data-i="${i}"]`);
    if(!card)return;
    if(href){
      const want=_posterHrefKey(href);
      const got=_posterHrefKey(card.getAttribute('data-href')||'');
      if(want && got && want!==got) return;
    }
    const badge=card.querySelector('.source-badge');
    if(!badge||!text)return;
    let t=text;
    try{ t=formatCardStatus(text)||''; }catch(e){}
    if(!t){ badge.textContent=''; badge.classList.remove('show'); return; }
    badge.textContent=t;
    badge.classList.add('show');
  }
  async function worker(){
    while(idx<list.length){
      if(!stillValid()) return;
      const local=idx++;
      const i=base+local;
      const v=list[local];
      if(!v||!v.title)continue;
      const hasOwnPic = !!(v.pic && !isWeakPic(v.pic));
      // 黄果等短剧站自带封面，无需也不应走 TMDB 补图（会匹配到无关影视）
      if(v._noTmdb || ['huangguoai','cg57','huangdou','madou','badnews','xsite','bat','peach','missav'].indexOf(v.siteId)>=0 || (v.href&&(/^(huangguoai|hongguo|huangdou|manju|chigua57|madou|bat|peach|missav):\/\//i.test(String(v.href))||/57cg4\.com\/events\//i.test(String(v.href))))){
        continue;
      }
      // 无论有没有站源图，都解析一次 TMDB 并挂到条目上，供详情页直接复用
      try{
        let y='';
        try{ y=extractYear(v)||extractYearStrict(v)||''; }catch(e){}
        const bundle=await resolvePosterBundle(v.title||'', y, extractRegionHint(v));
        if(!stillValid()) return;
        if(bundle){
          attachPosterBundle(v, bundle);
          // 无有效站源图时才替换卡片图；有站源图也保留 _tmdb* 给详情
          if(!hasOwnPic && bundle.list){
            if(await posterTrySet(i, bundle.list, v.href)) v.pic=bundle.list;
          }
        }
      }catch(e){}
      if(!stillValid()) return;
      try{
        const st=await tmdbStatusText(v.title, extractYear(v));
        if(st) applyStatus(i,st,v.href);
      }catch(e){}
    }
  }
  await Promise.all(Array.from({length:Math.min(CONCURRENCY,list.length)},worker));
}
// 复制链接工具
async function copyText(text){
  try{await navigator.clipboard.writeText(text);alert('链接已复制！')}catch(e){alert('复制失败，请手动复制：'+text)}
}
// 探测一张卡点进去到底有没有网盘：抓详情页 HTML，跑网盘域名正则。
// 返回 {ok:是否成功抓到详情, has:是否含网盘链接}。最多查前 3 个源，命中即停。
const _PAN_TEST=/https?:\/\/(?:[\w.-]*\.)?(?:pan\.baidu\.com|pan\.quark\.cn|drive\.uc\.cn|aliyundrive\.com|alipan\.com|aliyunpan\.com|cloud\.189\.cn|115\.com|115cdn\.[a-z0-9]+|123[a-z0-9]*\.(?:com|cn|net)|caiyun\.139\.com|pan\.xunlei\.com|mypikpak\.com|lanzou[a-z]*\.[a-z]+|feijipan\.com)\//i;
const _panProbeCache=new Map();   // 按 href 缓存探测结果，避免和详情页打开重复抓
async function probePan(v){
  // 在线播放站（麻豆/Jable/123AV/Pornhub/XNXX 等）详情里没有网盘链接，
  // 不能按「无网盘空卡」隐藏，否则聚合搜索结果会被误杀
  try{
    const _so=SITES.find(x=>x.id===(v&&v.siteId));
    if((_so&&_so.onlineOnly)||(v&&(v._online||v._miss||v._jable||v._av123||v._pornhub||v._xnxx||v._xhamster))) return {ok:true,has:true};
  }catch(e){}
  const sources=(v.sources||[v]).slice(0,3);
  let anyOk=false;
  for(const src of sources){
    const ck=src.href;
    if(ck&&_panProbeCache.has(ck)){ if(_panProbeCache.get(ck)) return {ok:true,has:true}; anyOk=true; continue; }
    try{
      const s=SITES.find(x=>x.id===src.siteId)||site();
      const r=await get(s,src.href,8,true);
      anyOk=true;
      const RAW=(r.html||'').replace(/\\\//g,'/');
      const hit=_PAN_TEST.test(RAW)
        || /data-k\s*=|\/go\.php\?k=|class=[\"'][^\"']*res-it/i.test(RAW);
      if(ck)_panProbeCache.set(ck,hit);
      if(hit)return {ok:true,has:true};
    }catch(e){ if(ck)_panProbeCache.set(ck,false); }
  }
  return {ok:anyOk,has:false};
}
// 搜索后台验证：把「确认抓到了详情、但里面没有任何网盘链接」的空卡淡出隐藏。
// 抓取失败/超时的卡一律保留，不冤枉。gen 用于在用户离开搜索后及时停止。
async function verifyAndHideEmpty(list,gen){
  const CONC=6;   // 验证在搜索请求结束后才跑，此时桥接空闲，可放开并发加快隐藏
  let idx=0;
  async function worker(){
    while(idx<list.length){
      const i=idx++;
      if(gen!==_searchGen)return;
      const v=list[i];
      if(!v)continue;
      let res;
      try{res=await probePan(v)}catch(e){res={ok:false,has:false}}
      if(gen!==_searchGen)return;
      if(res.ok&&!res.has){
        const card=content.querySelector(`.card[data-i="${i}"]`);
        if(card){
          card.style.transition='opacity .3s';
          card.style.opacity='0';
          setTimeout(()=>{if(card&&card.parentNode)card.style.display='none'},300);
        }
      }
    }
  }
  await Promise.all(Array.from({length:CONC},worker));
}
async function resolveGoPhpUrl(u, goK, baseOrigin){
  try{
    let k=goK||'';
    if(!k){
      const m=String(u||'').match(/[?&]k=([^&]+)/i);
      if(m) k=decodeURIComponent(m[1]);
    }
    if(!k) return u;
    let origin=baseOrigin||'';
    if(!origin){
      try{ origin=new URL(u).origin; }catch(e){}
    }
    if(!origin) origin='https://v.time1080.xyz';
    origin=origin.replace(/\/+$/,'');
    const jurl=origin+'/go.php?json=1&k='+encodeURIComponent(k);
    try{
      const body=await req(jurl,5,true);
      let j=body;
      if(typeof body==='string'){
        const t=body.trim();
        try{ j=JSON.parse(t); }
        catch(e1){
          const m=t.match(/\{[\s\S]*?"url"\s*:\s*"[^"]+"[\s\S]*?\}/);
          if(m){ try{ j=JSON.parse(m[0]); }catch(e2){ j=null; } }
          else j=null;
        }
      }
      if(j&&j.url) return j.url;
      if(j&&j.magnet) return (String(j.magnet).startsWith('magnet:')?j.magnet:'magnet:'+j.magnet);
    }catch(eJson){}
    // JSON 失败：再请求 go.php 普通跳转页，从 HTML 里捞 Location / 真实网盘域名
    try{
      const page=await req(origin+'/go.php?k='+encodeURIComponent(k),5,true);
      const t=String(page||'');
      let m=t.match(/https?:\/\/(?:[\w.-]*\.)?(?:pan\.quark\.cn|pan\.baidu\.com|www\.aliyundrive\.com|www\.alipan\.com|aliyundrive\.com|alipan\.com|pan\.xunlei\.com|115\.com|115cdn\.[a-z0-9]+|cloud\.189\.cn|drive\.uc\.cn|mypikpak\.com)\/[A-Za-z0-9\-_/?=&%.#~+]*/i);
      if(m) return m[0].replace(/&amp;/g,'&').replace(/[，。、）)]+$/,'');
      m=t.match(/content=["']\s*0\s*;\s*url=([^"']+)/i);
      if(m) return m[1].trim();
    }catch(ePage){}
  }catch(e){}
  return u;
}
/* 宅男：按网盘类型各取 perPlat 条，优先夸克/百度/UC/123，合计最多 maxTotal */
function pickZhainanByPlat(list, perPlat, maxTotal){
  perPlat=perPlat||2; maxTotal=maxTotal||8;
  const order=['quark','baidu','uc','123','ali','xunlei','115','tianyi','pikpak','mobile','other','magnet'];
  const norm=p=>{
    let k=String((p&&(p._plat||p.type))||'').toLowerCase();
    if(!k&&p&&p.url) k=panColorKey(p.url);
    k=String(k||'other').toLowerCase();
    if(k==='aliyun'||k==='alipan'||k==='阿里') k='ali';
    if(k==='p115'||k==='115') k='115';
    if(k==='p123'||k==='123') k='123';
    if(k==='夸克') k='quark';
    if(k==='百度') k='baidu';
    if(k==='uc'||k==='UC') k='uc';
    if(k==='迅雷') k='xunlei';
    if(k==='磁力') k='magnet';
    return k;
  };
  const by=new Map();
  (list||[]).forEach(p=>{
    if(!p) return;
    const plat=norm(p);
    if(!by.has(plat)) by.set(plat,[]);
    const arr=by.get(plat);
    if(arr.length<perPlat) arr.push(p);
  });
  const out=[], used=new Set();
  for(const plat of order){
    for(const p of (by.get(plat)||[])){
      if(out.length>=maxTotal) break;
      out.push(p); used.add(p);
    }
    if(out.length>=maxTotal) break;
  }
  if(out.length<maxTotal){
    for(const p of (list||[])){
      if(!p||used.has(p)) continue;
      out.push(p); used.add(p);
      if(out.length>=maxTotal) break;
    }
  }
  return out;
}
/* 批量把 go.php 中转链解析成真实网盘地址（并发有限，避免拖垮桥接） */
function zhainanDisplayName(p, filmTitle){
  const PLAT_ZH={quark:'夸克',baidu:'百度',ali:'阿里',aliyun:'阿里',alipan:'阿里',xunlei:'迅雷','115':'115','123':'123',tianyi:'天翼',uc:'UC',mobile:'移动',magnet:'磁力',pikpak:'PikPak',other:'网盘'};
  let type=p.type||'';
  if(!type||type==='网盘'){
    const plat=String(p._plat||'').toLowerCase();
    type=PLAT_ZH[plat]||panType(p.url||'')||'网盘';
  }
  if(p.url&&!/\/go\.php\?/i.test(p.url)){
    const t2=panType(p.url);
    if(t2&&t2!=='网盘') type=t2;
  }
  let nm=String(p._rawName||'').trim();
  // 去掉站名/盘名噪音；若只剩盘名或空，用影片标题
  nm=nm.replace(/^宅男\s*[·•\-_|]?\s*/,'')
       .replace(/^(夸克|百度|阿里|迅雷|115|123|天翼|UC|移动|磁力|PikPak|网盘|资源)\s*[·•\-_|]?\s*/,'')
       .trim();
  if(!nm || nm===type){
    nm=String(filmTitle||p._filmTitle||'').trim();
    nm=nm.replace(/^宅男\s*[·•\-_|]?\s*/,'').trim();
  }
  // 最后兜底：从旧 name 里抠
  if(!nm){
    nm=String(p.name||'').replace(/^宅男\s*[·•\-_|]?\s*/,'')
      .replace(/^(夸克|百度|阿里|迅雷|115|123|天翼|UC|移动|磁力|PikPak|网盘|资源)\s*[·•\-_|]?\s*/,'')
      .trim();
  }
  return type+(nm?(' · '+nm):'');
}
function isRealPanUrl(u){
  return !!u && !/\/go\.php\?/i.test(u) && /https?:\/\//i.test(u);
}

async function resolveGoPhpBatch(list, baseOrigin, limit){
  limit=limit||8;
  const need=list.filter(p=>p&&(p._goK||/\/go\.php\?/i.test(p.url||'')));
  if(!need.length) return list;
  const slice=need.slice(0, limit);
  const CONC=8;
  let i=0;
  async function worker(){
    while(i<slice.length){
      const idx=i++;
      const p=slice[idx];
      try{
        const real=await resolveGoPhpUrl(p.url, p._goK, baseOrigin);
        if(real&&real!==p.url&&!/\/go\.php\?/i.test(real)){
          p.url=real;
          const t=panType(real);
          if(t&&t!=='网盘') p.type=t;
          try{ p.name=zhainanDisplayName(p, p._filmTitle||''); }catch(eN){}
        }
      }catch(e){}
    }
  }
  await Promise.all(Array.from({length:Math.min(CONC,slice.length)},()=>worker()));
  return list;
}

/* 把 m3u8 内相对分片改成绝对地址（系统播放器对相对路径易 -1004） */
async function gzFetchText(url, hdr){
  try{
    const fm=window.fm||null;
    if(fm&&fm.req){
      const r=await fm.req(url,{method:'GET',headers:hdr||{},responseType:'text',timeout:12});
      return typeof r.body==='string'?r.body:(r.body&&r.body.toString?r.body.toString():'');
    }
  }catch(e){}
  try{
    const r=await fetch(url,{headers:hdr||{},mode:'cors'});
    if(r.ok) return await r.text();
  }catch(e){}
  return '';
}
function gzAbsPlaylist(text, playlistUrl){
  if(!text||text.indexOf('#EXT')===-1) return '';
  let base=playlistUrl;
  try{ base=playlistUrl.replace(/\/[^\/\?]*(\?.*)?$/,'/'); }catch(e){}
  return text.split(/\r?\n/).map(line=>{
    const t=String(line||'').trim();
    if(!t||t.charAt(0)==='#') return line;
    if(/^https?:\/\//i.test(t)) return t;
    try{ return new URL(t, playlistUrl).href; }catch(e){ return base+t.replace(/^\//,''); }
  }).join('\n');
}
/* 优先：风芒本地代理（带 header）；否则绝对地址原链 */
function gzProxyM3u8(url, hdr){
  const enc=encodeURIComponent(url);
  const h=encodeURIComponent(typeof hdr==='string'?hdr:JSON.stringify(hdr||{}));
  // 常见风芒 / TVBox 本地代理形态
  return [
    'http://127.0.0.1:9978/proxy?do=m3u8&url='+enc+'&header='+h,
    'http://127.0.0.1:9978/proxy?do=m3u8&url='+enc,
    url
  ];
}
async function gzPreparePlayUrl(rawUrl, hdr){
  const url=String(rawUrl||'').trim();
  if(!url) return url;
  // 尝试拉 playlist 并绝对化（验证可访问）；真正播放仍用原 url 或代理
  try{
    const txt=await gzFetchText(url, hdr);
    if(txt&&txt.indexOf('#EXT')!==-1){
      // 可访问即可，分片绝对化后的文本暂不直传（dataURI 系统播放器不认）
      const abs=gzAbsPlaylist(txt, url);
      if(abs&&abs.length>20){ /* ok */ }
    }
  }catch(e){}
  return url;
}

let _adult4PlayGuard={key:'',at:0};
function _isAdult4Pan(p){ return !!(p&&(p._jable||p._av123||p._pornhub||p._xnxx||p._xhamster||p._xv||p._eporner||p._youporn||p._spankbang||p._trial||['jable','av123','pornhub','xnxx','xhamster','xv','eporner','youporn','spankbang','sese'].indexOf(p.siteId)>=0)); }
async function playPan(p){
  // ADULT4 防重复起播：新站取链/海报/TMDB 等异步步骤较慢，用户连点或
  // 播放按钮与资源条重复触发会开出两个原生/浏览器播放会话，退出一个
  // 另一个仍在媒体通知里继续播。3 秒内同地址只放行一次。
  if(_isAdult4Pan(p)){
    const _gk=String(p.siteId||'')+'|'+String(p.url||'');
    const _now=Date.now();
    if(_adult4PlayGuard.key===_gk && _now-_adult4PlayGuard.at<3000) return;
    _adult4PlayGuard={key:_gk,at:_now};
  }
  const _playDetailItem=_currentDetailItem;
  if(_currentDetailItem){
    addHistory(_currentDetailItem);
    // 在线分集：记下看到第几集（瓜子/金牌/有 _allEpisodes 的源）
    try{
      const online=!!(p&&(p._online||p._hongguo||p._huangdou||p._huangguoai||p._manju||p._jinpai||p._jg||p._jinguo||p._allEpisodes||p.type==='最高画质'||p.type==='在线'));
      if(online) markHistoryProgress(_currentDetailItem, p);
    }catch(e){}
  }
  let u=p.url||'';
  const filmTitle=(_currentDetailItem&&(_currentDetailItem.title||_currentDetailItem.name))||'';
  const pwd=p.password||p.pwd||'';
  /* 宅男等站：仅当仍是中转链时才解析；详情页已预解析的真实链接直接秒进 */
  if((/\/go\.php\?/i.test(u)||(p._goK&&/\/go\.php\?/i.test(u)))){
    try{
      const real=await Promise.race([
        resolveGoPhpUrl(u, p._goK),
        new Promise(res=>setTimeout(()=>res(u), 4000))
      ]);
      if(real&&!/\/go\.php\?/i.test(real)){ u=real; p.url=real; }
    }catch(e){}
  }
  const fm=window.fm||(await fmReady());
  if(/\/go\.php\?/i.test(u)){
    // 中转链：优先交给原生打开（可跟 302），否则 location 跳转
    let _goPic='';
    try{ _goPic=await ensurePlayPoster(_currentDetailItem||{}, p, filmTitle); }catch(e){ try{ _goPic=resolvePlayPoster(_currentDetailItem||{}, p); }catch(e2){} }
    const _goTitle=(filmTitle||p.title||p.name||'').trim();
    try{ if(fm&&fm.open){ await fm.open(u); return; } }catch(e){}
    try{ if(fm&&fm.play){ try{ await fm.play(u, _goTitle, {pic:_goPic,wallPic:_goPic}); return; }catch(e1){ await fm.play(u, _goTitle); return; } } }catch(e){}
    location.href=u;
    return;
  }
  // 金牌官网页：直接打开（浏览器无签名接口时的兜底）
  if((p._official || p.type==='官网' || /ghw9zwp5\.com\/vod\/play\//i.test(String(u))) && p._jinpaiVodId){
    if(typeof jinpaiOpenOfficial==='function' && jinpaiOpenOfficial(p._jinpaiVodId, p._jinpaiNid||'')) return;
  }
  // 网盘类型绝不走在线分支
  const _isPanType=/夸克|阿里|百度|迅雷|UC|天翼|移动|115|123|pikpak|磁[力链]|quark|aliyun|baidu|xunlei|magnet/i.test(String(p.type||p._plat||''));
  // 在线直链（麻豆 / 瓜子 / 金牌 m3u8）：参考原版，用 vodInline 推海报/片名/线路到原生播放页
  if(!_isPanType && (p._online || p._hongguo || p._huangdou || p._huangguoai || p._manju || p._jinpai || p._flickreels || p.type==='在线' || p.type==='最高画质' || /\.m3u8(\?|$)/i.test(String(u)) || /hg\.920410\.xyz\/api\/play/i.test(String(u)) || /mjapi\.uou\.qzz\.io\/api\/play/i.test(String(u)) || /hd\.920410\.xyz\/api\/play/i.test(String(u)) || /^huangguoai-play:\/\//i.test(String(u)) || /^flickreels-play:\/\//i.test(String(u)))){
    // 黄果：占位链换成即时 m3u8（带时效签名）；有全集则并行解析
    if(p._huangguoai || /^huangguoai-play:\/\//i.test(String(u||''))){
      try{
        const sHg=SITES.find(x=>x.id==='huangguoai')||{apiBase:HUANGGUOAI_API_DEFAULT,name:'黄果'};
        let vid=p._huangguoaiId, ep=p._huangguoaiEp||1;
        const m=String(u||'').match(/^huangguoai-play:\/\/([^\/]+)\/(\d+)/i);
        if(m){ vid=m[1]; ep=parseInt(m[2],10)||1; }
        const all=(p._allEpisodes||[]).filter(e=>e&&(e._huangguoai||/^huangguoai-play:\/\//i.test(String(e.url||''))));
        if(vid && all.length>1){
          await Promise.all(all.map(async function(e){
            try{
              const n=e._huangguoaiEp||((String(e.url||'').match(/\/(\d+)$/)||[])[1])||1;
              const real=await huangguoaiPlayUrl(sHg, e._huangguoaiId||vid, n);
              if(real){ e.url=real; }
            }catch(e1){}
          }));
          if(p.url && all.indexOf(p)>=0) u=p.url;
          else {
            const real=await huangguoaiPlayUrl(sHg, vid, ep);
            if(real){ u=real; p.url=real; }
          }
        }else if(vid){
          const real=await huangguoaiPlayUrl(sHg, vid, ep);
          if(real){ u=real; p.url=real; }
        }
      }catch(eHg){ console&&console.warn&&console.warn('[huangguoai play]',eHg); }
    }
    if(p._shareUrl){
      try{
        const fresh=await madouResolveShare(p._shareUrl);
        if(fresh){ u=fresh; p.url=fresh; }
      }catch(e){}
    }
    u=String(u||'').trim();
    const pure=u.match(/https?:\/\/[^\s$'"]+\.m3u8[^\s$'"]*/i);
    if(pure) u=pure[0];
    // 丢掉误拼进 url 的 @header / 代理前缀
    u=u.split('@')[0].trim();
    if(/127\.0\.0\.1:9978/.test(u)){
      try{ u=decodeURIComponent((u.match(/[?&]url=([^&]+)/)||[])[1]||u); }catch(e){}
    }
    const playTitle=(filmTitle||p.title||p.name||'在线播放').trim();
    const item=_currentDetailItem||{};
    // 海报：统一 resolve + 必要时现拉 TMDB，避免部分片子空封面
    let pic='';
    try{ pic=await ensurePlayPoster(item, p, playTitle); }catch(e){ try{ pic=resolvePlayPoster(item,p); }catch(e2){} }
    const pageUrl=String(item.href||p.pageUrl||'').trim();
    
  // 321AV / rouAV：播放前再解一次真实 m3u8（防止详情缓存过期）
  if(p&&(p._avcms||p.siteId==='av321'||p.siteId==='rouav'||p.siteName==='321AV'||p.siteName==='rouAV')){
    try{
      let url=String(p.url||'');
      const need= !url || /avcms-play:\/\//i.test(url) || /\/vodplay\//i.test(url) || p._official;
      if(need && pageUrl){
        let sAv=null;
        if(p.siteId==='rouav'||p.siteName==='rouAV'||/rou123\./i.test(String(pageUrl||''))) sAv=SITES.find(x=>x.id==='rouav');
        else if(p._av321||p.siteId==='av321'||/321av\.net/i.test(String(pageUrl||''))) sAv={id:'av321',name:'321AV',domains:['https://321av.net'],type:'avcms'};
        else sAv=SITES.find(x=>x.id==='rouav')||{id:'av321',name:'321AV',domains:['https://321av.net'],type:'avcms'};
        if(sAv&&typeof avcmsExtractPlay==='function'){
          const real=await avcmsExtractPlay(sAv, pageUrl);
          if(real){ p.url=real; u=real; p._online=true; p._official=false; }
        }
      }
    }catch(eAvp){ try{console.warn('[avcms play]',eAvp)}catch(e2){} }
  }
  // OKXXX / 里番：播放前刷新签名 mp4
  if(p&&(p._91porn||p.siteId==='okxxx'||p.siteName==='91Porn'||p.siteName==='OKXXX'||/91porn\.com/i.test(String(pageUrl||'')+String(u||'')))){
    try{
      if(pageUrl && typeof porn91ExtractPlay==='function'){
        const s91=SITES.find(x=>x.id==='okxxx')||{id:'okxxx',domains:['https://91porn.com','https://www.91porn.com']};
        const r91=await get(s91, pageUrl, 10, true);
        const real=porn91ExtractPlay(r91&&r91.html||'');
        if(real){ p.url=real; u=real; p._online=true; p._91porn=true; }
      }
    }catch(e91){ try{console.warn('[91porn play]',e91)}catch(e2){} }
  }
  if(p&&(p._rou07||p.siteId==='rou07'||p.siteName==='肉视频')){
    try{
      const id=p._rou07Id||(_currentDetailItem&&_currentDetailItem._rou07Id)||((pageUrl||'').match(/\/v\/([a-z0-9]+)/)||[])[1]||'';
      let api='';
      if(u && /\/api\/hls\//i.test(String(u))) api=String(u);
      else if(u && /\/hls\/[a-z0-9]+/i.test(String(u)) && /\.jpg(\?|$)/i.test(String(u))){ /* 已是最终伪装 m3u8 */ p._online=true; p._rou07=true; }
      else if(id) api='https://rou07.com/api/hls/'+id;
      else if(pageUrl){
        const r=await get({id:'rou07',domains:['https://rou07.com']}, pageUrl, 14, true);
        const real=await rou07ExtractPlay(r&&r.html||'', pageUrl, id);
        if(real){ p.url=real; u=real; p._online=true; p._official=false; p._rou07=true; }
      }
      if(api){
        const finalUrl=await rou07ResolveHlsUrl(api);
        p.url=finalUrl||api; u=p.url; p._online=true; p._official=false; p._rou07=true;
      }
      // 永不打开网页
    }catch(eR){ try{console.warn('[rou07 play]',eR)}catch(e2){} }
  }
  if(p&&(p._hsex||p._rouvid||p.siteId==='hsex'||p.siteName==='肉视频')&&!p._huangguoai&&!p._huangdou&&!/^huangguoai-play:\/\//i.test(String(u||''))){
    try{
      // 官网兜底 pan（详情页解析真实 m3u8 失败时产生）：url 是网页不是视频流，
      // 绝不能当在线视频推给原生播放器（会「点播放没反应」）。对齐 18AV/里番：直接开网页。
      if(p._official || p.type==='官网'){
        const openU=String(p.pageUrl||pageUrl||u||'').trim();
        if(openU && /^https?:\/\//i.test(openU)){
          try{ if(fm&&fm.open){ await fm.open(openU); return; } }catch(eO){}
          try{ if(fm&&fm.play){ await fm.play(openU, playTitle||p.title||''); return; } }catch(eP){}
          try{ location.href=openU; return; }catch(eL){}
        }
      }
      // 禁止站内 PNG 预览流
      if(u && /rou\.video\/api\/hls/i.test(String(u))){ u=''; p.url=''; }
      // 已是外站真实 m3u8（详情预解析或列表已带）→ 直接用
      if(u && /^https?:\/\//i.test(String(u)) && /\.m3u8(\?|$)/i.test(String(u)) && !/rou\.video/i.test(String(u))){
        p._online=true; p._rouvid=true; p._preResolved=true;
      }else{
        let refHint=p._rouRef||'';
        let tryPage=pageUrl||'';
        if(!refHint && tryPage && /rou\.video\/v\//i.test(tryPage)){
          const r=await get({id:'hsex',domains:['https://rou.video']}, tryPage, 12, true);
          const resolved=await rouvidResolvePlay(r&&r.html||'', '');
          if(resolved&&resolved.url){ p.url=resolved.url; u=resolved.url; p.pageUrl=resolved.pageUrl||p.pageUrl; p._preResolved=true; }
        }else if(refHint){
          const real=await rouvidExtractFromRef(refHint);
          if(real){ p.url=real; u=real; p.pageUrl=refHint; p._preResolved=true; }
        }else if(tryPage && /^https?:\/\//i.test(tryPage) && !/rou\.video/i.test(tryPage)){
          const real=await rouvidExtractFromRef(tryPage);
          if(real){ p.url=real; u=real; p._preResolved=true; }
        }
        if(u && /\.m3u8(\?|$)/i.test(String(u)) && !/rou\.video\/api\/hls/i.test(String(u))){
          p._online=true; p._rouvid=true;
        }else if(u && /^https?:\/\//i.test(String(u)) && !/\.mp4(\?|$)/i.test(String(u))){
          // 解析不到真实流：开原站页面，别把网页地址喂给播放器（会黑屏转圈）
          try{ if(fm&&fm.open){ await fm.open(String(u)); return; } }catch(eO){}
        }
      }
    }catch(eH){ try{console.warn('[rouvid play]',eH)}catch(e2){} }
  }

  if(p&&(p._av591||p.siteId==='av591'||p.siteName==='591AV')){
    try{
      if(u && /\.m3u8(\?|$)/i.test(String(u))){ p._online=true; }
      else if(pageUrl){
        const r=await get({id:'av591',domains:['https://591av.net']}, pageUrl, 14, true);
        const real=av591ExtractPlay(r&&r.html||'');
        if(real){ p.url=real; u=real; p._online=true; }
      }
    }catch(e5){ try{console.warn('[av591 play]',e5)}catch(e2){} }
  }
  if(p&&(p._av18||p.siteId==='av18'||p.siteName==='18AV')){
    try{
      // 已是 m3u8：直接播
      if(u && /\.m3u8(\?|$)/i.test(String(u))){
        p._online=true;
      }else{
        const detailUrl=pageUrl||(u&&/18av\d*\.com\/zh\//i.test(String(u))?u:'');
        if(detailUrl){
          const rA=await get({id:'av18',domains:['https://18av02.com','https://www.18av02.com']}, detailUrl, 16, true);
          const real=await av18ExtractPlay(rA&&rA.html||'', detailUrl);
          if(real){ p.url=real; u=real; p._online=true; p._official=false; }
        }
      }
    }catch(eA18){ try{console.warn('[av18 play]',eA18)}catch(e2){} }
  }


  if(p&&(p._hg02||p._liss||p.siteId==='hg02'||p.siteId==='lissav'||p.siteName==='黄果02'||p.siteName==='LissAV')){
    try{
      let uid=p._hg02Uid||(_currentDetailItem&&_currentDetailItem._hg02Uid)||'';
      if(!uid && pageUrl){
        const rH=await get({id:'lissav',domains:['https://lissav.vip','https://lissav.net']}, pageUrl, 14, true);
        const um=(rH.html||'').match(/data-streamit-page-video-uid=["']([^"']+)["']/i)||(rH.html||'').match(/var\s+videoUid\s*=\s*["']([^"']+)["']/i);
        if(um){ uid=um[1]; p._hg02Uid=uid; }
      }
      if(uid && typeof hg02StreamByUid==='function'){
        const real=await hg02StreamByUid(uid, {id:'lissav',domains:['https://lissav.vip','https://lissav.net']});
        if(real){ p.url=real; u=real; p._online=true; p._official=false; }
      }
      if((!u || p._official || p.type==='官网') && pageUrl){
        try{ if(fm&&fm.open){ await fm.open(pageUrl); return; } }catch(e){}
      }
    }catch(eHg2){ try{console.warn('[hg02 play]',eHg2)}catch(e2){} }
  }

  if(p&&(p._lifan||p.siteId==='lifan'||p.siteName==='里番')){
    try{
      const _lk0=String((p&&p._lifan)||'');
      const host=(_lk0==='hanime'||/hanime/i.test(String(pageUrl)))?'https://www.hanime102.com'
        :(_lk0==='cartoon'||/cartoonporno/i.test(String(pageUrl)))?'https://www.cartoonporno.cc'
        :'https://xanimu.one';
      // 官网：直接打开详情页
      if(p._official || p.type==='官网'){
        const openU=pageUrl||u;
        if(openU){
          try{ if(fm&&fm.open){ await fm.open(openU); return; } }catch(eO){}
          try{ location.href=openU; return; }catch(eL){}
        }
      }
      if(pageUrl && typeof lifanExtractMp4==='function'){
        const rLf=await get({id:'lifan_play',domains:[host]}, pageUrl, 14, true);
        const real=lifanExtractMp4(rLf&&rLf.html||'', rLf&&rLf.base||host, p._lifan);
        if(real){ p.url=real; u=real; p._online=true; p._official=false; }
      }
      // Xanimu：nosofiles CDN 常被 Cloudflare 拦截，优先打开详情页用站内播放器
      if((_lk0==='xanimu' || /xanimu/i.test(String(pageUrl||''))) && pageUrl){
        p._xanimuPage=pageUrl;
        try{ if(fm&&fm.open){ await fm.open(pageUrl); return; } }catch(eXo){}
        try{ location.href=pageUrl; return; }catch(eXl){}
      }
    }catch(eLf){ try{console.warn('[lifan play]',eLf)}catch(e2){} }
  }
  // 黄雀 FlickReels：占位链换成真实 m3u8；有全集则并行解析后整表推送（对齐黄果）
  if(p&&(p._flickreels||p.siteName==='黄雀'||String(p.url||'').indexOf('flickreels-play://')===0||String(pageUrl||'').indexOf('flickreels://')===0)){
    try{
      const sFl=SITES.find(x=>x.id==='flickreels')||{name:'黄雀'};
      let id=p._flickId||'';
      let slug=p._flickSlug||'';
      let ep=p._flickEp||1;
      const mFl=String(p.url||'').match(/^flickreels-play:\/\/([^\/]+)\/([^\/]+)\/(\d+)/i);
      if(mFl){
        id=mFl[1]||id;
        try{ slug=decodeURIComponent(mFl[2])||slug; }catch(e){ slug=mFl[2]||slug; }
        ep=parseInt(mFl[3],10)||ep;
      }
      const all=(p._allEpisodes||[]).filter(e=>e&&(e._flickreels||/^flickreels-play:\/\//i.test(String(e.url||''))||e._flickEp));
      if(id&&slug&&typeof flickResolveEpisodeUrl==='function'){
        // 当前集：详情已预解析则直接用；否则现解一次
        if(/\.m3u8/i.test(String(p.url||''))){
          u=p.url;
        }else{
          try{
            const real0=await flickResolveEpisodeUrl(slug, id, ep, sFl);
            if(real0){ p.url=real0; u=real0; p._online=true; p._flickreels=true; }
          }catch(e0){}
        }
        // 同步当前集到全集表；其余未解析的后台补，不阻塞推送
        if(all.length>1){
          all.forEach(function(e){
            const n=e._flickEp||((String(e.url||'').match(/\/(\d+)$/)||[])[1])||0;
            if(Number(n)===Number(ep) && /\.m3u8/i.test(String(p.url||''))) e.url=p.url;
          });
          const queue=all.filter(e=>e&&!/\.m3u8/i.test(String(e.url||'')));
          if(queue.length){
            (async function(){
              try{
                const workers=Array.from({length:Math.min(10,queue.length)}, async function(){
                  while(queue.length){
                    const e=queue.shift();
                    if(!e) break;
                    try{
                      const n=e._flickEp||((String(e.url||'').match(/\/(\d+)$/)||[])[1])||1;
                      const real=await flickResolveEpisodeUrl(e._flickSlug||slug, e._flickId||id, n, sFl);
                      if(real){ e.url=real; e._online=true; e._flickreels=true; }
                    }catch(e1){}
                  }
                });
                await Promise.all(workers);
              }catch(e2){}
            })();
          }
        }
      }
      if(/\.m3u8/i.test(String(p.url||u||''))){
        p._online=true; p._flickreels=true;
        if(p.url) u=p.url;
      }
    }catch(e){ try{console.warn('[flickreels play]',e)}catch(e2){} }
  }

  // 禁果短剧：占位链换真实地址，全集推送
  if(p&&(p._jg||p._jinguo||p.siteName==='禁果'||String(p.url||'').indexOf('jinguo-play://')===0||String(pageUrl||'').indexOf('jinguo://')===0||item.siteId==='jinguo')){
    try{
      const sJg=SITES.find(x=>x.id==='jinguo')||{apiBase:JINGUO_API_DEFAULT,name:'禁果'};
      const all=(p._allEpisodes||[]).filter(e=>e&&(e._jg||e._jinguo||e._jgEpId));
      async function jgResolveOne(e){
        try{
          if(!e) return;
          if(/^https?:\/\//i.test(String(e.url||''))) return;
          const eid=e._jgEpId||'';
          if(!eid) return;
          const real=await jinguoFetchPlay(sJg, eid);
          if(real){ e.url=real; e._online=true; e._jg=true; }
        }catch(e1){}
      }
      if(!/^https?:\/\//i.test(String(p.url||''))){
        await jgResolveOne(p);
        if(p.url) u=p.url;
      }else{
        u=p.url;
      }
      if(all.length>1){
        all.forEach(function(e){
          if(e&&p&&String(e._jgEpId||'')===String(p._jgEpId||'') && /^https?:\/\//i.test(String(p.url||''))) e.url=p.url;
        });
        const queue=all.filter(e=>e&&!/^https?:\/\//i.test(String(e.url||'')));
        if(queue.length){
          // 尽量补全集再推送，最多等 2.5s
          try{
            const workers=Array.from({length:Math.min(8,queue.length)}, async function(){
              while(queue.length){
                const e=queue.shift();
                if(e) await jgResolveOne(e);
              }
            });
            await Promise.race([
              Promise.all(workers),
              new Promise(function(res){ setTimeout(res, 2500); })
            ]);
          }catch(e2){}
        }
      }
      if(/^https?:\/\//i.test(String(p.url||u||''))){
        p._online=true; p._jg=true; p._jinguo=true;
        if(p.url) u=p.url;
      }
    }catch(e){ try{console.warn('[jinguo play]',e)}catch(e2){} }
  }

const isJinpai=!!(p._jinpai || p.siteName==='金牌' || pageUrl.indexOf('jinpai://')===0 || item.siteId==='jinpai');
    const isGz=!isJinpai && !!(p.siteName==='瓜子' || pageUrl.indexOf('gz360')>=0 || /eny7kg|decry\/vd|wjm\./i.test(u));
    const isFlick=!!(p._flickreels || p.siteName==='黄雀' || pageUrl.indexOf('flickreels')>=0 || /flickreels\.net|zshipricf\.farsunpteltd/i.test(u));
    const isMadou=!isGz && !isJinpai && !!(p._shareUrl || /madou/i.test(String(p.siteName||'')) || /madou/i.test(pageUrl));

    // 金牌：播放前本机重新拉 m3u8（CDN 按设备 IP 签名）
    if(isJinpai && p._jinpaiNid && p._jinpaiVodId){
      try{
        const sJp=SITES.find(x=>x.id==='jinpai')||{apiBase:JINPAI_API_DEFAULT,name:'金牌'};
        const fresh=await jinpaiEpisodeUrl(sJp, p._jinpaiVodId, p._jinpaiNid);
        if(fresh&&fresh.url){ u=fresh.url; p.url=fresh.url; }
      }catch(eJp){
        if(typeof jinpaiOpenOfficial==='function' && jinpaiOpenOfficial(p._jinpaiVodId, p._jinpaiNid)){
          try{ if(typeof toast==='function') toast('已打开金牌官网播放'); }catch(e){}
          return;
        }
        try{ if(typeof toast==='function') toast('金牌取链失败：请关闭 VPN 后重试'); }catch(e){}
        return;
      }
    }
    if(isMadou){
      try{
        const best=await madouResolveHls(u);
        if(best&&best.url) u=best.url;
      }catch(e){}
    }

    // 全集列表
    let epList=[];
    const allEps=(p&&p._allEpisodes)||[];
    if(allEps.length>1){
      epList=allEps.filter(e=>e&&e.url).map(e=>{
        let eu=String(e.url||'').trim().split('@')[0];
        const m=eu.match(/https?:\/\/[^\s$'"]+\.m3u8[^\s$'"]*/i);
        if(m) eu=m[0];
        return {name:String(e.name||'').replace(/[$#\n\r]/g,' ').trim(), url:eu, mp4:String(e.mp4||e._mp4||'').trim().split('@')[0], lowStart:!!(e._hlsLowStart||e.lowStart)};
      }).filter(e=>e.url&&/^https?:\/\//i.test(e.url));
    }
    if(!epList.length){
      epList=[{name:String(p.name||'1').replace(/[$#\n\r]/g,' ').trim()||'1', url:u}];
    }
    try{
      // 选集列表：完整 1→N；黄豆共用定位，禁止 slice/旋转
      const cur=String(u).split('@')[0];
      if(p&&p._allEpisodes&&p._allEpisodes.length){
        const full=p._allEpisodes.filter(e=>e&&e.url).map(e=>{
          let eu=String(e.url||'').trim().split('@')[0];
          return {name:String(e.name||'').replace(/[$#\n\r]/g,' ').trim(), url:eu, mp4:String(e.mp4||e._mp4||'').trim().split('@')[0], lowStart:!!(e._hlsLowStart||e.lowStart)};
        }).filter(e=>e.url&&/^https?:\/\//i.test(e.url));
        if(full.length) epList=full;
      }
      let idx=_woFindEpisodeIndex(epList, {url:cur, name:p&&p.name, vid:_woEpVid(cur),
        index:(p&&p._epIndex!=null)?p._epIndex:null});
      if(idx<0) idx=0;
      p._playIndex=idx;
      if(epList[idx]&&epList[idx].url) u=epList[idx].url;
    }catch(eOrd){}

    // 短剧在线源：每次点播换会话参数，避免原生播放器对「已看过的下一集」续播到中间进度（应从头播）
    try{
      // 仅 API 型短剧链需要换会话参数；黄雀 CDN m3u8 带 verify 签名，改 query 会直接播失败
      const _isShortOnline=!!(p&&(p._hongguo||p._manju||p._huangdou||p._huangguoai||p._jinpai||p._jg||p._jinguo));
      if(_isShortOnline && epList && epList.length){
        const _sid=String(Date.now());
        const _curIdx=(typeof p._playIndex==='number'&&p._playIndex>=0)?p._playIndex:0;
        epList=epList.map(function(e){
          if(!e||!e.url) return e;
          var uu=String(e.url);
          // 跳过带签名的 HLS（verify= / playlet-hls / zship*）
          if(/[?&]verify=|playlet-hls|zship[a-z]*\.farsun/i.test(uu)) return {name:e.name, url:uu};
          try{
            var uo=new URL(uu);
            uo.searchParams.delete('_sid');
            uo.searchParams.set('_sid', _sid);
            // 提示从 0 起（部分播放器会认 start/t）
            uo.searchParams.set('start', '0');
            uu=uo.toString();
          }catch(_){
            uu=uu+(uu.indexOf('?')>=0?'&':'?')+'_sid='+_sid+'&start=0';
          }
          return {name:e.name, url:uu};
        });
        // 当前播放地址同步到用户点的那一集（勿强制改回第 1 集）
        if(epList[_curIdx]&&epList[_curIdx].url) u=epList[_curIdx].url;
        else if(epList[0]&&epList[0].url) u=epList[0].url;
      }
    }catch(eSid){}

    // 站源名：优先资源/条目上的 siteName，再按 id 映射，避免播放页「站源」空白
    const isHongguo=!!(p._hongguo || p.siteName==='' || pageUrl.indexOf('__removed_hg://')===0 || item.siteId==='hongguo' || /hg\.920410\.xyz/i.test(u));
    const isHuangdou=!!(p._huangdou || p.siteName==='黄豆' || pageUrl.indexOf('huangdou://')===0 || item.siteId==='huangdou' || /hd\.920410\.xyz/i.test(u));
    const isHuangguoai=!!(p._huangguoai || p.siteName==='黄果' || pageUrl.indexOf('huangguoai://')===0 || item.siteId==='huangguoai' || /huangguoai\.com/i.test(u));
    const isManju=!!(p._manju || p.siteName==='' || pageUrl.indexOf('__removed_mj://')===0 || item.siteId==='manju' || /mjapi\.uou\.qzz\.io/i.test(u));
    const isBadnews=!!(p._badnews || p.siteName==='坏新闻' || item.siteId==='badnews' || /bad\.news/i.test(pageUrl) || /video\.twimg\.com/i.test(u));
    const isBat=!!(p._bat || /257915\.xyz/i.test(pageUrl) || /257915\.xyz/i.test(u));
    const isMiss=!!(p._miss || /missav\.(ws|ai|live|com)/i.test(pageUrl) || /missav\.(ws|ai|live)/i.test(u) || /surrit\./i.test(u));
    const siteIdMap={jinpai:'金牌',gz360:'瓜子',flickreels:'黄雀',madou:'麻豆',badnews:'坏新闻',xsite:'XXX',huangdou:'黄豆',huangguoai:'黄果',cg57:'吃瓜'};
    let flagName=(p.siteName||item.siteName||siteIdMap[item.siteId]||'').trim();
    if(!flagName){
      if(isJinpai) flagName='金牌';
      else if(isGz) flagName='瓜子';
      else if(isFlick) flagName='黄雀';
      else if(isMadou) flagName='麻豆';
      else if(isHongguo) flagName='';
      else if(isHuangdou) flagName='黄豆';
      else if(isHuangguoai) flagName='黄果';
      else if(isManju) flagName='';
      else if(isBadnews) flagName='坏新闻';
      else if(isChigua57) flagName='吃瓜';
      else flagName='在线';
    }
    // 写回 meta，保证 vod_source / 站源 有值
    try{
      if(item&&!item.siteName) item.siteName=flagName;
      if(item&&item._detailInfo&&!item._detailInfo.siteName) item._detailInfo.siteName=flagName;
    }catch(eSn){}
    // 金牌不传 headers；其它在线源带合理 Referer
    let hdr=null;
    const isChigua57=!!(typeof isChigua57Item==='function' && isChigua57Item(item,p)) || /chigua\.media/i.test(String(u||'')) || item.siteId==='cg57' || p.siteName==='吃瓜';
    const isMaccms=!!(p&&p._maccms);
    if(!isJinpai){
      const isRouav=!!(p&&(p._avcms&&(p.siteId==='rouav'||p.siteName==='rouAV')||/rou666\.net|rou123\./i.test(String(u||''))));
      const isSuperporn=false;
      const isOkxxx=!!(p&&(p._91porn||p._tubex||p.siteId==='okxxx'||p.siteName==='91Porn'||p.siteName==='OKXXX'||/okxxx|91porn/i.test(String(u||''))));
      const isLifan=!!(p&&(p._lifan||p.siteId==='lifan'||p.siteName==='里番'||/hanime|cartoonporno|nosofiles/i.test(String(u||'')+String(pageUrl||''))));
      const isRou07=!!(p&&(p._rou07||p.siteId==='rou07'||/rou\d*\.com/i.test(String(pageUrl||'')+String(u||''))));
      const isHsex=!!(p&&(p._hsex||p._rouvid||p.siteId==='hsex'||p.siteName==='肉视频'||/hsex\d*\.com|rou\.video/i.test(String(pageUrl||'')+String(u||''))));
      const isAv591=!!(p&&(p._av591||p.siteId==='av591'||/591av\.net/i.test(String(pageUrl||'')+String(u||''))));
      const isAv18=!!(p&&(p._av18||p.siteId==='av18'||p.siteName==='18AV'||/18av0?\d*\.com/i.test(String(pageUrl||'')+String(u||''))));
      const isHg02=!!(p&&(p._hg02||p._liss||p.siteId==='hg02'||p.siteId==='lissav'||p.siteName==='LissAV'||p.siteName==='黄果02'||/huangguo02\.net|lissav\.(vip|net|pro)/i.test(String(pageUrl||'')+String(u||''))));
      const isAv321=!!(p&&(p._av321||/surrit\.com/i.test(String(u||''))));
      // ADULT4：CDN 只认源站 Referer（实测 phncdn 无/Google Referer
      // 412、123 CDN 非 sadie-shop.site Referer 403），必须按站带对，
      // 否则原生播放器一直转圈/超时。p._playReferer 为详情侧写明的源站。
      const isPornhub=!!(p&&(p._pornhub||p.siteId==='pornhub'||/phncdn\.com/i.test(String(u||''))));
      const isAv123=!!(p&&(p._av123||p.siteId==='av123'));
      const isJable=!!(p&&(p._jable||p.siteId==='jable'));
      const isXnxx=!!(p&&(p._xnxx||p.siteId==='xnxx'||/xnxx-cdn/i.test(String(u||''))));
      const isXhamster=!!(p&&(p._xhamster||p.siteId==='xhamster'||/xhcdn\.com/i.test(String(u||''))));
      let ref='https://www.google.com/';
      if(p&&p._playReferer) ref=p._playReferer;
      else if(isPornhub) ref='https://www.pornhub.com/';
      else if(isAv123) ref='https://sadie-shop.site/';
      else if(isJable) ref='https://jable.tv/';
      else if(isXnxx) ref='https://www.xnxx.com/';
      else if(isXhamster) ref='https://xhamster.com/';
      else if(isChigua57) ref='https://57cg4.com/';
      else if(isMiss||isAv321) ref=(_missHost||'https://www.missav03.net')+'/';
      else if(isRouav) ref='https://rou123.ws/';
      else if(isOkxxx) ref='https://okxxxx.net/';
      else if(isRou07) ref='https://rou07.com/';
      else if(isHsex) ref='https://hsex01.com/';
      else if(isAv591) ref='https://591av.net/';
      else if(isAv18) ref='https://18av02.com/';
      else if(isHg02) ref=(/lissav/i.test(String(pageUrl||'')+String(u||'')+(p&&p.siteId)||'')?'https://lissav.vip/':'https://huangguo02.net/');
      else if(isLifan){ const _lk=String((p&&p._lifan)||''); if(_lk==='hanime'||/hanime/i.test(String(pageUrl||'')+String(u||''))) ref='https://www.hanime102.com/'; else if(_lk==='cartoon'||/cartoonporno|jmpres/i.test(String(pageUrl||'')+String(u||''))) ref='https://www.cartoonporno.cc/'; else ref=(pageUrl&&/^https?:/i.test(pageUrl)?pageUrl:'https://xanimu.one/'); }
      else if(isBat) ref=BAT_HOST+'/';
      else if(isBadnews) ref='https://twitter.com/';
      else if(isGz) ref='https://gz360.tv/';
      else if(isMadou) ref='https://madou.club/';
      else if(isHongguo) ref='https://hg.920410.xyz/';
      else if(isHuangdou) ref='https://hd.920410.xyz/';
      else if(isHuangguoai) ref='https://huangguoai.com/';
      else if(isFlick) ref='https://www.flickreels.net/';
      else if(isMaccms) ref=(p&&p._maccmsRef)||'https://www.google.com/';
      hdr={
        'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': ref
      };
      if(isPornhub) hdr.Origin='https://www.pornhub.com';
      else if(isAv123) hdr.Origin='https://sadie-shop.site';
      else if(isJable) hdr.Origin='https://jable.tv';
      else if(isXnxx) hdr.Origin='https://www.xnxx.com';
      else if(isXhamster) hdr.Origin='https://xhamster.com';
      else if(isChigua57) hdr.Origin='https://57cg4.com';
      else if(isMiss||isAv321) hdr.Origin=(_missHost||'https://www.missav03.net');
      else if(isRouav) hdr.Origin='https://rou123.ws';
      else if(isOkxxx) hdr.Origin='https://okxxxx.net';
      else if(isRou07) hdr.Origin='https://rou07.com';
      else if(isHsex) hdr.Origin='https://hsex01.com';
      else if(isAv591) hdr.Origin='https://591av.net';
      else if(isAv18) hdr.Origin='https://18av02.com';
      else if(isHg02) hdr.Origin=(/lissav/i.test(String(pageUrl||'')+String(u||'')+(p&&p.siteId)||'')?'https://lissav.vip':'https://huangguo02.net');
      else if(isLifan){ const _lk=String((p&&p._lifan)||''); hdr.Origin=(_lk==='hanime'||/hanime/i.test(String(pageUrl||'')+String(u||'')))?'https://www.hanime102.com':(_lk==='cartoon'||/cartoonporno|jmpres/i.test(String(pageUrl||'')+String(u||'')))?'https://www.cartoonporno.cc':'https://xanimu.one'; }
      else if(isBat) hdr.Origin=BAT_HOST;
      else if(isBadnews) hdr.Origin='https://twitter.com';
      else if(isMaccms) hdr.Origin=(p&&p._maccmsRef)||'https://www.google.com';
    }
    const playUrlJoined=epList.map(e=>e.name+'$'+e.url).join('#');
    // 站源 + TMDB 合并（站源优先，空缺用 TMDB 补）
    let meta=mergePlayMeta((item&&item._detailInfo)||{}, item._tmdbMeta||null, item);
    if(!meta.actor||!meta.desc||!meta.director){
      try{
        const tm=await tmdbDetailMeta(playTitle||item.title||'', meta.year||item.year||'');
        if(tm){ item._tmdbMeta=tm; meta=mergePlayMeta((item&&item._detailInfo)||{}, tm, item); }
      }catch(eT){}
    }

    // ：播当前集时预热下一集（服务端落盘，切集更顺）
    // ：播当前集时预热下一集

    // OKXXX：<source> 地址形如 /get_file/.../796345.mp4/，看着是 mp4，实测 302 跳转后
    // 返回的是 HLS 主播放列表（content-type: application/vnd.apple.mpegurl，
    // 实测 hls.js 可正常解析播放：readyState=4、currentTime 正常推进）。
    // 因此必须显式标 hls——否则原生端按「直连 mp4」处理，拿到 HLS 清单解不出，
    // 表现为「播放器打开了但黑屏/一直转圈」。
    const _okxHls=!!(p&&(p.siteId==='okxxx'||p.siteName==='OKXXX'
      ||/okxxxx\.net|okxxx\.(ws|one|vip|men)/i.test(String(u||''))));
    // 1) vodInline：原生播放页才有标题 + 线路名 + 海报（原版路径）
    if(u && fm && fm.vodInline){
      try{
        // 壳子（WebHome/FongMi SDK）定位「起始集」的契约顺序：
        //   episodes[].active:true  →  payload.mark 匹配集名  →  第一项
        // 契约里根本没有 index/playIndex/position 这些字段——以前只传 index，
        // 壳子直接忽略，于是永远落到「第一项」= 第1集（现象：点第3/5/10集都从第1集播）。
        // 现在双保险：选中集打 active:true，同时把 mark 改成该集的集名。
        const _selIdx=(typeof p._playIndex==="number"&&p._playIndex>=0)
          ?Math.min(p._playIndex,Math.max(0,epList.length-1)):0;
        const _selEp=epList[_selIdx]||epList[0]||null;
        const payload={
          url:u,
          playUrl:u,
          header:hdr||undefined,
          headers:hdr||undefined,
          vod_id:(function(){
            const base=(isJinpai?'jinpai_':(isGz?'gz360_':(isMadou?'madou_':(isHongguo?'hongguo_':(isHuangdou?'huangdou_':(isManju?'manju_':'online_'))))))+(String(item._jinpaiVodId||item._gzVodId||item._hongguoVodId||item._huangdouVodId||item._manjuId||pageUrl||playTitle||Date.now()).replace(/\W+/g,'_').slice(0,48));
            // 每次点播新会话，避免壳子「整剧历史」强制跳到最近看过的集；列表仍是完整 1～N
            return (base+'_s'+String(Date.now()).slice(-10)).slice(0,80);
          })(),
          vod_name:playTitle,
          vod_pic:pic,
          wallPic:pic,
          vod_play_from:flagName,
          // mark = 进入播放页默认选中的「集名」（不是线路名！）。壳子拿它和集名做匹配，
          // 匹配不上就退回第一项。以前这里传 flagName（如"360资源"）永远匹配不到。
          mark:String((_selEp&&_selEp.name)||flagName||''),
          vod_play_url:playUrlJoined,
          // 选中集显式打 active:true（壳子最高优先级的就是它）
          episodes:epList.map((e,ei)=>ei===_selIdx?{name:e.name,url:e.url,active:true}:{name:e.name,url:e.url}),
          type_name:String(meta.typeName||meta.cls||flagName||''),
          vod_class:String(meta.cls||meta.typeName||''),
          vod_tag:String(meta.tag||''),
          vod_actor:String(meta.actor||''),
          vod_director:String(meta.director||''),
          vod_year:String(meta.year||''),
          vod_area:String(meta.area||''),
          vod_lang:String(meta.lang||''),
          vod_remarks:String(meta.remarks||''),
          vod_score:String(meta.score||''),
          vod_content:String(meta.desc||''),
          vod_source:String(meta.siteName||flagName||''),
          source:String(meta.siteName||flagName||''),
          site_name:String(meta.siteName||flagName||''),
          siteName:String(meta.siteName||flagName||''),
          from:String(flagName||meta.siteName||''),
          // 以下数字字段不在 WebHome 契约里，仅作兜底：个别壳子版本会读其中之一
          playIndex:_selIdx,
          position:_selIdx,
          index:_selIdx,
          episodeIndex:_selIdx,
          // 再补几个常见别名，尽量让任何壳子实现都能定位到选中集
          activeIndex:_selIdx,
          currentIndex:_selIdx,
          selectedIndex:_selIdx,
          currentEpisode:Number(_selIdx)+1,
          episode:String((_selEp&&_selEp.name)||''),
          episodeName:String((_selEp&&_selEp.name)||''),
          playIndexName:String((_selEp&&_selEp.name)||'')
        };
        if(hdr) payload.headers=hdr;
        if(_okxHls) payload.format='hls';   // OKXXX 的 .mp4 实为 HLS：显式告知原生端，避免按直连 mp4 播放失败
        await fm.vodInline(payload);
        return;
      }catch(e){ console&&console.warn&&console.warn('[play vodInline]',e); }
    }

    // 2) fm.play：m3u8 才标 hls；是 mp4，标 hls 会导致播失败再自动跳集
    if(u && fm && fm.play){
      try{
        // OKXXX 例外：URL 后缀是 .mp4，实质是 HLS，必须按 hls 处理（_okxHls 时不算直连 mp4）
        const isMp4Direct=!!(isHongguo||isHuangdou||isManju||(p&&(p._lifan||p.siteId==='lifan'))||/\/api\/play/i.test(String(u))||/\.mp4(\?|$)/i.test(String(u))||/nosofiles|jmpres/i.test(String(u))) && !_okxHls;
        const opts={pic:pic,wallPic:pic};
        if(!isMp4Direct) opts.format='hls';
        if(hdr) opts.headers=hdr;
        await fm.play(u, playTitle, opts);
        return;
      }catch(e){
        try{ await fm.play(u, playTitle, {pic:pic,wallPic:pic}); return; }catch(e2){}
        try{ await fm.play(u, playTitle); return; }catch(e3){}
      }
    }

    // 3) 浏览器 HLS（chigua.media 强制 Referer，浏览器 XHR 无法伪造，优先打开原帖）
    if(isChigua57){
      try{
        const page=String(item.href||p.pageUrl||'').trim();
        if(page && fm && fm.open){ await fm.open(page); return; }
        if(page){ window.open(page,'_blank'); return; }
      }catch(eCg){}
    }
    // 短剧三源（黄雀/黄豆/黄果）：浏览器直连被源站 CDN 防盗链/跨域拦截（浏览器 XHR 无法伪造 Referer，
    // 实测点播后播放器 0:00 缓冲报 Unable to play media）。浏览器分支把播放地址经采集代理输出；
    // App 原生分支在前面已 return，不受影响；代理失败时播放器仍有直连地址作 mp4 兜底。
    try{
      if((isFlick||isHuangdou||isHuangguoai) && typeof _cfGateUrl==='function' && epList && epList.length){
        epList=epList.map(function(e){
          if(!e||!e.url) return e;
          const g=_cfGateUrl(e.url);
          if(g&&g!==e.url) return {name:e.name, url:g, mp4:e.mp4||e.url};
          return e;
        });
      }
    }catch(eGate){}
    // Pornhub/123AV 浏览器播放：CDN 只认源站 Referer，浏览器无法伪造，
    // 经采集代理抓清单并把分片改写成带 h_Referer 的代理地址（blob 清单）。
    // 失败则保留直连地址兜底（播放器还有 mp4 降级）。
    try{
      if(p&&(p._pornhub||p._av123||p._youporn||p._spankbang||p._hlsRewrite||p.siteId==='pornhub'||p.siteId==='av123'||p.siteId==='youporn'||p.siteId==='spankbang')
        &&typeof adult4BrowserPlaylist==='function'&&epList&&epList.length){
        const _ref=(hdr&&hdr.Referer)||p._playReferer||'';
        const rewritten=[];
        for(const e of epList){
          if(e&&e.url&&/\.m3u8(\?|$)/i.test(e.url)){
            try{
              const blob=await adult4BrowserPlaylist(e.url,_ref);
              rewritten.push({name:e.name,url:blob,mp4:e.mp4||''});
              continue;
            }catch(eRw){}
          }
          rewritten.push(e);
        }
        epList=rewritten;
      }
    }catch(eGate2){}
    // Eporner 浏览器播放：CDN 查 Referer，github.io Referer 会 302 到诱饵 na.mp4；
    // 经采集代理带 h_Referer=https://www.eporner.com/ 输出（App 原生靠 headers）。
    try{
      if(p&&p._eporner&&typeof adult4ProxyUrl==='function'&&epList&&epList.length){
        epList=epList.map(function(e){
          if(!e||!e.url||/\.m3u8(\?|$)/i.test(e.url)) return e;
          const g=adult4ProxyUrl(e.url,'https://www.eporner.com/');
          return (g&&g!==e.url)?{name:e.name,url:g,mp4:e.mp4||e.url}:e;
        });
      }
    }catch(eGate3){}
    // ADULT4：异步取链/重写清单期间用户已退出详情，不要在后台打开播放器
    if(_isAdult4Pan(p) && _playDetailItem && _currentDetailItem!==_playDetailItem) return;
    try{
      openBrowserHlsPlayer(playTitle, epList, hdr||{}, (p&&typeof p._playIndex==='number')?p._playIndex:0);
      return;
    }catch(eBr){}

    if(isJinpai && p._jinpaiVodId && typeof jinpaiOpenOfficial==='function'){
      if(jinpaiOpenOfficial(p._jinpaiVodId, p._jinpaiNid)) return;
    }
    try{ if(fm&&fm.open){ await fm.open(u); return; } }catch(e){}
    try{
      if(typeof toast==='function') toast(isJinpai?'播放失败：请关闭 VPN 后重试':'播放失败：请切换 Exo 播放器重试');
    }catch(e){}
    return;
  }
  // ===== 网盘分支（原版）：封面/海报 + 演职员/类型等元数据推给原生播放页 =====
  const _item=_currentDetailItem||{};
  const _title=(filmTitle||p.title||p.name||'').trim();
  let _pic='';
  try{ _pic=await ensurePlayPoster(_item, p, _title); }catch(e){ try{ _pic=resolvePlayPoster(_item,p); }catch(e2){} }
  // 站源 + TMDB 合并
  let _merged=mergePlayMeta(_item._detailInfo||{}, _item._tmdbMeta||null, _item);
  if(!_merged.actor||!_merged.desc||!_merged.director){
    try{
      const tm=await tmdbDetailMeta(_title||_item.title||'', _merged.year||_item.year||'');
      if(tm){ _item._tmdbMeta=tm; _merged=mergePlayMeta(_item._detailInfo||{}, tm, _item); }
    }catch(eT){}
  }
  const _vodMeta={
    vod_name:_title,
    vod_pic:_pic,
    wallPic:_pic,
    pic:_pic,
    cover:_pic,
    type_name:String(_merged.typeName||_merged.cls||p.type||''),
    vod_class:String(_merged.cls||_merged.typeName||''),
    vod_tag:String(_merged.tag||''),
    vod_actor:String(_merged.actor||''),
    vod_director:String(_merged.director||''),
    vod_year:String(_merged.year||''),
    vod_area:String(_merged.area||''),
    vod_lang:String(_merged.lang||''),
    vod_remarks:String(_merged.remarks||''),
    vod_score:String(_merged.score||''),
    vod_content:String(_merged.desc||''),
    vod_source:String(_merged.siteName||_item.siteName||p.siteName||'')
  };
  if(fm&&fm.pan&&fm.pan.play&&!String(u).startsWith('magnet:')){
    try{
      let type=panColorKey(p.type||p._plat||u);
      if(type==='other') type=panColorKey(u);
      if(type==='other') type='quark';
      // 海报多字段别名：不同壳子读 pic / vod_pic / poster / image / cover 不一
      const _imgFields=_pic?{pic:_pic,wallPic:_pic,vod_pic:_pic,poster:_pic,image:_pic,cover:_pic,vodPic:_pic}:{};
      // 优先带全量元数据；壳不支持多余字段时再降级
      try{
        await fm.pan.play(Object.assign({type,url:u,password:pwd,title:_title,name:_title}, _vodMeta, _imgFields));
        return;
      }catch(eFull){}
      await fm.pan.play(Object.assign({type,url:u,password:pwd,title:_title,name:_title}, _imgFields));
      return;
    }catch(e){}
  }
  if(fm&&fm.play){
    try{
      const playUrl=u.startsWith('magnet:')?u:'push://'+u;
      try{ await fm.play(playUrl, _title, Object.assign({pic:_pic,wallPic:_pic}, _vodMeta)); return; }catch(e1){}
      try{ await fm.play(playUrl, _title, {pic:_pic,wallPic:_pic}); return; }catch(e2){}
      await fm.play(playUrl, _title);
      return;
    }catch(e){}
  }
  location.href=u;
}


/* ===== 麻豆社：详情页 iframe → dash 播放页 → m3u8 在线地址 ===== */

/* ===== 蝙蝠视频 257915.xyz：整页反转 base64 + d() 分片 ===== */
const BAT_HOST='https://257915.xyz';
function batCleanText(t){
  t=String(t||'');
  t=t.replace(/<span[^>]*display\s*:\s*none[^>]*>[\s\S]*?<\/span>/gi,'');
  t=t.replace(/<[^>]+>/g,'');
  try{ const d=document.createElement('textarea'); d.innerHTML=t; t=d.value; }catch(e){}
  // 去掉仍可能残留的乱码控制符
  t=t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
  return t.replace(/\s+/g,' ').trim();
}
async function batFetchRaw(url){
  const fm=await fmReady();
  const headers={'User-Agent':'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36','Referer':BAT_HOST+'/','Accept-Language':'zh-CN,zh;q=0.9'};
  if(fm&&fm.req){
    const r=await fm.req(url,{method:'GET',headers,responseType:'text',timeout:14});
    if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r?r.status:'?')));
    return typeof r.body==='string'?r.body:(r.body==null?'':String(r.body));
  }
  if(typeof _reqViaBrowser==='function'){
    const txt=await _reqViaBrowser(url,'GET',null,headers,14,true);
    if(txt!=null&&txt!=='') return txt;
    throw new Error('蝙蝠浏览器通道无响应');
  }
  const resp=await fetch(url,{headers,referrer:BAT_HOST+'/'});
  if(!resp.ok) throw new Error('HTTP '+resp.status);
  return await resp.text();
}
function batB64ToUtf8(b64){
  try{
    const bin=atob(String(b64||'').replace(/\s+/g,''));
    const bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i)&0xff;
    try{ return new TextDecoder('utf-8').decode(bytes); }catch(e1){}
    // 少数页可能是 GBK：用 decodeURIComponent 兜底再试
    try{
      let esc='';
      for(let i=0;i<bytes.length;i++) esc+='%'+('0'+bytes[i].toString(16)).slice(-2);
      return decodeURIComponent(esc);
    }catch(e2){}
    return bin;
  }catch(e){ return ''; }
}
function batDecodePage(html){
  if(!html) return '';
  let page=html;
  const m=String(html).match(/\w+\('([A-Za-z0-9+/=]{200,})/);
  if(m){
    try{
      const b64=m[1].split('').reverse().join('');
      let txt=batB64ToUtf8(b64);
      const i=txt.indexOf('<!DOCTYPE');
      page=i>=0?txt.slice(i):txt;
    }catch(e){ page=html; }
  }
  page=page.replace(/document\.write\(d\('([^']+)'\)\);/g,function(_,b){
    return batB64ToUtf8(b);
  });
  page=page.replace(/<span[^>]*?display\s*:\s*none[^>]*?>[\s\S]*?<\/span>/gi,'');
  return page;
}
async function batPage(url){
  const raw=await batFetchRaw(url);
  return batDecodePage(raw);
}
function batAbs(u){
  if(!u) return '';
  u=String(u).trim();
  if(/^\/\//.test(u)) return 'https:'+u;
  if(/^https?:\/\//i.test(u)) return u;
  if(u[0]==='/') return BAT_HOST+u;
  return BAT_HOST+'/'+u.replace(/^\//,'');
}
function batParseList(html){
  const out=[]; const seen=new Set();
  const re=/<dl>([\s\S]*?)<\/dl>/gi; let m;
  while((m=re.exec(html))){
    const dl=m[1];
    const a=dl.match(/<a[^>]+href="((?:\/video\.php|\/torrent\.php)\?id=\d+)"/i);
    if(!a) continue;
    const path=a[1];
    if(seen.has(path)) continue; seen.add(path);
    const im=dl.match(/<img[^>]+src="([^"]+)"/i);
    const pic=im?batAbs(im[1]):'';
    const t=dl.match(/<h3>([\s\S]*?)<\/h3>/i);
    const name=batCleanText(t?t[1]:'');
    if(!name) continue;
    out.push({title:name,href:batAbs(path),pic,remark:'蝙蝠',siteId:'madou',siteName:'麻豆',_bat:true,_noTmdb:true,quality:''});
  }
  return out;
}
async function batList(tid, pg){
  const page=Math.max(1, pg|0);
  const url=BAT_HOST+'/list.php?id='+encodeURIComponent(String(tid))+'&page='+page;
  const html=await batPage(url);
  return batParseList(html);
}
async function batDetail(v){
  const path=(String(v.href||'').match(/(\/(?:video|torrent)\.php\?id=\d+)/i)||[])[1]||'';
  if(!path) return {info:{title:v.title||'',pic:v.pic||'',desc:'',siteName:'麻豆'},pans:[]};
  const html=await batPage(batAbs(path));
  let title=v.title||'';
  const h1=html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if(h1) title=batCleanText(h1[1])||title;
  let pans=[];
  if(/\/torrent\.php/i.test(path)){
    const mm=html.match(/magnet:\?[^\s"'<>]+/i);
    if(mm) pans=[{name:'磁力',title:title,url:mm[0],type:'磁力',flag:'磁力',siteName:'麻豆',_bat:true}];
  }else{
    const m2=html.match(/playFilteredHLS\(\s*'video'\s*,\s*'([^']+)'/i);
    if(m2){
      const u=m2[1].trim();
      pans=[{name:'正片',title:title,url:u,type:'最高画质',flag:'最高画质',siteName:'麻豆',_online:true,_bat:true}];
    }
  }
  return {info:{title,pic:v.pic||'',desc:'',siteName:'麻豆'},pans};
}

/* ===== 成人合并站 adultx：md: 麻豆 / bat: 蝙蝠 ===== */

/* ===== MissAV missav.ws / .ai / .live ===== */
const MISS_HOSTS=['https://missav.ws','https://missav.ai','https://missav.live','https://njavtv.com'];
let _missHost=MISS_HOSTS[0];
function missAbs(u, host){
  host=host||_missHost;
  if(!u) return '';
  u=String(u).trim();
  if(/^\/\//.test(u)) return 'https:'+u;
  if(/^https?:\/\//i.test(u)) return u;
  if(u[0]==='/') return host.replace(/\/+$/,'')+u;
  return host.replace(/\/+$/,'')+'/'+u.replace(/^\//,'');
}
async function missFetch(url){
  const fm=await fmReady();
  const headers={
    'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language':'zh-CN,zh;q=0.9,en;q=0.8'
  };
  async function once(u){
    headers['Referer']=(u.match(/^https?:\/\/[^\/]+/i)||[_missHost])[0]+'/';
    if(fm&&fm.req){
      const r=await fm.req(u,{method:'GET',headers,responseType:'text',timeout:16});
      if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r?r.status:'?')));
      return typeof r.body==='string'?r.body:(r.body==null?'':String(r.body));
    }
    if(typeof _reqViaBrowser==='function'){
      const txt=await _reqViaBrowser(u,'GET',null,headers,16,true);
      if(txt!=null&&txt!=='') return txt;
      throw new Error('MissAV 浏览器通道无响应');
    }
    const resp=await fetch(u,{headers,referrer:headers.Referer});
    if(!resp.ok) throw new Error('HTTP '+resp.status);
    return await resp.text();
  }
  // 已是绝对 URL
  if(/^https?:\/\//i.test(url)){
    try{ return await once(url); }catch(e){ throw e; }
  }
  // 相对路径：轮询镜像
  let lastErr=null;
  for(const host of MISS_HOSTS){
    try{
      const full=missAbs(url, host);
      const html=await once(full);
      if(html && html.length>2000 && !/Just a moment|cf-browser-verification|challenge-platform/i.test(html)){
        _missHost=host;
        return html;
      }
      if(html && html.length>2000){ _missHost=host; return html; }
    }catch(e){ lastErr=e; }
  }
  throw lastErr||new Error('MissAV 全镜像失败');
}
function missParseList(html, host){
  host=host||_missHost;
  const out=[]; const seen=new Set();
  function isBadTitle(t){
    t=String(t||'').trim();
    if(!t||t.length<2) return true;
    if(/^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) return true;
    if(/^(最新|新作|无码流出|中文字幕|今日热门|本周热门|本月热门|MissAV|播放|预览|HD|FHD|中文|有码|无码)$/i.test(t)) return true;
    // 纯片商名 / 站内广告位不当作影片标题
    if(/^(HEYZO|Tokyo\s*Hot|东京热|一本道|1pondo|Caribbeancom|Caribbeancompr|XXX-AV|XXX\s*AV|人妻斩|人妻斬|パコパコママ|pacopacomama|Heydouga|ムラムラ|muramura|Prestige|S1|MOODYZ|10MUSUME|NAUGHTY\d*|KIN8TENGOKU|Gachinco|Nyoshin)$/i.test(t)) return true;
    // 站点导航/功能入口，不是片子
    if(/升级\s*VIP|我的片单|片单|收藏夹|登录|註冊|注册|会员|簽到|签到|Furuke|Playlist|Saved|Favourite|Favorite|Account|Login|Register|VIP/i.test(t)) return true;
    if(/^https?:/i.test(t)) return true;
    return false;
  }
  function isVideoSlug(code){
    code=String(code||'').trim();
    if(!code||code.length<4) return false;
    // 明确非影片 / 导航 / 片商入口
    if(/^(new|release|uncensored-leak|chinese-subtitle|today-hot|weekly-hot|monthly-hot|genres|actresses|makers|search|login|register|vip|playlist|playlists|saved|favorites|favourite|furuke|user|account|settings|membership|dmca|about|contact)$/i.test(code)) return false;
    if(/^(playlist|vip|furuke|user|account|saved|favorite)/i.test(code)) return false;
    // 站内厂牌广告位 / 推荐入口（常见：10MUSUME、NAUGHTY****、纯厂牌名）
    if(/^(10musume|naughty\d*|kin8tengoku|gachinco|gachig|nyoshin|teepan|teepay|honnamatv|mesubuta|sayuri|skyangel|skyhigh|av9898|av-model|avmodel)$/i.test(code)) return false;
    if(/^naughty\d+$/i.test(code)) return false;
    // 纯片商/厂牌 slug（无正规番号形态），不当作影片
    if(/^(heyzo|tokyo-hot|tokyohot|1pondo|caribbeancom|caribbeancompr|xxx-av|xxxav|hitozuma|pacopacomama|heydouga|muramura|prestige|sod|s1|moodyz|ideapocket|kawaii|madonna|attackers|dasda|faleno|fitch|oppai|wanzi|miq|miaa|mide|midv|ssis|ssni|stars|start|abp|abs|abw|sdnm|sdab|sdde|sdmu|sivr|ipzz|ipx|ipz|adn|atid|rbd|juc|juy|juq|ure|nacr|carib|1pon|fc2-ppv|10musume)$/i.test(code)) return false;
    // 影片 slug：含字母+数字，或带 chinese-subtitle / uncensored 等后缀
    if(/[a-z]{2,}-\d{2,}/i.test(code)) return true;          // ipzz-961
    if(/\d{2,}[a-z]{2,}/i.test(code)) return true;            // 123abc
    if(/[a-z]{2,}\d{2,}/i.test(code)) return true;            // ssis001 / fc2ppv
    if(/chinese-sub|uncensored|leak|subtitle/i.test(code)) return true;
    // 番号类：fc2-ppv-数字 / caribbeancom-数字 等才算影片
    if(/^(fc2[-_]?ppv[-_]?\d|caribbeancom[-_]?\d|1pondo[-_]?\d|heyzo[-_]?\d|pacopacomama[-_]?\d)/i.test(code)) return true;
    // 至少同时有字母和数字
    if(/[a-z]/i.test(code) && /\d/.test(code) && code.length>=5) return true;
    return false;
  }
  function pickPic(blk){
    const pats=[
      /data-src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
      /data-lazy-src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
      /data-original="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
      /srcset="(https?:\/\/[^"\s]+\.(?:jpg|jpeg|png|webp)[^"\s]*)/i,
      /src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
      /background-image:\s*url\(['"]?(https?:\/\/[^'")\s]+)/i,
      /data-src="([^"]+)"/i,
      /data-lazy-src="([^"]+)"/i
    ];
    for(const p of pats){
      const m=blk.match(p);
      if(m&&m[1]&&!/data:image|placeholder|1x1|blank\./i.test(m[1])) return m[1];
    }
    return '';
  }
  function pushItem(path, title, pic){
    if(!path) return;
    if(/^https?:\/\//i.test(path)){
      try{ path=new URL(path).pathname; }catch(e){}
    }
    path=String(path).split('?')[0];
    // 路径级过滤：导航/用户/VIP/片商目录本身
    if(/\/(playlist|playlists|vip|furuke|user|account|login|register|saved|favorites?|membership|settings|makers|genres|actresses)\b/i.test(path) && !/\/makers\/[^/]+\/[a-z0-9-]+\d/i.test(path)) {
      // /makers 或 /makers/heyzo 这种目录不当影片；/makers/xxx/番号 才可能是
      if(/\/(makers|genres|actresses)(\/[^/]+)?$/i.test(path.replace(/\/+$/,''))) return;
    }
    if(/\/(playlist|playlists|vip|furuke|user|account|login|register|saved|favorites?|membership|settings)\b/i.test(path)) return;
    const segs=path.split('/').filter(Boolean);
    if(segs.length<2) return;
    // 片商入口：/cn/makers/heyzo → 不当作列表影片
    if(segs.length>=2 && /^(makers|genres|actresses)$/i.test(segs[segs.length-2]) && !isVideoSlug(segs[segs.length-1])) return;
    if(segs.length>=1 && /^(makers|genres|actresses)$/i.test(segs[segs.length-1])) return;
    const code=segs[segs.length-1];
    if(!isVideoSlug(code)) return;
    if(seen.has(path)) return;
    seen.add(path);
    let t=String(title||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
    if(isBadTitle(t)) t=code.replace(/-/g,' ').toUpperCase();
    // 标题仍是导航文案则丢弃
    if(/升级\s*VIP|我的片单|Furuke|Playlist/i.test(t)) return;
    // 标题是纯片商名 / 广告位 → 丢弃
    if(/^(HEYZO|Tokyo\s*Hot|东京热|一本道|Caribbeancom|Caribbeancompr|XXX-AV|人妻斩|人妻斬|パコパコママ|Heydouga|ムラムラ|10MUSUME|NAUGHTY\d*)$/i.test(t.trim())) return;
    // 无封面倾向的厂牌广告：标题≈slug 且像厂牌代号
    if(/^(10musume|naughty\d+|kin8tengoku|caribbeancom|caribbeancompr|xxx-av|1pondo|tokyo-hot|heyzo)$/i.test(code) && t.replace(/[\s-]/g,'').toLowerCase()===code.replace(/[\s-]/g,'').toLowerCase()) return;
    if(!/\d/.test(code) && !/\d/.test(t) && t.length<24) {
      if(/^(makers?|genres?|actresses?)$/i.test(code)) return;
    }
    let p=pic?missAbs(pic, host):'';
    out.push({
      title:t.slice(0,160),
      href:missAbs(path, host),
      pic:p,
      remark:'',
      siteId:'madou',
      siteName:'麻豆',
      _miss:true,
      _noTmdb:true,
      quality:''
    });
  }

  // 方法A：thumbnail 块
  const parts=String(html||'').split(/(?=<div[^>]+class="[^"]*thumbnail)/i);
  for(let i=0;i<parts.length && out.length<60;i++){
    const blk=parts[i].slice(0,5000);
    if(!/thumbnail/i.test(blk.slice(0,200)) && i>0) continue;
    const hrefM=blk.match(/href="((?:https?:\/\/[^"]+)?\/(?:cn|en|ja|dm\d*)\/[a-z0-9][a-z0-9-]{2,})"/i);
    if(!hrefM) continue;
    let title='';
    const altM=blk.match(/<img[^>]+alt="([^"]{2,200})"/i)||blk.match(/alt="([^"]{2,200})"[^>]*class="[^"]*"/i);
    if(altM&&!isBadTitle(altM[1])) title=altM[1];
    if(!title){
      for(const tm of blk.matchAll(/<a[^>]+href="[^"]*\/(?:cn|en|ja|dm\d*)\/[^"]+"[^>]*>\s*([^<\n]{2,200})\s*<\/a>/gi)){
        const t=String(tm[1]||'').replace(/\s+/g,' ').trim();
        if(!isBadTitle(t)){ title=t; break; }
      }
    }
    pushItem(hrefM[1], title, pickPic(blk));
  }

  // 方法B：所有详情链接 + 邻近图片
  if(out.length<8){
    const re=/href="((?:https?:\/\/[^"]+)?\/(?:cn|en|ja|dm\d*)\/[a-z0-9][a-z0-9-]{2,})"/gi;
    let m;
    while((m=re.exec(html)) && out.length<50){
      const path=m[1];
      const pos=m.index||0;
      const win=html.slice(Math.max(0,pos-500), pos+1000);
      let title='';
      const altM=win.match(/alt="([^"]{2,200})"/i);
      if(altM&&!isBadTitle(altM[1])) title=altM[1];
      if(!title){
        const tM=win.match(/<a[^>]+href="[^"]+"[^>]*>\s*([^<\n]{3,160})\s*<\/a>/);
        if(tM&&!isBadTitle(tM[1])) title=tM[1].replace(/\s+/g,' ').trim();
      }
      pushItem(path, title, pickPic(win));
    }
  }
  return out;
}
function missExtractM3u8(html){
  html=String(html||'');
  // yt-dlp 方式：页面内 m3u8|...|video|...|playlist|source 混淆串
  try{
    const i=html.indexOf('m3u8|');
    if(i>=0){
      const chunk=html.slice(i+5).split('|playlist|source')[0];
      const words=chunk.split('|').filter(Boolean);
      const videoIndex=words.indexOf('video');
      if(videoIndex>1){
        const protocol=words[videoIndex-1]||'https';
        const videoFormat=words[videoIndex+1]||'';
        const m3u8Path=words.slice(0,5).reverse().join('-');
        const basePath=words.slice(5,videoIndex-1).reverse().join('.');
        if(basePath&&m3u8Path){
          const u=protocol+'://'+basePath+'/'+m3u8Path+'/'+videoFormat+'/'+words[videoIndex]+'.m3u8';
          if(/^https?:\/\/.+\.m3u8/i.test(u)) return u.replace(/\/+/g,'/').replace(':/','://');
        }
      }
    }
  }catch(e){}
  // 直接 URL
  let m=html.match(/https?:\/\/[^"'\\\s<>]*surrit[^"'\\\s<>]*\.m3u8[^"'\\\s<>]*/i)
    ||html.match(/["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i)
    ||html.match(/source\s*=\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/i)
    ||html.match(/(https?:\/\/[a-z0-9.-]+\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/i);
  if(m) return (m[1]||m[0]).replace(/\\u0026/g,'&').replace(/\\\//g,'/');
  return '';
}
async function missList(slug, pg){
  const page=Math.max(1, pg|0);
  let sk=String(slug||'new').replace(/^\/+/,'').replace(/^cn\//,'');
  // 片商：走 search，再按番号关键词严格过滤（去掉侧栏广告厂牌卡）
  if(/^search\//i.test(sk)){
    const kw=sk.slice(7).trim();
    let path='/cn/search/'+encodeURIComponent(kw);
    if(page>1) path+='?page='+page;
    const html=await missFetch(path);
    return missFilterByMaker(missParseList(html, _missHost), kw);
  }
  if(/^makers\//i.test(sk)){
    const name=sk.replace(/^makers\//i,'').trim();
    // 优先 makers 路径（多大小写），失败回退 search
    const variants=[name, name.toLowerCase(), name.toUpperCase(), name.charAt(0).toUpperCase()+name.slice(1).toLowerCase()];
    let html='', used=name;
    for(const v of variants){
      try{
        let path='/cn/makers/'+encodeURIComponent(v);
        if(page>1) path+='?page='+page;
        const h=await missFetch(path);
        if(h && h.length>4000 && !/Just a moment|cf-browser-verification/i.test(h)){ html=h; used=v; break; }
      }catch(e){}
    }
    if(!html){
      let path='/cn/search/'+encodeURIComponent(name);
      if(page>1) path+='?page='+page;
      html=await missFetch(path);
      used=name;
    }
    return missFilterByMaker(missParseList(html, _missHost), used);
  }
  let path='/cn/'+sk;
  if(page>1) path+='?page='+page;
  const html=await missFetch(path);
  // 普通分类也去掉广告厂牌卡
  return missParseList(html, _missHost).filter(function(it){
    const code=((it.href||'').split('/').pop()||'').split('?')[0];
    const t=String(it.title||'').trim();
    if(/^(10musume|naughty\d+|kin8tengoku|caribbeancom|caribbeancompr|xxx-av|1pondo|tokyo-hot|heyzo|pacopacomama)$/i.test(code)) return false;
    if(/^(10MUSUME|NAUGHTY\d+|Caribbeancom|Caribbeancompr|XXX-AV|HEYZO|一本道|东京热|人妻斩)$/i.test(t)) return false;
    return true;
  });
}
function missFilterByMaker(list, kw){
  kw=String(kw||'').trim();
  if(!kw||!list||!list.length) return list||[];
  const raw=kw.toLowerCase();
  // 各厂牌可匹配的番号/路径关键词（任一命中即可）
  const map={
    heyzo:['heyzo'],
    caribbeancom:['caribbeancom','caribbean-com'],
    caribbeancompr:['caribbeancompr','caribbeancompremature'],
    '1pondo':['1pondo','1pon','ippondo'],
    pacopacomama:['pacopacomama','paco'],
    'tokyo-hot':['tokyo-hot','tokyohot','tokyo_hot'],
    tokyohot:['tokyo-hot','tokyohot'],
    'xxx-av':['xxx-av','xxxav','xxx_av'],
    xxxav:['xxx-av','xxxav','xxx_av'],
    heydouga:['heydouga','hey-douga']
  };
  let keys=map[raw.replace(/\s+/g,'')] || map[raw.replace(/[-\s]/g,'')] || [];
  if(!keys.length){
    // 通用：用关键词本身
    keys=[raw.replace(/\s+/g,'').replace(/-/g,'')];
  }
  // 也把原始 kw 去符号加入
  keys=keys.concat([raw, raw.replace(/-/g,''), raw.replace(/\s+/g,'')]);
  keys=keys.map(function(x){return String(x).toLowerCase();}).filter(Boolean);
  // 去重
  keys=keys.filter(function(v,i,a){return a.indexOf(v)===i;});

  const out=list.filter(function(it){
    const href=String(it.href||'').toLowerCase();
    const title=String(it.title||'').toLowerCase();
    const code=(href.split('/').pop()||'').split('?')[0];
    // 必须像影片：路径或标题含数字
    if(!/\d{2,}/.test(code) && !/\d{2,}/.test(title)) return false;
    // 排除纯广告厂牌
    if(/^(10musume|naughty\d+|kin8tengoku)$/i.test(code)) return false;
    const blob=(code+' '+title+' '+href).replace(/\s+/g,'');
    return keys.some(function(k){
      if(!k) return false;
      const k2=k.replace(/-/g,'');
      return blob.indexOf(k)>=0 || (k2 && blob.indexOf(k2)>=0);
    });
  });
  return out; // 严格：不过滤到就空，不回退成杂牌广告
}
async function missDetail(v){
  const href=String(v.href||'');
  const html=await missFetch(href);
  let title=v.title||'';
  const ogt=html.match(/property="og:title"\s+content="([^"]+)"/i)||html.match(/content="([^"]+)"\s+property="og:title"/i);
  if(ogt) title=ogt[1].replace(/\s*[|-]\s*MissAV.*$/i,'').trim();
  else{
    const h1=html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if(h1) title=String(h1[1]).replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim()||title;
  }
  let pic=v.pic||'';
  const og=html.match(/property="og:image"\s+content="([^"]+)"/i)||html.match(/content="([^"]+)"\s+property="og:image"/i);
  if(og) pic=og[1];
  if(!pic){
    const im=html.match(/data-src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    if(im) pic=im[1];
  }
  const u=missExtractM3u8(html);
  const pans=[];
  if(u){
    pans.push({name:title||'正片',title:title,url:u,type:'最高画质',flag:'最高画质',siteName:'麻豆',_online:true,_miss:true});
  }
  // 回写封面到列表项
  try{ if(pic&&v) v.pic=pic; }catch(e){}
  return {info:{title,pic,desc:'',siteName:'麻豆'},pans};
}

/* ===== 134X（https://134x.com）X/Twitter 长视频，挂在麻豆下 ===== */
const X134_HOST='https://134x.com';
async function x134Fetch(path){
  const url=/^https?:\/\//i.test(path)?path:(X134_HOST+(/^\//.test(path)?path:'/'+path));
  const fm=await fmReady();
  const headers={
    'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept':'text/html,application/xhtml+xml',
    'Accept-Language':'zh-TW,zh;q=0.9,en;q=0.8',
    'Referer':X134_HOST+'/'
  };
  if(fm&&fm.req){
    const r=await fm.req(url,{method:'GET',headers,responseType:'text',timeout:16});
    if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r&&r.status)));
    return typeof r.body==='string'?r.body:(r.body==null?'':String(r.body));
  }
  if(typeof _reqViaBrowser==='function'){
    const txt=await _reqViaBrowser(url,'GET',null,headers,16,true);
    if(txt!=null&&txt!=='') return txt;
    throw new Error('134X 浏览器通道无响应');
  }
  const resp=await fetch(url,{headers});
  if(!resp.ok) throw new Error('HTTP '+resp.status);
  return await resp.text();
}
function x134ParseList(html){
  const out=[]; const seen=new Set();
  // SSR 脱水数据：tweetId + media mp4
  const re=/tweetId:"(\d+)"[\s\S]{0,800}?text:"((?:\\.|[^"\\])*)"[\s\S]{0,1200}?media:"(https:\/\/video\.twimg\.com\/[^"]+)"/g;
  let m;
  while((m=re.exec(html))){
    const id=m[1];
    if(seen.has(id)) continue;
    seen.add(id);
    let text='';
    try{ text=JSON.parse('"'+m[2].replace(/\\"/g,'"')+'"'); }catch(e){ text=m[2].replace(/\\n/g,' ').replace(/\\"/g,'"'); }
    text=clean(String(text||'').replace(/https?:\/\/t\.co\/\w+/g,'').trim());
    const url=m[3];
    // 时长（毫秒）
    let dur='';
    const dm=html.slice(m.index, m.index+900).match(/durationMillis:(\d+)/);
    if(dm){
      const sec=Math.floor(parseInt(dm[1],10)/1000);
      if(sec>=3600) dur=Math.floor(sec/3600)+'小时'+Math.floor((sec%3600)/60)+'分';
      else if(sec>=60) dur=Math.floor(sec/60)+'分';
      else dur=sec+'秒';
    }
    // 作者
    let author='';
    const am=html.slice(Math.max(0,m.index-400), m.index+50).match(/screenName:"([^"]+)"/);
    if(am) author='@'+am[1];
    // 封面：只用视频 posterUrl（非空），绝不取头像 profileImage
    let pic='';
    const pm=html.slice(m.index, m.index+600).match(/posterUrl:"(https?:\/\/[^"]+)"/);
    if(pm && pm[1] && !/profile_images/i.test(pm[1])) pic=pm[1];
    // 列表页 SSR 常无 poster，留给 hydrate 从 /video/{id} 补
    const title=text||('X视频 '+id);
    out.push({
      title:title.slice(0,120),
      href:'x134://'+id,
      pic,
      remark:dur||'134X',
      siteId:'madou',
      siteName:'麻豆',
      _x134:true,
      _x134Id:id,
      _x134Url:url,
      _online:true,
      _noTmdb:true,
      _land:true,
      quality:author||''
    });
  }
  // 兜底：仅有 /video/{id} + twimg 链接
  if(!out.length){
    const re2=/\/video\/(\d{10,})/g;
    while((m=re2.exec(html))){
      const id=m[1];
      if(seen.has(id)) continue;
      seen.add(id);
      out.push({
        title:'X视频 '+id,
        href:'x134://'+id,
        pic:'',
        remark:'134X',
        siteId:'madou', siteName:'麻豆',
        _x134:true, _x134Id:id, _online:true, _noTmdb:true, _land:true
      });
    }
  }
  return out;
}
// 从详情页取视频封面（pbs.twimg.com/media/...），不是头像
async function x134FetchPoster(id){
  try{
    const html=await x134Fetch('/video/'+id);
    const m=html.match(/posterUrl:"(https?:\/\/pbs\.twimg\.com\/(?!profile_images)[^"]+)"/)
      || html.match(/og:image[^>]+content="(https?:\/\/pbs\.twimg\.com\/(?!profile_images)[^"]+)"/)
      || html.match(/posterUrl:"(https?:\/\/(?!pbs\.twimg\.com\/profile_images)[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    if(m && m[1] && !/profile_images/i.test(m[1])) return m[1];
  }catch(e){}
  return '';
}
// 列表批量补封面：并发 8，最多等 2.5s
async function x134HydratePosters(list){
  const need=(list||[]).filter(x=>x&&x._x134Id&&(!x.pic||/profile_images/i.test(String(x.pic||''))));
  if(!need.length) return list;
  const queue=need.slice();
  const workers=Array.from({length:Math.min(8, queue.length)}, async function(){
    while(queue.length){
      const it=queue.shift();
      if(!it) break;
      try{
        const pic=await x134FetchPoster(it._x134Id);
        if(pic){ it.pic=pic; it._sitePic=pic; }
      }catch(e){}
    }
  });
  await Promise.race([
    Promise.all(workers),
    new Promise(r=>setTimeout(r, 2500))
  ]);
  return list;
}
async function x134List(kind, pg){
  const page=Math.max(1, pg|0);
  let path='/';
  const k=String(kind||'home');
  // 首页 / 是前端 JS 拉时间线，SSR 无列表；「最新」改走有 SSR 数据的源
  if(k==='popular'||k==='热门') path='/popular';
  else if(k==='featured'||k==='精选') path='/featured';
  else if(k==='home'||k==='最新'||k===''||k==='/') path='/popular'; // 最新≈热门时间线（站方首页无静态数据）
  else path='/popular';
  if(page>1) path+=(path.indexOf('?')>=0?'&':'?')+'page='+page;
  let html=await x134Fetch(path);
  let list=x134ParseList(html).slice(0,40);
  // 若仍空，再试 featured
  if(!list.length && path.indexOf('/featured')<0){
    try{
      let p2='/featured'+(page>1?('?page='+page):'');
      html=await x134Fetch(p2);
      list=x134ParseList(html).slice(0,40);
    }catch(e){}
  }
  await x134HydratePosters(list);
  return list;
}
async function x134Search(q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  const html=await x134Fetch('/search?q='+encodeURIComponent(kw));
  const list=x134ParseList(html).slice(0,40);
  await x134HydratePosters(list);
  return list;
}
async function x134Detail(v){
  const id=String((v&&(v._x134Id||String(v.href||'').replace(/^x134:\/\//,'')))||'').trim();
  let info={title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:'',siteName:'麻豆'};
  // 若列表误用了头像，清空，后面用详情封面覆盖
  if(info.pic && /profile_images/i.test(info.pic)) info.pic='';
  let pans=[];
  let url=(v&&v._x134Url)||'';
  if(id){
    try{
      const html=await x134Fetch('/video/'+id);
      const m=html.match(/media:"(https:\/\/video\.twimg\.com\/[^"]+)"/);
      if(m) url=m[1];
      const poster=html.match(/posterUrl:"(https?:\/\/pbs\.twimg\.com\/(?!profile_images)[^"]+)"/)
        || html.match(/og:image[^>]+content="(https?:\/\/pbs\.twimg\.com\/(?!profile_images)[^"]+)"/);
      if(poster&&poster[1]&&!/profile_images/i.test(poster[1])) info.pic=poster[1];
      const tm=html.match(/text:"((?:\\.|[^"\\])*)"/);
      if(tm){
        try{ info.title=clean(JSON.parse('"'+tm[1].replace(/\\"/g,'"')+'"')); }catch(e){}
      }
      if(!info.title) info.title=(v&&v.title)||('X视频 '+id);
    }catch(e){ console&&console.warn&&console.warn('[x134 detail]',e); }
  }
  if(url){
    pans.push({
      name:info.title||'正片',
      title:info.title||'正片',
      url:url,
      type:'最高画质',
      flag:'134X',
      siteName:'麻豆',
      _online:true,
      _x134:true
    });
  }
  return {info,pans,filmTitle:info.title};
}

async function adultxList(s, cat, pg){
  const c=String(cat||'').trim();
  if(c.indexOf('bat:')===0){
    return await batList(c.slice(4), pg);
  }
  if(c.indexOf('miss:')===0 || c==='miss'){
    const slug=c==='miss'?'new':c.slice(5);
    return await missList(slug||'new', pg);
  }
  /* 134X：X/Twitter 长视频 */
  if(c.indexOf('x134:')===0 || c==='x134'){
    const kind=c==='x134'?'home':c.slice(5);
    const list=await x134List(kind||'home', pg);
    return (list||[]).map(function(x){
      x.siteId='madou'; x.siteName='麻豆'; x._x134=true; x._land=true; x._noTmdb=true;
      return x;
    });
  }
  /* 321AV：与 MissAV 同级，挂在麻豆站源下 */
  if(c.indexOf('av321:')===0 || c==='av321'){
    const id=c==='av321'?'20':c.slice(6);
    const s321={id:'av321',name:'321AV',domains:['https://321av.art','https://321av.net'],type:'avcms'};
    const list=await avcmsList(s321, id||'20', pg);
    return (list||[]).map(function(x){
      x.siteId='madou'; x.siteName='麻豆'; x._avcms=true; x._av321=true; x._land=true; x._noTmdb=true;
      return x;
    });
  }
  /* LissAV：Streamit，挂在麻豆站源下，横版卡片 */
  if(c.indexOf('liss:')===0 || c==='liss'){
    const slug=c==='liss'?'videos/new-releases':c.slice(5);
    const sL={id:'lissav',name:'LissAV',domains:['https://lissav.vip','https://lissav.net','https://lissav.pro'],type:'liss'};
    const list=await hg02List(sL, slug||'videos/new-releases', pg);
    return (list||[]).map(function(x){
      x.siteId='madou'; x.siteName='麻豆'; x._liss=true; x._hg02=true; x._land=true; x._noTmdb=true;
      x.remark='LissAV';
      return x;
    });
  }
  /* 18AV：挂在麻豆下，横版卡片，仅 1080 */
  if(c.indexOf('av18:')===0 || c==='av18'){
    const slug=c==='av18'?'chinese_random':c.slice(5);
    const s18={id:'av18',name:'18AV',domains:['https://18av02.com','https://www.18av02.com'],type:'av18'};
    const list=await av18List(s18, slug||'chinese_random', pg);
    return (list||[]).map(function(x){
      x.siteId='madou'; x.siteName='麻豆'; x._av18=true; x._land=true; x._noTmdb=true;
      x.remark='18AV';
      return x;
    });
  }
  // md:xxx → 原 WordPress 分类 slug
  let slug=c;
  if(c.indexOf('md:')===0) slug=c.slice(3);
  // 一级 md/md2 落到 catGroups 首项已在 resolveCat；此处直接当 slug
  if(/^md\d*$/.test(slug)){
    // 一级分组本身：用默认子分类
    const g=(s.catGroups&&s.catGroups[slug])||[];
    if(g.length) slug=String(g[0][0]||'').replace(/^md:/,'');
  }
  const path='/category/'+encodeURIComponent(slug)+'/page/'+Math.max(1,pg|0);
  try{
    const r=await get(Object.assign({},s,{domains:['https://madou.club']}), path);
    const d=doc(r.html||'');
    const els=[...d.querySelectorAll('article.excerpt')];
    return els.map(e=>cardFrom(e,r.base||'https://madou.club',s)).filter(x=>x&&x.href&&x.title).map(x=>{x._noTmdb=true;x.siteId='madou';x.siteName='麻豆';return x;}).slice(0,60);
  }catch(e){ return []; }
}
async function adultxSearch(s,q){
  const ekw=encodeURIComponent(String(q||'').trim());
  const out=[]; const seen=new Set();
  // 麻豆搜索
  try{
    const r=await get(Object.assign({},s,{domains:['https://madou.club']}), '/?s='+ekw);
    const d=doc(r.html||'');
    const els=[...d.querySelectorAll('article.excerpt')];
    for(const e of els){
      const c=cardFrom(e,r.base||'https://madou.club',s);
      if(c&&c.href&&!seen.has(c.href)){ seen.add(c.href); c._noTmdb=true; out.push(c); }
    }
  }catch(e){}
  // MissAV 搜索（直接解析，不走片商过滤）
  try{
    const html=await missFetch('/cn/search/'+ekw);
    for(const c of missParseList(html, _missHost)){
      if(c.href&&!seen.has(c.href)){ seen.add(c.href); out.push(c); }
    }
  }catch(e){}
  // 134X 搜索
  try{
    const list=await x134Search(q);
    for(const c of (list||[])){
      if(c.href&&!seen.has(c.href)){ seen.add(c.href); out.push(c); }
    }
  }catch(e){}
  // 321AV 搜索
  try{
    const s321={id:'av321',name:'321AV',domains:['https://321av.art','https://321av.net'],type:'avcms'};
    const list=await avcmsSearch(s321, q);
    for(const c of (list||[])){
      if(c.href&&!seen.has(c.href)){
        seen.add(c.href);
        c.siteId='madou'; c.siteName='麻豆'; c._avcms=true; c._av321=true; c._land=true; c._noTmdb=true;
        out.push(c);
      }
    }
  }catch(e){}
  // LissAV 搜索
  try{
    const sL={id:'lissav',name:'LissAV',domains:['https://lissav.vip','https://lissav.net','https://lissav.pro'],type:'liss'};
    const list=await hg02Search(sL, q);
    for(const c of (list||[])){
      if(c.href&&!seen.has(c.href)){
        seen.add(c.href);
        c.siteId='madou'; c.siteName='麻豆'; c._liss=true; c._hg02=true; c._land=true; c._noTmdb=true; c.remark='LissAV';
        out.push(c);
      }
    }
  }catch(e){}
  // 18AV 搜索
  try{
    const s18={id:'av18',name:'18AV',domains:['https://18av02.com','https://www.18av02.com'],type:'av18'};
    const list=await av18Search(s18, q);
    for(const c of (list||[])){
      if(c.href&&!seen.has(c.href)){
        seen.add(c.href);
        c.siteId='madou'; c.siteName='麻豆'; c._av18=true; c._land=true; c._noTmdb=true; c.remark='18AV';
        out.push(c);
      }
    }
  }catch(e){}
  return out.slice(0,80);
}


async function madouFetchText(url){
  const fm=await fmReady();
  if(fm&&fm.req){
    const r=await fm.req(url,{method:'GET',headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36','Referer':'https://madou.club/'},responseType:'text',timeout:14});
    if(!r||!r.ok) throw new Error((r&&r.error)||('HTTP '+(r?r.status:'?')));
    return typeof r.body==='string'?r.body:(r.body==null?'':String(r.body));
  }
  if(typeof _reqViaBrowser==='function'){
    const txt=await _reqViaBrowser(url,'GET',null,{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36','Referer':'https://madou.club/'},14,true);
    if(txt!=null&&txt!=='') return txt;
    throw new Error('麻豆浏览器通道无响应');
  }
  const resp=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0'},referrer:'https://madou.club/'});
  if(!resp.ok) throw new Error('HTTP '+resp.status);
  return await resp.text();
}
async function madouExtractOnline(html){
  if(!html) return null;
  // iframe 可能无引号：src=https://dash.madou.club/share/xxx
  let m=html.match(/src\s*=\s*["']?(https?:\/\/dash\.madou\.club\/share\/[a-zA-Z0-9]+)["'\s>]/i)
    ||html.match(/src\s*=\s*["']?(https?:\/\/[^"'\s>]+\.madou\.[^"'\s>]+\/share\/[a-zA-Z0-9]+)["'\s>]/i)
    ||html.match(/https?:\/\/dash\.madou\.club\/share\/[a-zA-Z0-9]+/i);
  if(!m) return null;
  const playerUrl=m[1]||m[0];
  const playerHtml=await madouFetchText(playerUrl);
  const tokenM=playerHtml.match(/var\s+token\s*=\s*["']([^"']*)["']/);
  const m3u8M=playerHtml.match(/var\s+m3u8\s*=\s*["']([^"']+)["']/);
  if(!m3u8M) return null;
  let path=m3u8M[1];
  const dashBase=(playerUrl.match(/^(https?:\/\/[^\/]+)/i)||[])[1]||'https://dash.madou.club';
  if(path.startsWith('/')) path=dashBase+path;
  else if(!/^https?:\/\//i.test(path)) path=dashBase.replace(/\/+$/,'')+'/'+path.replace(/^\/+/,'');
  const token=(tokenM&&tokenM[1])||'';
  if(token) path+=(path.indexOf('?')>=0?'&':'?')+'token='+token;
  return {url:path, shareUrl:playerUrl};
}
async function madouResolveShare(shareUrl){
  if(!shareUrl) return null;
  try{
    const playerHtml=await madouFetchText(shareUrl);
    const tokenM=playerHtml.match(/var\s+token\s*=\s*["']([^"']*)["']/);
    const m3u8M=playerHtml.match(/var\s+m3u8\s*=\s*["']([^"']+)["']/);
    if(!m3u8M) return null;
    let path=m3u8M[1];
    const dashBase=(String(shareUrl).match(/^(https?:\/\/[^\/]+)/i)||[])[1]||'https://dash.madou.club';
    if(path.startsWith('/')) path=dashBase+path;
    else if(!/^https?:\/\//i.test(path)) path=dashBase.replace(/\/+$/,'')+'/'+path.replace(/^\/+/,'');
    const token=(tokenM&&tokenM[1])||'';
    if(token) path+=(path.indexOf('?')>=0?'&':'?')+'token='+token;
    return path;
  }catch(e){ return null; }
}
/* 抓 master 列表挑最高分辨率（参考 jable）；已是媒体列表则原样返回 */
async function madouResolveHls(masterUrl){
  try{
    const txt=await madouFetchText(masterUrl);
    if(!txt||txt.indexOf('#EXT-X-STREAM-INF')===-1) return {url:masterUrl,h:0};
    const lines=txt.split(/\r?\n/);
    let best=null,bestScore=-1;
    for(let i=0;i<lines.length;i++){
      if(!/#EXT-X-STREAM-INF/i.test(lines[i])) continue;
      const res=lines[i].match(/RESOLUTION=\d+x(\d+)/i);
      const bw=lines[i].match(/BANDWIDTH=(\d+)/i);
      const h=res?parseInt(res[1],10):0;
      const score=res?h:(bw?parseInt(bw[1],10)/1000:0);
      let j=i+1;
      while(j<lines.length&&(!lines[j].replace(/\s/g,'')||lines[j].charAt(0)==='#')) j++;
      let vurl=j<lines.length?lines[j].replace(/^\s+|\s+$/g,''):'';
      if(!vurl) continue;
      try{ vurl=new URL(vurl, masterUrl).href; }catch(e){}
      if(score>bestScore){ bestScore=score; best={url:vurl,h:h}; }
    }
    return best||{url:masterUrl,h:0};
  }catch(e){ return {url:masterUrl,h:0}; }
}



/* ===== 吃瓜（https://57cg4.com）===== */

function chigua57MediaHeaders(){
  return {
    'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Referer':'https://57cg4.com/',
    'Origin':'https://57cg4.com',
    'Accept':'*/*'
  };
}
/** 给 chigua.media 资源加原生代理头（封面/播放），无桥接时原样返回 */
function chigua57GateUrl(url, accept){
  if(!url) return url;
  if(/^blob:|^data:/i.test(url)) return url;
  if(!/chigua\.media/i.test(String(url))) return url;
  try{
    if(window.fm && fm.res){
      const h=chigua57MediaHeaders();
      if(accept) h['Accept']=accept;
      return fm.res(url, { headers: h });
    }
  }catch(e){}
  // 浏览器直连时，chigua.media CDN 有 Referer 防盗链（Referer 不是 57cg4.com 返回 403）。
  // 直连 <img> 必挂。需通过 fetch+Blob 方式加载（绕过 <img> 的 Referer 策略），
  // 由 chigua57HydrateCovers 在 fm 桥接不可用时走 fetch+arraybuffer 兜底。
  return url;
}
function isChigua57Item(v,p){
  try{
    if(v&&(v.siteId==='cg57'||v._chigua57Id)) return true;
    if(p&&(p._chigua57||p.siteName==='吃瓜')) return true;
    const href=String((v&&v.href)||(p&&p.pageUrl)||'');
    if(/57cg4\.com/i.test(href)||/chigua57:\/\//i.test(href)) return true;
    const u=String((p&&p.url)||'');
    if(/chigua\.media/i.test(u)) return true;
  }catch(e){}
  return false;
}



const _cg57BlobCache={};
async function chigua57HydrateCovers(root){
  try{
    root=root||document;
    const imgs=[...root.querySelectorAll('img[data-cg57-src]')];
    if(!imgs.length) return;
    let fm=null;
    try{ fm=window.fm||(typeof fmReady==='function'?await fmReady():null); }catch(e){}
    for(const img of imgs){
      if(img.getAttribute('data-cg57-done')==='1' && img.complete && img.naturalWidth>0) continue;
      const raw=img.getAttribute('data-cg57-src');
      if(!raw) continue;
      const ok=function(){
        try{
          img.setAttribute('data-cg57-done','1');
          img.style.display='';
          img.style.opacity='1';
          img.dataset.failed='';
          const poster=img.closest('.poster');
          if(poster){
            const ph=poster.querySelector('.noimg');
            if(ph) ph.remove();
            poster.dataset.fb='';
          }
        }catch(e){}
      };
      if(img.complete && img.naturalWidth>0){ ok(); continue; }
      try{
        if(fm&&fm.res){
          const gated=fm.res(raw,{headers:Object.assign(chigua57MediaHeaders(),{'Accept':'image/*,*/*'})});
          if(gated){
            const success=await new Promise(function(resolve){
              const t=setTimeout(function(){ resolve(false); }, 12000);
              img.addEventListener('load', function(){ clearTimeout(t); ok(); resolve(true); }, {once:true});
              img.addEventListener('error', function(){ clearTimeout(t); resolve(false); }, {once:true});
              img.src=gated;
            });
            if(success) continue;
          }
        }
        if(fm&&fm.req){
          if(typeof _cg57BlobCache!=='undefined' && _cg57BlobCache[raw]){ img.src=_cg57BlobCache[raw]; ok(); continue; }
          const r=await fm.req(raw,{method:'GET',headers:Object.assign(chigua57MediaHeaders(),{'Accept':'image/*,*/*'}),responseType:'arraybuffer',timeout:20});
          if(r&&r.ok&&r.body!=null){
            let body=r.body;
            if(!(body instanceof ArrayBuffer) && body.buffer) body=body.buffer;
            const blob=new Blob([body],{type:'image/jpeg'});
            const bu=URL.createObjectURL(blob);
            try{ _cg57BlobCache[raw]=bu; }catch(e){}
            img.src=bu;
            ok();
          }
        }
        // 浏览器直连无 fm 桥接：fetch() 可以自定义 Referer（<img> 不行），
        // 拿到 ArrayBuffer 转 Blob URL 后赋给 img.src，绕过 CDN 防盗链。
        if(!fm){
          if(typeof _cg57BlobCache!=='undefined' && _cg57BlobCache[raw]){ img.src=_cg57BlobCache[raw]; ok(); continue; }
          const tryFetchBlob=async function(u){
            const fr=await fetch(u);
            if(!fr.ok) return false;
            const ab=await fr.arrayBuffer();
            if(!ab||ab.byteLength<100) return false;
            const blob=new Blob([ab],{type:'image/jpeg'});
            const bu=URL.createObjectURL(blob);
            try{ _cg57BlobCache[raw]=bu; }catch(e){}
            img.src=bu;
            ok();
            return true;
          };
          let done57=false;
          try{ done57=await tryFetchBlob(raw); }catch(eBf){}
          if(!done57){
            // 直连被 Referer/CORS 挡：经采集代理带 h_Referer 拉图转 Blob
            try{
              if(typeof adult4ProxyUrl==='function'){
                const g=adult4ProxyUrl(raw,'https://57cg4.com/');
                if(g&&g!==raw) done57=await tryFetchBlob(g);
              }
            }catch(ePx){}
          }
        }
      }catch(e){}
    }
  }catch(e){}
}

function chigua57Abs(base, path){
  try{
    if(!path) return '';
    if(/^https?:\/\//i.test(path)) return path;
    const b=(base||'https://57cg4.com').replace(/\/+$/,'');
    return path.startsWith('/') ? b+path : b+'/'+path;
  }catch(e){ return path||''; }
}

/** 去掉「AI成人漫剧短剧」等站点前缀，只留真实片名 */
function chigua57CleanTitle(t){
  let s=String(t||'').trim();
  if(!s) return s;
  s=s
    .replace(/^AI\s*成人\s*短剧\s*/i,'')
    .replace(/^成人\s*AI\s*短剧\s*/i,'')
    .replace(/^AI\s*短剧\s*/i,'')
    .replace(/^【?AI成人漫剧短剧】?\s*/i,'')
    .replace(/^成人短剧\s*/i,'')
    .trim();
  return s||String(t||'').trim();
}
function chigua57ParseCards(html, s, base){
  const out=[];
  const seen=new Set();
  const re=/href="(\/events\/(\d+)\/?)"[^>]*>[\s\S]*?<img[^>]+src="([^"]+)"[^>]*alt="([^"]*)"/gi;
  let m;
  while((m=re.exec(html))){
    const path=m[1], id=m[2], pic=m[3], title=(m[4]||'').trim();
    if(!id||seen.has(id)) continue;
    seen.add(id);
    const t=chigua57CleanTitle(title||'')||('吃瓜 #'+id);
    out.push({
      title:t,
      name:t,
      href:chigua57Abs(base, path),
      pic:pic||'',
      remark:'',
      siteId:s.id,
      siteName:s.name||'吃瓜',
      _chigua57Id:id,
      _noTmdb:true
    });
  }
  // fallback: looser match if structure differs
  if(!out.length){
    const re2=/href="(\/events\/(\d+)\/?)"/gi;
    while((m=re2.exec(html))){
      const path=m[1], id=m[2];
      if(!id||seen.has(id)) continue;
      seen.add(id);
      // try find nearby img/alt
      const slice=html.slice(Math.max(0,m.index-50), m.index+800);
      const im=slice.match(/src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
      const am=slice.match(/alt="([^"]+)"/i);
      const t=chigua57CleanTitle((am&&am[1]||'').trim())||('吃瓜 #'+id);
      out.push({
        title:t,name:t,href:chigua57Abs(base,path),pic:im?im[1]:'',remark:'',
        siteId:s.id,siteName:s.name||'吃瓜',_chigua57Id:id,_noTmdb:true
      });
    }
  }
  return out;
}

/* ===== X：HSEX / 591AV / OKXXX / 坏新闻 / 吃瓜（一级站源 + 二级分类，参考 MissAV） ===== */
function _xsiteParseCat(cat){
  const c=String(cat||'').trim();
  if(c.indexOf('hsex:')===0) return {src:'hsex', id:c.slice(5)||'list-1.htm'};
  if(c.indexOf('av591:')===0) return {src:'av591', id:c.slice(6)||'pp1/'};
  if(c.indexOf('okxxx:')===0) return {src:'okxxx', id:c.slice(6)||'popular'};
  if(c.indexOf('bn:')===0) return {src:'bn', id:c.slice(3)||'sort-hot'};
  if(c.indexOf('cg51:')===0){ const cid=c.slice(5)||'wpcz'; return {src:'cg51', id:(cid==='home'||cid==='history')?'wpcz':cid}; }
  if(c.indexOf('cg:')===0) return {src:'cg', id:c.slice(3)||'hot'};
  // 一级分组 id（resolveCat 前的兜底）
  if(c==='hsex') return {src:'hsex', id:'list-1.htm'};
  if(c==='av591') return {src:'av591', id:'pp1/'};
  if(c==='okxxx') return {src:'okxxx', id:'popular'};
  if(c==='bn') return {src:'bn', id:'sort-hot'};
  if(c==='cg') return {src:'cg', id:'hot'};
  if(c==='cg51') return {src:'cg51', id:'wpcz'};
  // 兼容旧 id（无前缀）
  if(/^(sort-|tag\/)/.test(c)) return {src:'bn', id:c};
  if(c==='hot_list-1.htm'||c==='hsex:hot_list-1.htm') return {src:'hsex', id:'list-1.htm?sort=hot'}; if(/^(list-|hot_list|top7_list|top_list|5min_list|long_list)/.test(c)) return {src:'hsex', id:c};
  if(/^(pp1\/|new\/|categories\/)/.test(c)) return {src:'av591', id:c};
  if(/^(popular|most-popular|top-rated)$/.test(c)) return {src:'okxxx', id:c};
  return {src:'cg', id:c||'hot'};
}
async function _xsiteBnList(bn, cat, pg){
  if(!bn) return [];
  // 超时 4s：bad.news 大陆直连必超时，长等只会拖慢首屏；失败即回落采集代理
  const path=catUrl(bn, cat||'sort-hot', pg);
  const r=await get(bn, path, 12, true);
  const d=doc(r.html||'');
  const els=[...d.querySelectorAll(bn.listSelector||'.twi.hasMedia.link,.link.show')];
  return els.map(e=>cardFrom(e, r.base||(bn.domains&&bn.domains[0])||'https://bad.news', bn)).filter(x=>x&&x.href&&x.title).slice(0,60);
}
async function xsiteList(s, cat, pg){
  const parsed=_xsiteParseCat(cat);
  if(parsed.src==='hsex'){
    const sub=SITES.find(x=>x.id==='hsex');
    if(!sub) return [];
    try{
      const list=await hsexList(sub, parsed.id, pg)||[];
      return list.map(c=>{ c.siteId=c.siteId||'hsex'; c.siteName=c.siteName||'肉视频'; c._land=true; c._rouvid=true; c._hsex=true; return c; });
    }catch(e){ throw new Error('肉视频：'+(e&&e.message||'加载失败')); }
  }
  if(parsed.src==='av591'){
    const sub=SITES.find(x=>x.id==='av591');
    if(!sub) return [];
    try{
      const list=await av591List(sub, parsed.id, pg)||[];
      return list.map(c=>{ c.siteId=c.siteId||'av591'; c.siteName=c.siteName||'591AV'; c._land=true; return c; });
    }catch(e){ throw new Error('591AV：'+(e&&e.message||'加载失败')); }
  }
  if(parsed.src==='okxxx'){
    const sub=SITES.find(x=>x.id==='okxxx');
    if(!sub) return [];
    try{
      const list=await porn91List(sub, parsed.id, pg)||[];
      return list.map(c=>{ c.siteId=c.siteId||'okxxx'; c.siteName=c.siteName||'91Porn'; c._91porn=true; c._land=true; return c; });
    }catch(e){ throw new Error('91Porn：'+(e&&e.message||'加载失败')); }
  }
  if(parsed.src==='bn'){
    const bn=SITES.find(x=>x.id==='badnews');
    try{
      const list=await _xsiteBnList(bn, parsed.id, pg);
      return (list||[]).map(c=>{ c.siteId=c.siteId||'badnews'; c.siteName=c.siteName||'坏新闻'; return c; });
    }catch(e){ throw new Error('坏新闻：'+(e&&e.message||'加载失败')); }
  }
  if(parsed.src==='cg51'){
    const s51=SITES.find(x=>x.id==='cg51');
    if(!s51) return [];
    try{
      const list=await chigua51List(s51, parsed.id, pg)||[];
      return list.map(c=>{ c.siteId=c.siteId||'cg51'; c.siteName=c.siteName||'51吃瓜'; return c; });
    }catch(e){ throw new Error('51吃瓜：'+(e&&e.message||'加载失败')); }
  }
  const cg=SITES.find(x=>x.id==='cg57');
  if(!cg) return [];
  try{
    const list=await chigua57List(cg, parsed.id, pg)||[];
    return list.map(c=>{ c.siteId=c.siteId||'cg57'; c.siteName=c.siteName||'吃瓜'; return c; });
  }catch(e){ throw new Error('吃瓜：'+(e&&e.message||'加载失败')); }
}
async function xsiteSearch(s, q){
  // 聚合搜索：HSEX / 591AV / OKXXX / 坏新闻 / 吃瓜
  const bn=SITES.find(x=>x.id==='badnews');
  const cg=SITES.find(x=>x.id==='cg57');
  const hx=SITES.find(x=>x.id==='hsex');
  const a5=SITES.find(x=>x.id==='av591');
  const ox=SITES.find(x=>x.id==='okxxx');
  const ekw=encodeURIComponent(String(q||'').trim());
  const tasks=[];
  if(a5){
    tasks.push((async()=>{
      try{
        const list=await av591Search(a5,q)||[];
        return list.map(c=>{ c.siteId=c.siteId||'av591'; c.siteName=c.siteName||'591AV'; c._land=true; return c; });
      }catch(e){ return []; }
    })());
  }
  if(bn){
    tasks.push((async()=>{
      try{
        const r=await get(bn, (bn.searchUrl||'/search/q-{keyword}/type-all').replace('{keyword}',ekw));
        const d=doc(r.html||'');
        const els=[...d.querySelectorAll(bn.searchListSelector||bn.listSelector||'.twi.hasMedia.link,.link.show')];
        return els.map(e=>cardFrom(e,r.base||'https://bad.news',bn)).filter(x=>x&&x.href&&x.title)
          .map(c=>{ c.siteId=c.siteId||'badnews'; c.siteName=c.siteName||'坏新闻'; return c; });
      }catch(e){ return []; }
    })());
  }
  if(cg){
    tasks.push((async()=>{
      try{
        const list=await chigua57Search(cg,q)||[];
        return list.map(c=>{ c.siteId=c.siteId||'cg57'; c.siteName=c.siteName||'吃瓜'; return c; });
      }catch(e){ return []; }
    })());
  }
  const c51=SITES.find(x=>x.id==='cg51');
  if(c51){
    tasks.push((async()=>{
      try{
        const list=await chigua51Search(c51,q)||[];
        return list.map(c=>{ c.siteId=c.siteId||'cg51'; c.siteName=c.siteName||'51吃瓜'; return c; });
      }catch(e){ return []; }
    })());
  }
  const parts=await Promise.all(tasks);
  const out=[]; const seen=new Set();
  for(const list of parts){
    for(const c of (list||[])){
      const k=String(c.href||'');
      if(!k||seen.has(k)) continue;
      seen.add(k); out.push(c);
    }
  }
  return out.slice(0,80);
}

/* ===== ADULT4 START: Jable / 123AV / Pornhub / XNXX 站内源 =====
 * 模式与 MissAV 一致：get() 统一抓取（App 内 fm.req 原生桥接，浏览器走
 * 直连→采集代理），正则解析卡片 {title,href,pic,remark,siteId,siteName,
 * _land,_noTmdb,_online}，详情返回 {info,pans}，pans 为在线 m3u8/mp4。
 * 结构验证（2026-12-13 本地实测）：
 *  - 123AV：/cn/new 等列表 SSR 卡片、/cn/search?keyword=、详情
 *    player(JSON.parse('[{url:sadie-shop.site/e/<hash>}]'))，再请求
 *    sadie-shop.site/stream?id=<hash> 得 JSON media.stream(m3u8)，已实测通。
 *  - XNXX：/best、/hits、/c/<slug>、/search/<kw>/<page> 列表卡片
 *    thumb-block，详情 html5player.setVideoUrlHigh/Low/HLS，已实测通。
 *  - Pornhub：列表/搜索/详情/embed 已 live 实测通（2026-12-13 复测）。
 *    正常页面含 age verification 多语言文案，拦截判断必须先看有无卡片/
 *    mediaDefinitions 内容，否则误杀；请求带年龄声明 Cookie 并依次回退
 *    www/cn/org 域名，详情无播放地址时用 /embed/<viewkey> 兜底。
 *  - Jable：/latest-updates/<page>/、/hot/<page>/、/videos/<slug>/、
 *    var hlsUrl='...m3u8' 为公开提取器已知结构；实测出口被 Cloudflare
 *    挑战拦住，未能 live 验证，依赖 App 桥接/采集代理出口放行。
 */
function adult4Text(h){
  return String(h||'').replace(/<[^>]*>/g,' ')
    .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;|&apos;/g,"'")
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ')
    .replace(/&#(\d+);/g,function(_,n){try{return String.fromCharCode(+n)}catch(e){return ''}})
    .replace(/\s+/g,' ').trim();
}
function adult4Abs(base,path){
  if(!path) return '';
  path=String(path).replace(/&amp;/g,'&').trim();
  if(/^\/\//.test(path)) return 'https:'+path;
  if(/^https?:\/\//i.test(path)) return path;
  const b=String(base||'').replace(/\/+$/,'');
  return path.charAt(0)==='/'?b+path:b+'/'+path;
}
function adult4Og(html,prop){
  const re=new RegExp('property=["\']og:'+prop+'["\']\\s+content=["\']([^"\']+)["\']','i');
  const re2=new RegExp('content=["\']([^"\']+)["\']\\s+property=["\']og:'+prop+'["\']','i');
  const m=String(html||'').match(re)||String(html||'').match(re2);
  return m?adult4Text(m[1]):'';
}
function adult4ProxyUrl(url,referer){
  // 经采集代理输出并以 h_Referer 透传 Referer（cfReq 同机制）。
  // 实测 phncdn / 123AV 的 CDN 只认源站 Referer：无 Referer 或 Google
  // Referer 一律 412/403，代理不带 h_Referer 同样被拒。
  try{
    if(typeof _cfGateUrl!=='function') return url;
    const g=_cfGateUrl(url);
    if(!g||g===url) return url;
    if(referer&&g.indexOf('?')>=0) return g+'&h_Referer='+encodeURIComponent(referer);
    return g;
  }catch(e){ return url; }
}
function adult4GateUrl(url,referer){
  if(!url||/^blob:|^data:/i.test(url)) return url;
  try{
    if(window.fm&&fm.res){
      return fm.res(url,{headers:{'Accept':'image/*,*/*','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36','Referer':referer||''}});
    }
  }catch(e){}
  return adult4ProxyUrl(url,referer)||url;
}
const ADULT4_REFERERS={jable:'https://jable.tv/',av123:'https://sadie-shop.site/',
  pornhub:'https://www.pornhub.com/',xnxx:'https://www.xnxx.com/',xhamster:'https://xhamster.com/',
  xv:'https://www.xvideos.com/',eporner:'https://www.eporner.com/',youporn:'https://www.youporn.com/',
  spankbang:'https://spankbang.com/',redtube:'https://www.redtube.com/',tube8:'https://www.tube8.com/'};
// 浏览器模式 Referer 锁定的 HLS：浏览器 XHR 无法伪造 Referer（禁止头），
// 直连 phncdn/123 CDN 必 412/403；经代理抓 master+子清单，把分片/密钥
// 全部改写成带 h_Referer 的代理绝对地址后生成 blob 清单给 hls.js。
// （普通代理不重写相对分片，hls.js 会把相对地址解析到代理域名下而失败。）
async function adult4BrowserPlaylist(url,referer){
  const fetchPl=async function(u){
    const g=adult4ProxyUrl(u,referer);
    if(!g||g===u) throw new Error('no proxy');
    const r=await fetch(g);
    if(!r.ok) throw new Error('proxy HTTP '+r.status);
    const t=await r.text();
    if(!/#EXTM3U/.test(t)) throw new Error('not playlist');
    return t;
  };
  let base=url;
  let txt=await fetchPl(url);
  if(/#EXT-X-STREAM-INF/.test(txt)){
    const variant=txt.split(/\r?\n/).filter(function(l){return l.trim()&&l.charAt(0)!=='#';})[0];
    if(!variant) throw new Error('no variant');
    base=new URL(variant.trim(),url).href;
    txt=await fetchPl(base);
  }
  const rewrite=function(line){
    const abs=new URL(line.trim(),base).href;
    return adult4ProxyUrl(abs,referer)||abs;
  };
  const out=txt.split(/\r?\n/).map(function(line){
    const t=line.trim();
    if(!t) return line;
    if(t.charAt(0)!=='#') return rewrite(t);
    if(/URI="[^"]+"/.test(t)) return line.replace(/URI="([^"]+)"/,function(_,u){
      return 'URI="'+rewrite(u)+'"';
    });
    return line;
  }).join('\n');
  return URL.createObjectURL(new Blob([out],{type:'application/vnd.apple.mpegurl'}));
}
function adult4Card(siteId,siteName,flag,title,href,pic,remark){
  const c={title:String(title||'').slice(0,180),href:href,pic:pic||'',remark:remark||'',
    siteId:siteId,siteName:siteName,_land:true,_noTmdb:true,_online:true};
  c[flag]=true;
  return c;
}
function adult4Pic(blk){
  const pats=[/data-src="(https?:\/\/[^"]+)"/i,/data-image="(https?:\/\/[^"]+)"/i,/data-original="(https?:\/\/[^"]+)"/i,
    /<img[^>]+src="(https?:\/\/[^"]+)"/i,
    /<img[^>]+src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
    /src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i];
  for(const p of pats){ const m=String(blk||'').match(p);
    if(m&&m[1]&&!/blank\.gif|placeholder|data:image/i.test(m[1])) return m[1].replace(/&amp;/g,'&'); }
  return '';
}
function adult4Dur(blk){
  const m=String(blk||'').match(/class="[^"]*(?:card__dur|duration)[^"]*"[^>]*>([^<]+)</i)
    ||String(blk||'').match(/(\d{1,2}:\d{2}(?::\d{2})?)/);
  return m?adult4Text(m[1]):'';
}
function adult4HasContent(html){
  // 页面里已有可解析的卡片/播放数据时，年龄声明弹窗与多语言文案不算拦截。
  // 实测 Pornhub 正常列表/详情页也含 "age verification" 等 i18n 文案，
  // 旧判断会把有内容的页面误杀成「年龄验证墙」（用户实测报错即此因）。
  return /pcVideoListItem|view_video\.php\?viewkey=|mediaDefinitions|thumb-block|card__link|video-thumb|stream_data|\/videos\/[a-z0-9]/i.test(String(html||''));
}
function adult4Blocked(html){
  const h=String(html||'');
  if(/just a moment|cf-browser-verification|attention required/i.test(h)) return 'Cloudflare 挑战拦截（换采集代理或在 App 内打开）';
  // XNXX 软封锁「Please visit」短页（与 _isCfChallenge 同口径）：无真内容，别当空列表
  if(h.length<600 && /please visit/i.test(h)) return '源站软封锁当前出口 IP（Please visit，换采集代理出口或在 App 内打开）';
  if(adult4HasContent(h)) return '';
  if(/leastFactor|document\.cookie\s*=\s*["'][^"']*RNKEY/i.test(h)) return '源站 JS Cookie 挑战拦截（换采集代理出口）';
  // 只认真正的年龄墙/地区封锁页特征，不认普通页面里的年龄声明文案
  if(/elected officials in|blocked in your (state|region|country)|this (website|site) is blocked|in compliance with[^<]{0,80}age verification|you must verify your age|age verification (is )?required|verify you are (18|of legal age)[^<]{0,40}to (enter|access|continue)/i.test(h))
    return '源站年龄验证墙拦截当前出口 IP（已自动试备用域名，仍不行请换海外代理出口）';
  return '';
}
async function adult4Fetch(s,path,quiet,opts){
  // 分类（非 quiet）放宽到 24s、浏览器回落预算 32s：XNXX 采集代理出口被软封锁后靠
  // allorigins 公共代理抓大页面，旧版 16s/每代理 6s 必然 abort 成「signal is aborted」。
  const to=quiet?20:24;
  const o=Object.assign({},opts||{},{browserFallbackSec:quiet?24:32});
  let r;
  try{ r=await get(s,path,to,!!quiet,o); }
  catch(e){
    if(_isAbortErr(e)) throw new Error(s.name+' 请求超时：代理均未及时返回，已自动换代理重试，请稍后重试或换网络/代理');
    throw e;
  }
  const blocked=adult4Blocked(r.html);
  if(blocked) throw new Error(s.name+' '+blocked);
  return r;
}
function adult4Pans(v,siteId,siteName,flag,href,vids){
  // vids: [{url,hls,mp4,name}]
  const list=(vids||[]).filter(x=>x&&(x.url||x.hls||x.mp4));
  if(!list.length){
    return [{name:'打开网页',title:(v&&v.title)||'',url:href,type:'官网',flag:'官网',
      siteName:siteName,pageUrl:href,_online:true,_official:true,_land:true,siteId:siteId}];
  }
  // 播放地址保留原始 CDN 地址，不在此套代理：
  // - App 内原生播放器直连，靠 playPan 的 headers 带源站 Referer
  //   （phncdn 只认 pornhub.com、123 CDN 只认 sadie-shop.site，
  //   此前默认 Google Referer 被 412/403，表现为播放超时/一直转圈）；
  // - 纯浏览器在 playPan 浏览器分支用 adult4BrowserPlaylist 重写清单。
  const referer=(list[0]&&list[0].referer)||ADULT4_REFERERS[siteId]||'';
  const pans=list.map(function(vid,i){
    const hls=vid.hls||'', mp4=vid.mp4||'';
    const p={name:vid.name||(i===0?'正片':'正片 '+(i+1)),title:(v&&v.title)||'',
      url:hls||mp4||vid.url,type:'在线',flag:'在线',siteName:siteName,
      pageUrl:href,_online:true,_land:true,siteId:siteId,_hls:hls,_mp4:mp4,
      _playReferer:referer,_hlsLowStart:!!vid._hlsLowStart,_epIndex:i};
    p[flag]=true;
    return p;
  });
  // 全部档位挂到每条，播放器内可切档（此前没挂，UI 只见一个默认档）
  pans.forEach(function(p){ p._allEpisodes=pans; });
  return pans;
}
function adult4DetailInfo(v,html,siteName,base){
  let title=adult4Og(html,'title').replace(/\s*[|-]\s*(Jable|123AV|Pornhub|XNXX|xHamster|XVideos|Eporner|YouPorn|SpankBang|RedTube|Tube8).*$/i,'').trim();
  if(!title){ const h1=String(html||'').match(/<h1[^>]*>([\s\S]*?)<\/h1>/i); if(h1) title=adult4Text(h1[1]); }
  let pic=adult4Og(html,'image')||(v&&v.pic)||'';
  if(pic) pic=adult4Abs(base,pic);
  return {title:title||(v&&v.title)||'',pic:pic,desc:'',siteName:siteName};
}

/* ---- Jable ---- */
function jableParseCards(html,base){
  base=base||'https://jable.tv';
  const out=[]; const seen=new Set();
  const re=/href="((?:https?:\/\/(?:www\.)?jable\.tv)?\/videos\/([a-z0-9][a-z0-9_-]*)\/?)"/gi;
  let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    const slug=m[2];
    if(seen.has(slug)) continue;
    const win=String(html).slice(Math.max(0,m.index-900),m.index+900);
    let title='';
    const tm=win.match(/<h6[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/h6>/i)
      ||win.match(/alt="([^"]{2,200})"/i)
      ||win.match(/title="([^"]{2,200})"/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title||/^(Jable|播放|预览)$/i.test(title)) title=slug.replace(/-/g,' ').toUpperCase();
    seen.add(slug);
    out.push(adult4Card('jable','Jable','_jable',title,
      adult4Abs(base,'/videos/'+slug+'/'),adult4Pic(win),adult4Dur(win)));
  }
  return out;
}
function jableExtractVideos(html){
  const h=String(html||'').replace(/\\\//g,'/');
  const m=h.match(/var\s+hlsUrl\s*=\s*'([^']+)'/)||h.match(/var\s+hlsUrl\s*=\s*"([^"]+)"/)
    ||h.match(/(https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/i);
  return m?[{url:m[1],hls:m[1],mp4:''}]:[];
}
function jableCatPath(cat,pg){
  // 分类形态（路径依据开源提取器/下载器核对，CF 拦当前出口未 live 验证）：
  //   latest-updates|new-release|hot            -> /<cat>/<page>/
  //   hot:t=today|week|month                    -> /hot/<page>/?t=<range>
  //   categories/<slug>（中文字幕/角色剧情）      -> /categories/<slug>/<page>/
  //   tags/<slug>（主题标签）                    -> /tags/<slug>/<page>/
  const page=Math.max(1,pg|0);
  let c=String(cat||'latest-updates').replace(/^\/+|\/+$/g,'')||'latest-updates';
  let query='';
  const ci=c.indexOf(':');
  if(ci>=0){ query=c.slice(ci+1); c=c.slice(0,ci); }
  if(!/^[a-z0-9][a-z0-9\/-]*$/i.test(c)) c='latest-updates';
  return '/'+c+'/'+page+'/'+(query?'?'+query:'');
}
async function jableList(s,cat,pg){
  const r=await adult4Fetch(s,jableCatPath(cat,pg));
  return jableParseCards(r.html,r.base||'https://jable.tv');
}
async function jableSearch(s,q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  // 搜索路径未经 live 验证（CF 挑战）：依次试两种已知形态
  let lastErr=null;
  for(const path of ['/search/'+kw+'/','/?s='+kw]){
    try{
      const r=await adult4Fetch(s,path,true);
      const list=jableParseCards(r.html,r.base||'https://jable.tv');
      if(list.length) return list.slice(0,40);
    }catch(e){ lastErr=e; }
  }
  if(lastErr) throw lastErr;
  return [];
}
async function jableDetail(v){
  const s=SITES.find(x=>x.id==='jable')||{id:'jable',name:'Jable',domains:['https://jable.tv']};
  const href=String((v&&v.href)||'');
  try{
    const r=await adult4Fetch(s,href,true);
    const info=adult4DetailInfo(v,r.html,'Jable',r.base||'https://jable.tv');
    return {info:info,pans:adult4Pans(v,'jable','Jable','_jable',href,jableExtractVideos(r.html))};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'Jable'},
      pans:adult4Pans(v,'jable','Jable','_jable',href,[])};
  }
}

/* ---- 123AV ---- */
function av123ParseCards(html,base){
  base=base||'https://123av.com';
  const out=[]; const seen=new Set();
  const re=/href="(\/(?:cn|en)\/v\/([a-z0-9][a-z0-9_-]*))"/gi;
  let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    const slug=m[2];
    if(seen.has(slug)) continue;
    const win=String(html).slice(Math.max(0,m.index-700),m.index+1100);
    // 标题优先 card__title 链接文本，其次 featured__title
    let title='';
    const tm=win.match(/class="card__link[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
      ||win.match(/class="featured__title"[^>]*>([\s\S]*?)<\/h2>/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title) title=slug.replace(/-/g,' ').toUpperCase();
    seen.add(slug);
    out.push(adult4Card('av123','123AV','_av123',title,
      adult4Abs(base,m[1]),adult4Pic(win),adult4Dur(win)));
  }
  return out;
}
function av123Episodes(html){
  // x-data="player(JSON.parse('[{...url:https:\/\/sadie-shop.site\/e\/<hash>...}]'), ...)"
  const h=String(html||'');
  const out=[]; const seen=new Set();
  const re=/player\(JSON\.parse\('([\s\S]*?)'\)/i;
  const m=h.match(re);
  if(m){
    try{
      const json=m[1].replace(/\\u0022/g,'"').replace(/\\\//g,'/').replace(/\\'/g,"'");
      const arr=JSON.parse(json);
      (arr||[]).forEach(function(ep){
        // 页面里 URL 带多重反斜杠转义（https:\\/\\/host\\/e\\/hash），统一洗掉
        const embed=ep&&ep.url?String(ep.url).replace(/\\+\//g,'/').replace(/\\/g,''):'';
        if(embed&&!seen.has(embed)){ seen.add(embed);
          out.push({name:ep.name?('第'+ep.name+'集'):'正片',embed:embed}); }
      });
    }catch(e){}
  }
  if(!out.length){
    const re2=/https?:\\?\/\\?\/[a-z0-9.-]+\/e\/([a-z0-9_]+)/gi; let mm;
    while((mm=re2.exec(h))){
      const u=mm[0].replace(/\\\//g,'/');
      if(!seen.has(u)){ seen.add(u); out.push({name:'正片',embed:u}); }
    }
  }
  return out;
}
function av123StreamFromJson(txt){
  try{
    const j=typeof txt==='string'?JSON.parse(txt):txt;
    const media=(j&&j.media)||{};
    return media.stream||'';
  }catch(e){ return ''; }
}
async function av123List(s,cat,pg){
  const page=Math.max(1,pg|0);
  const c=String(cat||'new').replace(/^\/+|\/+$/g,'')||'new';
  const r=await adult4Fetch(s,'/cn/'+c+(page>1?('?page='+page):''));
  return av123ParseCards(r.html,r.base||'https://123av.com');
}
async function av123Search(s,q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const r=await adult4Fetch(s,'/cn/search?keyword='+kw,true);
  return av123ParseCards(r.html,r.base||'https://123av.com').slice(0,40);
}
async function av123Detail(v){
  const s=SITES.find(x=>x.id==='av123')||{id:'av123',name:'123AV',domains:['https://123av.com']};
  const href=String((v&&v.href)||'');
  try{
    const r=await adult4Fetch(s,href,true);
    const info=adult4DetailInfo(v,r.html,'123AV',r.base||'https://123av.com');
    const eps=av123Episodes(r.html);
    const vids=[];
    for(const ep of eps.slice(0,4)){
      try{
        const u=new URL(ep.embed);
        const hash=(u.pathname.match(/\/e\/([a-z0-9_]+)/i)||[])[1];
        if(!hash) continue;
        const streamUrl=u.origin+'/stream?id='+encodeURIComponent(hash);
        const sr=await get({id:'av123',domains:[u.origin]},streamUrl,14,true);
        const stream=av123StreamFromJson(sr.html);
        if(stream) vids.push({name:ep.name,url:stream,hls:stream,mp4:''});
      }catch(e){}
    }
    return {info:info,pans:adult4Pans(v,'av123','123AV','_av123',href,vids)};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'123AV'},
      pans:adult4Pans(v,'av123','123AV','_av123',href,[])};
  }
}

/* ---- Pornhub ---- */
function pornhubParseCards(html,base){
  base=base||'https://www.pornhub.com';
  const out=[]; const seen=new Set();
  const re=/href="(\/view_video\.php\?viewkey=([a-z0-9]+))"[^>]*?(?:title="([^"]*)")?/gi;
  let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    const key=m[2];
    if(seen.has(key)) continue;
    const win=String(html).slice(Math.max(0,m.index-300),m.index+1400);
    let title=m[3]?adult4Text(m[3]):'';
    if(!title){ const tm=win.match(/title="([^"]{2,200})"/i)||win.match(/alt="([^"]{2,200})"/i);
      if(tm) title=adult4Text(tm[1]); }
    if(!title) continue;
    seen.add(key);
    out.push(adult4Card('pornhub','Pornhub','_pornhub',title,
      adult4Abs(base,m[1]),adult4Pic(win),adult4Dur(win)));
  }
  return out;
}
function pornhubExtractVideos(html){
  const h=String(html||'').replace(/\\\//g,'/').replace(/\\u0026/g,'&');
  const out=[]; const seen=new Set();
  const push=function(url,name){
    if(!url||seen.has(url)) return; seen.add(url);
    const isHls=/\.m3u8(\?|$)/i.test(url);
    out.push({name:name||'正片',url:url,hls:isHls?url:'',mp4:isHls?'':url});
  };
  // flashvars "mediaDefinitions":[{"format":"hls","videoUrl":"...m3u8",
  //   "quality":"1080"}, {"format":"mp4",...}]（实测为 JSON 式引号键，
  //   且数组内嵌套对象使整段 JSON 截取不可靠，逐条配对提取）
  const reMd=/"format"\s*:\s*"(hls|mp4)"[^}]*?"videoUrl"\s*:\s*"([^"]+)"(?:[^}]*?"quality"\s*:\s*"?([0-9]+)"?)?/g;
  let mm2;
  while((mm2=reMd.exec(h))){
    push(mm2[2],mm2[1]==='hls'?('HLS'+(mm2[3]?' '+mm2[3]+'P':'')):(mm2[3]?mm2[3]+'P':'正片'));
  }
  if(!out.length){
    const reVu=/"videoUrl"\s*:\s*"([^"]+)"/g; let mm3;
    while((mm3=reVu.exec(h))) push(mm3[1]);
  }
  if(!out.length){
    const re2=/(https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?)/gi; let mm;
    while((mm=re2.exec(h))&&out.length<6){
      if(/phncdn|pornhub/i.test(mm[1])) push(mm[1]);
    }
  }
  // mediaDefinitions 里的 mp4 是 /video/get_media 接口（返回 JSON 不是
  // 视频流），留着只会让播放器超时，剔除；只保留 phncdn HLS。
  const hlsOnly=out.filter(function(x){ return x.hls; });
  const list=hlsOnly.length?hlsOnly:out;
  // 默认档 720P（1080P 约 4Mbps 弱网易超时），其余档保留可选
  const rank=function(x){
    const q=parseInt((String(x.name).match(/(\d+)P/)||[])[1]||'0',10);
    return q===720?0:q===480?1:q===1080?2:q===240?3:4;
  };
  list.sort(function(a,b){ return rank(a)-rank(b); });
  return list;
}
const PORNHUB_BASES=['https://www.pornhub.com','https://cn.pornhub.com','https://www.pornhub.org'];
const PORNHUB_OPTS={headers:{'Cookie':'accessAgeDisclaimerPH=1; accessAgeDisclaimerUK=1; age_verified=1; platform=pc','Accept-Language':'zh-CN,zh;q=0.9,en;q=0.8','Referer':'https://www.pornhub.com/'}};
// 带年龄声明 Cookie 依次试 www/cn/org：任一域名拿到可解析内容即用；
// 全被墙/无内容才抛最后一个准确错误。Cookie 经 fm.req 直达源站，
// 经采集代理时由 cfReq 以 h_Cookie 参数透传（与 91porn 同机制）。
async function pornhubFetch(path,quiet){
  const s={id:'pornhub',name:'Pornhub',domains:PORNHUB_BASES};
  let lastErr=null;
  for(let i=0;i<PORNHUB_BASES.length;i++){
    try{
      const r=await adult4Fetch(s,PORNHUB_BASES[i]+path,quiet||i>0,PORNHUB_OPTS);
      if(adult4HasContent(r.html)) return r;
      lastErr=new Error('Pornhub 页面无可解析内容（可能被年龄验证墙拦截）');
    }catch(e){ lastErr=e; }
  }
  throw lastErr||new Error('Pornhub 源站不可达');
}
async function pornhubList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const c=String(cat||'o:ht');
  let path='/video?o=ht';
  if(c.indexOf('c:')===0) path='/video?c='+encodeURIComponent(c.slice(2));
  else if(c.indexOf('o:')===0) path='/video?o='+encodeURIComponent(c.slice(2));
  if(page>1) path+='&page='+page;
  const r=await pornhubFetch(path,false);
  const list=pornhubParseCards(r.html,r.base||'https://www.pornhub.com');
  if(!list.length) throw new Error('Pornhub 列表无内容（可能被年龄验证墙拦截当前出口 IP）');
  return list;
}
async function pornhubSearch(s,q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const r=await pornhubFetch('/video/search?search='+kw,true);
  return pornhubParseCards(r.html,r.base||'https://www.pornhub.com').slice(0,40);
}
async function pornhubDetail(v){
  const href=String((v&&v.href)||'');
  const key=(href.match(/viewkey=([a-z0-9]+)/i)||[])[1]||'';
  let info={title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:'',siteName:'Pornhub'};
  let vids=[]; let lastErr=null;
  // 详情页依次试 www/cn/org 的 view_video 页
  if(key){
    try{
      const r=await pornhubFetch('/view_video.php?viewkey='+encodeURIComponent(key),true);
      info=adult4DetailInfo(v,r.html,'Pornhub',r.base||'https://www.pornhub.com');
      vids=pornhubExtractVideos(r.html);
    }catch(e){ lastErr=e; }
    // 详情拿不到播放地址时用 embed 页兜底（实测含 mediaDefinitions/m3u8，
    // 且不带详情页的年龄声明弹窗）
    if(!vids.length){
      try{
        const er=await pornhubFetch('/embed/'+encodeURIComponent(key),true);
        vids=pornhubExtractVideos(er.html);
      }catch(e){ lastErr=lastErr||e; }
    }
  }
  if(!vids.length&&lastErr) info.desc=String(lastErr.message||lastErr);
  return {info:info,pans:adult4Pans(v,'pornhub','Pornhub','_pornhub',href,vids)};
}

/* ---- XNXX ---- */
function xnxxParseCards(html,base){
  base=base||'https://www.xnxx.com';
  const out=[]; const seen=new Set();
  const re=/href="(\/video-([a-z0-9]+)\/[^"]*)"/gi;
  let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    const id=m[2];
    if(seen.has(id)) continue;
    const win=String(html).slice(Math.max(0,m.index-500),m.index+1200);
    let title='';
    const tm=win.match(/<p[^>]*>\s*<a[^>]+title="([^"]{2,200})"/i)
      ||win.match(/alt="([^"]{2,200})"/i)
      ||win.match(/title="([^"]{2,200})"/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title) title=adult4Text(m[1].split('/').pop().replace(/[_-]+/g,' '));
    if(!title) continue;
    seen.add(id);
    let remark='';
    const dm=win.match(/class="metadata"[^>]*>([\s\S]*?)<\/p>/i);
    if(dm){ const dt=adult4Text(dm[1]).match(/(\d+\s*(?:min|分钟|h))/i); if(dt) remark=dt[1]; }
    out.push(adult4Card('xnxx','XNXX','_xnxx',title,
      adult4Abs(base,m[1]),adult4Pic(win),remark||adult4Dur(win)));
  }
  return out;
}
function xnxxExtractVideos(html){
  const h=String(html||'').replace(/\\\//g,'/');
  const out=[]; const seen=new Set();
  const grab=function(re,name,isHls){
    const m=h.match(re);
    let u=m&&m[1]?String(m[1]).trim():'';
    if(u.indexOf('//')===0) u='https:'+u;
    if(u&&!seen.has(u)){ seen.add(u);
      out.push({name:name,url:u,hls:isHls?u:'',mp4:isHls?'':u}); }
  };
  // 默认流畅=HLS 低档起播（2026-12-27 实测：流畅 mp4 与高清同为 480p≈830kbps
  // 没降档，真正低档只有 HLS 360p≈475kbps）。HLS 排第一并标 _hlsLowStart，
  // 浏览器播放器最低档起播；原低 mp4 改名「标清」第二，高清第三。
  grab(/setVideoHLS\s*\(\s*'([^']+)'/i,'流畅',true);
  if(out.length) out[0]._hlsLowStart=true;
  grab(/setVideoUrlLow\s*\(\s*'([^']+)'/i,'标清',false);
  grab(/setVideoUrlHigh\s*\(\s*'([^']+)'/i,'高清',false);
  if(!out.length){
    const re=/(https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?)/gi; let mm;
    while((mm=re.exec(h))&&out.length<4){
      if(/xnxx-cdn/i.test(mm[1])&&!seen.has(mm[1])){ seen.add(mm[1]);
        const isHls=/\.m3u8(\?|$)/i.test(mm[1]);
        out.push({name:'正片',url:mm[1],hls:isHls?mm[1]:'',mp4:isHls?'':mm[1]}); }
    }
  }
  return out;
}
async function xnxxList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const c=String(cat||'best');
  let path='/best';
  if(c==='hits') path='/hits'+(page>1?('/'+(page-1)):'');
  else if(c.indexOf('c:')===0) path='/c/'+encodeURIComponent(c.slice(2))+(page>1?('/'+(page-1)):'');
  else if(page>1) path='/best/'+(page-1);
  // /best 无页码时源站跳到当月榜单；带页码走 /best/<n> 可能 404 时回退 /hits
  try{
    const r=await adult4Fetch(s,path);
    const list=xnxxParseCards(r.html,r.base||'https://www.xnxx.com');
    if(list.length) return list;
    if(page<=1 && path!=='/best') throw new Error('XNXX 无内容：源站页面已返回但未解析到视频（可能被软封锁或页面改版），请换网络/代理或稍后重试');
  }catch(e){ if(page<=1 && (path!=='/best' || /无内容|超时|拦截|软封锁/.test(String(e&&e.message||'')))) throw e; }
  const r2=await adult4Fetch(s,'/hits'+(page>1?('/'+(page-1)):''));
  const list2=xnxxParseCards(r2.html,r2.base||'https://www.xnxx.com');
  if(!list2.length && page<=1) throw new Error('XNXX 无内容：源站页面已返回但未解析到视频（可能被软封锁或页面改版），请换网络/代理或稍后重试');
  return list2;
}
async function xnxxSearch(s,q){
  const kw=encodeURIComponent(String(q||'').trim().replace(/\s+/g,'_'));
  if(!kw) return [];
  const r=await adult4Fetch(s,'/search/'+kw,true);
  return xnxxParseCards(r.html,r.base||'https://www.xnxx.com').slice(0,40);
}
async function xnxxDetail(v){
  const s=SITES.find(x=>x.id==='xnxx')||{id:'xnxx',name:'XNXX',domains:['https://www.xnxx.com']};
  const href=String((v&&v.href)||'');
  try{
    const r=await adult4Fetch(s,href,true);
    const info=adult4DetailInfo(v,r.html,'XNXX',r.base||'https://www.xnxx.com');
    if(!info.pic){
      const _h=String(r.html||'').replace(/\\\//g,'/');
      const _tm=_h.match(/setThumbUrl169\s*\(\s*'([^']+)'/i)||_h.match(/setThumbUrl\s*\(\s*'([^']+)'/i)
        ||_h.match(/"thumbnailUrl"\s*:\s*"([^"]+)"/i)
        ||_h.match(/name=["']twitter:image["']\s+content=["']([^"']+)["']/i);
      if(_tm&&_tm[1]) info.pic=adult4Abs(r.base||'https://www.xnxx.com',_tm[1]);
    }
    return {info:info,pans:adult4Pans(v,'xnxx','XNXX','_xnxx',href,xnxxExtractVideos(r.html))};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'XNXX'},
      pans:adult4Pans(v,'xnxx','XNXX','_xnxx',href,[])};
  }
}

/* ---- xHamster ---- */
// 实测 2026-12-16 VM 直连：首页/分类/search 200，卡片 video-thumb，
// 详情 preload m3u8（video-nss.xhcdn.com ..._TPL_.av1.mp4.m3u8）。
// 采集代理 xv.noyu 出口 503、allorigins 522，浏览器模式靠直连/App 桥接。
function xhamsterParseCards(html,base){
  base=base||'https://xhamster.com';
  const out=[]; const seen=new Set();
  const re=/href="((?:https?:\/\/(?:www\.)?xhamster\.com)?\/videos\/([a-z0-9][a-z0-9-]*))"/gi;
  let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    const slug=m[2];
    if(seen.has(slug)) continue;
    const win=String(html).slice(Math.max(0,m.index-400),m.index+1400);
    if(!/video-thumb|thumb-image|data-previewvideo/i.test(win)) continue;
    let title='';
    const tm=win.match(/alt="([^"]{2,200})"/i)||win.match(/title="([^"]{2,200})"/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title) title=slug.replace(/-[a-z0-9]{6,}$/i,'').replace(/-/g,' ');
    seen.add(slug);
    out.push(adult4Card('xhamster','xHamster','_xhamster',title,
      adult4Abs(base,m[1]),adult4Pic(win),adult4Dur(win)));
  }
  return out;
}
function xhamsterExtractVideos(html){
  const h=String(html||'').replace(/\\\//g,'/').replace(/&amp;/g,'&');
  const out=[]; const seen=new Set();
  const re=/(https?:\/\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?)/gi; let m;
  while((m=re.exec(h))&&out.length<3){
    if(/xhcdn/i.test(m[1])&&!seen.has(m[1])){ seen.add(m[1]);
      out.push({name:'HLS',url:m[1],hls:m[1],mp4:''}); }
  }
  if(!out.length){
    const re2=/(https?:\/\/[^\s"'<>]+\.mp4(?:\?[^\s"'<>]*)?)/gi;
    while((m=re2.exec(h))&&out.length<3){
      if(/xhcdn/i.test(m[1])&&!/thumb|preview/i.test(m[1])&&!seen.has(m[1])){ seen.add(m[1]);
        out.push({name:'正片',url:m[1],hls:'',mp4:m[1]}); }
    }
  }
  return out;
}
async function xhamsterList(s,cat,pg){
  const page=Math.max(1,pg|0);
  const c=String(cat||'best');
  let path='/';
  if(c==='newest') path='/newest'+(page>1?('/'+page):'');
  else if(c.indexOf('c:')===0) path='/categories/'+encodeURIComponent(c.slice(2))+(page>1?('/'+page):'');
  else if(page>1) path='/'+page;
  const r=await adult4Fetch(s,path);
  const list=xhamsterParseCards(r.html,r.base||'https://xhamster.com');
  if(!list.length&&page<=1) throw new Error('xHamster 无内容：源站页面已返回但未解析到视频（可能被软封锁或页面改版），请换网络/代理或稍后重试');
  return list;
}
async function xhamsterSearch(s,q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const r=await adult4Fetch(s,'/search/'+kw,true);
  return xhamsterParseCards(r.html,r.base||'https://xhamster.com').slice(0,40);
}
async function xhamsterDetail(v){
  const s=SITES.find(x=>x.id==='xhamster')||{id:'xhamster',name:'xHamster',domains:['https://xhamster.com']};
  const href=String((v&&v.href)||'');
  try{
    const r=await adult4Fetch(s,href,true);
    const info=adult4DetailInfo(v,r.html,'xHamster',r.base||'https://xhamster.com');
    return {info:info,pans:adult4Pans(v,'xhamster','xHamster','_xhamster',href,xhamsterExtractVideos(r.html))};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'xHamster'},
      pans:adult4Pans(v,'xhamster','xHamster','_xhamster',href,[])};
  }
}


/* ===== 色色二级入口（2026-12-27 Mason 定版）=====
 * 扩展坞只留「色色」一个入口：cats=二级站点，catGroups=每站二级分类。
 * 现有涩涩站全挪入（XNXX/Jable/123AV/Pornhub/xHamster/Av 下麻豆·MissAV·
 * 321AV·LissAV·18AV·134X/XXX 下 591AV·坏新闻·吃瓜·51吃瓜/里番/91Porn/
 * 肉视频/黄豆/黄果/禁果），旧入口在 applySiteEnables 强制隐藏，定义保留复用。
 * 新增：XV（直连优先）/Eporner/YouPorn/SpankBang（试做）+ 一批试做站
 * （SESE_TRIAL，Mason 逐个测、不能用就删对应配置行）。
 * 未接入：糖心/汤头条/海角/黑料（无可核实官网域名，不编造）、杏吧（已在
 * 麻豆分类里）、OnlyFans/Fansly（付费订阅）、xx9（此前撤回未重新点名）。
 * 海报统一 _picReferer 走 adult4GateUrl 代理；默认流畅档不默认最高画质。 */
function _seseSite(id){ return SITES.find(function(x){return x.id===id;})||{id:id,name:id,domains:[]}; }
function _buildSeseCats(){
  const se=SITES.find(function(x){return x.id==='sese';});
  if(!se||se._built) return;
  const cats=[],groups={};
  const add=function(top,label,items){ cats.push([top,label]); groups[top]=items; };
  const fromSite=function(id,label){
    const st=_seseSite(id);
    add(id,label,(st.cats||[]).map(function(c){return [id+':'+c[0],c[1]];}));
  };
  fromSite('xnxx','XNXX');
  add('xv','XV',[['xv:best','热门'],['xv:new','最新'],['xv:c:Amateur-65','素人'],['xv:c:Mature-38','成熟'],['xv:c:Milf-19','辣妈'],['xv:c:Asian_Woman-32','亚洲'],['xv:c:Lesbian-26','女同'],['xv:c:Anal-12','肛交'],['xv:c:Big_Tits-23','巨乳'],['xv:c:Creampie-40','中出']]);
  add('eporner','Eporner',[['eporner:order:latest','最新'],['eporner:order:most-popular','热门'],['eporner:order:top-weekly','本周热门'],['eporner:order:top-monthly','本月热门'],['eporner:order:top-rated','高分'],['eporner:order:longest','最长'],['eporner:q:amateur','素人'],['eporner:q:mature','熟女'],['eporner:q:asian','亚洲'],['eporner:q:big tits','巨乳']]);
  add('youporn','YouPorn',[['youporn:browse/time','最新'],['youporn:most_viewed','最多观看'],['youporn:category/amateur','素人'],['youporn:category/mature','熟女'],['youporn:category/asian','亚洲'],['youporn:category/milf','辣妈'],['youporn:category/lesbian','女同'],['youporn:category/anal','肛交'],['youporn:category/bigtits','巨乳'],['youporn:category/creampie','中出']]);
  add('spankbang','SpankBang',[['spankbang:home','热门'],['spankbang:new','最新'],['spankbang:s:amateur','素人'],['spankbang:s:mature','熟女'],['spankbang:s:asian','亚洲'],['spankbang:s:milf','辣妈']]);
  fromSite('pornhub','Pornhub');
  fromSite('xhamster','xHamster');
  fromSite('jable','Jable');
  fromSite('av123','123AV');
  // Av（madou）下二级站点原样搬：miss/md/av321/liss/av18/x134
  const md=_seseSite('madou');
  (md.cats||[]).forEach(function(c){
    const items=((md.catGroups||{})[c[0]]||[]).slice();
    add(c[0],c[1],items.length?items:[[c[0]+':','全部']]);
  });
  // 里番：hanime/cartoon/18AV动画 三组并到一个二级站点下
  const lf=_seseSite('lifan'); const lfItems=[];
  Object.keys(lf.catGroups||{}).forEach(function(k){
    (lf.catGroups[k]||[]).forEach(function(c){ lfItems.push(['lifan:'+c[0],c[1]]); });
  });
  add('lifan','里番',lfItems);
  // XXX 下二级站点原样搬：av591/bn/cg/cg51
  const xs=_seseSite('xsite');
  (xs.cats||[]).forEach(function(c){
    const label={'av591':'591AV','bn':'坏新闻','cg':'吃瓜','cg51':'51吃瓜'}[c[0]]||c[1];
    add(c[0],label,((xs.catGroups||{})[c[0]]||[]).slice());
  });
  fromSite('okxxx','91Porn');
  fromSite('hsex','肉视频');
  fromSite('huangdou','黄豆');
  const hg=_seseSite('huangguoai');
  add('huangguo','黄果',(hg.cats||[]).map(function(c){return ['huangguo:'+c[0],c[1]];}));
  add('jinguo','禁果',[['jinguo:heat','热门'],['jinguo:latest','最新'],['jinguo:landing','精选'],['jinguo:nav_all','全部'],['jinguo:nav_original','原创精品'],['jinguo:nav_anime','动漫改编']]);
  // 试做站（SESE_TRIAL 配置驱动，删站=删配置行）
  Object.keys(SESE_TRIAL).forEach(function(k){
    const t=SESE_TRIAL[k];
    add('trial-'+k,t.name,(t.cats||[['','热门']]).map(function(c){return ['trial:'+k+':'+c[0],c[1]];}));
  });
  se.cats=cats; se.catGroups=groups; se._built=true;
  if(typeof CATS_CACHE!=='undefined') delete CATS_CACHE.sese;
}

/* ---- XV（XVideos）：采集代理出口被软封锁，直连优先 ---- */
async function xvFetch(path,quiet){
  const url=/^https?:\/\//i.test(path)?path:('https://www.xvideos.com'+path);
  const headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36','Referer':'https://www.xvideos.com/','Accept-Language':'zh-CN,zh;q=0.9,en;q=0.8'};
  const ok=function(t){ return t&&t.length>2000&&!_isCfChallenge(t)&&!/please visit/i.test(t.slice(0,600)); };
  // ① App 桥接直连（他手机出口）
  try{
    const fm=await fmReady();
    if(fm&&fm.req){
      const r=_normBridgeResp(await Promise.race([fm.req(url,{method:'GET',headers:headers,responseType:'text',timeout:16}),
        new Promise(function(_,rej){setTimeout(function(){rej(new Error('桥接超时'));},18000);})]));
      if(r&&r.ok&&ok(r.body)) return {html:r.body,base:'https://www.xvideos.com'};
    }
  }catch(e){}
  // ② 浏览器直连（开 VPN 时通；CORS 拦则快速失败）
  try{
    const ac=new AbortController(); const tm=setTimeout(function(){ac.abort();},8000);
    const r=await fetch(url,{headers:headers,signal:ac.signal,credentials:'omit'});
    clearTimeout(tm);
    const t=await r.text();
    if(ok(t)) return {html:t,base:'https://www.xvideos.com'};
  }catch(e){}
  // ③ 公共代理换出口
  try{ const t=await _tryCorsProxies(url,quiet?20:24); if(ok(t)) return {html:t,base:'https://www.xvideos.com'}; }catch(e){}
  // ④ 采集代理最后回退，软封锁页（Please visit 短页）判失败不当空列表
  try{
    const t=await cfReq(url,20,{headers:headers});
    if(ok(t)) return {html:t,base:'https://www.xvideos.com'};
    throw new Error('软封锁页');
  }catch(e){
    throw new Error('XV 当前出口被软封锁（采集代理只回 Please visit 跳转页）：请在 App 内/开 VPN 直连打开，或稍后再试');
  }
}
function xvParseCards(html){
  const out=[]; const seen=new Set();
  const re=/href="(\/video\.([a-z0-9]+)\/[^"]*)"/gi; let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    if(seen.has(m[2])) continue;
    const win=String(html).slice(Math.max(0,m.index-500),m.index+1200);
    let title='';
    const tm=win.match(/<p[^>]*>\s*<a[^>]+title="([^"]{2,200})"/i)||win.match(/alt="([^"]{2,200})"/i)||win.match(/title="([^"]{2,200})"/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title) title=adult4Text(m[1].split('/').pop().replace(/[_-]+/g,' '));
    if(!title) continue;
    seen.add(m[2]);
    const c=adult4Card('xv','XV','_xv',title,adult4Abs('https://www.xvideos.com',m[1]),adult4Pic(win),adult4Dur(win));
    c._picReferer='https://www.xvideos.com/';
    out.push(c);
  }
  return out;
}
function xvExtractVideos(html){
  const h=String(html||'').replace(/\\\//g,'/');
  const out=[]; const seen=new Set();
  const grab=function(re,name,isHls){
    const mm=h.match(re); let u=mm&&mm[1]?String(mm[1]).trim():'';
    if(u.indexOf('//')===0) u='https:'+u;
    if(u&&!seen.has(u)){ seen.add(u); out.push({name:name,url:u,hls:isHls?u:'',mp4:isHls?'':u}); }
  };
  grab(/setVideoUrlLow\s*\(\s*'([^']+)'/i,'流畅',false);
  grab(/setVideoHLS\s*\(\s*'([^']+)'/i,'HLS',true);
  grab(/setVideoUrlHigh\s*\(\s*'([^']+)'/i,'高清',false);
  return out;
}
async function xvList(cat,pg){
  const page=Math.max(1,pg|0); const c=String(cat||'best');
  let path='/best';
  if(c==='new') path='/new/'+page;
  else if(c.indexOf('c:')===0) path='/c/'+encodeURIComponent(c.slice(2))+(page>1?('/'+(page-1)):'');
  else if(page>1) path='/best/'+(page-1);
  const r=await xvFetch(path,false);
  const list=xvParseCards(r.html);
  if(!list.length&&page<=1) throw new Error('XV 无内容：页面已返回但未解析到视频（可能被软封锁或改版）');
  return list;
}
async function xvSearch(q){
  const kw=encodeURIComponent(String(q||'').trim());
  if(!kw) return [];
  const r=await xvFetch('/?k='+kw,true);
  return xvParseCards(r.html).slice(0,40);
}
async function xvDetail(v){
  const href=String((v&&v.href)||'');
  try{
    const r=await xvFetch(href,true);
    const info=adult4DetailInfo(v,r.html,'XV','https://www.xvideos.com');
    if(!info.pic){
      const tm=String(r.html).match(/setThumbUrl169\s*\(\s*'([^']+)'/i);
      if(tm) info.pic=tm[1];
    }
    return {info:info,pans:adult4Pans(v,'xv','XV','_xv',href,xvExtractVideos(r.html))};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'XV'},
      pans:adult4Pans(v,'xv','XV','_xv',href,[])};
  }
}

/* ---- Eporner：官方 API v2 列表 + xhr 取 mp4 ---- */
function epornerCalcHash(hash){
  const b36=function(n){ let s=''; const d='0123456789abcdefghijklmnopqrstuvwxyz';
    if(!n) return '0'; while(n>0){ s=d[n%36]+s; n=Math.floor(n/36); } return s; };
  let out='';
  for(let i=0;i<4;i++) out+=b36(parseInt(String(hash).slice(i*8,(i+1)*8),16)||0);
  return out;
}
function epornerCards(json){
  let j; try{ j=typeof json==='string'?JSON.parse(json):json; }catch(e){ return []; }
  return ((j&&j.videos)||[]).map(function(v){
    const c=adult4Card('eporner','Eporner','_eporner',v.title||'',v.url||'',
      (v.default_thumb&&v.default_thumb.src)||'',v.length_min||'');
    c._picReferer='https://www.eporner.com/';
    c._epornerId=v.id||'';
    return c;
  }).filter(function(c){return c.href&&c.title;});
}
async function epornerApi(query,order,pg){
  const url='https://www.eporner.com/api/v2/video/search/?query='+encodeURIComponent(query||'all')
    +'&per_page=40&page='+Math.max(1,pg|0)+'&thumbsize=big&order='+encodeURIComponent(order||'latest')+'&format=json';
  // API 返回 CORS *，浏览器可直连；失败再走统一抓取链
  try{
    const r=await fetch(url,{credentials:'omit'});
    if(r.ok){ const t=await r.text(); const list=epornerCards(t); if(list.length) return list; }
  }catch(e){}
  const rr=await adult4Fetch({id:'eporner',name:'Eporner',domains:['https://www.eporner.com']},url,true);
  return epornerCards(rr.html);
}
async function epornerList(cat,pg){
  const c=String(cat||'order:latest');
  if(c.indexOf('q:')===0) return epornerApi(c.slice(2),'most-popular',pg);
  return epornerApi('all',c.replace(/^order:/,'')||'latest',pg);
}
async function epornerSearch(q){
  const kw=String(q||'').trim(); if(!kw) return [];
  return (await epornerApi(kw,'most-popular',1)).slice(0,40);
}
function epornerExtractSources(json){
  let j; try{ j=typeof json==='string'?JSON.parse(json):json; }catch(e){ return []; }
  const mp4=(j&&j.sources&&j.sources.mp4)||{};
  const out=Object.keys(mp4).map(function(k){
    const it=mp4[k]||{};
    return {name:it.labelShort||k,url:it.src||'',hls:'',mp4:it.src||'',
      q:parseInt(String(it.labelShort||k).match(/(\d+)/)?.[1]||'0',10)};
  }).filter(function(x){return x.url;});
  const rank=function(x){ return x.q===480?0:x.q===720?1:x.q===360?2:x.q===240?3:4; };
  out.sort(function(a,b){return rank(a)-rank(b);});
  return out;
}
async function epornerDetail(v){
  const href=String((v&&v.href)||'');
  const id=(v&&v._epornerId)||((href.match(/video-([a-z0-9]+)/i)||[])[1]||'');
  const s={id:'eporner',name:'Eporner',domains:['https://www.eporner.com']};
  try{
    const r=await adult4Fetch(s,href,true);
    const info=adult4DetailInfo(v,r.html,'Eporner','https://www.eporner.com');
    const hm=String(r.html).match(/hash\s*=\s*'([a-f0-9]{32})'/i);
    let vids=[];
    if(hm&&id){
      const xhr='https://www.eporner.com/xhr/video/'+encodeURIComponent(id)
        +'?hash='+epornerCalcHash(hm[1])+'&device=generic&domain=www.eporner.com';
      const xr=await adult4Fetch(s,xhr,true,{headers:{'Referer':href}});
      vids=epornerExtractSources(xr.html);
    }
    return {info:info,pans:adult4Pans(v,'eporner','Eporner','_eporner',href,vids)};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'Eporner'},
      pans:adult4Pans(v,'eporner','Eporner','_eporner',href,[])};
  }
}

/* ---- YouPorn：Aylo 同族，age_verified cookie + mediaDefinitions ---- */
const YOUPORN_OPTS={headers:{'Cookie':'age_verified=1; accessAgeDisclaimerPH=1','Accept-Language':'zh-CN,zh;q=0.9,en;q=0.8','Referer':'https://www.youporn.com/'}};
function youpornParseCards(html){
  const out=[]; const seen=new Set();
  const re=/href="(\/watch\/(\d+)\/[^"]*)"/gi; let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    if(seen.has(m[2])) continue;
    const win=String(html).slice(Math.max(0,m.index-700),m.index+1300);
    let title='';
    const tm=win.match(/aria-label="([^"]{2,200})"/i)||win.match(/alt="([^"]{2,200})"/i)||win.match(/title="([^"]{2,200})"/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title) title=adult4Text(m[1].split('/').filter(Boolean).pop().replace(/[-_]+/g,' '));
    if(!title) continue;
    seen.add(m[2]);
    const c=adult4Card('youporn','YouPorn','_youporn',title,adult4Abs('https://www.youporn.com',m[1]),adult4Pic(win),adult4Dur(win));
    c._picReferer='https://www.youporn.com/';
    out.push(c);
  }
  return out;
}
async function youpornList(cat,pg){
  const page=Math.max(1,pg|0);
  const c=String(cat||'browse/time').replace(/^\/+|\/+$/g,'');
  const path='/'+c+'/'+(page>1?('?page='+page):'');
  const s={id:'youporn',name:'YouPorn',domains:['https://www.youporn.com']};
  const r=await adult4Fetch(s,path,false,YOUPORN_OPTS);
  const list=youpornParseCards(r.html);
  if(!list.length&&page<=1) throw new Error('YouPorn 无内容：可能被年龄墙/地区限制拦截当前出口');
  return list;
}
async function youpornSearch(q){
  const kw=encodeURIComponent(String(q||'').trim()); if(!kw) return [];
  const s={id:'youporn',name:'YouPorn',domains:['https://www.youporn.com']};
  const r=await adult4Fetch(s,'/search/?query='+kw,true,YOUPORN_OPTS);
  return youpornParseCards(r.html).slice(0,40);
}
function youpornExtractVideos(html){
  // mediaDefinitions 的 videoUrl 是 /media/hls|mp4 接口，请求后返回 JSON
  // 含各清晰度真实地址；mp4 直链常 410，默认 HLS（与 Pornhub 同处理）
  const h=String(html||'').replace(/\\\//g,'/').replace(/\\u0026/g,'&');
  const out=[]; const seen=new Set();
  const re=/"format"\s*:\s*"(hls|mp4)"[^}]*?"videoUrl"\s*:\s*"([^"]+)"/g; let m;
  while((m=re.exec(h))){
    if(seen.has(m[2])) continue; seen.add(m[2]);
    out.push({name:m[1]==='hls'?'HLS':'MP4',url:m[2],hls:m[1]==='hls'?m[2]:'',mp4:m[1]==='mp4'?m[2]:'',_mediaDef:true});
  }
  out.sort(function(a,b){return (a.hls?0:1)-(b.hls?0:1);});
  return out;
}
async function youpornResolveMedia(vids){
  const s={id:'youporn',name:'YouPorn',domains:['https://www.youporn.com']};
  const out=[];
  for(const vid of vids.slice(0,2)){
    try{
      const r=await adult4Fetch(s,vid.url,true,YOUPORN_OPTS);
      const j=JSON.parse(r.html);
      const arr=Array.isArray(j)?j:(j.mediaDefinitions||j.videos||[]);
      const items=(arr||[]).map(function(it){
        const u=it.videoUrl||it.url||'';
        const q=parseInt(String(it.quality||'').match(/(\d+)/)?.[1]||'0',10);
        const isHls=/\.m3u8(\\?|$)/i.test(u)||it.format==='hls';
        return {name:(q?q+'P':(isHls?'HLS':'正片')),url:u,hls:isHls?u:'',mp4:isHls?'':u,q:q};
      }).filter(function(x){return x.url&&!/\/media\/(hls|mp4)\//.test(x.url);});
      const rank=function(x){ return x.q===720?0:x.q===480?1:x.q===1080?2:x.hls?3:4; };
      items.sort(function(a,b){return rank(a)-rank(b);});
      out.push.apply(out,items);
      if(out.length) break;
    }catch(e){}
  }
  return out.length?out:vids;
}
async function youpornDetail(v){
  const href=String((v&&v.href)||'');
  const s={id:'youporn',name:'YouPorn',domains:['https://www.youporn.com']};
  try{
    const r=await adult4Fetch(s,href,true,YOUPORN_OPTS);
    const info=adult4DetailInfo(v,r.html,'YouPorn','https://www.youporn.com');
    let vids=youpornExtractVideos(r.html);
    if(vids.length&&vids[0]._mediaDef) vids=await youpornResolveMedia(vids);
    const pans=adult4Pans(v,'youporn','YouPorn','_youporn',href,vids);
    pans.forEach(function(p){ p._hlsRewrite=true; });
    return {info:info,pans:pans};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'YouPorn'},
      pans:adult4Pans(v,'youporn','YouPorn','_youporn',href,[])};
  }
}

/* ---- SpankBang（试做）：预置满18 cookie、直连优先 ----
 * 2026-12-27 助理出口实测 Cloudflare 验证 403，可能只能靠他手机出口；
 * 测不过直接删本节 + _buildSeseCats 里的 spankbang 行。 */
const SPANKBANG_OPTS={headers:{'Cookie':'age_verified=1; ageVerified=1; is18=1; adult=1','Accept-Language':'zh-CN,zh;q=0.9,en;q=0.8','Referer':'https://spankbang.com/'}};
async function spankbangFetch(path,quiet){
  const url=/^https?:\/\//i.test(path)?path:('https://spankbang.com'+path);
  const ok=function(t){ return t&&t.length>2000&&!_isCfChallenge(t); };
  try{
    const fm=await fmReady();
    if(fm&&fm.req){
      const r=_normBridgeResp(await Promise.race([fm.req(url,{method:'GET',headers:Object.assign({'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'},SPANKBANG_OPTS.headers),responseType:'text',timeout:16}),
        new Promise(function(_,rej){setTimeout(function(){rej(new Error('桥接超时'));},18000);})]));
      if(r&&r.ok&&ok(r.body)) return {html:r.body,base:'https://spankbang.com'};
    }
  }catch(e){}
  const s={id:'spankbang',name:'SpankBang',domains:['https://spankbang.com']};
  const r=await adult4Fetch(s,url,quiet,SPANKBANG_OPTS);
  if(!ok(r.html)) throw new Error('SpankBang 被 Cloudflare 验证拦截当前出口（试做站，手机出口测不过就删）');
  return r;
}
function spankbangParseCards(html){
  const out=[]; const seen=new Set();
  const re=/href="(\/([a-z0-9]+)\/video\/[^"]*)"/gi; let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    if(seen.has(m[2])) continue;
    const win=String(html).slice(Math.max(0,m.index-500),m.index+1200);
    let title='';
    const tm=win.match(/title="([^"]{2,200})"/i)||win.match(/alt="([^"]{2,200})"/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title) title=adult4Text(m[1].split('/').pop().replace(/[-_]+/g,' '));
    if(!title) continue;
    seen.add(m[2]);
    const c=adult4Card('spankbang','SpankBang','_spankbang',title,adult4Abs('https://spankbang.com',m[1]),adult4Pic(win),adult4Dur(win));
    c._picReferer='https://spankbang.com/';
    out.push(c);
  }
  return out;
}
async function spankbangList(cat,pg){
  const page=Math.max(1,pg|0); const c=String(cat||'home');
  let path='/';
  if(c==='new') path='/new_videos/'+(page>1?page+'/':'');
  else if(c.indexOf('s:')===0) path='/s/'+encodeURIComponent(c.slice(2))+'/'+(page>1?page+'/':'');
  else if(page>1) path='/'+page+'/';
  const r=await spankbangFetch(path,false);
  const list=spankbangParseCards(r.html);
  if(!list.length&&page<=1) throw new Error('SpankBang 无内容：可能被年龄墙/Cloudflare 拦截（试做站）');
  return list;
}
async function spankbangSearch(q){
  const kw=encodeURIComponent(String(q||'').trim().replace(/\s+/g,'+')); if(!kw) return [];
  const r=await spankbangFetch('/s/'+kw+'/',true);
  return spankbangParseCards(r.html).slice(0,40);
}
async function spankbangDetail(v){
  const href=String((v&&v.href)||'');
  try{
    const r=await spankbangFetch(href,true);
    const info=adult4DetailInfo(v,r.html,'SpankBang','https://spankbang.com');
    const vids=trialExtractVideos(r.html,'spankbang.com');
    const pans=adult4Pans(v,'spankbang','SpankBang','_spankbang',href,vids);
    pans.forEach(function(p){ p._hlsRewrite=true; });
    return {info:info,pans:pans};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:'SpankBang'},
      pans:adult4Pans(v,'spankbang','SpankBang','_spankbang',href,[])};
  }
}

/* ---- 试做站框架（Mason 逐个测，不能用删配置行）----
 * 每站：base 域名（实测可达才写）、hrefRe 卡片链接、cats 二级分类路径、
 * search 搜索路径模板。详情通用提取 mediaDefinitions/setVideo/m3u8/mp4，
 * 默认流畅档。直播站只看不聊，HLS 直链易过期/地区封锁。 */
const SESE_TRIAL={
  redtube:{name:'RedTube',base:'https://www.redtube.com',hrefRe:/href="(\/\d{6,}[^"]*)"/gi,
    cats:[['','热门'],['newest','最新'],['redtube/amateur','素人'],['redtube/mature','熟女'],['redtube/asian','亚洲']],
    search:'/?search={kw}'},
  tube8:{name:'Tube8',base:'https://www.tube8.com',hrefRe:/href="((?:https?:\/\/www\.tube8\.com)?\/porn-video\/[^"]+)"/gi,
    cats:[['','热门'],['newest','最新'],['cat/amateur','素人'],['cat/mature','熟女'],['cat/asian','亚洲']],
    search:'/searches.html?q={kw}'},
  hqporner:{name:'HQPorner',base:'https://hqporner.com',hrefRe:/href="(\/hdporn\/[^"]+)"/gi,
    cats:[['','热门'],['category/amateur','素人'],['category/mature','熟女'],['category/asian','亚洲']],
    search:'/?q={kw}'},
  tnaflix:{name:'TNAFlix',base:'https://www.tnaflix.com',hrefRe:/href="(https?:\/\/www\.tnaflix\.com\/[^"]*video\d+[^"]*)"/gi,
    cats:[['','热门'],['featured','精选'],['amateur','素人'],['mature','熟女'],['asian','亚洲']],
    search:'/search.php?what={kw}'},
  beeg:{name:'Beeg',base:'https://beeg.com',hrefRe:/href="(\/-?\d+[^"]*)"/gi,
    cats:[['','热门'],['new','最新']],search:'/?q={kw}'},
  supjav:{name:'SupJav',base:'https://www.supjav.com',hrefRe:/href="(https?:\/\/www\.supjav\.com\/\d+\.html)"/gi,
    cats:[['','最新'],['category/uncensored','无码'],['category/censored','有码'],['category/chinese-subtitles','中文字幕']],
    search:'/?s={kw}'},
  javmost:{name:'JavMost',base:'https://www.javmost.ws',hrefRe:/href="(https?:\/\/www\.javmost\.ws\/[A-Z0-9]+-\d+\/)"/gi,
    cats:[['','最新'],['tag/FC2PPV','FC2'],['category/uncensored','无码'],['category/censored','有码']],
    search:'/?s={kw}'},
  netflav:{name:'Netflav',base:'https://www.netflav.com',hrefRe:/href="(\/video\?id=[^"]+)"/gi,
    cats:[['','热门'],['all','全部']],search:'/search?keyword={kw}'},
  hanime:{name:'Hanime',base:'https://hanime.tv',hrefRe:/href="(\/videos\/hentai\/[^"]+)"/gi,
    cats:[['','热门'],['browse','浏览'],['search?sort=recent','最新']],
    search:'/search?query={kw}'},
  rule34:{name:'Rule34Video',base:'https://rule34video.com',hrefRe:/href="((?:https?:\/\/rule34video\.com)?\/video\/\d+\/[^"]+)"/gi,
    cats:[['','热门'],['latest-updates','最新'],['most-popular','最热']],
    search:'/search/{kw}/'},
  chaturbate:{name:'Chaturbate',base:'https://chaturbate.com',live:true,hrefRe:/href="(\/[a-z0-9_]{3,30}\/)"/gi,
    cats:[['','直播热门'],['female-cams','女主播'],['couple-cams','双人'],['male-cams','男主播']],
    search:'/{kw}/'},
  stripchat:{name:'Stripchat',base:'https://stripchat.com',live:true,hrefRe:/href="(\/[A-Za-z0-9_]{3,30})"/gi,
    cats:[['','直播热门'],['girls','女主播'],['couples','双人']],
    search:'/?q={kw}'},
  swag:{name:'SWAG',base:'https://swag.live',live:true,hrefRe:/href="((?:https?:\/\/swag\.live)?\/(?:cn\/)?(?:live|video|post)\/[^"]+)"/gi,
    cats:[['cn','热门'],['cn/live','直播']],search:'/cn/search?q={kw}'},
  fc2:{name:'FC2',base:'https://adult.contents.fc2.com',hrefRe:/href="([^"]*\/article\/\d+\/?[^"]*)"/gi,
    cats:[['','热门'],['search/?sort=date','最新']],search:'/search/?keyword={kw}'},
  '1pondo':{name:'1pondo',base:'https://www.1pondo.tv',hrefRe:/href="([^"]*\/movies\/\d+\/?[^"]*)"/gi,
    cats:[['','最新'],['list','列表']],search:'/?s={kw}'},
  caribbean:{name:'Caribbean',base:'https://www.caribbeancom.com',hrefRe:/href="([^"]*\/moviepages\/[^"]+)"/gi,
    cats:[['','最新'],['list','列表']],search:'/?s={kw}'},
  heyzo:{name:'Heyzo',base:'https://www.heyzo.com',hrefRe:/href="([^"]*\/moviepages\/\d+\/[^"]*)"/gi,
    cats:[['','最新'],['list','列表']],search:'/?s={kw}'},
  tokyohot:{name:'TokyoHot',base:'https://www.tokyo-hot.com',hrefRe:/href="([^"]*\/product\/[^"]+)"/gi,
    cats:[['','最新'],['list','列表']],search:'/?s={kw}'},
  sod:{name:'SOD',base:'https://www.sod.co.jp',hrefRe:/href="([^"]*\/prime\/videos\/[^"]+)"/gi,
    cats:[['','热门']],search:'/?s={kw}'},
  fanza:{name:'Fanza',base:'https://www.dmm.co.jp',hrefRe:/href="([^"]*\/digital\/videoa\/-\/detail\/[^"]+)"/gi,
    cats:[['','热门']],search:'/?s={kw}'},
  jerkmate:{name:'Jerkmate',base:'https://jerkmate.com',live:true,hrefRe:/href="(\/cam\/[^"]+)"/gi,
    cats:[['','直播热门'],['cams/girl','女主播'],['cams/couple','双人']],
    search:'/?q={kw}'},
  myfreecams:{name:'MyFreeCams',base:'https://www.myfreecams.com',live:true,hrefRe:/href="([^"]*#\/[^"]+)"/gi,
    cats:[['','直播热门']],search:'/?q={kw}'},
  bongacams:{name:'BongaCams',base:'https://bongacams.com',live:true,hrefRe:/href="(\/[a-z0-9_]{3,30})"/gi,
    cats:[['','直播热门'],['female','女主播'],['couples','双人']],
    search:'/?q={kw}'}
};
try{ _buildSeseCats(); }catch(e){}
function trialParseCards(key,html){
  const t=SESE_TRIAL[key]; if(!t) return [];
  const out=[]; const seen=new Set();
  const re=new RegExp(t.hrefRe.source,'gi'); let m;
  while((m=re.exec(String(html||'')))&&out.length<60){
    const href=adult4Abs(t.base,m[1]);
    if(seen.has(href)) continue;
    if(/\/(login|signup|join|register|tag|category|categories|search|about|terms|privacy)\b/i.test(m[1])) continue;
    const win=String(html).slice(Math.max(0,m.index-600),m.index+1200);
    let title='';
    const tm=win.match(/aria-label="([^"]{2,200})"/i)||win.match(/title="([^"]{2,200})"/i)||win.match(/alt="([^"]{2,200})"/i);
    if(tm) title=adult4Text(tm[1]);
    if(!title) title=adult4Text(decodeURIComponent(m[1].split('/').filter(Boolean).pop()||'').replace(/[-_]+/g,' '));
    if(!title||title.length<2) continue;
    seen.add(href);
    const c=adult4Card('trial-'+key,t.name,'_trial',title,href,adult4Pic(win),adult4Dur(win));
    c._trialKey=key; c._picReferer=t.base+'/';
    if(t.live) c.remark=(c.remark?c.remark+' · ':'')+'直播';
    out.push(c);
  }
  return out;
}
function trialExtractVideos(html,hostHint){
  const h=String(html||'').replace(/\\\//g,'/').replace(/\\u0026/g,'&');
  const out=[]; const seen=new Set();
  const push=function(u,name){
    if(!u) return;
    u=String(u).trim(); if(u.indexOf('//')===0) u='https:'+u;
    if(seen.has(u)) return;
    if(/preview|thumb|trailer|\.jpg|\.png|\.webp/i.test(u)) return;
    seen.add(u);
    const isHls=/\.m3u8(\?|$)/i.test(u);
    const q=parseInt((u.match(/(\d{3,4})p/i)||[])[1]||'0',10);
    out.push({name:name||(q?q+'P':(isHls?'HLS':'正片')),url:u,hls:isHls?u:'',mp4:isHls?'':u,q:q});
  };
  let m;
  const reMd=/"format"\s*:\s*"(hls|mp4)"[^}]*?"videoUrl"\s*:\s*"([^"]+)"/g;
  while((m=reMd.exec(h))) push(m[2],m[1]==='hls'?'HLS':'MP4');
  const grab=function(re,name){ const mm=h.match(re); if(mm) push(mm[1],name); };
  grab(/setVideoUrlLow\s*\(\s*'([^']+)'/i,'流畅');
  grab(/setVideoHLS\s*\(\s*'([^']+)'/i,'HLS');
  grab(/setVideoUrlHigh\s*\(\s*'([^']+)'/i,'高清');
  const reU=/(https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?)/gi;
  while((m=reU.exec(h))&&out.length<8) push(m[1]);
  const rank=function(x){
    if(x.name==='流畅') return 0;
    if(x.q===480) return 1; if(x.q===720) return 2; if(x.q===360) return 3;
    if(x.hls) return 4; if(x.q===1080) return 6; return 5;
  };
  out.sort(function(a,b){return rank(a)-rank(b);});
  return out.slice(0,6);
}
async function trialFetch(key,path,quiet){
  const t=SESE_TRIAL[key];
  const s={id:'trial-'+key,name:t.name,domains:[t.base]};
  const opts={headers:{'Cookie':'age_verified=1; ageVerified=1; is18=1; adult=1','Accept-Language':'zh-CN,zh;q=0.9,en;q=0.8','Referer':t.base+'/'}};
  const r=await adult4Fetch(s,path,quiet,opts);
  return r;
}
async function trialList(key,cat,pg){
  const t=SESE_TRIAL[key]; if(!t) return [];
  const page=Math.max(1,pg|0);
  let path='/'+String(cat||'').replace(/^\/+/,'');
  if(page>1) path+=(path.indexOf('?')>=0?'&':'?')+'page='+page;
  const r=await trialFetch(key,path,false);
  const list=trialParseCards(key,r.html);
  if(!list.length&&page<=1) throw new Error(t.name+' 无内容（试做站）：可能被墙/年龄墙/改版，测不过就删');
  return list;
}
async function trialSearch(key,q){
  const t=SESE_TRIAL[key]; if(!t||!t.search) return [];
  const path=t.search.replace('{kw}',encodeURIComponent(String(q||'').trim()));
  const r=await trialFetch(key,path,true);
  return trialParseCards(key,r.html).slice(0,40);
}
async function trialDetail(v){
  const key=v._trialKey; const t=SESE_TRIAL[key]||{name:'试做站',base:''};
  const href=String((v&&v.href)||'');
  try{
    const r=await trialFetch(key,href,true);
    const info=adult4DetailInfo(v,r.html,t.name,t.base);
    const vids=trialExtractVideos(r.html);
    vids.forEach(function(x){ x.referer=t.base+'/'; });
    const pans=adult4Pans(v,'trial-'+key,t.name,'_trial',href,vids);
    pans.forEach(function(p){ p._trialKey=key; p._hlsRewrite=true; });
    if(t.live&&info) info.desc='直播只看不聊，HLS 直链易过期/地区封锁，播不了换主播或稍后再试';
    return {info:info,pans:pans};
  }catch(e){
    return {info:{title:(v&&v.title)||'',pic:(v&&v.pic)||'',desc:String(e&&e.message||e||''),siteName:t.name},
      pans:adult4Pans(v,'trial-'+key,t.name,'_trial',href,[])};
  }
}

/* ---- 色色入口分发 ---- */
async function seseList(s,cat,pg){
  const c=String(cat||'');
  const i=c.indexOf(':');
  const head=i>=0?c.slice(0,i):c;
  const rest=i>=0?c.slice(i+1):'';
  if(head==='xnxx') return xnxxList(_seseSite('xnxx'),rest||'best',pg);
  if(head==='xv') return xvList(rest||'best',pg);
  if(head==='eporner') return epornerList(rest||'order:latest',pg);
  if(head==='youporn') return youpornList(rest||'browse/time',pg);
  if(head==='spankbang') return spankbangList(rest||'home',pg);
  if(head==='pornhub') return pornhubList(_seseSite('pornhub'),rest||'o:ht',pg);
  if(head==='xhamster') return xhamsterList(_seseSite('xhamster'),rest||'best',pg);
  if(head==='jable') return jableList(_seseSite('jable'),rest||'latest-updates',pg);
  if(head==='av123') return av123List(_seseSite('av123'),rest||'new',pg);
  if(['miss','md','av321','liss','av18','x134'].indexOf(head)>=0)
    return adultxList(_seseSite('madou'),c,pg);
  if(head==='lifan') return lifanList(_seseSite('lifan'),rest||'hanime:最新上市',pg);
  if(['av591','bn','cg','cg51','hsex','okxxx'].indexOf(head)>=0)
    return xsiteList(_seseSite('xsite'),c,pg);
  if(head==='huangdou'){
    const list=await huangdouList(_seseSite('huangdou'),rest||'all',pg);
    return (list||[]).map(function(x){x._noTmdb=true;return x;});
  }
  if(head==='huangguo'){
    let list=await huangguoaiList(_seseSite('huangguoai'),rest||'hot',pg);
    if(typeof huangguoaiDedupeCards==='function') list=huangguoaiDedupeCards(list);
    return (list||[]).map(function(x){x._noTmdb=true;return x;});
  }
  if(head==='jinguo'){
    const sub=_seseSite('jinguo').id==='jinguo'&&_seseSite('jinguo').domains&&_seseSite('jinguo').domains.length
      ?_seseSite('jinguo'):{id:'jinguo',type:'jinguo',apiBase:'https://jinguoduanju.app',name:'禁果'};
    const list=await jinguoList(sub,rest||'heat',pg);
    return (list||[]).map(function(x){x._noTmdb=true;return x;});
  }
  if(head==='trial'){
    const j=rest.indexOf(':');
    const key=j>=0?rest.slice(0,j):rest;
    const sub=j>=0?rest.slice(j+1):'';
    return trialList(key,sub,pg);
  }
  // 一级站点 id 本身（resolveCat 兜底）：落到该站第一分类
  const se=_seseSite('sese');
  const g=(se.catGroups||{})[c];
  if(g&&g.length) return seseList(s,g[0][0],pg);
  return xnxxList(_seseSite('xnxx'),'best',pg);
}
async function seseSearch(s,q){
  const kw=String(q||'').trim(); if(!kw) return [];
  const tasks=[
    function(){return xnxxSearch(_seseSite('xnxx'),kw);},
    function(){return xvSearch(kw);},
    function(){return epornerSearch(kw);},
    function(){return youpornSearch(kw);},
    function(){return pornhubSearch(_seseSite('pornhub'),kw);},
    function(){return xhamsterSearch(_seseSite('xhamster'),kw);},
    function(){return jableSearch(_seseSite('jable'),kw);},
    function(){return av123Search(_seseSite('av123'),kw);},
    function(){return adultxSearch(_seseSite('madou'),kw);},
    function(){return xsiteSearch(_seseSite('xsite'),kw);},
    function(){return lifanSearch(_seseSite('lifan'),kw);}
  ];
  const parts=await Promise.all(tasks.map(function(f){
    return Promise.race([Promise.resolve().then(f).catch(function(){return [];}),
      new Promise(function(res){setTimeout(function(){res([]);},20000);})]);
  }));
  const out=[]; const seen=new Set();
  parts.forEach(function(list){
    (list||[]).forEach(function(c){
      const k=String(c.href||'');
      if(!k||seen.has(k)) return;
      seen.add(k); out.push(c);
    });
  });
  return out.slice(0,80);
}

/* ===== ADULT4 END ===== */

async function chigua57List(s,cat,pg){
  const page=Math.max(1, pg|0);
  const tid=String(cat||'hot').trim()||'hot';
  // 分页（实测）：分类 /{cat}/{n}/ ；首页 /page/{n}/ ；热门 /hot/ 无第2页
  let path='/';
  if(tid==='hot'){
    if(page>1) return [];
    path='/hot/';
  }else if(tid==='history'||tid===''||tid==='home'){
    path = page<=1 ? '/' : '/page/'+page+'/';
  }else{
    path = page<=1 ? ('/'+tid+'/') : ('/'+tid+'/'+page+'/');
  }
  try{
    const r=await get(s, path);
    let list=chigua57ParseCards(r.html||'', s, r.base||(s.domains&&s.domains[0])||'https://57cg4.com');
    if(!list.length && tid==='hot' && page<=1){
      try{
        const r2=await get(s, '/');
        list=chigua57ParseCards(r2.html||'', s, r2.base||'https://57cg4.com');
      }catch(e2){}
    }
    return list||[];
  }catch(e){
    if(tid==='hot'&&page<=1){
      try{
        const r2=await get(s,'/');
        return chigua57ParseCards(r2.html||'', s, r2.base||'https://57cg4.com');
      }catch(e2){ return []; }
    }
    const msg=String(e&&e.message||e||'');
    if(/404|空|无有效|拦截|过期/i.test(msg) || page>1) return [];
    throw e;
  }
}
async function chigua57Search(s,q){
  const ekw=encodeURIComponent(String(q||'').trim());
  if(!ekw) return [];
  const r=await get(s, '/search/?q='+ekw, 16, true);
  return chigua57ParseCards(r.html||'', s, r.base||(s.domains&&s.domains[0])||'https://57cg4.com').slice(0,40);
}
async function chigua57Detail(v){
  const s=SITES.find(x=>x.id==='cg57')||{name:'吃瓜',domains:['https://57cg4.com']};
  const id=String((v&&(v._chigua57Id||''))||'').trim() || (String(v.href||'').match(/\/events\/(\d+)/)||[])[1]||'';
  const info={title:(v&&(v.title||v.name))||'',pic:(v&&(v.pic||v._sitePic))||'',desc:'',siteName:s.name||'吃瓜'};
  const pans=[];
  if(!id && !(v&&v.href)) return {info,pans};
  const pageUrl=(v&&v.href)||('https://57cg4.com/events/'+id+'/');

  function parseSeriesMeta(title){
    let t=String(title||'').trim();
    t=t.replace(/^AI成人漫剧短剧\s*/i,'').replace(/^成人AI短剧\s*/i,'').trim();
    let m=t.match(/^(.+?)\s*第\s*(\d+)\s*集/);
    if(m) return {series:m[1].trim(), start:parseInt(m[2],10)||1, end:parseInt(m[2],10)||1};
    m=t.match(/^(.+?)\s*(\d+)\s*[-~～到至]\s*(\d+)/);
    if(m){
      const a=parseInt(m[2],10)||1, b=parseInt(m[3],10)||a;
      return {series:m[1].trim(), start:Math.min(a,b), end:Math.max(a,b)};
    }
    return {series:'', start:1, end:1};
  }
  function extractVideosFromHtml(html){
    const out=[];
    const re=/<video\b([^>]*)>/gi;
    let m;
    while((m=re.exec(html))){
      const attrs=m[1]||'';
      const hls=(attrs.match(/data-hls-src=["']([^"']+)["']/i)||[])[1]||'';
      const mp4=(attrs.match(/data-fallback-src=["']([^"']+)["']/i)||[])[1]||'';
      const poster=(attrs.match(/poster=["']([^"']+)["']/i)||[])[1]||'';
      const url=(hls||mp4||'').trim();
      if(!url) continue;
      out.push({url:url, hls:hls||'', mp4:mp4||'', poster:poster||''});
    }
    // 兜底：无 video 标签时捞裸链
    if(!out.length){
      const hlsAll=[...html.matchAll(/data-hls-src=["']([^"']+)["']/gi)].map(x=>x[1]);
      const fbAll=[...html.matchAll(/data-fallback-src=["']([^"']+)["']/gi)].map(x=>x[1]);
      const n=Math.max(hlsAll.length, fbAll.length);
      for(let i=0;i<n;i++){
        const hls=hlsAll[i]||'', mp4=fbAll[i]||'', url=hls||mp4;
        if(url) out.push({url, hls, mp4, poster:''});
      }
    }
    if(!out.length){
      const contentUrls=[...html.matchAll(/"contentUrl"\s*:\s*"(https?:\/\/[^"]+)"/gi)].map(x=>x[1]);
      contentUrls.forEach(u=>out.push({url:u, hls:/\.m3u8/i.test(u)?u:'', mp4:/\.mp4/i.test(u)?u:'', poster:''}));
    }
    return out;
  }
  function epName(n){ return '第'+n+'集'; }

  try{
    let path=id ? '/events/'+id+'/' : '';
    let href=v&&v.href;
    if(!path && href){
      try{ const u=new URL(href); path=u.pathname; }catch(e){ path=href; }
    }
    const r=await get(s, path||href);
    const html=r.html||'';
    // title
    let hm=html.match(/<h1[^>]*>([^<]+)</i);
    if(hm&&hm[1]) info.title=hm[1].trim();
    if(!info.title){
      const tm=html.match(/"headline"\s*:\s*"([^"]+)"/);
      if(tm) info.title=tm[1];
    }
    if(info.title && typeof chigua57CleanTitle==='function') info.title=chigua57CleanTitle(info.title);
    // poster
    const pm=html.match(/poster="([^"]+)"/i) || html.match(/"thumbnailUrl"\s*:\s*"([^"]+)"/) || html.match(/property="og:image"\s+content="([^"]+)"/i);
    if(pm&&pm[1]) info.pic=pm[1];
    if(info.pic){
      try{ info.pic=chigua57GateUrl(info.pic,'image/*,*/*')||info.pic; }catch(e){}
    }
    const dm=html.match(/"description"\s*:\s*"([^"]+)"/);
    if(dm) try{ info.desc=JSON.parse('"'+dm[1]+'"'); }catch(e){ info.desc=dm[1]; }

    const meta=parseSeriesMeta(info.title);
    const localVids=extractVideosFromHtml(html);
    // 本帖视频 → 分集编号
    let epItems=[]; // {name,url,ep,pageUrl,title}
    if(localVids.length){
      const span=Math.max(1, (meta.end-meta.start+1));
      localVids.forEach((vid,i)=>{
        let n;
        if(localVids.length===1){
          n=meta.start||1;
        }else if(span===localVids.length){
          n=meta.start+i;
        }else{
          n=(meta.start||1)+i;
        }
        epItems.push({
          name:epName(n),
          url:vid.url,
          ep:n,
          pageUrl:pageUrl,
          title:info.title,
          _hls:vid.hls,
          _mp4:vid.mp4
        });
      });
    }

    // 同系列其它帖：用系列名搜索，把各帖分集一并收齐
    if(meta.series && meta.series.length>=2){
      try{
        const sibs=await chigua57Search(s, meta.series);
        // 按 ep 排序收集，限制并发
        const tasks=[];
        for(const it of (sibs||[])){
          const sid=String(it._chigua57Id||(String(it.href||'').match(/\/events\/(\d+)/)||[])[1]||'');
          if(!sid || sid===String(id)) continue; // 本帖已解析
          const sm=parseSeriesMeta(it.title||it.name||'');
          // 系列名需匹配（防止搜到无关）
          if(sm.series && sm.series!==meta.series && meta.series.indexOf(sm.series)<0 && sm.series.indexOf(meta.series)<0) continue;
          tasks.push({it, sid, sm});
        }
        // 最多再拉 12 个帖，避免太慢
        const slice=tasks.slice(0,12);
        const conc=3;
        let ti=0;
        async function worker(){
          while(ti<slice.length){
            const cur=slice[ti++];
            try{
              const rr=await get(s, '/events/'+cur.sid+'/');
              const vids=extractVideosFromHtml(rr.html||'');
              if(!vids.length) continue;
              const sm=cur.sm||parseSeriesMeta(cur.it.title||'');
              const span=Math.max(1, (sm.end-sm.start+1));
              vids.forEach((vid,i)=>{
                let n;
                if(vids.length===1) n=sm.start||1;
                else if(span===vids.length) n=sm.start+i;
                else n=(sm.start||1)+i;
                // 去重：同集号已有则跳过
                if(epItems.some(e=>e.ep===n && e.url)) return;
                epItems.push({
                  name:epName(n),
                  url:vid.url,
                  ep:n,
                  pageUrl:cur.it.href||('https://57cg4.com/events/'+cur.sid+'/'),
                  title:cur.it.title||info.title,
                  _hls:vid.hls,
                  _mp4:vid.mp4
                });
              });
            }catch(e){}
          }
        }
        await Promise.all(Array.from({length:Math.min(conc, slice.length||1)}, ()=>worker()));
      }catch(eSer){
        console&&console.warn&&console.warn('[chigua57 series]', eSer&&eSer.message);
      }
    }

    // 排序、去重
    epItems.sort((a,b)=>(a.ep-b.ep)||String(a.url).localeCompare(String(b.url)));
    const seenEp=new Set();
    const seenUrl=new Set();
    epItems=epItems.filter(e=>{
      if(!e.url||seenUrl.has(e.url)) return false;
      // 同集号保留先出现的
      if(seenEp.has(e.ep)) return false;
      seenEp.add(e.ep);
      seenUrl.add(e.url);
      return true;
    });

    // 组装 pans + 全集列表（推给播放器）
    const allEpisodes=epItems.map(e=>({
      name:e.name,
      url:e.url,
      type:'在线',
      _online:true,
      _chigua57:true,
      siteName:s.name||'吃瓜',
      title:e.title||info.title,
      pageUrl:e.pageUrl||pageUrl
    }));

    if(allEpisodes.length){
      allEpisodes.forEach((ep,i)=>{
        pans.push(Object.assign({}, ep, {
          _allEpisodes:allEpisodes,
          _epIndex:i
        }));
      });
    }

    if(info.pic && v){
      try{ v.pic=info.pic; v._sitePic=info.pic; v._noTmdb=true; }catch(e){}
    }
    // 标题去掉单集后缀，播放页显示系列名更干净
    if(meta.series){
      try{
        info.title=meta.series;
        if(v){ v.title=meta.series; v.name=meta.series; }
      }catch(e){}
    }
    // 57吃瓜：轮播图集与 51吃瓜一致——封面（poster/og:image）打头 + 正文配图去重追加。
    // 竖长帖子封面/配图走 contain 完整显示（cover 会裁成半截），多图可左右切换浏览。
    try{
      const _57imgs=[];
      const _re=/https?:\/\/[a-z0-9.]*chigua\.media\/media\/[^"')\s]+\.(?:jpg|jpeg|png|webp)/gi;
      let _mm;
      while((_mm=_re.exec(html))){
        const _u=_mm[0];
        if(/logo|favicon/i.test(_u)) continue;
        if(_57imgs.indexOf(_u)<0) _57imgs.push(_u);
      }
      const _car=[];
      const _cov=info.pic||(v&&v.pic)||'';
      if(_cov) _car.push(_cov);                 // info.pic 已在上文经 chigua57GateUrl 处理
      _57imgs.forEach(function(_u){
        const _g=chigua57GateUrl(_u,'image/*,*/*')||_u;
        if(_car.indexOf(_g)<0) _car.push(_g);
      });
      info._cg57CarImgs=_car;
    }catch(e){}
  }catch(e){
    console&&console.warn&&console.warn('[chigua57]',e&&e.message);
  }
  return {info, pans};
}

/* ===== X：51吃瓜网（51cg1.com，Typecho + Mirages + tbxw 插件）=====
 * 列表 /archives/{id}/；首页分页 /page/{n}/；分类 /category/{slug}/ 与 /category/{slug}/{n}/（page 式会 403）
 * 搜索 /search/{kw}/；详情视频在 .dplayer data-config（m3u8 + auth_key，CDN 对下游动态重签、不校验 Referer，可直连播放）
 * 正文 .post-content 图文：真图唯一特征 data-xkrkllgl 懒加载属性；广告（txt-apps/btn-app/tjtagmanager/banner/主题 UI 图/全部外链）白名单剔除
 */
function chigua51Abs(base, path){
  try{
    if(!path) return '';
    if(/^https?:\/\//i.test(path)) return path;
    const b=(base||'https://at.kcqjomih.cc').replace(/\/+$/,'');
    return path.startsWith('/') ? b+path : b+'/'+path;
  }catch(e){ return path||''; }
}
/* 站务公告帖判定：标题命中公告关键词即非吃瓜内容（原创招募/播放异常致歉/新域名通告等） */
const CG51_NOTICE_RE=/(招募|投稿|稿费|征稿|致歉|道歉|致歉信|公告|声明|通知|修复中|播放异常|系统维护|升级维护|专属权益|共创通道|订阅号|关注官方|官方客服|新域名|备用地址|备用域名|防迷路|收藏本站|商务合作|广告合作|APP下载|客户端下载)/i;
function chigua51IsNotice(title){
  return CG51_NOTICE_RE.test(String(title||''));
}
/* 推广/引流变现帖判定：站点首页与列表常混推「51吃瓜创造野生商机」「瓜友凭借分享黑料月入过万」等招募变现类推广，
 * 它们伪装成普通吃瓜帖（非 ad-item 广告位），需按标题关键词拦截，避免出现在列表与详情中 */
const CG51_PROMO_RE=/(野生商机|月入过万|日入过万|盆满钵满|瓜友凭借分享|创造野生|瓜友招募|招募瓜友|分享黑料.*赚|引流变现|副业变现|项目变现|带你赚钱|瓜友变现|躺赚)/i;
function chigua51IsPromo(title){
  return CG51_PROMO_RE.test(String(title||''));
}
/* 站点导航/导流段关键词：每帖重复的地址列表、APP 下载、分享提示等噪音（命中即整段剔除） */
const CG51_NAV_RE=/(最新地址|最新域名|新地址|海外地址|翻墙访问|备用地址|备用域名|下载\s*app|app下载|福利导航|成人福利|回家的路|重要提示|温馨提示|防迷路|收藏本站|关注官方|官方客服|商务合作|广告合作|分享5|吃瓜请告知|复制网址|浏览器打开|邮箱联系|裸聊|常见问题|往期内容|投稿方式|加入我们|关于我们|热门吃瓜)/i;
/* 51吃瓜图片水合：封面/正文图 CDN 返回 binary/octet-stream，Chromium <img> 与 background 均拒显。
 * 方案：fetch → arrayBuffer → 魔数判真实 MIME → new Blob → objectURL → img.src。
 * 列表封面与详情底部图区通用；objectURL 按 URL 缓存去重；视口内立即水合，其余 IO 懒加载，并发 4。 */
const _cg51ObjCache={};
function chigua51GuessMime(buf){
  try{
    const u=new Uint8Array(buf);
    if(u[0]===0xFF&&u[1]===0xD8&&u[2]===0xFF) return 'image/jpeg';
    if(u[0]===0x89&&u[1]===0x50&&u[2]===0x4E&&u[3]===0x47) return 'image/png';
    if(u[0]===0x47&&u[1]===0x49&&u[2]===0x46&&u[3]===0x38) return 'image/gif';
    if(u[0]===0x52&&u[1]===0x49&&u[2]===0x46&&u[3]===0x46&&u[8]===0x57&&u[9]===0x45&&u[10]===0x42&&u[11]===0x50) return 'image/webp';
  }catch(e){}
  return 'image/jpeg';
}
/* 单 URL 水合为 blob: 地址（按 URL 缓存去重）；已是 blob:/data: 直接返回。
 * 关键：该站图片 CDN 返 binary/octet-stream + AES-CBC 密文（Chromium <img>/background 均拒显），
 * 必须先经 hgDecryptPoster（明文直 blob / 密文 AES 解后 blob，带缓存）；下方 fetch+魔数仅作双保险。 */
/* 51吃瓜图床域名轮换兜底：站方频繁更换图片 CDN 域名（pic.mmgbaa.cn -> pic.ksfwni.cn 等），
 * 列表/详情里抓到的旧图床 URL 可能整域 502。按相同 path 依次尝试已知图床域名，谁先出图用谁。 */
const CG51_IMG_HOSTS=['pic.mmgbaa.cn','pic.gyezbp.cn','pic.ksfwni.cn'];
function chigua51ImgCandidates(raw){
  const list=[];
  try{
    const u=new URL(raw);
    if(/^pic\./i.test(u.hostname)){
      for(const h of CG51_IMG_HOSTS){
        const c=new URL(raw); c.hostname=h;
        if(list.indexOf(c.href)<0) list.push(c.href);
      }
    }
    if(list.indexOf(raw)<0) list.push(raw);
    // 直连图床被挡时经采集代理拉密文字节（解密逻辑不变）
    try{ if(typeof _cfGateUrl==='function'){ const g=_cfGateUrl(raw); if(g&&g!==raw) list.push(g); } }catch(eP){}
  }catch(e){}
  return list;
}
async function chigua51HydrateUrl(raw){
  if(!raw) return '';
  if(/^blob:|^data:/i.test(raw)) return raw;
  let bu=_cg51ObjCache[raw];
  if(bu) return bu;
  const candidates=chigua51ImgCandidates(raw);
  let lastErr=null;
  for(const url of candidates){
    // 命中该候选自身缓存（域名替换后的 URL 键）直接复用
    if(_cg51ObjCache[url]){ _cg51ObjCache[raw]=_cg51ObjCache[url]; return _cg51ObjCache[url]; }
    try{
      const dec=await hgDecryptPoster(url);
      if(dec && /^blob:/i.test(dec)){ _cg51ObjCache[url]=dec; _cg51ObjCache[raw]=dec; return dec; }
    }catch(e){ lastErr=e; }
    try{
      const r=await fetch(url,{signal:AbortSignal.timeout(15000)});
      if(!r.ok){ lastErr=new Error('HTTP '+r.status); continue; }
      const buf=await r.arrayBuffer();
      const b=URL.createObjectURL(new Blob([buf],{type:chigua51GuessMime(buf)}));
      _cg51ObjCache[url]=b; _cg51ObjCache[raw]=b;
      return b;
    }catch(e){ lastErr=e; }
  }
  throw lastErr||new Error('图片水合失败');
}
async function chigua51HydrateImg(img){
  if(!img||img.dataset.cg51Done==='1') return;
  const raw=img.getAttribute('data-cg51-src');
  if(!raw) return;
  img.dataset.cg51Done='1';
  try{
    const bu=await chigua51HydrateUrl(raw);
    img.src=bu;
    img.dataset.failed='';
    img.style.opacity='';
    const poster=img.closest('.poster');
    if(poster){ const ph=poster.querySelector('.noimg'); if(ph) ph.remove(); poster.dataset.fb=''; }
  }catch(e){
    // 失败不锁死：清标记允许下次水合重试（图床域名轮换/瞬时网络问题）
    img.dataset.cg51Done='';
    try{ if(typeof window._posterFail==='function') window._posterFail(img); }catch(e2){}
  }
}
/* force=true：全部立即入队（详情页帖子图是用户点开就要看的内容，不做懒加载）；
 * 列表网格仍走视口内立即 + IO 懒加载（卡量可能上百） */
function chigua51HydrateAll(root, force){
  try{
    root=root||document;
    const imgs=[...root.querySelectorAll('img[data-cg51-src]')].filter(im=>im.dataset.cg51Done!=='1');
    if(!imgs.length) return;
    const vh=(window.innerHeight||document.documentElement.clientHeight||800);
    const queue=[];
    for(const img of imgs){
      let r=null; try{ r=img.getBoundingClientRect(); }catch(e){}
      if(force || !r || (r.top<vh+400 && r.bottom>-200)) queue.push(img);
      else if(window.IntersectionObserver){
        const io=new IntersectionObserver(function(es,ob){
          for(const en of es){ if(en.isIntersecting){ ob.disconnect(); chigua51HydrateImg(en.target); } }
        },{rootMargin:'400px'});
        io.observe(img);
      } else queue.push(img);
    }
    (function run(){
      const CONC=4;
      for(let i=0;i<CONC && queue.length;i++){
        chigua51HydrateImg(queue.shift()).then(run,run);
      }
    })();
  }catch(e){}
}
/* 详情内容卡图片轮播：左右切换（箭头/圆点/触摸与鼠标拖拽），按需水合当前张+相邻张，点图看大图 */
function chigua51InitCarousel(car){
  try{
    const track=car.querySelector('.cg51-car-track');
    const cells=[].slice.call(car.querySelectorAll('.cg51-car-cell'));
    const dotsBox=car.querySelector('#cg51CarDots');
    const n=cells.length;
    if(!track||!n) return;
    let cur=0, moved=false;
    // 指示：≤8 张用圆点，更多用「当前/总数」
    if(dotsBox){
      dotsBox.innerHTML = n<=8
        ? cells.map(function(_,i){return '<i class="cg51-car-dot'+(i===0?' on':'')+'" data-i="'+i+'"></i>';}).join('')
        : '<span class="cg51-car-count">1/'+n+'</span>';
    }
    function hydrate(k){
      const c=cells[((k%n)+n)%n]; const im=c&&c.querySelector('img');
      if(im&&im.dataset.cg51Done!=='1'&&typeof chigua51HydrateImg==='function'){ try{ chigua51HydrateImg(im); }catch(e){} }
    }
    function go(i){
      cur=((i%n)+n)%n;
      track.style.transform='translateX('+(-cur*100)+'%)';
      for(let j=0;j<cells.length;j++) cells[j].classList.toggle('active',j===cur);
      if(dotsBox){
        const ds=dotsBox.querySelectorAll('.cg51-car-dot');
        for(let j=0;j<ds.length;j++) ds[j].classList.toggle('on',j===cur);
        const cnt=dotsBox.querySelector('.cg51-car-count'); if(cnt) cnt.textContent=(cur+1)+'/'+n;
      }
      hydrate(cur-1); hydrate(cur); hydrate(cur+1);   // 当前张 + 相邻张预载
    }
    const prev=car.querySelector('.cg51-car-arrow.prev'), next=car.querySelector('.cg51-car-arrow.next');
    if(prev) prev.onclick=function(e){ e.stopPropagation(); go(cur-1); };
    if(next) next.onclick=function(e){ e.stopPropagation(); go(cur+1); };
    if(dotsBox){
      const ds=dotsBox.querySelectorAll('.cg51-car-dot');
      for(let j=0;j<ds.length;j++){
        ds[j].onclick=function(e){ e.stopPropagation(); go(parseInt(this.getAttribute('data-i'),10)); };
      }
    }
    // 滑动切换（触摸 + 鼠标拖拽；水平位移优先，垂直滚动留给页面）
    let sx=0, sy=0, dragging=false;
    car.addEventListener('touchstart',function(e){ const t=e.touches[0]; sx=t.clientX; sy=t.clientY; dragging=true; moved=false; },{passive:true});
    car.addEventListener('touchend',function(e){
      if(!dragging) return; dragging=false;
      const t=e.changedTouches[0], dx=t.clientX-sx, dy=t.clientY-sy;
      if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)){ moved=true; go(dx<0?cur+1:cur-1); }
    });
    car.addEventListener('mousedown',function(e){ sx=e.clientX; dragging=true; moved=false; });
    car.addEventListener('mouseup',function(e){
      if(!dragging) return; dragging=false;
      const dx=e.clientX-sx;
      if(Math.abs(dx)>10) moved=true;
      if(Math.abs(dx)>50) go(dx<0?cur+1:cur-1);
    });
    // 点当前图看大图（带整个图集 + 当前索引，灯箱里可左右翻；拖拽切换过则不弹）
    car.addEventListener('click',function(e){
      if(moved){ moved=false; return; }
      const im=e.target&&e.target.closest&&e.target.closest('img'); if(!im) return;
      const src=im.src||im.getAttribute('data-cg51-src'); if(!src) return;
      const list=cells.map(function(c){ return (c.querySelector('img')||{}).getAttribute ? c.querySelector('img').getAttribute('data-cg51-src') : ''; }).filter(Boolean);
      chigua51Lightbox(src, list.length>1?list:null, cur);
    });
    // 初始：水合首张 + 相邻两张（其余切换到跟前再加载）
    hydrate(0); hydrate(1); hydrate(n-1);
  }catch(e){}
}
/* 全屏大图浏览器：支持图集左右切换（箭头/滑动/拖拽/键盘），list 为原链数组，idx 为起始张 */
function chigua51Lightbox(url, list, idx){
  try{
    let ov=document.getElementById('cg51Lightbox');
    if(!ov){
      ov=document.createElement('div'); ov.id='cg51Lightbox';
      ov.innerHTML='<img alt="" data-cg51-src="">'
        +'<button type="button" class="cg51-lb-arrow prev" aria-label="上一张">&#8249;</button>'
        +'<button type="button" class="cg51-lb-arrow next" aria-label="下一张">&#8250;</button>'
        +'<span class="cg51-lb-count"></span>';
      document.body.appendChild(ov);
      const close=function(){ ov.classList.remove('show'); ov._lbList=null; };
      ov.addEventListener('click',function(e){
        if(e.target.closest&&e.target.closest('.cg51-lb-arrow')) return;
        if(e.target.closest&&e.target.closest('img')&&ov._lbList&&ov._lbList.length>1) return; // 单张时才点图关；多张时点图不误关
        close();
      });
      ov.querySelector('.cg51-lb-arrow.prev').addEventListener('click',function(e){ e.stopPropagation(); chigua51LbGo(-1); });
      ov.querySelector('.cg51-lb-arrow.next').addEventListener('click',function(e){ e.stopPropagation(); chigua51LbGo(1); });
      // 触摸/鼠标拖拽左右切
      let sx=0, sy=0, dragging=false;
      ov.addEventListener('touchstart',function(e){ const t=e.touches[0]; sx=t.clientX; sy=t.clientY; dragging=true; },{passive:true});
      ov.addEventListener('touchend',function(e){
        if(!dragging) return; dragging=false;
        const t=e.changedTouches[0], dx=t.clientX-sx, dy=t.clientY-sy;
        if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)) chigua51LbGo(dx<0?1:-1);
      });
      ov.addEventListener('mousedown',function(e){ sx=e.clientX; dragging=true; });
      ov.addEventListener('mouseup',function(e){
        if(!dragging) return; dragging=false;
        const dx=e.clientX-sx;
        if(Math.abs(dx)>50) chigua51LbGo(dx<0?1:-1);
      });
      // 键盘左右切
      ov._lbKey=function(e){
        if(!ov.classList.contains('show')) return;
        if(e.key==='ArrowLeft') chigua51LbGo(-1);
        else if(e.key==='ArrowRight') chigua51LbGo(1);
        else if(e.key==='Escape') close();
      };
      document.addEventListener('keydown', ov._lbKey);
    }
    const im=ov.querySelector('img');
    ov._lbList=(list&&list.length)?list.slice():[url];
    ov._lbIdx=Math.max(0, Math.min((idx|0)||0, ov._lbList.length-1));
    const multi=ov._lbList.length>1;
    ov.querySelectorAll('.cg51-lb-arrow').forEach(function(b){ b.style.display=multi?'':'none'; });
    const cnt=ov.querySelector('.cg51-lb-count');
    if(cnt){ cnt.textContent=multi?(ov._lbIdx+1)+'/'+ov._lbList.length:''; cnt.style.display=multi?'':'none'; }
    chigua51LbShow(ov._lbIdx);
  }catch(e){}
}
/* 灯箱相对当前切 k 张（-1 上一张 / +1 下一张，循环） */
function chigua51LbGo(k){
  try{
    const ov=document.getElementById('cg51Lightbox');
    if(!ov||!ov._lbList||!ov._lbList.length) return;
    const n=ov._lbList.length;
    ov._lbIdx=(((ov._lbIdx+k)%n)+n)%n;
    chigua51LbShow(ov._lbIdx);
  }catch(e){}
}
function chigua51LbShow(i){
  try{
    const ov=document.getElementById('cg51Lightbox');
    if(!ov||!ov._lbList) return;
    const im=ov.querySelector('img');
    ov.classList.add('show');   // 先展开灯箱，图水合后即显
    im.dataset.cg51Done='';     // 重置水合标记，允许换张重新 hydrate
    im.setAttribute('data-cg51-src', ov._lbList[i]);
    const cnt=ov.querySelector('.cg51-lb-count');
    if(cnt) cnt.textContent=(i+1)+'/'+ov._lbList.length;
    if(typeof chigua51HydrateImg==='function'){
      Promise.resolve(chigua51HydrateImg(im)).catch(function(){});
    }else{ im.src=ov._lbList[i]; }
  }catch(e){}
}
function chigua51StripTags(h){
  return String(h||'')
    .replace(/<script[\s\S]*?<\/script>/gi,'')
    .replace(/<[^>]*>/g,'')
    .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'")
    .replace(/&#(\d+);/g,function(m,d){ try{ return String.fromCharCode(+d); }catch(e){ return ''; } })
    .replace(/\s+/g,' ').trim();
}
/* 按 <article> 块切列表；广告卡（ad-card-N）无 /archives/ 链接，天然排除 */
function chigua51ParseCards(html, s, base){
  const out=[]; const seen=new Set();
  const blocks=String(html||'').split(/<article\b/);
  for(let bi=1;bi<blocks.length;bi++){
    const blk=blocks[bi];
    const am=blk.match(/href="(\/archives\/(\d+)\/?)"/);
    if(!am) continue;
    const id=am[2];
    if(!id||seen.has(id)) continue;
    seen.add(id);
    // 封面提取：站点 2610 改版后封面从 loadBannerDirect('URL') 改为声明式背景加载，
    // 真实帖卡用 z-bg-loader-url，广告/部分帖卡用 x-bg-loader-url；旧模板仍走 loadBannerDirect，全部兼容
    let cm=blk.match(/z-bg-loader-url="([^"]+)"/);
    if(!cm) cm=blk.match(/x-bg-loader-url="([^"]+)"/);
    if(!cm) cm=blk.match(/loadBannerDirect\(\s*'([^']+)'/);
    if(cm && /\.gif(\?|#|$)/i.test(cm[1])) cm=null;   // 广告 gif 封面不作为真实封面
    let title='';
    const tm=blk.match(/<h2 class="post-card-title"[^>]*>([\s\S]*?)<\/h2>/i);
    if(tm) title=chigua51StripTags(tm[1].replace(/<div class="wrap">[\s\S]*?<\/div>/gi,''));
    if(!title) continue;   // 站点坏卡（标题为空）跳过，不用 #id 兜底
    // 站务公告帖过滤：招募/投稿/稿费/致歉/公告/声明/修复/播放异常/权益/共创/新域名/防迷路等非吃瓜内容
    if(chigua51IsNotice(title)) continue;
    // 推广/引流变现帖过滤：51吃瓜创造野生商机、瓜友分享黑料月入过万等招募变现类伪装帖
    if(chigua51IsPromo(title)) continue;
    let remark='';
    const dm=blk.match(/itemprop="datePublished"\s+content="(\d{4})-(\d{2})-(\d{2})/);
    if(dm) remark=dm[2]+'-'+dm[3];
    out.push({
      title:title, name:title,
      href:chigua51Abs(base, am[1]),
      pic:cm?chigua51Abs(base, cm[1]):'',
      remark:remark,
      siteId:s.id, siteName:s.name||'51吃瓜',
      _chigua51Id:id, _noTmdb:true
    });
  }
  return out;
}
async function chigua51List(s,cat,pg){
  const page=Math.max(1, pg|0);
  let tid=String(cat||'').trim();
  // 「最近」（首页混合流）已屏蔽：home/history/空 一律落到今日吃瓜，避免混入公告帖与其他分类内容
  if(tid==='home'||tid==='history'||tid==='') tid='wpcz';
  const path = page<=1 ? ('/category/'+tid+'/') : ('/category/'+tid+'/'+page+'/');
  try{
    const r=await get(s, path);
    return chigua51ParseCards(r.html||'', s, r.base||(s.domains&&s.domains[0])||'');
  }catch(e){
    if(page>1) return [];
    throw e;
  }
}
async function chigua51Search(s,q){
  const ekw=encodeURIComponent(String(q||'').trim());
  if(!ekw) return [];
  try{
    const r=await get(s, '/search/'+ekw+'/', 16, true);
    return chigua51ParseCards(r.html||'', s, r.base||(s.domains&&s.domains[0])||'').slice(0,40);
  }catch(e){ return []; }
}
/* 提取所有 dplayer 视频地址（优先 h264，回退 h265；去重） */
function chigua51ExtractVideos(html){
  const out=[]; const seen=new Set();
  const re=/<div class="dplayer"[^>]*data-config='([^']+)'/gi;
  let m;
  while((m=re.exec(html))){
    let cfg=null;
    try{ cfg=JSON.parse(String(m[1]).replace(/&quot;/g,'"').replace(/&#0?39;/g,"'")); }catch(e){ cfg=null; }
    if(!cfg) continue;
    const u=(cfg.video&&cfg.video.url)||'';
    const u2=(cfg.video_h265&&cfg.video_h265.url)||'';
    const url=String(u||u2||'').trim();
    if(!url||seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}
/* 配平移除含指定 class 的 div 块（如 dplayer，内部还套加载层） */
function chigua51RemoveDivBlocks(html, classRE){
  const rest=String(html||'');
  const re=new RegExp('<div\\b[^>]*class="[^"]*'+classRE+'[^"]*"[^>]*>','gi');
  let out=''; let last=0; let m;
  while((m=re.exec(rest))){
    out+=rest.slice(last, m.index);
    let pos=m.index+m[0].length, depth=1;
    while(depth>0 && pos<rest.length){
      const o=rest.indexOf('<div', pos), c=rest.indexOf('</div>', pos);
      if(c<0){ pos=rest.length; break; }
      if(o>=0 && o<c){ depth++; pos=o+4; }
      else { depth--; pos=c+6; }
    }
    last=pos; re.lastIndex=pos;
  }
  out+=rest.slice(last);
  return out;
}
/* 配平移除指定标签的整块（如 blockquote 地址通告；该标签不嵌套，开到最近闭即止） */
function chigua51RemoveTagBlocks(html, tag){
  const rest=String(html||'');
  const openRE=new RegExp('<'+tag+'\\b[^>]*>','gi');
  const closeRE=new RegExp('</'+tag+'\\s*>','gi');
  let out=''; let last=0; let m;
  while((m=openRE.exec(rest))){
    out+=rest.slice(last, m.index);
    closeRE.lastIndex=m.index+m[0].length;
    const c=closeRE.exec(rest);
    const pos=c? (c.index+c[0].length) : rest.length;
    last=pos; openRE.lastIndex=pos;
  }
  out+=rest.slice(last);
  return out;
}
function chigua51SafeUrl(u, base){
  let url=String(u||'').trim();
  if(!url) return '';
  if(/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https?:/i.test(url)) return ''; // 拒伪协议（javascript:/data: 等）
  if(!/^https?:\/\//i.test(url)) url=chigua51Abs(base, url);
  if(!/^https?:\/\/[^\s"'<>\\]+$/i.test(url)) return '';
  return url.replace(/"/g,'%22');
}
/* 切出 post-content 正文块（图提取与正文清洗共用） */
function chigua51PostContentSlice(html){
  const raw=String(html||'');
  const st=raw.indexOf('<div class="post-content"');
  if(st<0) return '';
  const gt=raw.indexOf('>', st);
  if(gt<0) return '';
  let pos=gt+1, depth=1;
  while(depth>0 && pos<raw.length){
    const o=raw.indexOf('<div', pos), c=raw.indexOf('</div>', pos);
    if(c<0) break;
    if(o>=0 && o<c){ depth++; pos=o+4; }
    else { depth--; pos=c+6; }
  }
  return raw.slice(gt+1, Math.max(gt+1,pos-6));
}
/* 正文清洗：白名单只保留 h2/h3/h4/p/ul/ol（含 li/strong/em 等行内），
 * 懒加载真图（data-xkrkllgl）转直链；广告（txt-apps/btn-app/tjtagmanager/banner/主题 UI 图/全部外链/dplayer/关键词段）剔除 */
function chigua51CleanBody(html, base){
  let body=chigua51PostContentSlice(html);
  if(!body) return '';
  body=body.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'');
  body=chigua51RemoveDivBlocks(body, 'dplayer');   // 播放器（含加载层/配置）
  body=chigua51RemoveDivBlocks(body, 'txt-apps');  // 顶部广告按钮组
  body=chigua51RemoveDivBlocks(body, 'btn-download'); // APP 下载钮
  body=chigua51RemoveTagBlocks(body, 'blockquote'); // 站方地址通告（每帖重复的导航噪音）
  body=body.replace(/<section\b[^>]*hot-news-section[^>]*>[\s\S]*?<\/section\s*>/gi,''); // 🔥重磅热瓜🔥 热闻区（每帖重复的标题党导流）
  body=body.replace(/<h3\b[^>]*class="[^"]*footer-link[^"]*"[^>]*>[\s\S]*?<\/h3\s*>/gi,''); // 源站页脚链接组（常见问题/往期内容/投稿方式/回家的路/加入我们/关于我们，每帖重复）
  body=body.replace(/<p\b[^>]*>\s*(?:<strong[^>]*>\s*)?\s*🔥\s*热门吃瓜\s*(?:<\/strong\s*>)?\s*<\/p\s*>/gi,''); // 🔥热门吃瓜 标题段
  body=body.replace(/<table\b[\s\S]*?<\/table\s*>/gi,'');                                    // 热门吃瓜全站链接导航表（纯导流噪音）
  body=chigua51RemoveDivBlocks(body, 'links-list');       // 最新地址/海外地址/备用地址
  body=chigua51RemoveDivBlocks(body, 'app-download');     // 下载app(免费吃瓜)
  body=chigua51RemoveDivBlocks(body, 'navigation-link');  // 福利导航(成人福利)
  body=chigua51RemoveDivBlocks(body, 'download-section'); // 回家的路PDF
  body=chigua51RemoveDivBlocks(body, 'a2a_kit');          // 分享按钮组
  const re=/<(p|h2|h3|h4|ul|ol)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
  let m, outHtml='';
  while((m=re.exec(body))){
    const tag=m[1].toLowerCase();
    let inner=m[2]||'';
    inner=inner.replace(/<a\b[^>]*>[\s\S]*?<\/a\s*>/gi,'');                 // 全部外链（广告 + 站内导航）
    inner=inner.replace(/<img\b(?![^>]*(?:data-xkrkllgl|z-image-loader-url))[^>]*>/gi,'');   // 先删非懒加载图（banner/主题 UI）
    inner=inner.replace(/<img\b[^>]*(?:data-xkrkllgl|z-image-loader-url)="([^"]+)"[^>]*>/gi,''); // 真图统一抽出至底部图区，段落只留文字
    inner=inner.replace(/<(script|style|iframe|object|embed|form|input|button|video|source|audio)\b[\s\S]*?<\/\1\s*>/gi,'')
               .replace(/<\/?(script|style|iframe|object|embed|form|input|button|video|source|audio)\b[^>]*>/gi,'');
    inner=inner.replace(/<\/?(div|span|font|section|figure|figcaption|table|thead|tbody|tr|td|center|small|label|select|option|textarea|dl|dt|dd)\b[^>]*>/gi,'');
    inner=inner.replace(/<(strong|em|b|i|u|br|li|ol|ul)\b[^>]*>/gi,'<$1>'); // 行内标签去属性，防注入
    const text=inner.replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim();
    const hasImg=/<img\b/i.test(inner);
    if(!text && !hasImg) continue;
    if(/^关键词[:：]/.test(text)) continue;                                  // 站点 SEO 关键词段
    if(CG51_NAV_RE.test(text)) continue;                                       // 站点导航/导流段（地址/下载/分享提示）
    outHtml+='<'+tag+'>'+inner+'</'+tag+'>';
  }
  return outHtml;
}
/* 提取正文块全部真图 URL（z-image-loader-url / image-loader-url 为本站真图特征；旧模板用 data-xkrkllgl，全部兼容；
 * 只取 post-content 内，排除帖外杂图），供底部图区网格展示 */
function chigua51ExtractBodyImgs(html, base){
  const out=[]; const seen=new Set();
  // 优先新格式 z-image-loader-url / image-loader-url，回退旧格式 data-xkrkllgl
  const re=/<img\b[^>]*(?:z-image-loader-url|image-loader-url|data-xkrkllgl)="([^"]+)"[^>]*>/gi;
  let m;
  const scope=chigua51PostContentSlice(html)||String(html||'');
  while((m=re.exec(scope))){
    const url=chigua51SafeUrl(m[1], base);
    if(url && !seen.has(url)){ seen.add(url); out.push(url); }
  }
  return out;
}
async function chigua51Detail(v){
  const s=SITES.find(x=>x.id==='cg51')||{name:'51吃瓜',domains:['https://at.kcqjomih.cc']};
  const info={title:(v&&(v.title||v.name))||'',pic:(v&&(v.pic||v._sitePic))||'',desc:'',siteName:s.name||'51吃瓜'};
  const pans=[];
  try{
    let path='';
    const id=String((v&&v._chigua51Id)||'');
    const href=v&&v.href;
    if(href){ try{ path=new URL(href).pathname; }catch(e){ path=href; } }
    else if(id) path='/archives/'+id+'/';
    if(!path) return {info,pans};
    const r=await get(s, path, 16, true);
    const html=r.html||'';
    const base=r.base||(s.domains&&s.domains[0])||'';
    const h1=html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if(h1) { const t=chigua51StripTags(h1[1]); if(t) info.title=t; }
    // 站务公告帖拦截：命中公告关键词 → 仅返回提示，不渲染正文与资源
    if(chigua51IsNotice(info.title)){
      info._cg51Body='<p style="color:var(--muted)">该帖子为站务公告（非吃瓜内容），已按规则屏蔽。</p>';
      return {info,pans};
    }
    // 推广/引流变现帖拦截：命中推广关键词 → 仅返回提示，不渲染正文与资源
    if(chigua51IsPromo(info.title)){
      info._cg51Body='<p style="color:var(--muted)">该帖子为推广/引流变现内容，已按规则屏蔽。</p>';
      return {info,pans};
    }
    // 详情页海报：优先站源 og:image，但站点改版后 og:image 常为 social-default.jpg 默认占位图，
    // 这种不作海报；改用正文第一张真实图（z-image-loader-url）兜底，避免详情页海报变成默认图
    const og=html.match(/property="og:image"\s+content="([^"]+)"/i);
    let ogUrl='';
    if(og) ogUrl=chigua51Abs(base, og[1]);
    if(ogUrl && /social-default|default\.(jpe?g|png|webp)|no.?image/i.test(ogUrl)) ogUrl='';
    // 轮播图集：正文配图 + 封面（og:image 或列表卡 pic）打头，去重追加（详情内容卡左右滑动看）
    info._cg51Imgs=chigua51ExtractBodyImgs(html, base);
    const _carImgs=[];
    const _coverPic=info.pic||(v&&v.pic)||ogUrl||'';
    if(_coverPic) _carImgs.push(_coverPic);
    (info._cg51Imgs||[]).forEach(function(u){ if(_carImgs.indexOf(u)<0) _carImgs.push(u); });
    // 海报兜底：info.pic 仍空（无列表卡 pic、无有效 og:image）时，取正文第一张真实图作封面/海报
    if(!info.pic && _carImgs.length) info.pic=_carImgs[0];
    info._cg51CarImgs=_carImgs;
    // 视频 → 分集（一段一集；单段命名「在线」）
    const vids=chigua51ExtractVideos(html);
    const pageUrl=chigua51Abs(base, path);
    const eps=vids.map((u,i)=>({
      name: vids.length>1 ? ('第'+(i+1)+'集') : '在线',
      url:u, type:'在线', _online:true, _chigua51:true,
      siteName:s.name||'51吃瓜', title:info.title, pageUrl:pageUrl
    }));
    eps.forEach((ep,i)=>pans.push(Object.assign({},ep,{_allEpisodes:eps,_epIndex:i})));
    // 图文正文（去广告）
    const bodyHtml=chigua51CleanBody(html, base);
    if(bodyHtml) info._cg51Body=bodyHtml;
    if(info.pic && v){ try{ v.pic=info.pic; v._sitePic=info.pic; v._noTmdb=true; }catch(e){} }
  }catch(e){
    console&&console.warn&&console.warn('[chigua51]',e&&e.message);
  }
  return {info,pans};
}


/* ===== 鸟巢 hdhive：远程 catalog.json 聚合索引（移植自 wo.vivas.cc.cd）===== */
const HDHIVE_DEFAULT_URL='https://gh-proxy.com/https://raw.githubusercontent.com/longmingfudi/voxlinepg/refs/heads/main/catalog.json';
let _hdhiveCache=null,_hdhiveLoading=null;
function hdhiveUrl(s){return (s&&s.catalogUrl)||HDHIVE_DEFAULT_URL}
async function hdhiveLoadCatalog(s){
  if(_hdhiveCache&&_hdhiveCache.items&&_hdhiveCache.items.length) return _hdhiveCache.items;
  if(_hdhiveLoading) return _hdhiveLoading;
  const candidates=[hdhiveUrl(s),'https://gh-proxy.com/https://raw.githubusercontent.com/longmingfudi/voxlinepg/refs/heads/main/catalog.json','https://cdn.jsdelivr.net/gh/longmingfudi/voxlinepg@main/catalog.json','https://raw.githubusercontent.com/longmingfudi/voxlinepg/refs/heads/main/catalog.json'];
  _hdhiveLoading=(async()=>{
    let lastErr=null,text='',used='';
    for(const url of candidates){
      try{
        let body; try{body=await req(url,50,true)}catch(e){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);body=await r.text()}
        text=typeof body==='string'?body:JSON.stringify(body);
        if(!text||text.length<100) throw new Error('empty');
        const h=text.trim()[0]; if(h!=='{'&&h!=='[') throw new Error('not json');
        used=url; break;
      }catch(e){lastErr=e;text=''}
    }
    if(!text){_hdhiveLoading=null;throw new Error('鸟巢索引加载失败：'+(lastErr&&lastErr.message||'network'))}
    let data; try{data=JSON.parse(text)}catch(e){_hdhiveLoading=null;throw new Error('鸟巢索引 JSON 解析失败')}
    const items=Array.isArray(data)?data:(data.items||[]);
    if(!items.length){_hdhiveLoading=null;throw new Error('鸟巢索引为空')}
    _hdhiveCache={items,url:used}; _hdhiveLoading=null; return items;
  })();
  try{return await _hdhiveLoading}catch(e){_hdhiveLoading=null;throw e}
}
function hdhivePanLabel(d){const m={quark:'夸克',baidu:'百度',ali:'阿里','115':'115',tianyi:'天翼',mcloud:'移动',guangya:'光涯',ed2k:'ED2K',magnet:'磁力','123':'123',xunlei:'迅雷',uc:'UC',pikpak:'PikPak',other:'网盘'};return m[d]||d||'网盘'}
function hdhiveKind(it){
  const blob=[String(it&&it.n||'')]; for(const s of (it&&it.shares)||[]) if(s&&s.m) blob.push(String(s.m));
  const t=blob.join(' ');
  if(/动画|动漫|剧场版|新番|里番|OVA|OAD|日漫|国漫|番剧|TV动画/.test(t)) return 'anime';
  if(/综艺|晚会|真人秀|脱口秀|演唱会|选秀|访谈|音乐节|跨年|春晚|舞台剧|喜剧大赛|喜人奇妙夜/.test(t)) return 'variety';
  if(/(?:^|[^a-z0-9])s\d{1,2}(?:e\d{1,3})?(?:[^a-z0-9]|$)/i.test(t)||/第[一二三四五六七八九十\d]+[季部]/.test(t)||/全\d{1,3}集|更新至|更至|完结|合集|连续剧/.test(t)||/E\d{2,3}/i.test(t)||/Season\s*\d+/i.test(t)) return 'tv';
  return 'movie';
}
function hdhiveKindLabel(k){return ({anime:'动漫',variety:'综艺',tv:'剧集',movie:'电影'})[k]||'影视'}
function hdhiveFilter(items,cat){
  if(!cat||cat==='latest'||cat==='home'||cat==='最近') return items;
  if(cat==='movie'||cat==='电影') return items.filter(it=>hdhiveKind(it)==='movie');
  if(cat==='tv'||cat==='剧集'||cat==='电视剧') return items.filter(it=>hdhiveKind(it)==='tv');
  if(cat==='anime'||cat==='动漫') return items.filter(it=>hdhiveKind(it)==='anime');
  if(cat==='variety'||cat==='综艺') return items.filter(it=>hdhiveKind(it)==='variety');
  return items.filter(it=>(it.shares||[]).some(s=>s.d===cat));
}
function hdhiveSearch(items,q){
  const raw=String(q||'').trim().toLowerCase(); if(!raw) return items;
  const compact=raw.replace(/\s+/g,''); const scored=[];
  for(const it of items){
    const n=String(it.n||'').toLowerCase(),k=String(it.k||'').toLowerCase(); let score=0;
    if(k===compact||n===raw) score=100; else if(n.includes(raw)||k.includes(compact)) score=80;
    else if(compact.length>=2&&(n.includes(compact)||k.includes(compact))) score=60;
    if(score<80) for(const s of it.shares||[]) if(String(s.m||'').toLowerCase().includes(raw)){score=Math.max(score,50);break}
    if(score>0) scored.push({it,score});
  }
  scored.sort((a,b)=>b.score-a.score||String(b.it.c||'').localeCompare(String(a.it.c||'')));
  return scored.map(x=>x.it);
}
function hdhiveToCard(it,s){
  const shares=it.shares||[], drives=[...new Set(shares.map(x=>x.d).filter(Boolean))];
  return {title:it.n||it.k||'未命名',href:'hdhive://'+encodeURIComponent(it.k||it.n||''),pic:'',remark:hdhiveKindLabel(hdhiveKind(it))+' · '+drives.map(hdhivePanLabel).join('/')+(shares.length>1?(' · '+shares.length+'线'):''),siteId:s.id,siteName:s.name,quality:(typeof getQuality==='function'?getQuality((it.n||'')+' '+(shares[0]&&shares[0].m||'')):'')||'',year:it.y||'',_hdhive:it};
}


async function hdhiveList(s,cat,pg){const items=await hdhiveLoadCatalog(s);const f=hdhiveFilter(items,cat);const size=(s.pageSize||24)|0;const page=Math.max(1,pg|0);return f.slice((page-1)*size,page*size).map(it=>hdhiveToCard(it,s))}
async function hdhiveSearchList(s,q){return hdhiveSearch(await hdhiveLoadCatalog(s),q).slice(0,40).map(it=>hdhiveToCard(it,s))}
function hdhiveDetailFromItem(v){
  const it=v&&v._hdhive; if(!it) return {info:{title:v&&v.title||'',pic:v&&v.pic||'',desc:'',siteName:'鸟巢'},pans:[]};
  const pans=[],seen=new Set();
  for(const sh of it.shares||[]){const u=String(sh.u||'').trim();if(!u||seen.has(u))continue;seen.add(u);const type=hdhivePanLabel(sh.d);const note=(typeof clean==='function'?clean(sh.m||''):(sh.m||''));const grp=(typeof clean==='function'?clean(sh.g||''):(sh.g||''));pans.push({name:type+(note?(' · '+note):'')+(grp?(' · '+grp):''),url:u,type,siteName:'鸟巢',password:sh.p||''})}
  return {info:{title:it.n||v.title||'',pic:v.pic||'',desc:hdhiveKindLabel(hdhiveKind(it))+(it.y?(' · '+it.y):'')+' · 共 '+(it.shares||[]).length+' 条线路',siteName:'鸟巢'},pans};
}

/* ===== 迷你影视 miniyingshi：JSON API 站源（移植自 wo.vivas.cc.cd）===== */
const MYS_AUTH_KEY='wo_mys_auth';
const MYS_API='https://www.miniyingshi.com';
const MYS_PROVIDER={1:'迅雷',2:'百度',3:'夸克',4:'阿里',5:'UC',6:'123',7:'115',8:'天翼',9:'光鸭',10:'PikPak'};
const MYS_MEDIA={movie:1,tv:2,anime:3,variety:4,1:1,2:2,3:3,4:4};
function loadMysAuth(){
  try{ return JSON.parse(localStorage.getItem(MYS_AUTH_KEY)||'null')||{}; }catch(e){ return {}; }
}
function saveMysAuth(obj){
  try{ localStorage.setItem(MYS_AUTH_KEY, JSON.stringify(obj||{})); }catch(e){}
}
function mysCookieStr(){
  const a=loadMysAuth();
  return (a&&a.cookie)?String(a.cookie).trim():'';
}
function mysIsLoggedIn(){
  const ck=mysCookieStr();
  return !!(ck && /mys_at\s*=\s*[\w\-_.]+/i.test(ck));
}
function mysMergeCookie(oldC, newC){
  const map={};
  function eat(str){
    String(str||'').split(/[,\n]/).forEach(function(line){
      String(line||'').split(/;\s*/).forEach(function(p){
        const i=p.indexOf('=');
        if(i<=0) return;
        const k=p.slice(0,i).trim();
        let v=p.slice(i+1).trim();
        if(!k || /^(Path|Domain|Max-Age|Expires|HttpOnly|Secure|SameSite)$/i.test(k)) return;
        v=v.split(';')[0];
        map[k]=v;
      });
    });
  }
  eat(oldC); eat(newC);
  return Object.keys(map).map(function(k){return k+'='+map[k];}).join('; ');
}
function mysExtractCookieFromResp(r){
  try{
    if(!r) return '';
    if(typeof r.setCookie==='string' && r.setCookie) return r.setCookie;
    if(typeof r.cookie==='string' && r.cookie) return r.cookie;
    if(Array.isArray(r.cookies) && r.cookies.length){
      return r.cookies.map(function(x){
        return typeof x==='string'?x.split(';')[0]:(x&&x.name?x.name+'='+x.value:'');
      }).filter(Boolean).join('; ');
    }
    const h=r.headers||{};
    const sc=h['set-cookie']||h['Set-Cookie']||h['set-Cookie'];
    if(typeof sc==='string') return sc;
    if(Array.isArray(sc)) return sc.join(', ');
  }catch(e){}
  return '';
}
async function mysApi(path, opt){
  opt=opt||{};
  const url=(path.indexOf('http')===0)?path:(MYS_API+path);
  // 需要登录态的接口：credential / me 等；其它公开接口在 401 时去 Cookie 重试
  const needAuth=/\/netdisk-shares\/[^/]+\/credential|\/auth\/me|\/me\//i.test(path);
  const baseHeaders={
    'Accept':'application/json',
    'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Referer':MYS_API+'/',
    'Origin':MYS_API
  };
  async function once(withCookie){
    const headers=Object.assign({}, baseHeaders, opt.headers||{});
    if(withCookie){
      const ck=mysCookieStr();
      if(ck) headers['Cookie']=ck;
    }
    const fm=await fmReady();
    if(fm&&fm.req){
      const r=await fm.req(url,{
        method:opt.method||'GET',
        headers:headers,
        body:opt.body,
        responseType:'json',
        timeout:opt.timeout||16
      });
      let body=r.body;
      if(typeof body==='string'){
        try{ body=JSON.parse(body); }catch(e){ body=null; }
      }
      return {status:r.status||0, ok:!!r.ok, body:body, error:r.error};
    }
    const resp=await fetch(url,{method:opt.method||'GET',headers:headers,body:opt.body,credentials:'omit'});
    const body=await resp.json().catch(()=>null);
    return {status:resp.status, ok:resp.ok, body:body};
  }
  // 先带 Cookie（若有）
  let hadCookie=!!mysCookieStr();
  let res=await once(hadCookie);
  // 过期 Cookie 会导致公开接口也 401：清掉无效登录并裸请求重试
  if(res.status===401 && hadCookie && !needAuth){
    try{
      const a=loadMysAuth()||{};
      // 保留邮箱+密码，清 Cookie，避免下次继续 401（启动会自动重登）
      saveMysAuth({email:a.email||'', password:a.password||'', cookie:'', ts:Date.now()});
      try{ mysPaintStatus(); }catch(e0){}
    }catch(e1){}
    res=await once(false);
  }
  if(res.status===401 && needAuth){
    try{
      const ok=await mysTryAutoLogin();
      if(ok){
        res=await once(true);
        if(res.status!==401){
          if(!res.ok && !res.body) throw new Error(res.error||('HTTP '+res.status));
          return res.body;
        }
      }
    }catch(eRel){}
    throw new Error('登录已过期，请到设置重新登录迷你影视');
  }
  if(!res.ok && !res.body) throw new Error(res.error||('HTTP '+res.status));
  // 部分网关 401 时 body 仍是 {error:true,statusCode:401}
  if(res.body && res.body.statusCode===401 && !needAuth && hadCookie){
    res=await once(false);
  }
  return res.body;
}
function mysMediaPath(mt){
  mt=Number(mt)||1;
  return mt===2?'tv':mt===3?'anime':mt===4?'variety':'movie';
}
function mysCard(it, siteObj){
  if(!it||!it.id) return null;
  const mt=it.mediaType||1;
  const title=clean(it.title||it.originalTitle||'');
  const year=it.year?String(it.year):'';
  const pic=it.posterThumbURL||it.posterURL||'';
  const nd=it.netdiskShareCount||0;
  const tc=it.torrentCount||0;
  let remark='';
  if(nd) remark+=nd+' 盘';
  if(tc) remark+=(remark?' · ':'')+tc+' 磁';
  if(year) remark+=(remark?' · ':'')+year;
  return {
    title:title,
    href:'miniyingshi://'+mysMediaPath(mt)+'/'+it.id,
    pic:pic,
    remark:remark||(siteObj&&siteObj.name)||'迷你',
    year:year,
    siteId:'miniyingshi',
    siteName:(siteObj&&siteObj.name)||'迷你',
    quality:getQuality(title+' '+remark),
    _miniyingshi:true,
    _mysId:it.id,
    _mysMediaType:mt,
    _mysNd:nd
  };
}
async function miniyingshiList(siteObj, cat, pg){
  const page=Math.max(1, parseInt(pg,10)||1);
  const pageSize=(siteObj&&siteObj.pageSize)||24;
  cat=String(cat||'');
  if(cat==='playlist'||cat==='片单'){
    const data=await mysApi('/api/playlists?page='+page+'&pageSize='+pageSize);
    if(!data||data.code!==0) throw new Error((data&&(data.message||data.msg))||'片单列表失败');
    return ((data.data&&data.data.list)||[]).map(function(pl){
      if(!pl||!pl.id) return null;
      const thumbs=(pl.posterThumbURLs||[]).filter(Boolean);
      const pic=pl.coverURL||thumbs[0]||'';
      const cnt=pl.itemCount!=null?pl.itemCount:'';
      return {
        title:clean(pl.title||'片单'),
        href:'miniyingshi://playlist/'+pl.id,
        pic:pic,
        remark:(cnt?cnt+' 部':'片单')+(pl.summary?(' · '+clean(String(pl.summary).slice(0,24))):''),
        siteId:'miniyingshi',
        siteName:(siteObj&&siteObj.name)||'迷你',
        quality:'',
        _miniyingshi:true,
        _mysPlaylist:true,
        _mysPlaylistId:pl.id,
        _mysPlaylistSummary:pl.summary||'',
        _land:!!pl.coverURL
      };
    }).filter(Boolean);
  }
  if(/^pl:/i.test(cat) || /^playlist:/i.test(cat)){
    const pid=cat.split(':')[1]||'';
    if(!pid) return [];
    const data=await mysApi('/api/playlists/'+encodeURIComponent(pid));
    if(!data||data.code!==0||!data.data) throw new Error((data&&(data.message||data.msg))||'片单详情失败');
    const items=data.data.items||[];
    return items.map(function(row){
      const it=(row&&row.title)||row;
      const card=mysCard(it, siteObj);
      if(card && row && row.comment) card.remark=(card.remark?card.remark+' · ':'')+clean(String(row.comment).slice(0,28));
      return card;
    }).filter(Boolean);
  }
  // 二级排序 tab：movie:doubanScore / tv:hot …（官网 sort 值）
  let sort='updated';
  let baseCat=String(cat||'');
  if(baseCat.indexOf(':')>0){
    const parts=baseCat.split(':');
    baseCat=parts[0];
    sort=parts.slice(1).join(':')||'updated';
  }
  let mediaType=MYS_MEDIA[baseCat]||MYS_MEDIA[String(baseCat)]||1;
  const allowSort={updated:1,added:1,hot:1,released:1,doubanScore:1,doubanVotes:1,imdbScore:1,torrents:1,netdisk:1};
  if(!allowSort[sort]) sort='updated';
  const data=await mysApi('/api/titles?mediaType='+mediaType+'&page='+page+'&pageSize='+pageSize+'&sort='+encodeURIComponent(sort));
  if(!data||data.code!==0) throw new Error((data&&(data.message||data.msg))||'迷你列表失败');
  return ((data.data&&data.data.list)||[]).map(function(it){return mysCard(it,siteObj);}).filter(Boolean);
}
async function miniyingshiSearchList(siteObj, q){
  const kw=String(q||'').trim();
  if(!kw) return [];
  const data=await mysApi('/api/search/titles?q='+encodeURIComponent(kw));
  if(!data||data.code!==0) throw new Error((data&&(data.message||data.msg))||'迷你搜索失败');
  return ((data.data&&data.data.list)||[]).map(function(it){return mysCard(it,siteObj);}).filter(Boolean);
}
async function mysCredential(shareId){
  const data=await mysApi('/api/netdisk-shares/'+encodeURIComponent(shareId)+'/credential');
  if(!data||data.code!==0||!data.data) return null;
  return data.data;
}
async function miniyingshiDetail(v){
  let id=v&&v._mysId;
  if(!id && v&&v.href){
    const m=String(v.href).match(/miniyingshi:\/\/(?:movie|tv|anime|variety)\/([A-Za-z0-9]+)/i)
      ||String(v.href).match(/miniyingshi\.com\/(?:movie|tv|anime|variety)\/([A-Za-z0-9]+)/i);
    if(m) id=m[1];
  }
  if(!id) return {info:{title:v.title||'',pic:v.pic||'',siteName:'迷你'},pans:[]};
  let info={title:v.title||'',pic:v.pic||'',siteName:'迷你',year:v.year||''};
  try{
    const td=await mysApi('/api/titles/'+encodeURIComponent(id));
    if(td&&td.code===0&&td.data){
      const d=td.data;
      info={
        title:clean(d.title||v.title||''),
        pic:d.posterURL||d.posterThumbURL||v.pic||'',
        year:d.year?String(d.year):'',
        desc:d.summary||'',
        siteName:'迷你',
        actor:(d.actors||[]).map(function(a){return a.name;}).filter(Boolean).slice(0,8).join(' / '),
        director:(d.directors||[]).map(function(a){return a.name;}).filter(Boolean).slice(0,4).join(' / '),
        area:(d.regions||[]).map(function(a){return a.name;}).filter(Boolean).join(' / '),
        cls:(d.genres||[]).map(function(a){return a.name;}).filter(Boolean).join(' / ')
      };
    }
  }catch(e){}
  const pans=[];
  try{
    const nd=await mysApi('/api/titles/'+encodeURIComponent(id)+'/netdisk-shares');
    const shares=((nd&&nd.data&&nd.data.list)||[]).slice(0,16);
    const logged=mysIsLoggedIn();
    await Promise.all(shares.map(async function(sh){
      try{
        let url='', pwd='', name=clean(sh.title||'网盘资源');
        const prov=MYS_PROVIDER[sh.provider]||'网盘';
        if(sh.shareURL){ url=sh.shareURL; pwd=sh.accessCode||''; }
        else if(logged || sh.requiresLogin===false){
          const cred=await mysCredential(sh.id);
          if(cred&&cred.shareURL){ url=cred.shareURL; pwd=cred.accessCode||''; }
        }
        if(!url) return;
        pans.push({name:prov+' · '+name, url:url, type:prov, password:pwd||'', siteName:'迷你'});
      }catch(e){}
    }));
  }catch(e){}
  if(!pans.length && !mysIsLoggedIn()){
    pans.push({
      name:'需要登录后查看网盘链接',
      url:'https://www.miniyingshi.com/'+mysMediaPath(v._mysMediaType||1)+'/'+id,
      type:'官网', siteName:'迷你', _official:true
    });
  }
  pans.sort(function(a,b){
    function rank(p){
      const k=panColorKey((p&&(p.type||p.url))||'');
      if(k==='quark') return 0;
      if(k==='baidu') return 1;
      return 2;
    }
    return rank(a)-rank(b);
  });
  return {info:info, pans:pans, filmTitle:info.title};
}

async function parseDetail(v){
  if(v&&(v._miniyingshi||v.siteId==='miniyingshi'||(v.href&&String(v.href).indexOf('miniyingshi://')===0))){
    return await miniyingshiDetail(v);
  }
  if(v&&(v.siteId==='hdhive'||v._hdhive||(v.href&&String(v.href).indexOf('hdhive://')===0))){
    if(!v._hdhive&&_hdhiveCache&&_hdhiveCache.items){
      try{const k=decodeURIComponent(String(v.href||'').replace(/^hdhive:\/\//,''));const hit=_hdhiveCache.items.find(x=>x.k===k||x.n===v.title);if(hit)v._hdhive=hit}catch(e){}
    }
    return hdhiveDetailFromItem(v);
  }
  if(v&&(v._x134||(v.href&&String(v.href).indexOf('x134://')===0))){
    const r=await x134Detail(v); return {info:r.info,pans:r.pans,filmTitle:r.filmTitle};
  }
  if(v&&(v._bat||(v.href&&/257915\.xyz\/(?:video|torrent)\.php/i.test(String(v.href))))){
    const r=await batDetail(v); return {info:r.info,pans:r.pans};
  }
  if(v&&(v._miss||(v.href&&/missav\.(ws|com|to|tv)\//i.test(String(v.href))))){
    const r=await missDetail(v); return {info:r.info,pans:r.pans};
  }
  if(v&&(v._rou07||(v.href&&/rou\d*\.com\/v\//i.test(String(v.href))))){
    try{
      const href=String(v.href||'');
      const id=v._rou07Id||((href.match(/\/v\/([a-z0-9]+)/)||[])[1]||'');
      const sR={id:'rou07',domains:['https://rou07.com']};
      const r=await get(sR, href, 14, true);
      let playUrl=await rou07ExtractPlay(r.html||'', href, id);
      if(!playUrl && id) playUrl='https://rou07.com/api/hls/'+id;
      const pans=[];
      if(playUrl){
        pans.push({name:'在线',title:v.title||'',url:playUrl,type:'在线',flag:'在线',siteName:'肉视频',pageUrl:href,_online:true,_rou07:true,_rou07Id:id,_land:true,siteId:'rou07'});
      }
      // 封面从 SSR
      let pic=v.pic||'';
      if(r.html){
        const cm=r.html.match(/coverImageUrl:"(https?:\/\/[^"]+)"/);
        if(cm) pic=cm[1];
      }
      return {info:{title:v.title||'',pic:pic,desc:'',siteName:'肉视频'},pans};
    }catch(e){
      const id=v._rou07Id||'';
      const pans=id?[{name:'在线',title:v.title||'',url:'https://rou07.com/api/hls/'+id,type:'在线',flag:'在线',siteName:'肉视频',pageUrl:v.href,_online:true,_rou07:true,_rou07Id:id,_land:true,siteId:'rou07'}]:[];
      return {info:{title:v.title||'',pic:v.pic||'',desc:'',siteName:'肉视频'},pans};
    }
  }
  if(v&&(v._hsex||v._rouvid||(v.href&&/rou\.video\/(v|s)\//i.test(String(v.href))))){
    try{
      let href=String(v.href||'');
      // 列表已带 ref 时跳过详情页抓取（rou.video 页面大且慢，是详情转圈的主因）
      let pageHtml='';
      let refHint=v._rouRef||'';
      if(!refHint){
        for(let _try=0;_try<2 && !pageHtml;_try++){
          try{
            const r0=await get({id:'hsex',domains:['https://rou.video']}, href, 18, true);
            pageHtml=r0.html||'';
          }catch(e0){}
        }
        const rm=String(pageHtml).match(/ref:"(https?:\/\/[^"]+)"/) || String(pageHtml).match(/ref:"(\/[^"]+)"/);
        if(rm) refHint=rm[1];
      }
      if(refHint && refHint.indexOf('/')===0) refHint='https://rou.video'+refHint;

      const pans=[];
      const hg=String(refHint||'').match(/huangguoai\.com\/video\/(\d+)/i);

      // 1) 黄果短剧 ref：详情页预解析每一集真实地址
      if(hg){
        const hgVid=hg[1];
        const sHg=SITES.find(x=>x.id==='huangguoai')||{apiBase:'https://huangguoai.com',name:'黄果'};
        try{
          const rHg=await huangguoaiReq(sHg,'/api/videos/'+encodeURIComponent(hgVid));
          const d=(rHg&&rHg.data)||{};
          const eps=Array.isArray(d.episodes)?d.episodes:[{ep_num:1,title:'第1集'}];
          // 详情立即返回 scheme 地址（点播放时播放流程会解析），真实地址后台预解析补齐，不挡展示
          eps.forEach(ep=>{
            const n=ep.ep_num||ep.episode||1;
            const name=String(ep.title||('第'+n+'集')).trim()||('第'+n+'集');
            pans.push({
              name:name, title:name,
              url:'huangguoai-play://'+hgVid+'/'+n,
              type:'最高画质', flag:'在线',
              siteName:'肉视频',
              _online:true, _huangguoai:true, _huangguoaiId:hgVid, _huangguoaiEp:n,
              _rouvid:true, _hsex:true, _land:true, siteId:'hsex',
              _preResolved:false
            });
          });
          if(pans.length) pans.forEach(p=>{ p._allEpisodes=pans; });
          Promise.all(eps.map(async ep=>{
            const n=ep.ep_num||ep.episode||1;
            try{
              const u=await huangguoaiPlayUrl(sHg, hgVid, n);
              if(u){ const p=pans.find(x=>x._huangguoaiEp===n); if(p){ p.url=u; p._preResolved=true; } }
            }catch(e){}
          })).then(()=>{
            try{
              pans.slice(0,2).forEach(function(p,i){
                if(p&&p.url&&/^https?:\/\//i.test(p.url)){
                  setTimeout(function(){
                    try{ fetch(p.url,{method:'GET',mode:'cors',credentials:'omit'}).catch(function(){}); }catch(e){}
                  }, i*80);
                }
              });
            }catch(eW){}
          }).catch(()=>{});
          return {
            info:{
              title:d.title||v.title||'',
              pic:v.pic||'',
              desc:String(d.description||'').slice(0,200),
              siteName:'肉视频',
              remarks:d.is_finished?('全'+(d.episode_count||eps.length)+'集'):('共'+eps.length+'集'),
              typeName:'短剧', cls:'短剧'
            },
            pans
          };
        }catch(eHg){}
      }

      // 2) 普通片：详情立即返回播放入口（点播放时播放流程会解析 ref），真实 m3u8 后台预解析补齐
      if(refHint || pageHtml){
        const pan={
          name:'在线', title:v.title||'',
          url:refHint||href, type:'最高画质', flag:'在线',
          siteName:'肉视频', pageUrl:href,
          _online:true, _rouvid:true, _hsex:true, _land:true, siteId:'hsex',
          _rouRef:refHint||'', _preResolved:false
        };
        pans.push(pan);
        pans.forEach(p=>{ p._allEpisodes=pans; });
        rouvidResolvePlay(pageHtml, refHint).then(resolved=>{
          if(resolved&&resolved.url&&!/rou\.video\/api\/hls/i.test(resolved.url)){
            pan.url=resolved.url; pan.pageUrl=resolved.pageUrl||pan.pageUrl; pan._preResolved=true;
            try{ fetch(resolved.url,{method:'GET',mode:'cors',credentials:'omit'}).catch(function(){}); }catch(eW){}
          }
        }).catch(()=>{});
      }
      if(!pans.length){
        pans.push({
          name:'打开网页', title:v.title||'', url:href,
          type:'官网', flag:'官网', siteName:'肉视频', pageUrl:href,
          _online:true, _official:true, _rouvid:true, _hsex:true, siteId:'hsex'
        });
      }
      return {
        info:{ title:v.title||'', pic:v.pic||'', desc:'', siteName:'肉视频' },
        pans
      };
    }catch(e){
      return {info:{title:v.title||'',pic:v.pic||'',desc:'',siteName:'肉视频'},pans:[]};
    }
  }
  if(v&&(v._av591||(v.href&&/591av\.net\/v\//i.test(String(v.href))))){
    try{
      const href=String(v.href||'');
      const r=await get({id:'av591',domains:['https://591av.net']}, href, 14, true);
      const playUrl=av591ExtractPlay(r.html||'');
      const pans=[];
      if(playUrl) pans.push({name:'在线',title:v.title||'',url:playUrl,type:'在线',flag:'在线',siteName:'591AV',pageUrl:href,_online:true,_av591:true,_land:true,siteId:'av591'});
      else pans.push({name:'打开网页',title:v.title||'',url:href,type:'官网',flag:'官网',siteName:'591AV',pageUrl:href,_online:true,_official:true,_av591:true,siteId:'av591'});
      return {info:{title:v.title||'',pic:v.pic||'',desc:'',siteName:'591AV'},pans};
    }catch(e){ return {info:{title:v.title||'',pic:v.pic||'',desc:'',siteName:'591AV'},pans:[]}; }
  }
  if(v&&(v._av18||(v.href&&/18av\d*\.com\/zh\//i.test(String(v.href))))){
    try{
      const s18={id:'av18',name:'18AV',domains:['https://18av02.com','https://www.18av02.com'],type:'av18'};
      const href=String(v.href||'');
      const r=await get(s18, href, 16, true);
      const playUrl=await av18ExtractPlay(r.html||'', href);
      const title=v.title||'';
      const pic=v.pic||'';
      const pans=[];
      if(playUrl){
        pans.push({name:'1080P',title:title,url:playUrl,type:'在线',flag:'在线',siteName:'18AV',pageUrl:href,_online:true,_av18:true,_land:true,siteId:'madou'});
      }else if(href){
        pans.push({name:'在线',title:title,url:href,type:'在线',flag:'在线',siteName:'18AV',pageUrl:href,_online:true,_av18:true,_av18NeedDecrypt:true,_land:true,siteId:'madou'});
      }
      return {info:{title,pic,desc:'',siteName:'18AV'},pans};
    }catch(e18){
      return {info:{title:v.title||'',pic:v.pic||'',desc:'',siteName:'18AV'},pans:[]};
    }
  }
  if(v&&(v._liss||v._hg02||(v.href&&/lissav\.(vip|net|pro|cc)\//i.test(String(v.href))))){
    try{
      const sL={id:'lissav',name:'LissAV',domains:['https://lissav.vip','https://lissav.net','https://lissav.pro'],type:'liss'};
      const href=String(v.href||'');
      const r=await get(sL, href, 16, true);
      let uid=v._hg02Uid||v._lissUid||'';
      if(!uid && r.html){
        const um=r.html.match(/data-streamit-page-video-uid=["']([^"']+)["']/i)||r.html.match(/var\s+videoUid\s*=\s*["']([^"']+)["']/i);
        if(um) uid=um[1];
      }
      const playUrl=await hg02ExtractPlay(r.html||'', href, sL, uid);
      const title=v.title||'';
      const pic=v.pic||'';
      const pans=[];
      if(playUrl){
        pans.push({name:'在线',title:title,url:playUrl,type:'在线',flag:'在线',siteName:'LissAV',pageUrl:href,_online:true,_liss:true,_hg02:true,_hg02Uid:uid,_land:true,siteId:'madou'});
      }else if(href){
        pans.push({name:'打开网页',title:title,url:href,type:'官网',flag:'官网',siteName:'LissAV',pageUrl:href,_online:true,_official:true,_liss:true,siteId:'madou'});
      }
      return {info:{title,pic,desc:'',siteName:'LissAV'},pans};
    }catch(eL){
      return {info:{title:v.title||'',pic:v.pic||'',desc:'',siteName:'LissAV'},pans:[]};
    }
  }
  if(v&&(v.siteId==='gz360'||(v.href&&String(v.href).indexOf('gz360://')===0))) return gz360Detail(v);
  if(v&&(v.siteId==='jinpai'||(v.href&&String(v.href).indexOf('jinpai://')===0))) return jinpaiDetail(v);
  if(v&&(v.siteId==='huangdou'||(v.href&&String(v.href).indexOf('huangdou://')===0))) return huangdouDetail(v);
  if(v&&(v.siteId==='jinguo'||v._jg||v._jinguoId||(v.href&&String(v.href).indexOf('jinguo://')===0))) return jinguoDetail(v);
  if(v&&(v.siteId==='huangguoai'||(v.href&&String(v.href).indexOf('huangguoai://')===0))) return huangguoaiDetail(v);
  if(v&&(v.siteId==='flickreels'||(v.href&&String(v.href).indexOf('flickreels://')===0))) return flickreelsDetail(v);
  if(v&&(v.siteId==='cg57'||(v.href&&String(v.href).indexOf('chigua57://')===0)||(v.href&&/57cg4\.com\/events\//i.test(String(v.href))))) return chigua57Detail(v);
  if(v&&(v.siteId==='cg51'||v._chigua51Id||(v.href&&String(v.href).indexOf('chigua51://')===0)||(v.href&&/(?:benefit|agency|breathe|at|amazing)\.[a-z0-9.-]+\/archives\/|51cg1\.com\/archives\//i.test(String(v.href))))) return chigua51Detail(v);
  // href 形如 maccms://<siteId>/<id>：即使 _maccms 标记丢失（如从观看记录恢复的旧条目）也走采集详情
  if(v&&(v._maccms||String(v.href||'').indexOf('maccms://')===0)) return maccmsDetail(v);
  if(v&&(v.siteId==='jable'||v._jable||(v.href&&/jable\.tv\/videos\//i.test(String(v.href))))) return jableDetail(v);
  if(v&&(v.siteId==='av123'||v._av123||(v.href&&/123av\.com\/(?:cn|en)\/v\//i.test(String(v.href))))) return av123Detail(v);
  if(v&&(v.siteId==='pornhub'||v._pornhub||(v.href&&/pornhub\.com\/view_video\.php/i.test(String(v.href))))) return pornhubDetail(v);
  if(v&&(v.siteId==='xnxx'||v._xnxx||(v.href&&/xnxx\.com\/video-/i.test(String(v.href))))) return xnxxDetail(v);
  if(v&&(v.siteId==='xhamster'||v._xhamster||(v.href&&/xhamster\.com\/videos\//i.test(String(v.href))))) return xhamsterDetail(v);
  if(v&&(v._xv||v.siteId==='xv'||(v.href&&/xvideos\.com\/video\./i.test(String(v.href))))) return xvDetail(v);
  if(v&&(v._eporner||v.siteId==='eporner'||(v.href&&/eporner\.com\/video-/i.test(String(v.href))))) return epornerDetail(v);
  if(v&&(v._youporn||v.siteId==='youporn'||(v.href&&/youporn\.com\/watch\//i.test(String(v.href))))) return youpornDetail(v);
  if(v&&(v._spankbang||v.siteId==='spankbang'||(v.href&&/spankbang\.com\//i.test(String(v.href))))) return spankbangDetail(v);
  if(v&&v._trial&&v._trialKey) return trialDetail(v);
  if(v&&v.siteId==='nostr'&&v._nostr){
    const n=v._nostr;const date=n.date||v.year||'';
    return {info:{title:v.title||'',pic:v.pic||'',desc:n.overview||'',siteName:'Nostr',year:String(date).slice(0,4),rating:n.rating||0,backdrop:n.backdrop||''},pans:[]};
  }
  let sources=v.sources||[v];
  // 并发请求所有站源（最多5个），不再一个个串行等，详情页打开速度≈最慢那一个源，而不是全部加起来
  let results=await Promise.all(sources.slice(0,10).map(async src=>{
    let s=SITES.find(x=>x.id===src.siteId)||site();
    try{
      let r=await get(s,src.href,14,true),d=doc(r.html);
      // 6V 等站：页面第一个 h1 是站点名（logo），需用站点级 titleSelector 精准取正片名
      const _tEl=(s.titleSelector&&d.querySelector(s.titleSelector))||d.querySelector('h1,.title,.module-info-heading h1,.dt-hd h1,.entry-title');
      let title=stripTitleNoise(clean(stripHtmlTags(
        _tEl&&_tEl.textContent
        || ((d.querySelector('.res[data-title]'))||{getAttribute:function(){return null}}).getAttribute('data-title')
        || ''
      )))||src.title;
      // 米字等：详情页 h1 常带整段 SEO 串，统一用 detailShowTitle 再剥一次
      title=detailShowTitle({siteId:s.id}, title)||title;
      // 海报：详情页优先站源海报节点；宅男等站详情无图，保留列表卡片带来的 src.pic，交给 TMDB 补全
      let picEl=d.querySelector('.module-info-poster img,.detail-pic img,.card-pic img,.dt-poster img');
      let picRaw=picEl?(picEl.getAttribute('data-src')||picEl.getAttribute('data-original')||picEl.getAttribute('src')||''):'';
      let pic=imgUrl(picRaw)||src.pic||'';
      let desc=clean((d.querySelector('.module-info-introduction,.desc,.module-info-content,.dt-info')||{}).textContent)||'';
      let pans=[];
      let txtEls=[...d.querySelectorAll(s.detailPanSelector||'.module-row-info p')];
      txtEls.forEach(p=>{
        let t=clean(p.textContent);
        if(/^https?:/.test(t))pans.push({name:src.siteName+' · '+panType(t),url:t,type:panType(t),siteName:src.siteName})
      });
      [...d.querySelectorAll('a[href]')].forEach(a=>{
        let u=a.getAttribute('href')||'';
        if(/pan\.baidu|quark|aliyun|alipan|xunlei|115\.com|115cdn|123(?:\d{2,4})?\.(?:com|cn|net)|123pan\.(?:com|cn)|cloud\.189|caiyun|drive\.uc\.cn|magnet:/i.test(u)){
          let _nm=clean(a.textContent)||panType(u);
          if(/^https?:\/\//i.test(_nm)&&_nm.length>36)_nm=panType(u);   // 链接文字就是整条 URL 时，只显示网盘类型
          pans.push({name:src.siteName+' · '+_nm,url:abs(r.base,u),type:panType(u),siteName:src.siteName})
        }
      });
      // 宅男网盘等：资源是 /go.php?k= 中转链（打开详情只收集，不在此处批量解析，避免卡住）
      const PLAT_ZH={quark:'夸克',baidu:'百度',ali:'阿里',aliyun:'阿里',alipan:'阿里',xunlei:'迅雷','115':'115','123':'123',tianyi:'天翼',uc:'UC',mobile:'移动',magnet:'磁力',pikpak:'PikPak',other:'网盘'};
      const seenGo=new Set();
      function pushGo(k,plat,nm,pwd,href){
        k=String(k||'').trim();
        if(!k||seenGo.has(k))return;
        seenGo.add(k);
        let goUrl='';
        try{ goUrl=abs(r.base, href||('/go.php?k='+encodeURIComponent(k))); }catch(e){ goUrl=(r.base||'')+'/go.php?k='+encodeURIComponent(k); }
        plat=String(plat||'other').toLowerCase();
        const type=PLAT_ZH[plat]||panType(plat)||'网盘';
        const raw=nm||'';
        pans.push({name:type+(raw?(' · '+raw):''),_rawName:raw,url:goUrl,type,siteName:src.siteName,password:pwd||'',_goK:k,_plat:plat});
      }
      // DOM 解析（快速）
      try{
        d.querySelectorAll('a.res-it').forEach(a=>{
          let k=(a.getAttribute('data-k')||'').trim();
          const href=a.getAttribute('href')||'';
          if(!k){ const m=href.match(/[?&]k=([^&]+)/i); k=m?m[1]:''; }
          if(!k)return;
          try{ k=decodeURIComponent(k); }catch(e){}
          const plat=(a.getAttribute('data-plat')||'').toLowerCase();
          const nm=clean(a.getAttribute('data-name')||(a.querySelector('.res-nm')&&a.querySelector('.res-nm').textContent)||'');
          const pwd=(a.getAttribute('data-pwd')||'').trim();
          pushGo(k, plat, nm, pwd, href);
        });
      }catch(e){}
            // RAW 正则：抓 data-k 与 /go.php?k=（属性顺序不一时 DOM 可能漏）
      const RAW0=(r.html||'').replace(/\\\//g,'/');
      try{
        // 整段 a.res-it 标签（跨行）
        const reA=/<a\b[^>]*class=["'][^"']*res-it[^"']*["'][^>]*>/gi;
        let am;
        while((am=reA.exec(RAW0))){
          const tag=am[0];
          let k=(tag.match(/data-k\s*=\s*["']([^"']+)["']/i)||[])[1]||'';
          if(!k){
            const hm=tag.match(/href\s*=\s*["'][^"']*[?&]k=([^&"']+)/i);
            if(hm) k=hm[1];
          }
          if(!k) continue;
          try{ k=decodeURIComponent(k); }catch(e){}
          const plat=(tag.match(/data-plat\s*=\s*["']([^"']+)["']/i)||[])[1]||'';
          const nm=(tag.match(/data-name\s*=\s*["']([^"']+)["']/i)||[])[1]||'';
          const pwd=(tag.match(/data-pwd\s*=\s*["']([^"']*)["']/i)||[])[1]||'';
          const href=(tag.match(/href\s*=\s*["']([^"']+)["']/i)||[])[1]||'';
          pushGo(k, plat, nm, pwd, href);
        }
      }catch(e){}
      try{
        const reGo=/href\s*=\s*["'](\/go\.php\?k=[^"']+)["']/gi;
        let gm;
        while((gm=reGo.exec(RAW0))){
          const href=gm[1];
          const m=href.match(/[?&]k=([^&]+)/i);
          if(!m) continue;
          let k=m[1];
          try{ k=decodeURIComponent(k); }catch(e){}
          pushGo(k, '', '', '', href);
        }
      }catch(e){}
      try{
        const reK=/data-k\s*=\s*["']([^"']+)["']/gi;
        let km;
        while((km=reK.exec(RAW0))){
          let k=km[1];
          try{ k=decodeURIComponent(k); }catch(e){}
          pushGo(k, '', '', '', '');
        }
      }catch(e){}
// 终极兜底：直接对整页 HTML 源码做正则扫描。
      const RAW=RAW0;
      const PAN_RE=/https?:\/\/(?:[\w.-]*\.)?(?:pan\.baidu\.com|pan\.quark\.cn|drive\.uc\.cn|aliyundrive\.com|alipan\.com|aliyunpan\.com|cloud\.189\.cn|115\.com|115cdn\.[a-z0-9]+|123[a-z0-9]*\.(?:com|cn|net)|caiyun\.139\.com|pan\.xunlei\.com|mypikpak\.com|lanzou[a-z]*\.[a-z]+|feijipan\.com|f\.ws[a-z0-9.]+)\/[A-Za-z0-9\-_/?=&%.#~+]*/gi;
      let mm;
      while((mm=PAN_RE.exec(RAW))){
        let u=mm[0].replace(/&amp;/g,'&').replace(/[，。、）)]+$/,'');
        pans.push({name:src.siteName+' · '+panType(u),url:u,type:panType(u),siteName:src.siteName});
      }
      // 6V 等站：正文里夹着自己的发布页/镜像域名，会被 123 网盘正则误判，按站点级规则剔除
      if(s.panBlockRE){try{const _bre=new RegExp(s.panBlockRE,'i');pans=pans.filter(p=>!_bre.test(String(p.url||'')))}catch(e){}}
      // bad.news：详情页只取本帖主视频（勿把相关推荐也塞进选集）
      if(s.id==='badnews'){
        try{
          const html=r.html||'';
          const d0=doc(html);
          let tid='';
          try{
            const hm=(String(src.href||pageUrl||'')||'').match(/\/t\/(\d+)/);
            if(hm) tid=hm[1];
          }catch(e0){}
          if(!tid){
            try{ const m2=String(r.url||'').match(/\/t\/(\d+)/); if(m2) tid=m2[1]; }catch(e1){}
          }
          let vids=[...d0.querySelectorAll('video[data-source]')];
          // 优先 data-id 与帖子 id 一致的主视频
          if(tid){
            const matched=vids.filter(v=>String(v.getAttribute('data-id')||'')===String(tid));
            if(matched.length) vids=matched;
            else vids=vids.slice(0,1);
          }else{
            vids=vids.slice(0,1);
          }
          const pansBn=[];
          const seenBn=new Set();
          vids.forEach((v,i)=>{
            let u=(v.getAttribute('data-source')||'').trim();
            if(!u||seenBn.has(u)) return;
            // 跳过明显非媒体
            if(!/^https?:\/\//i.test(u)) return;
            seenBn.add(u);
            const poster=v.getAttribute('poster')||'';
            const isM3u8=/\.m3u8(\?|$)/i.test(u)||(v.getAttribute('data-type')||'')==='m3u8';
            const nm=(title||src.title||'在线播放').replace(/\s+/g,' ').trim().slice(0,40)||'在线播放';
            pansBn.push({
              name:nm,
              title:nm,
              url:u,
              type:'最高画质',
              flag:'最高画质',
              siteName:src.siteName||'坏新闻',
              _online:true,
              _badnews:true
            });
            if(poster && !pic) pic=poster;
          });
          if(!pansBn.length){
            const re=/data-source=["'](https?:\/\/[^"']+)["']/ig;
            let mm; let n=0;
            while((mm=re.exec(html)) && n<1){
              const u=mm[1];
              if(seenBn.has(u)) continue;
              seenBn.add(u); n++;
              const isM3u8=/\.m3u8(\?|$)/i.test(u);
              const nm=(title||src.title||'在线播放').replace(/\s+/g,' ').trim().slice(0,40)||'在线播放';
              pansBn.push({name:nm,title:nm,url:u,type:'最高画质',flag:'最高画质',siteName:'坏新闻',_online:true,_badnews:true});
            }
          }
          if(pansBn.length) pans=pansBn;
        }catch(eBn){}
      }
      // 里番：详情页 <source> mp4
      if(s.type==='av18'||s.id==='av18'||src._av18){
        try{
          const playUrl=await av18ExtractPlay(r.html||'', src.href||'');
          if(playUrl && /\.m3u8(\?|$)/i.test(playUrl)){
            pans=[{name:'在线',title:title||src.title||'在线',url:playUrl,type:'在线',flag:'在线',siteName:'18AV',pageUrl:src.href||'',_online:true,_av18:true,siteId:'av18'}];
          }else if(playUrl && /play\.php/i.test(playUrl)){
            pans=[{name:'在线',title:title||src.title||'在线',url:playUrl,type:'在线',flag:'在线',siteName:'18AV',pageUrl:src.href||'',_online:true,_av18:true,siteId:'av18'}];
          }else if(src.href){
            // 解密失败时仍尝试播放时再解一次
            pans=[{name:'在线',title:title||src.title||'在线',url:src.href,type:'在线',flag:'在线',siteName:'18AV',pageUrl:src.href,_online:true,_av18:true,_av18NeedDecrypt:true,siteId:'av18'}];
          }
        }catch(eA){
          if(src.href) pans=[{name:'在线',title:title||src.title||'',url:src.href,type:'在线',flag:'在线',siteName:'18AV',pageUrl:src.href,_online:true,_av18:true,_av18NeedDecrypt:true,siteId:'av18'}];
        }
        return{info:{title:title||src.title||'',pic:(src.pic||(pic?abs(r.base,pic):'')||''),desc,siteName:'18AV'},pans};
      }


      if(s.type==='hg02'||s.id==='hg02'||s.type==='liss'||s.id==='lissav'||src._hg02||src._liss){
        try{
          let uid=src._hg02Uid||'';
          if(!uid && r.html){
            const um=r.html.match(/data-streamit-page-video-uid=["']([^"']+)["']/i)||r.html.match(/var\s+videoUid\s*=\s*["']([^"']+)["']/i);
            if(um) uid=um[1];
          }
          const playUrl=await hg02ExtractPlay(r.html||'', src.href||'', s, uid);
          if(playUrl){
            pans=[{name:'在线',title:title||src.title||'在线',url:playUrl,type:'在线',flag:'在线',siteName:'LissAV',pageUrl:src.href||'',_online:true,_hg02:true,_hg02Uid:uid,siteId:'hg02'}];
          }else if(src.href){
            pans=[{name:'打开网页',title:title||src.title||'',url:src.href,type:'官网',flag:'官网',siteName:'LissAV',pageUrl:src.href,_online:true,_official:true,_hg02:true,_hg02Uid:uid,siteId:'hg02'}];
          }
        }catch(eH){
          if(src.href) pans=[{name:'打开网页',title:title||src.title||'',url:src.href,type:'官网',flag:'官网',siteName:'LissAV',pageUrl:src.href,_online:true,_official:true,_hg02:true,siteId:'hg02'}];
        }
        return{info:{title:title||src.title||'',pic:(src.pic||(pic?abs(r.base,pic):'')||''),desc,siteName:'LissAV'},pans};
      }

      if(s.type==='lifan'||s.id==='lifan'||src._lifan){
        try{
          const playUrl=lifanExtractMp4(r.html||'', r.base, src._lifan);
          if(playUrl){
            pans=[{name:'在线',title:title||src.title||'在线',url:playUrl,type:'在线',flag:'在线',siteName:'里番',pageUrl:src.href||'',_online:true,_lifan:src._lifan||true,siteId:'lifan'}];
          }else if(src.href){
            pans=[{name:'打开网页',title:title||src.title||'',url:src.href,type:'官网',flag:'官网',siteName:'里番',pageUrl:src.href,_online:true,_official:true,siteId:'lifan'}];
          }
        }catch(eLf){}
        return{info:{title,pic:pic?abs(r.base,pic):(src.pic||''),desc,siteName:'里番'},pans};
      }
      // OKXXX
      if(s.id==='okxxx'||s.type==='tubex'||src._tubex){
        try{
          const playUrl=tubexExtractMp4(r.html||'', r.base||'https://okxxxx.net/');
          if(playUrl){
            pans=[{name:'在线',title:title||src.title||'在线',url:playUrl,type:'在线',flag:'在线',siteName:s.name||'OKXXX',pageUrl:src.href||'',_online:true,_tubex:true,siteId:s.id||'okxxx'}];
          }else if(src.href){
            pans=[{name:'打开网页',title:title||src.title||'',url:src.href,type:'官网',flag:'官网',siteName:s.name||'OKXXX',pageUrl:src.href,_online:true,_official:true}];
          }
        }catch(eOk){}
        return{info:{title,pic:pic?abs(r.base,pic):(src.pic||''),desc,siteName:src.siteName},pans};
      }
      // 321AV / rouAV：xplayer 解析在线地址
      if(s.type==='avcms'||s.id==='av321'||s.id==='rouav'||src._avcms){
        try{
          const playUrl=await avcmsExtractPlay(s, src.href||'');
          if(playUrl){
            pans=[{name:'在线',title:title||src.title||'在线',url:playUrl,type:'在线',flag:'在线',siteName:s.name||src.siteName||'',pageUrl:src.href||'',_online:true,_avcms:true,siteId:s.id}];
          }else if(src.href){
            pans=[{name:'打开网页',title:title||src.title||'',url:src.href,type:'官网',flag:'官网',siteName:s.name||'',pageUrl:src.href||'',_online:true,_official:true,_avcms:!!(s.type==='avcms'||src._avcms),_tubex:!!(s.type==='tubex'||src._tubex),siteId:s.id}];
          }
        }catch(eAv){}
        return{info:{title,pic:pic?abs(r.base,pic):(src.pic||''),desc,siteName:src.siteName},pans};
      }
      // OKXXX / SuperPorn：页面 <source> 直链 mp4
      if(s.type==='tubex'||s.id==='okxxx'||s.id==='superporn'||src._tubex){
        try{
          const playUrl=tubexExtractMp4(r.html||'', r.base);
          if(playUrl){
            pans=[{name:'在线',title:title||src.title||'在线',url:playUrl,type:'在线',flag:'在线',siteName:s.name||src.siteName||'',pageUrl:src.href||'',_online:true,_tubex:true,siteId:s.id,_referer:(r.base||'https://cn.superporn.ws/') }];
          }else if(src.href){
            pans=[{name:'打开网页',title:title||src.title||'',url:src.href,type:'官网',flag:'官网',siteName:s.name||'',pageUrl:src.href||'',_online:true,_official:true,_avcms:!!(s.type==='avcms'||src._avcms),_tubex:!!(s.type==='tubex'||src._tubex),siteId:s.id}];
          }
        }catch(eTx){}
        return{info:{title,pic:pic?abs(r.base,pic):(src.pic||''),desc,siteName:src.siteName},pans};
      }
      // 麻豆社：不走网盘，直接解析 dash 播放页拿到 m3u8 在线地址
      if(s.id==='madou'){
        try{
          const online=await madouExtractOnline(r.html||'');
          if(online&&online.url){
            const film=title||src.title||'在线播放';
            // name=片名（选集显示用）；type/flag=最高画质（线路显示用）；不把 m3u8 链接当标题
            pans=[{name:film,title:film,url:online.url,type:'最高画质',flag:'最高画质',siteName:src.siteName||'麻豆',_online:true,_shareUrl:online.shareUrl||''}];
          }
        }catch(e){ /* 解析失败保留空 pans，详情页仍可显示标题 */ }
      }
      return{info:{title,pic:pic?abs(r.base,pic):(src.pic||''),desc,siteName:src.siteName},pans};
    }catch(e){return null}
  }));
  // 按数组原本顺序（非返回先后）取第一个成功的源作为标题/海报/简介来源，避免并发后信息来源不稳定地跳动
  let main=(results.find(x=>x)||{}).info||null;
  if(!main){
    // 全部源失败时仍返回条目自身信息，避免详情一直停在「读取详情」
    main={title:v.title||v.name||'',pic:v.pic||'',desc:'',siteName:v.siteName||''};
  }
  let all=results.filter(x=>x).flatMap(x=>x.pans);
  let seen=new Set();
  all=all.filter(x=>x.url&&!seen.has(x.url)&&(seen.add(x.url)||true));
  // 宅男：按类型各 2 条（优先夸克/百度/UC/123）共 8 条
  // 先并发解析 2 条（最多等 2.2s）秒出；其余 pending 后台追加。名称统一「夸克 · 片名」
  let pending=[];
  const filmTitle=detailShowTitle(v,(main&&(main.title||main.name))||(v&&(v.title||v.name))||'');
  {
    const direct=[], go=[];
    all.forEach(p=>{
      if(p&&(p._goK||/\/go\.php\?/i.test(p.url||''))) go.push(p);
      else direct.push(p);
    });
    // 直链也改名：去掉「宅男」
    direct.forEach(p=>{
      p._filmTitle=filmTitle;
      try{ p.name=zhainanDisplayName(p, filmTitle); }catch(e){}
    });
    if(go.length){
      const picked=pickZhainanByPlat(go, 2, 8);
      picked.forEach(p=>{ p._filmTitle=filmTitle; });
      const first=[], used=new Set();
      const seenPlat=new Set();
      for(const p of picked){
        const plat=String(p._plat||p.type||'').toLowerCase();
        if(first.length<2 && !seenPlat.has(plat)){ first.push(p); seenPlat.add(plat); used.add(p); }
      }
      for(const p of picked){
        if(first.length>=2) break;
        if(!used.has(p)){ first.push(p); used.add(p); }
      }
      pending=picked.filter(p=>!used.has(p));
      let origin='https://v.time1080.xyz';
      try{ if(first[0]&&first[0].url) origin=new URL(first[0].url).origin; }catch(e){}
      try{
        await Promise.race([
          resolveGoPhpBatch(first, origin, 2),
          new Promise(r=>setTimeout(r, 2200))
        ]);
      }catch(e){}
      const ready=first.filter(p=>isRealPanUrl(p.url));
      ready.forEach(p=>{ try{ p.name=zhainanDisplayName(p, filmTitle); }catch(e){} });
      // 未解析成功的并入 pending，后台继续试
      first.filter(p=>!isRealPanUrl(p.url)).forEach(p=>pending.unshift(p));
      all=direct.concat(ready);
    }else{
      all=direct;
    }
    seen=new Set();
    all=all.filter(x=>x.url&&!seen.has(x.url)&&(seen.add(x.url)||true));
  }
  // 网盘排序：夸克/百度优先，其余网盘次之，磁力/电驴最后（6V 等站）
  try{
    const rank=p=>{
      const t=String((p&&(p.type||p._plat||''))||'').toLowerCase();
      const u=String((p&&p.url)||'').toLowerCase();
      if(t==='magnet'||t==='磁力'||t==='ed2k'||t==='电驴'||u.startsWith('magnet:')||u.startsWith('ed2k://')) return 90;
      let k='';
      try{ k=String(panColorKey(p.type||p._plat||p.url||'')||'').toLowerCase(); }catch(e){ k=t; }
      if(k==='quark'||t==='夸克'||u.indexOf('quark')>=0) return 0;
      if(k==='baidu'||t==='百度'||u.indexOf('baidu')>=0) return 1;
      if(k==='uc') return 2;
      if(k==='123'||k==='p123') return 3;
      if(k==='ali'||k==='aliyun'||k==='alipan') return 4;
      if(k==='xunlei') return 5;
      if(k==='115'||k==='p115') return 6;
      if(k==='tianyi') return 7;
      if(k==='mobile') return 8;
      return 20;
    };
    all=(all||[]).slice().sort((a,b)=>rank(a)-rank(b));
  }catch(eSort){}
  return{info:main,pans:all,pending,filmTitle}
}
let _currentDetailItem=null;   // 当前详情页对应的条目；同时作为取消令牌：closeDetail 时置 null，_loadDetailContent 比较引用判废弃（参考 nostr-emby state.selected 模式）
function openDetail(v){
  _currentDetailItem=v;
  // 进入详情立刻从列表卡抓当前可见海报，避免占位图清空后播放页没封面
  try{ captureListCardPoster(v); }catch(eCap){}
  if (location.hash !== '#detail') history.pushState({ wo: 'detail' }, '', '#detail');

  const sheet=$('#sheet'), panel=$('#panel');
  const heroImg=$('#detHeroImg'), hero=$('#detHero'), topbar=$('#detTopbar'), topbarTitle=$('#detTopbarTitle');
  const heroCta=$('#detHeroCta');

  // 重置滚动 & 顶栏状态
  sheet.scrollTop=0;
  topbar.classList.remove('scrolled');
  heroImg.classList.remove('loaded');
  try{ delete heroImg.dataset.curUrl; }catch(e0){}
  heroImg.removeAttribute('src');
  hero.classList.add('landscape');
  sheet.classList.add('landscape-mode');   // 所有详情统一全屏沉浸，避免退回半屏的文档流海报
  {stopBgRotation();
    const bg=document.getElementById('detHeroBg');
    if(bg){delete bg.dataset.bd;bg.classList.add('show');bg.dataset.heroKey='';}
    const A=document.getElementById('detHeroBgA'),B=document.getElementById('detHeroBgB');
    // 先铺列表已缓存的 TMDB 海报作占位，避免详情解析期间全黑；高清图就绪后由 applyHeroUrl 交叉淡入替换
    const _ph=(v&&(v._tmdbPoster||v.pic))||'';
    if(_ph && /(?:image|images)\.tmdb\.org/.test(_ph) && A){
      A.style.backgroundImage='url("'+String(_ph).replace(/"/g,'')+'")';A.style.opacity='1';
      if(B){B.style.backgroundImage='';B.style.opacity='0';}
    }else{
      if(A){A.style.backgroundImage='';A.style.opacity='0';}
      if(B){B.style.backgroundImage='';B.style.opacity='0';}
    }
  }
  heroCta.innerHTML='';

  // 51吃瓜详情：加 cg51-det 标记，让 CSS 把所有框改透明
  sheet.classList.toggle('cg51-det', !!(v&&(v.siteId==='cg51'||v._chigua51Id)));
  // 57吃瓜详情：加 cg57-det 标记，复用吃瓜海报 contain/轮播/浏览态样式
  sheet.classList.toggle('cg57-det', !!(v&&(v.siteId==='cg57'||v._chigua57Id)));
  // 关键：海报层（#detHeroBg / .det-hero-bg-img / .det-hero-scrim）挂在 body 下，
  // 与 #sheet 是「兄弟节点」而非后代，所以 contain 完整显示 / 去遮罩等规则
  // 必须在 body 上也打同名标记才能命中（仅打在 #sheet 上永远无效）。
  try{
    document.body.classList.toggle('cg51-det', !!(v&&(v.siteId==='cg51'||v._chigua51Id)));
    document.body.classList.toggle('cg57-det', !!(v&&(v.siteId==='cg57'||v._chigua57Id)));
  }catch(e){}

  sheet.classList.add('active');
  sheet.classList.remove('sheet-anim-done');
  clearTimeout(sheet._animDoneTimer);
  sheet._animDoneTimer=setTimeout(function(){ try{ sheet.classList.add('sheet-anim-done'); }catch(e){} }, 700);
  // 详情页不需要"回到顶部"按钮（它的 z-index 高于详情页，会悬浮在上面遮挡内容）
  if(window._backTopReset) window._backTopReset();

  // 显示加载状态
  panel.innerHTML='<div class="det-loading"><div class="det-spinner"></div><span>读取详情…</span></div>';

  // 吸顶滚动监听
  const onScroll=()=>{
    topbar.classList.toggle('scrolled', sheet.scrollTop > 60);
  };
  sheet.addEventListener('scroll', onScroll, {passive:true});
  sheet._detScrollCb = onScroll;

  // async 数据加载独立出去，用 item 引用守门（同 nostr-emby loadDetail 模式）
  _loadDetailContent(v);
}
async function _loadDetailContent(v){
  const sheet=$('#sheet'), panel=$('#panel');
  const heroImg=$('#detHeroImg'), topbarTitle=$('#detTopbarTitle');
  const heroCta=$('#detHeroCta');
  try{
    // 进详情立刻启动盘搜（与详情解析并行），尽早备好可播兜底
    // 纯在线：跳过盘搜，把带宽留给预热播放
    const _isHongguoDetail=!!(v&&(v.siteId==='huangdou'||v.siteId==='huangguoai'||v.siteId==='flickreels'||v.siteId==='jinguo'||v.siteId==='cg57'||v.siteId==='cg51'||(v.href&&(String(v.href).indexOf('__removed_hg://')===0||String(v.href).indexOf('huangdou://')===0||String(v.href).indexOf('huangguoai://')===0||String(v.href).indexOf('__removed_mj://')===0||String(v.href).indexOf('flickreels://')===0||String(v.href).indexOf('jinguo://')===0||String(v.href).indexOf('chigua57://')===0||String(v.href).indexOf('chigua51://')===0||/57cg4\.com\/events\//i.test(String(v.href))))||v._hongguoVodId||v._huangdouVodId||v._huangguoaiId||v._jinguoId||v._jg||v._chigua57Id||v._chigua51Id));
    const _earlyPanKw=_isHongguoDetail?'':panKeyword(v.title||v.name||'');
    const _earlyPanPromise=_earlyPanKw
      ? panSearchWithRetry(_earlyPanKw).catch(function(){return []})
      : Promise.resolve([]);
    // TMDB 高清海报与详情页解析并发拉取，不先铺站源模糊图
    const _detYear=extractYearStrict(v)||extractYear(v)||'';
    const _detRegion=extractRegionHint(v);
    // 是否禁用 TMDB（黄果/吃瓜等源只用站源图）；详情页/轮播多处复用
    const _tmdbOff=!!(v._noTmdb||v.siteId==='huangguoai'||v.siteId==='cg57'||v.siteId==='huangdou'||v.siteId==='flickreels'||v.siteId==='jinguo'||v.siteId==='madou'||v.siteId==='badnews'||(v.href&&(String(v.href).indexOf('huangguoai://')===0||String(v.href).indexOf('__removed_hg://')===0||String(v.href).indexOf('huangdou://')===0||String(v.href).indexOf('__removed_mj://')===0||String(v.href).indexOf('flickreels://')===0||String(v.href).indexOf('jinguo://')===0||String(v.href).indexOf('chigua57://')===0)));
    // 详情海报：优先用卡片已挂上的 TMDB 结果，再走同一套 resolve（与卡片共享缓存）
    const heroPromise=(async()=>{
      // 黄果等：只用站源封面，禁止 TMDB
      if(_tmdbOff){
        const enc=pickAttachedPoster(v, true) || v._sitePic || v.pic || null;
        if(!enc) return null;
        if(/^blob:|^data:/i.test(enc)) return enc;
        // XNXX/Jable/123AV/Pornhub/xHamster 海报在海外 CDN：详情 hero 以前直连
        // 原图（还被黄果解密流程 fetch 一遍），国内出不来；与列表封面一样走代理。
        if(v._jable||v._av123||v._pornhub||v._xnxx||v._xhamster||v._picReferer){
          const _ref=v._picReferer||(v._jable?'https://jable.tv/':v._av123?'https://123av.com/':v._pornhub?'https://www.pornhub.com/':v._xhamster?'https://xhamster.com/':'https://www.xnxx.com/');
          try{ return (typeof adult4GateUrl==='function'?adult4GateUrl(enc,_ref):enc)||enc; }catch(eG){ return enc; }
        }
        try{
          const dec=await hgDecryptPoster(enc);
          if(dec){ v.pic=dec; v._decPic=dec; return dec; }
        }catch(e){}
        return enc;
      }
      // 方案A：立即返回卡片已挂图(可能已是TMDB高清)或站源图，不阻塞 TMDB 查询；
      // 高清 TMDB 图由下方 heroPromise.then 之后的后台任务解析完成后静默替换，首屏立即可见
      const u=pickAttachedPoster(v, true);
      return u || null;
    })();
    const imagesPromise=(async()=>{
      // 黄豆/黄果/吃瓜/麻豆等：禁止 TMDB 海报与轮播背景
      if(_tmdbOff){
        return [];
      }
      let list=await tmdbImagesCached(v.title||'',_detYear);
      if(list&&list.length) return list;
      return tmdbImagesCached(v.title||'','');
    })();
    // 详情解析加总超时，避免 go.php/站源慢请求把「读取详情」卡死
    let d;
    try{
      // 采集站（maccms）详情含回搜兜底，给更长的超时，避免被判超时后空集降级成网盘
      const _detTimeoutMs=(v&&(v._maccms||String(v.href||'').indexOf('maccms://')===0))?22000:12000;
      d=await Promise.race([
        parseDetail(v),
        new Promise((_,rej)=>setTimeout(()=>rej(new Error('详情超时，请重试')),_detTimeoutMs))
      ]);
    }catch(eTimeout){
      // 超时仍尽量用卡片自带信息出壳，网盘留给盘搜
      d={info:{title:v.title||v.name||'',pic:v.pic||'',desc:'',siteName:v.siteName||''},pans:[]};
      console&&console.warn&&console.warn('[detail]',eTimeout&&eTimeout.message);
    }
    if (_currentDetailItem !== v) return;   // 用户已返回/打开新详情，丢弃本次结果
    let info=d.info||{};
    // 把站源详情元数据挂到当前条目，播放页 vodInline 可读取
    try{
      // 详情站源名兜底，供播放页「站源」展示
      if(!info.siteName){
        info.siteName=v.siteName||(typeof SITES!=='undefined'&&v.siteId&&(SITES.find(s=>s.id===v.siteId)||{}).name)||'';
      }
      if(info.siteName&&!v.siteName) v.siteName=info.siteName;
      v._detailInfo=info;
      if(info.title) v.title=v.title||info.title;
      if(info.pic && (!v.pic || (typeof isWeakPic==='function' && isWeakPic(v.pic)))) v.pic=info.pic;
      if(info.pic) v._sitePic=info.pic;
      // 站源详情图也作为播放页兜底（不覆盖已有 TMDB 高清）
      if(info.pic && !v._tmdbFull && !isWeakPic(info.pic)){
        if(!v._tmdbPoster) v._tmdbPoster=info.pic;
      }
      if(info.year) v.year=info.year;
      if(info.actor) v.actor=info.actor;
      if(info.director) v.director=info.director;
      if(info.area) v.area=info.area;
      if(info.cls||info.typeName) v.cls=info.cls||info.typeName;
      if(info.tag) v.tag=info.tag;
      if(info.desc) v.desc=info.desc;
      if(info.score) v.score=info.score;
      if(info.remarks) v.remarks=info.remarks;
      if(info.siteName) v.siteName=v.siteName||info.siteName;
    }catch(eMeta){}
    // 异步拉 TMDB 元数据，补全主演/导演/简介等（站源没有时用）
    try{
      const _ty=info.year||v.year||'';
      tmdbDetailMeta(v.title||info.title||'', _ty).then(tm=>{
        if(!tm||_currentDetailItem!==v) return;
        v._tmdbMeta=tm;
        if(tm.actor&&!v.actor) v.actor=tm.actor;
        if(tm.director&&!v.director) v.director=tm.director;
        if(tm.year&&!v.year) v.year=tm.year;
        if(tm.area&&!v.area) v.area=tm.area;
        if(tm.cls&&!v.cls) v.cls=tm.cls;
        if(tm.desc&&!v.desc) v.desc=tm.desc;
        if(tm.score&&!v.score) v.score=tm.score;
      }).catch(()=>{});
    }catch(eTm){}
    const title=detailShowTitle(v, info.title||v.title||'');
    // 资源 Tab 首项：显示当前站源名（如「玩偶」），无则兜底「站源」
    const _tabSiteLabel=(()=>{
      try{
        let n=info.siteName||v.siteName||'';
        if(!n && v.sources && v.sources.length){
          const names=[...new Set(v.sources.map(x=>x&&x.siteName).filter(Boolean))];
          if(names.length===1) n=names[0];
          else if(names.length>1) n=names[0]; // 多站时仍取第一个站名，避免过长
        }
        if(!n && typeof site==='function'){ const s=site(); if(s&&s.name) n=s.name; }
        n=String(n||'').trim();
        return n||'站源';
      }catch(e){ return '站源'; }
    })();
    const sources=(v.sources||[v]).map(x=>x.siteName).join(' · ');
    const quality=v.quality||'';

    topbarTitle.textContent=title;
    // 全屏背景：等 TMDB 高清图就绪后直接铺上；拉不到才兜底站源图，不先铺模糊站源图
    const altHost=(u)=> u.indexOf('://image.tmdb.org')!==-1 ? u.replace('://image.tmdb.org','://images.tmdb.org')
                      : u.indexOf('://images.tmdb.org')!==-1 ? u.replace('://images.tmdb.org','://image.tmdb.org') : u;
    let sitePic=pickAttachedPoster(v,true)||v.pic||info.pic||'';
    // adult4 详情海报兜底图同样走代理（与 heroPromise 同口径）
    if(sitePic && !/^blob:|^data:/i.test(sitePic) && (v._jable||v._av123||v._pornhub||v._xnxx||v._xhamster||v._picReferer)){
      const _sref=v._picReferer||(v._jable?'https://jable.tv/':v._av123?'https://123av.com/':v._pornhub?'https://www.pornhub.com/':v._xhamster?'https://xhamster.com/':'https://www.xnxx.com/');
      try{ sitePic=(typeof adult4GateUrl==='function'?adult4GateUrl(sitePic,_sref):sitePic)||sitePic; }catch(eG){}
    }
    const applyHeroUrl=(url)=>{
      if(!url) return;
      // 51吃瓜封面 CDN 返回 binary/octet-stream，CSS background 同样拒显 → 先水合为 blob: 再铺
      if(v&&(v.siteId==='cg51'||v._chigua51Id) && !/^blob:|^data:/i.test(url)){
        chigua51HydrateUrl(url).then(function(u){ if(_currentDetailItem===v) applyHeroUrl(u); }).catch(function(){});
        return;
      }
      const bg=document.getElementById('detHeroBg');
      const A=document.getElementById('detHeroBgA');
      const B=document.getElementById('detHeroBgB');
      if(!bg||!A||!B) return;
      const next='url("'+String(url).replace(/"/g,'')+'")';
      const curShowing=(parseFloat(A.style.opacity||'0')>=0.5)?A:B;
      const other=(curShowing===A)?B:A;
      // 已是同一张则不动
      if(curShowing.style.backgroundImage===next){
        curShowing.style.opacity='1';
        other.style.opacity='0';
        try{ syncDetFrost(url); }catch(eF){}
        return;
      }
      const img=new Image();
      img.referrerPolicy='no-referrer';
      img.onload=function(){
        if(_currentDetailItem!==v) return;
        other.style.backgroundImage=next;
        other.style.opacity='1';
        curShowing.style.opacity='0';
        bg.classList.add('show');
        try{ syncDetFrost(url); }catch(eF){}
        try{ heroImg.dataset.curUrl=url; }catch(e1){}
        try{ stampItemPoster(v, url); }catch(eS){}
      };
      img.onerror=function(){
        // TMDB 高清图加载失败，兜底站源图
        if(_currentDetailItem!==v||!sitePic)return;
        var fb='url("'+String(sitePic).replace(/"/g,'')+'")';
        other.style.backgroundImage=fb;
        other.style.opacity='1';
        curShowing.style.opacity='0';
        bg.classList.add('show');
        try{ syncDetFrost(sitePic); }catch(eF2){}
      };
      img.src=url;
    };
    // TMDB 高清海报就绪后直接铺上；拉不到(null)或出错则兜底站源图
    heroPromise.then(function(url){
      if(_currentDetailItem!==v) return;
      if(url){
        applyHeroUrl(url);
        var bg=document.getElementById('detHeroBg');
        if(bg){bg.dataset.bd='1';bg.classList.add('show');}
      }else if(sitePic){
        applyHeroUrl(sitePic);
      }
    }).catch(function(){
      // TMDB 完全失败，兜底站源图
      if(_currentDetailItem!==v||!sitePic)return;
      applyHeroUrl(sitePic);
    });
    // 方案A：后台静默拉取 TMDB 高清海报，解析完成后无缝替换首屏站源图（不阻塞详情加载）
    if(!_tmdbOff){
      resolvePosterBundle(v.title||'', _detYear, _detRegion).then(function(bundle){
        if(_currentDetailItem!==v) return;
        if(bundle){
          try{ attachPosterBundle(v, bundle); }catch(eA){}
          const best=bundle.full||bundle.backdrop||bundle.list;
          if(best) applyHeroUrl(best);
        }
      }).catch(function(){});
    }
    // 海报轮播：根据横竖屏取对应无字版图集，A/B 交替 crossfade
    imagesPromise.then(async function(entries){
      if(_currentDetailItem!==v)return;
      // 51吃瓜：详情页轮播图集直接用站源提取的 _cg51CarImgs（封面+正文配图），铺满全屏背景
      // CDN 返 binary/octet-stream，需先 fetch+Blob 水合为 blob URL 才能被 Image 加载
      if((v.siteId==='cg51'||v._chigua51Id) && d.info && d.info._cg51CarImgs && d.info._cg51CarImgs.length){
        const rawList=d.info._cg51CarImgs;
        // 逐张独立水合：单张失败只回落原始 URL，不再连累整组轮播（曾因一张失败全组黑屏）
        const hydrated=await Promise.all(rawList.map(function(u){
          return Promise.resolve().then(function(){ return chigua51HydrateUrl(u); }).catch(function(){ return u||''; });
        }));
        if(_currentDetailItem!==v)return;
        const list=hydrated.filter(Boolean);
        if(!list.length) return;
        setBackdrops(list);
        _initCg51HeroCarousel(list);
        return;
      }
      // 57吃瓜：同样有「封面 + 正文配图」的多图轮播（_cg57CarImgs），与 51吃瓜一致支持左右手动切换。
      // 图片已过 chigua57GateUrl 代理（和封面同源同机制），可直接作 backgroundImage，
      // 无需像 51吃瓜那样因 CDN 返 binary/octet-stream 而做 fetch+Blob 水合。
      if((v.siteId==='cg57'||v._chigua57Id) && d.info && d.info._cg57CarImgs && d.info._cg57CarImgs.length){
        const list=d.info._cg57CarImgs.filter(Boolean);
        if(_currentDetailItem!==v)return;
        if(!list.length) return;
        setBackdrops(list);
        _initCg51HeroCarousel(list);
        return;
      }
      if(entries&&entries.length)setBackdrops(entries);
    }).catch(function(){});
    // 详情标签：优先站源元数据（年份·地区·类型·主演），TMDB 作补充
    try{
      const _ge=document.getElementById('detGenres');
      const siteParts=[];
      const yi=info.year||v.year||_detYear||'';
      if(/^(19|20)\d{2}$/.test(String(yi).slice(0,4))) siteParts.push(String(yi).slice(0,4));
      if(info.area||v.area) siteParts.push(info.area||v.area);
      const cls=info.cls||info.typeName||v.cls||'';
      if(cls) siteParts.push(String(cls).split(/[，\/|]/)[0]);
      if(info.siteName||v.siteName) siteParts.push(info.siteName||v.siteName);
      if(_ge){
        _ge.textContent=siteParts.filter(Boolean).join(' · ');
        // 主演单独附加一行提示（用 title 属性）
        const act=info.actor||v.actor||'';
        if(act) _ge.title='主演：'+act+(info.director||v.director?('　导演：'+(info.director||v.director)):'');
      }
    }catch(e){}
    tmdbGenresText(v.title||'',_detYear||info.year||v.year||'').then(g=>{
      if(_currentDetailItem!==v)return;
      const el=document.getElementById('detGenres');
      if(!el)return;
      // 站源已有内容时，TMDB 仅在站源为空时覆盖；或合并去重
      if(g){
        if(!el.textContent) el.textContent=g;
        else if(el.textContent.indexOf(g.split(' · ')[0])<0){
          // 站源缺年份时把 TMDB 年补上
          const tg=g.split(' · ')[0];
          if(/^(19|20)\d{2}$/.test(tg)&&!/^(19|20)\d{2}/.test(el.textContent))
            el.textContent=tg+' · '+el.textContent;
        }
      }
    }).catch(()=>{});
    // 片名徽标：TMDB 官方 logo 图，成功则隐藏文字标题（对齐 wogg）
    tmdbLogoCached(v.title||'',_detYear).then(url=>{
      if(_currentDetailItem!==v||!url)return;
      const wrap=document.getElementById('detTitleWrap');
      const logo=document.getElementById('detLogo');
      const bt=document.getElementById('detBigTitle');
      if(!logo)return;
      const probe=new Image();
      probe.onload=()=>{
        if(_currentDetailItem!==v)return;
        logo.src=url;
        logo.hidden=false;
        if(wrap) wrap.classList.add('has-logo');
        if(bt) bt.style.display='none';
      };
      probe.onerror=()=>{};
      probe.referrerPolicy='no-referrer';
      probe.src=url;
    }).catch(()=>{});

    // pills
    const pills=[
      sources && `<span class="det-pill">${esc(sources)}</span>`,
      quality && `<span class="det-pill accent">${esc(quality)}</span>`,
      d.pans.length && `<span class="det-pill">${d.pans.length} 条资源</span>`].filter(Boolean).join('');

    // 海报内部底部：播放按钮
    // 有自带网盘链接才显示播放钮；绿色需健康检测确认有效后再加
    // 51吃瓜：播放入口统一放底部视频区（#cg51VideoZone），hero 只留主封面
    const _isCg51Det=!!(v&&(v.siteId==='cg51'||v._chigua51Id));
    // Nostr 是 TMDB 元数据源：本身不带播放地址/网盘链接，详情默认落到「盘搜」，
    // 并隐藏空的「资源」页签，避免用户点开看到空列表以为坏了（与优化版行为一致）。
    const __isNostrDetail=!!(v&&v.siteId==='nostr');
const _isCg57Det=!!(v&&(v.siteId==='cg57'||v._chigua57Id));
const _isCgAnyDet=_isCg51Det||_isCg57Det;
    heroCta.innerHTML = (!_isCg51Det && d.pans.length)?`<button class="det-play-btn" id="detPlayBtn" aria-label="立即播放">
      <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
    </button>`:'';

    // 按站源分组网盘资源（资源源板块）
    const _panBySite=(()=>{
      const order=[], map=new Map();
      (d.pans||[]).forEach((p,i)=>{
        const sn=p.siteName||'资源';
        if(!map.has(sn)){ map.set(sn,[]); order.push(sn); }
        map.get(sn).push(Object.assign({},p,{_i:i}));
      });
      return {order, map};
    })();
    const _netdiskHtml=(()=>{
      if(!(d.pans&&d.pans.length)) return (info&&info._cg51Body)?'<div class="empty">图文帖 · 无视频，帖子图片见下方图区</div>':'<div class="empty">未提取到网盘链接</div>';
      const multi=_panBySite.order.length>1;
      return _panBySite.order.map(sn=>{
        const items=_panBySite.map.get(sn)||[];
        const head=multi?`<div class="det-src-label"><span>${esc(sn)}</span><em>${items.length}</em></div>`:'';
        const list=items.map(p=>{
          const isOnline=!!(p._online||p.type==='最高画质'||p.type==='在线'||/\.m3u8(\?|$)/i.test(String(p.url||'')));
          // adult4 在线档（流畅/标清/高清等）：显示档名、徽标用档名，不再三档都显示片名+「最高画质」
          const _tier=(p._land&&p.siteId&&p.name)?String(p.name):'';
          const q=_tier||(isOnline?'最高画质':(extractQualityFromName(p.name||'')||extractQualityFromName(p.url||'')));
          const pk=isOnline?'online':panColorKey(p.type||p.url||'');
          const showName=_tier||(isOnline?(p.title||p.name||'在线播放'):p.name);
          const showUrl=isOnline?'':(p.url||'');
          return `
<div class="pan-item" role="button" tabindex="0" data-i="${p._i}" data-url="${esc(p.url)}" data-pan="${esc(pk)}">
  <div class="pan-info">
    <div class="pan-name">${esc(showName)}</div>
    <div class="pan-meta">${q?`<span class="pan-quality">${esc(q)}</span>`:''}${showUrl?`<span class="pan-url">${esc(showUrl)}</span>`:''}</div>
  </div>
</div>`;
        }).join('');
        return head+`<div class="pan-list">${list}</div>`;
      }).join('');
    })();

    panel.innerHTML=`
<div class="det-title-wrap" id="detTitleWrap">
  <img class="det-logo" id="detLogo" alt="" hidden referrerpolicy="no-referrer">
  <div class="det-bigtitle" id="detBigTitle" title="${esc(title)}">${esc(title)}</div>
</div>
${(_isCg51Det)?`
<div class="det-intro-collapse" id="detIntroCollapse">
  <div class="det-intro-head" id="detIntroHead">
    <span class="det-intro-arrow" id="detIntroArrow">&#8250;</span>
    <span class="det-intro-label">简介</span>
  </div>
  <div class="det-intro-body" id="detIntroBody">
    <div class="det-genres" id="detGenres"></div>
    ${((d.info&&d.info._cg51Body)||(d.info&&d.info._cg51CarImgs&&d.info._cg51CarImgs.length))?'<section class="det-cg51-content">'+((d.info&&d.info._cg51Body)?'<div class="det-article-body">'+d.info._cg51Body+'</div>':'')+'</section>':''}
  </div>
</div>
<div class="det-bottom-bar" id="detBottomBar">
  <div class="cg51-video-zone" id="cg51VideoZone"></div>
  <span class="cg51-hero-count-bottom" id="cg51HeroCount"></span>
</div>
`:`
<div class="det-genres" id="detGenres"></div>
`}
<div class="det-collapse-row">
<section class="det-collapse det-res">
<div class="det-collapse-head">
  <div class="det-collapse-handle" aria-hidden="true"><span class="det-collapse-arrow"><svg viewBox="0 0 36 26" aria-hidden="true"><path d="M4 22 L18 4 L32 22" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 22 L18 13 L25 22" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>
  <div class="det-res-tabs">
    <button class="det-res-tab${__isNostrDetail?' nostr-resource-hidden':' active'}" data-tab="netdisk" type="button">${esc(_tabSiteLabel)}</button>
    <button class="det-res-tab${__isNostrDetail?' active':''}" data-tab="pansou" type="button">盘搜</button>
  </div>
  <button id="panCfgBtn" class="pan-cfg-btn" title="盘搜设置（地址 + 网盘类型）">⚙</button>
</div>
<div class="det-collapse-body">
  <div class="det-res-pane${__isNostrDetail?' nostr-resource-hidden':''}" data-pane="netdisk"${__isNostrDetail?' hidden':''}>
${_netdiskHtml}
  </div>
  <div class="det-res-pane" data-pane="pansou"${__isNostrDetail?'':' hidden'}>
    <div class="pan-search-box" id="panSearchBox">${__isNostrDetail
      ? '<div class="pan-manual-search"><input id="panManualInput" type="text" placeholder="输入关键词搜索网盘资源" value="'+esc(title)+'"><button id="panManualBtn" type="button">搜索</button></div>'
        +'<div class="pan-search-status" id="panSearchStatus">Nostr 是 TMDB 元数据源，本身不带播放/网盘地址，请用盘搜查找资源</div>'
        +'<div id="panResult"></div>'
      : '<div class="pan-search-status">正在聚合搜索网盘…</div>'}</div>
  </div>
</div>
</section>
</div>`;

    // 单条资源框：tab 切换「网盘资源 / 盘搜资源」，箭头/头部空白处展开收起（默认收起，露出海报）
    // 资源条挂到 body，保证 fixed 相对视口贴底（横竖屏三角触底）
    (function(){
      try{
        const row=panel.querySelector('.det-collapse-row');
        if(row && row.parentElement!==document.body){
          document.body.appendChild(row);
        }
      }catch(e){}
    })();
    // 简介折叠区：点击头部展开/收起
    (function(){
      const ic=document.getElementById('detIntroCollapse');
      if(!ic) return;
      const head=ic.querySelector('.det-intro-head');
      head.addEventListener('click',function(e){
        e.stopPropagation();
        ic.classList.toggle('open');
      });
    })();
    const resBox=document.querySelector('body > .det-collapse-row .det-res') || panel.querySelector('.det-res');
    try{
      const fu=getComputedStyle(document.documentElement).getPropertyValue('--det-frost-url').trim();
      if(fu && resBox) resBox.style.setProperty('--det-frost-url', fu);
      // 若还没有底图，用当前全屏背景层
      if((!fu || fu==='none') && resBox){
        const A=document.getElementById('detHeroBgA');
        const bi=A && A.style.backgroundImage;
        if(bi) resBox.style.setProperty('--det-frost-url', bi);
      }
    }catch(eF3){}
    const resHead=resBox.querySelector('.det-collapse-head');
    // 展开/收起统一走此入口：状态真正变化时开启约 500ms "过渡窗口"，期间暂停磨砂底图写入，避免 mid-动画重光栅化闪烁
    const _setCollapseOpen=(open)=>{
      const changed = resBox.classList.contains('open') !== open;
      resBox.classList.toggle('open', open);
      try{ sheet.classList.toggle('res-open', !!open); }catch(e){}
      if(changed){
        _detCollapseOpenAnim=true;
        clearTimeout(_detCollapseAnimTimer);
        _detCollapseAnimTimer=setTimeout(()=>{ _detCollapseOpenAnim=false; _applyPendingFrost(); }, 500);
      }
    };
    resBox.querySelectorAll('.det-res-tab').forEach(tab=>{
      tab.addEventListener('click',(e)=>{
        e.stopPropagation();
        resBox.querySelectorAll('.det-res-tab').forEach(t=>t.classList.toggle('active',t===tab));
        resBox.querySelectorAll('.det-res-pane').forEach(p=>{p.hidden=(p.dataset.pane!==tab.dataset.tab)});
        _setCollapseOpen(true);   // 点 tab 自动展开
      });
    });
    resHead.addEventListener('click',(e)=>{
      if(e.target.closest('.det-res-tab')||e.target.closest('.pan-cfg-btn'))return;
      _setCollapseOpen(!resBox.classList.contains('open'));
    });
    // 点击海报任意位置（资源框、播放按钮以外）自动收起资源框
    sheet.onclick=(e)=>{
      if(resBox.classList.contains('open') && !e.target.closest('.det-res') && !e.target.closest('.det-collapse-row') && !e.target.closest('.det-hero-cta')){
        _setCollapseOpen(false);
      }
    };
    // 点资源条外空白收起（资源条在 body 上）
    document.addEventListener('click', function _detOutside(e){
      if(!resBox || !resBox.classList.contains('open')) return;
      if(e.target.closest('.det-res')||e.target.closest('.det-collapse-row')||e.target.closest('.det-hero-cta')||e.target.closest('.custom-modal-mask')) return;
      if(!sheet.classList.contains('active')) return;
      _setCollapseOpen(false);
    }, true);

    // 播放按钮：始终准备一条可看的；自带资源强制 fm.pan.check，全失效则用盘搜优选
    let _playTarget=null; // {name,url,type,password,siteName,...}
        // 根据最近观看进度：大播放按钮续播（黄豆共用，按 vid 匹配）
    try{
      const prog=getHistoryProgress(v);
      if(prog&&d.pans&&d.pans.length){
        const resume=_woFindEpisode(d.pans, {
          url:prog._lastEpUrl,
          name:prog._lastEpName,
          vid:prog._lastEpVid,
          index:prog._lastEpIndex
        });
        if(resume) _playTarget=resume;
      }
    }catch(eRes){}
    function refreshPlayBtn(markValid){
      // 51吃瓜：播放入口也改到 hero 底部主按钮位（与其他站点同款白圆播放钮）；
      // 集数切换仍留在底部视频区 #cg51VideoZone
      const _isCg51=!!(v&&(v.siteId==='cg51'||v._chigua51Id));
      const hc=document.querySelector('.det-hero-cta'); if(!hc) return;
      const p=_playTarget||(d.pans&&d.pans[0])||null;
      if(!p||!p.url){ hc.innerHTML=''; return; }
      const btnId='detPlayBtn';
      let b=document.getElementById(btnId);
      const epHint=(_playTarget&&(_playTarget.name||_playTarget.title))?String(_playTarget.name||_playTarget.title).trim():'';
      const aria=epHint?('续播 '+epHint):'立即播放';
      if(!b){
        hc.insertAdjacentHTML('afterbegin','<button class="det-play-btn" id="'+btnId+'" aria-label="'+aria.replace(/"/g,'')+'"><svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg></button>');
        b=document.getElementById(btnId);
      }else{
        b.setAttribute('aria-label', aria);
      }
      // 有续播进度时给按钮加 title，方便长按/无障碍看到是第几集
      if(epHint) b.setAttribute('title', '续播 '+epHint);
      else b.removeAttribute('title');
      if(markValid===true) b.classList.add('valid');
      else if(markValid===false) b.classList.remove('valid');
      b.onclick=()=>{ if(_playTarget) playPan(_playTarget); else if(d.pans&&d.pans[0]) playPan(d.pans[0]); };
      // 51吃瓜多集：视频区附「集数」切换钮（单集不显示）
      if(_isCg51){
        const eps=(p._allEpisodes||d.pans||[]).filter(e=>e&&e.url);
        let epBox=document.getElementById('cg51EpList');
        const zone=document.getElementById('cg51VideoZone');
        if(zone){
        if(!epBox){ epBox=document.createElement('div'); epBox.id='cg51EpList'; epBox.className='cg51-ep-list'; zone.appendChild(epBox); }
        if(eps.length>1){
          const curUrl=_playTarget&&_playTarget.url;
          epBox.innerHTML=eps.map((e,i)=>'<button type="button" class="cg51-ep-btn'+(e.url===curUrl?' active':'')+'" data-epi="'+i+'">'+esc(e.name||('第'+(i+1)+'集'))+'</button>').join('');
          epBox.onclick=(ev)=>{ const t=ev.target.closest('.cg51-ep-btn'); if(!t) return; const e=eps[+t.dataset.epi]; if(!e) return; _playTarget=e; refreshPlayBtn(true); playPan(e); };
        }else{ epBox.innerHTML=''; }
        }
      }
    }
function _normPanType(p){
      let type='other';
      try{ type=panColorKey((p&&(p.type||p._plat))||(p&&p.url)||''); }catch(e){}
      if(type==='ali') type='aliyun';
      return type||'other';
    }
    function _isCheckablePan(p){
      if(!p||!p.url) return false;
      const u=String(p.url||'');
      if(/^magnet:/i.test(u)||/^ed2k:/i.test(u)) return false;
      if(/\/go\.php\?/i.test(u)) return false;
      const t=_normPanType(p);
      return !!(t&&t!=='other'&&t!=='magnet');
    }
    async function _checkPanOk(p){
      if(!_isCheckablePan(p)) return false;
      try{
        const fm=await fmReady();
        if(!fm||!fm.pan||!fm.pan.check) return false;
        // 自带资源强制检测：不依赖 driveCheck 开关
        const type=_normPanType(p);
        const res=await fm.pan.check([{type,url:p.url,password:p.password||p.pwd||''}]);
        const st=(res&&res.results&&res.results[0]&&res.results[0].state)||'';
        return st==='ok';
      }catch(e){ return false; }
    }
    async function ensurePlayReady(panListFromSearch){
      if(_currentDetailItem!==v) return;
      // 0-) 纯在线采集站（360资源等 maccms）：站源没取到集数时，绝不用盘搜静默顶替。
      //     否则同一个片名会被匹配成毫不相干的网盘资源（现象：从观看记录点开却播夸克网盘）。
      const _onlineOnlySite=!!(v&&(v._maccms||String(v.href||'').indexOf('maccms://')===0
        ||(function(){ const so=SITES.find(x=>x.id===v.siteId); return !!(so&&so.onlineOnly); })()));
      if(_onlineOnlySite && !(d.pans&&d.pans.length)){
        try{ if(typeof toast==='function') toast('站源没取到集数，请返回重试'); }catch(eT){}
        refreshPlayBtn(false);
        return;
      }
      // 0) 在线直链（麻豆/瓜子等）：详情已预解析；若已有续播目标则保留
      const onlineHit=(d.pans||[]).find(p=>p&&p.url&&(p._online||p._hongguo||p._huangdou||p._huangguoai||p._manju||p._jinpai||p._jg||p._jinguo||p.type==='最高画质'||p.type==='在线'||/\.m3u8(\?|$)/i.test(String(p.url||''))||/^huangguoai-play:\/\//i.test(String(p.url||''))));
      if(onlineHit){
        // 已根据最近观看选好续播集，不要强行改回第 1 集
        if(!_playTarget||!_playTarget.url) _playTarget=onlineHit;
        refreshPlayBtn(true);
        return;
      }
      // 1) 自带资源：按现有顺序（夸克/百度优先）逐个检测，命中第一条有效即用
      const natives=(d.pans||[]).filter(p=>p&&p.url);
      for(let i=0;i<natives.length;i++){
        const p=natives[i];
        if(!_isCheckablePan(p)) continue;
        if(await _checkPanOk(p)){
          if(_currentDetailItem!==v) return;
          _playTarget=p;
          // 把有效资源挪到列表最前，避免点到空链
          if(i>0){
            d.pans=natives.slice();
            d.pans.splice(i,1);
            d.pans.unshift(p);
          }
          refreshPlayBtn(true);
          return;
        }
      }
      // 2) 自带全失效/无可检：用盘搜优选（已按画质分排序）
      let list=panListFromSearch;
      if(!list){
        try{ list=await _earlyPanPromise; }catch(e){ list=[]; }
      }
      if(_currentDetailItem!==v) return;
      const candidates=(list||[]).filter(x=>x&&x.url&&!/^magnet:/i.test(x.url)&&!/^ed2k:/i.test(x.url));
      for(let i=0;i<Math.min(candidates.length,8);i++){
        const f=candidates[i];
        const p={name:f.title||f.url,url:f.url,type:f.type,siteName:'盘搜',password:f.password||''};
        if(await _checkPanOk(p)){
          if(_currentDetailItem!==v) return;
          _playTarget=p;
          // 若自带为空，写入一条盘搜有效资源，保证列表与播放一致
          if(!(d.pans&&d.pans.length)) d.pans=[p];
          refreshPlayBtn(true);
          return;
        }
      }
      // 3) 检测不可用时：仍给出可点入口（优先自带，其次盘搜第一条），但不标绿
      if(natives.length){
        _playTarget=natives.find(_isCheckablePan)||natives[0];
        refreshPlayBtn(false);
      }else if(candidates.length){
        const f=candidates[0];
        _playTarget={name:f.title||f.url,url:f.url,type:f.type,siteName:'盘搜',password:f.password||''};
        if(!(d.pans&&d.pans.length)) d.pans=[_playTarget];
        refreshPlayBtn(false);
      }
    }
    refreshPlayBtn(false);
    ensurePlayReady(null);
    // 51吃瓜：图片轮播初始化 + 按需水合（CDN 返 binary/octet-stream，需 fetch+Blob 重建 MIME）+ 点图看大图
    try{
      if(v&&(v.siteId==='cg51'||v._chigua51Id)){
        const car=panel.querySelector('#cg51Carousel');
        if(car) chigua51InitCarousel(car);
      }
    }catch(eHg51){}

    // 复制按钮（若有）
    (resBox||panel).querySelectorAll('.copy-btn').forEach(btn=>{
      btn.onclick=(e)=>{e.stopPropagation();copyText(btn.dataset.link)};
    });
    // 点整条资源打开（资源条在 body 上，不能绑 panel）
    (resBox||panel).querySelectorAll('.pan-item[data-i]').forEach(it=>{
      const open=()=>{
        const i=parseInt(it.dataset.i,10);
        if(!isNaN(i)&&d.pans[i]){ _playTarget=d.pans[i]; try{refreshPlayBtn();}catch(e){} playPan(d.pans[i]); }
      };
      it.onclick=(e)=>{e.stopPropagation();open()};
      it.onkeydown=(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}};
    });
    // 后台：其余资源并发解析（2 路），成功后以「夸克 · 片名」追加
    (async()=>{
      try{
        const pending=(d.pending||[]).slice();
        if(!pending.length) return;
        const filmTitle=d.filmTitle||title||'';
        let origin='https://v.time1080.xyz';
        try{
          const one=(d.pans&&d.pans[0])||pending[0];
          if(one&&one.url) origin=new URL(one.url).origin;
        }catch(e){}
        let listRoot=(resBox||panel).querySelector('.det-res-pane[data-pane="netdisk"] .pan-list')
          || (resBox||panel).querySelector('.pan-list');
        if(!listRoot){
          const pane=(resBox||panel).querySelector('.det-res-pane[data-pane="netdisk"]');
          if(pane){
            pane.innerHTML='<div class="pan-list"></div>';
            listRoot=pane.querySelector('.pan-list');
          }
        }
        const tabEm=(resBox||panel).querySelector('.det-res-tab[data-tab="netdisk"] em');
        const appendOne=(p)=>{
          if(!isRealPanUrl(p.url)) return;
          try{ p.name=zhainanDisplayName(p, filmTitle); }catch(e){}
          const idx=d.pans.length;
          d.pans.push(p);
          if(tabEm) tabEm.textContent=String(d.pans.length);
          if(!listRoot) return;
          const q=extractQualityFromName(p.name||'')||extractQualityFromName(p._rawName||'')||extractQualityFromName(p.url||'');
          const pk=panColorKey(p.type||p._plat||p.url||'');
          const div=document.createElement('div');
          div.className='pan-item';
          div.setAttribute('role','button');
          div.tabIndex=0;
          div.dataset.i=String(idx);
          div.dataset.url=p.url||'';
          div.dataset.pan=pk;
          div.innerHTML='<div class="pan-info"><div class="pan-name">'+esc(p.name||'')+'</div>'
            +'<div class="pan-meta">'+(q?'<span class="pan-quality">'+esc(q)+'</span>':'')
            +'<span class="pan-url">'+esc(p.url||'')+'</span></div></div>';
          const open=()=>{ playPan(d.pans[idx]); };
          div.onclick=(e)=>{e.stopPropagation();open()};
          div.onkeydown=(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}};
          const empty=listRoot.parentElement&&listRoot.parentElement.querySelector('.empty');
          if(empty) empty.remove();
          listRoot.appendChild(div);
          if(!_playTarget||!document.querySelector('.det-play-btn.valid')) ensurePlayReady(null); else refreshPlayBtn();
          const playBtn2=$('#detPlayBtn');
          if(playBtn2&&d.pans.length&&!playBtn2.onclick) playBtn2.onclick=()=>playPan(d.pans[0]);
        };
        // 2 路并发，边解析边追加
        let i=0;
        async function worker(){
          while(i<pending.length){
            if(_currentDetailItem!==v) return;
            const idx=i++;
            const p=pending[idx];
            try{ await resolveGoPhpBatch([p], origin, 1); }catch(e){}
            if(_currentDetailItem!==v) return;
            appendOne(p);
          }
        }
        await Promise.all([worker(), worker()]);
      }catch(e){}
    })();

    // 盘搜：进详情已预启动，此处只挂结果（Tab 不显示数量）
    const panBox=$('#panSearchBox');
    const panKw=panKeyword(title)||_earlyPanKw;
    if(panBox&&panKw){
      const tk=++_panToken;
      // Nostr 详情保留手动搜索框（它本身没有资源，盘搜必须能手动重搜）
      if(!__isNostrDetail) panBox.innerHTML='<div class="pan-search-status">正在聚合搜索网盘…</div>';
      _earlyPanPromise.then(function(list){
        if(tk!==_panToken) return;
        if(_currentDetailItem!==v) return;
        if(__isNostrDetail){
          const _st=$('#panSearchStatus');
          if(list&&list.length){ if(_st)_st.textContent='搜到 '+list.length+' 条网盘资源'; renderPanSearchBox($('#panResult'),list,''); ensurePlayReady(list); }
          else if(_st)_st.textContent='未搜索到网盘资源，换个关键词试试';
          return;
        }
        renderPanSearchBox(panBox,list||[],'');
        // 若播放目标尚未就绪（自带全失效），用盘搜再走一遍优选
        ensurePlayReady(list||[]);
      }).catch(function(e){
        if(tk!==_panToken) return;
        if(__isNostrDetail){ const _st=$('#panSearchStatus'); if(_st)_st.textContent='盘搜失败：'+(e&&e.message||'网络错误')+'，可点搜索重试'; return; }
        panBox.innerHTML='<div class="pan-search-status">盘搜失败：'+esc(e&&e.message||'网络错误')+'</div>';
      });
    }else if(panBox){
      panBox.innerHTML='<div class="pan-search-status">无需盘搜</div>';
    }
    const panCfgBtn=$('#panCfgBtn');
    if(panCfgBtn) panCfgBtn.onclick=async(e)=>{
      e.stopPropagation();
      const ok=await openPanConfig();
      if(ok && panBox && panKw) startPanSearch(panBox,panKw);   // 保存后用新地址/类型重搜
    };
    // Nostr 详情：手动盘搜（自动盘搜失败/无结果时，用户可改关键词重搜）
    if(__isNostrDetail){
      const _mi=$('#panManualInput'), _mb=$('#panManualBtn');
      const _doManual=function(){
        const kw=($('#panManualInput')&&$('#panManualInput').value||'').trim();
        if(!kw)return;
        const stEl=$('#panSearchStatus');
        if(stEl)stEl.textContent='正在搜索「'+kw+'」…';
        panSearchWithRetry(kw).then(function(list){
          const stEl2=$('#panSearchStatus');
          const resEl=$('#panResult');
          if(list&&list.length){
            if(stEl2)stEl2.textContent='搜到 '+list.length+' 条网盘资源';
            renderPanSearchBox(resEl,list,'');
            ensurePlayReady(list);
          }else{
            if(stEl2)stEl2.textContent='未搜索到网盘资源，换个关键词试试';
            if(resEl)resEl.innerHTML='';
          }
        }).catch(function(e){
          const stEl3=$('#panSearchStatus');
          if(stEl3)stEl3.textContent='盘搜失败：'+((e&&e.message)||'网络错误');
        });
      };
      if(_mb)_mb.onclick=function(e){e.stopPropagation();_doManual()};
      if(_mi)_mi.onkeydown=function(e){ if(e.key==='Enter'){e.preventDefault();_doManual()} };
    }

  }catch(e){
    panel.innerHTML=`<div class="det-loading"><div class="empty">详情失败：${esc(e.message)}</div></div>`;
  }
}
// ===== 盘搜（PanSou 聚合网盘搜索）=====
const PAN_CONFIG={
  apiBase:'https://so.252035.xyz',
  diskTypes:['quark','uc','baidu'],
  panChannels:[],
  panPlugins:[]
};
// 盘搜候选域名（恢复默认时按此顺序尝试，取第一个可用的）；用户手动保存后始终保留，不再自动恢复。
const PAN_DEFAULT_APIS=['https://so.252035.xyz','http://luosz.top:2000'];
const PAN_DEFAULT_API=PAN_DEFAULT_APIS[0];
// 盘搜地址持久化：首次使用默认 https://so.252035.xyz；用户手动输入并保存后始终保留，不再自动恢复默认。
try{
  const saved=localStorage.getItem('wo_pan_api');
  if(saved && saved.trim()){
    PAN_CONFIG.apiBase=saved.trim();
  }else{
    PAN_CONFIG.apiBase=PAN_DEFAULT_API;
    localStorage.setItem('wo_pan_api',PAN_DEFAULT_API);
  }
}catch(e){
  PAN_CONFIG.apiBase=PAN_DEFAULT_API;
}
try{ const t=JSON.parse(localStorage.getItem('wo_pan_types')||'null'); if(Array.isArray(t)&&t.length) PAN_CONFIG.diskTypes=t; }catch(e){}
try{ const c=JSON.parse(localStorage.getItem('wo_pan_channels')||'null'); if(Array.isArray(c)) PAN_CONFIG.panChannels=c; }catch(e){}
try{ const p=JSON.parse(localStorage.getItem('wo_pan_plugins')||'null'); if(Array.isArray(p)) PAN_CONFIG.panPlugins=p; }catch(e){}
const PAN_SOURCE_CONFIG={channels:[],plugins:[]};
try{
  const cache=JSON.parse(localStorage.getItem('wo_pan_source_cache')||'{}');
  if(Array.isArray(cache.channels))PAN_SOURCE_CONFIG.channels=cache.channels;
  if(Array.isArray(cache.plugins))PAN_SOURCE_CONFIG.plugins=cache.plugins;
}catch(e){}
// 全部可选网盘类型（顺序即弹窗里的排列顺序）：只保留夸克/UC/百度
const PAN_ALL_TYPES=['quark','uc','baidu'];
// 老用户已保存的选择里若含已下线类型，过滤掉并回写，避免盘搜仍按旧类型请求
try{
  const _trimmed=PAN_CONFIG.diskTypes.filter(t=>PAN_ALL_TYPES.includes(t));
  PAN_CONFIG.diskTypes=_trimmed.length?_trimmed:PAN_ALL_TYPES.slice();
  localStorage.setItem('wo_pan_types',JSON.stringify(PAN_CONFIG.diskTypes));
}catch(e){}
const PAN_TYPE_LABEL={quark:'夸克',aliyun:'阿里',baidu:'百度',uc:'UC',tianyi:'天翼',xunlei:'迅雷',123:'123',115:'115',mobile:'移动',guangya:'光鸭',magnet:'磁力',ed2k:'电驴'};
// 123 网盘不参与有效性检测：不亮路灯、不做失效过滤，始终保留显示；其余网盘照旧检测
const PAN_CHECK_TYPES=new Set(['aliyun','quark','uc','baidu','tianyi','xunlei','115','mobile']);
function panTypeLabel(t){return PAN_TYPE_LABEL[t]||t||'网盘'}
function openPanConfig(){
  return new Promise(resolve=>{
    const mask=$('#panCfgMask'),input=$('#panCfgInput'),okBtn=$('#panCfgOk'),cancelBtn=$('#panCfgCancel'),resetBtn=$('#panCfgReset');
    const titleEl=mask&&mask.querySelector('.custom-modal-title');
    const sourceCfg=$('#panSourceCfg'),tabs=$('#panSourceTabs'),listEl=$('#panSourceList');
    const sourceTitle=$('#panSourceTitle'),allBtn=$('#panSourceAll'),refreshBtn=$('#panSourceRefresh');
    const channelCount=$('#panChannelCount'),pluginCount=$('#panPluginCount'),typeCount=$('#panTypeCount');
    const urlHistory=$('#panUrlHistory');
    if(!mask){resolve(false);return}
    if(titleEl) titleEl.textContent='盘搜设置';
    input.value=PAN_CONFIG.apiBase||'';
    if(urlHistory){
      urlHistory.querySelectorAll('.pan-url-item').forEach(item=>{
        item.onclick=()=>{input.value=item.textContent.trim();};
      });
      input.onfocus=()=>urlHistory.classList.add('show');
      input.onblur=()=>{setTimeout(()=>urlHistory.classList.remove('show'),150);};
    }

    if(sourceCfg) sourceCfg.style.display='block';
    if(mask.querySelector('#panTypeCfg')) mask.querySelector('#panTypeCfg').style.display='none';

    let activePane='channels';
    let channelList=Array.isArray(PAN_SOURCE_CONFIG.channels)?PAN_SOURCE_CONFIG.channels.slice():[];
    let pluginList=Array.isArray(PAN_SOURCE_CONFIG.plugins)?PAN_SOURCE_CONFIG.plugins.slice():[];
    let channelSel=new Set(PAN_CONFIG.panChannels||[]);
    let pluginSel=new Set(PAN_CONFIG.panPlugins||[]);
    let typeSel=new Set(PAN_CONFIG.diskTypes);

    const normalizeNames=(v)=>{
      if(!Array.isArray(v))return [];
      return v.map(x=>{
        if(typeof x==='string')return x.trim();
        if(x&&typeof x==='object')return String(x.name||x.id||x.channel||x.plugin||'').trim();
        return '';
      }).filter(Boolean);
    };

    const setDefaultsFromHealth=()=>{
      // TG频道和搜索插件永久默认全部勾选：忽略旧的取消记录，每次打开设置都恢复全选。
      channelSel=new Set(channelList);
      pluginSel=new Set(pluginList);
      try{localStorage.setItem('wo_pan_channels',JSON.stringify(channelList));}catch(e){}
      try{localStorage.setItem('wo_pan_plugins',JSON.stringify(pluginList));}catch(e){}
    };

    const updateCounts=()=>{
      if(channelCount)channelCount.textContent=`${channelSel.size} / ${channelList.length}`;
      if(pluginCount)pluginCount.textContent=`${pluginSel.size} / ${pluginList.length}`;
      if(typeCount)typeCount.textContent=`${typeSel.size} / ${PAN_ALL_TYPES.length}`;
    };

    const paneData=()=>{
      if(activePane==='channels')return {title:'TG 频道配置',items:channelList,sel:channelSel,key:'channel'};
      if(activePane==='plugins')return {title:'搜索插件',items:pluginList,sel:pluginSel,key:'plugin'};
      return {title:'网盘类型',items:PAN_ALL_TYPES.map(x=>panTypeLabel(x)),raw:PAN_ALL_TYPES,sel:typeSel,key:'type'};
    };

    const renderPane=()=>{
      const d=paneData();
      if(sourceTitle)sourceTitle.textContent=d.title;
      if(!listEl)return;
      if(!d.items.length){
        listEl.innerHTML='<div class="pan-source-empty">暂无可用项目，点击“刷新”重新读取 PanSou 服务。</div>';
      }else{
        const raw=d.raw||d.items;
        listEl.innerHTML='<div class="pan-source-grid">'+d.items.map((name,i)=>{
          const key=raw[i];
          const on=d.sel.has(key);
          return `<button type="button" class="pan-source-chip${on?' on':''}" data-k="${esc(key)}"><span class="source-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span><span class="source-name" title="${esc(name)}">${esc(name)}</span></button>`;
        }).join('')+'</div>';
        listEl.querySelectorAll('.pan-source-chip').forEach(chip=>{
          chip.onclick=()=>{
            const key=chip.dataset.k;
            if(d.sel.has(key))d.sel.delete(key);else d.sel.add(key);
            chip.classList.toggle('on',d.sel.has(key));
            updateCounts();
            updateAllButton();
          };
        });
      }
      updateCounts();
      updateAllButton();
    };

    const updateAllButton=()=>{
      const d=paneData();
      const all=d.items.length>0 && d.sel.size>=d.items.length;
      if(allBtn)allBtn.textContent=all?'全不选':'全选';
    };

    const loadHealth=async()=>{
      if(listEl)listEl.innerHTML='<div class="pan-source-loading">正在读取 PanSou 的 TG 频道和搜索插件…</div>';
      try{
        let d=null;
        const fm=await fmReady();
        const url=panApi('/api/health');
        if(fm&&fm.req){
          const r=await fm.req(url,{method:'GET',responseType:'json',timeout:12});
          if(!r.ok)throw new Error(r.error||('HTTP '+r.status));
          d=typeof r.body==='string'?JSON.parse(r.body):r.body;
        }else{
          const r=await fetch(url,{cache:'no-store'});
          if(!r.ok)throw new Error('HTTP '+r.status);
          d=await r.json();
        }
        const root=(d&&d.data&&typeof d.data==='object')?d.data:d||{};
        const ch=normalizeNames(root.channels);
        const pl=normalizeNames(root.plugins);
        if(ch.length)channelList=ch;
        if(pl.length)pluginList=pl;
        PAN_SOURCE_CONFIG.channels=channelList.slice();
        PAN_SOURCE_CONFIG.plugins=pluginList.slice();
        try{
          localStorage.setItem('wo_pan_source_cache',JSON.stringify({channels:channelList,plugins:pluginList}));
        }catch(e){}
        setDefaultsFromHealth();
        renderPane();
      }catch(e){
        try{
          const cache=JSON.parse(localStorage.getItem('wo_pan_source_cache')||'{}');
          if(!channelList.length)channelList=normalizeNames(cache.channels);
          if(!pluginList.length)pluginList=normalizeNames(cache.plugins);
        }catch(_){}
        // 健康检查失败且缓存也为空时，不执行"默认全选"，避免把用户已保存的频道/插件配置覆盖成空
        if(channelList.length||pluginList.length) setDefaultsFromHealth();
        renderPane();
        if(!channelList.length&&!pluginList.length&&listEl){
          listEl.innerHTML='<div class="pan-source-empty">无法读取 PanSou 配置，请检查接口地址是否可用。</div>';
        }
      }
    };

    const switchPane=(pane)=>{
      activePane=pane;
      tabs&&tabs.querySelectorAll('.pan-source-tab').forEach(t=>t.classList.toggle('on',t.dataset.pane===pane));
      renderPane();
    };
    tabs&&tabs.querySelectorAll('.pan-source-tab').forEach(t=>{
      t.onclick=()=>switchPane(t.dataset.pane||'channels');
    });
    if(allBtn)allBtn.onclick=()=>{
      const d=paneData();
      const all=d.items.length>0&&d.sel.size>=d.items.length;
      if(all)d.sel.clear();else d.items.forEach((_,i)=>d.sel.add((d.raw||d.items)[i]));
      renderPane();
    };
    if(refreshBtn)refreshBtn.onclick=()=>loadHealth();

    // 先绑定全部交互（确定/取消/遮罩/Esc/恢复默认），再展示弹窗：
    // loadHealth 健康检查最长十几秒，若等它完成再绑定，这期间点确定/取消/Esc 无响应
    let done=false;
    const finish=(ok)=>{
      if(done)return;done=true;
      mask.classList.remove('show');
      okBtn.onclick=null;cancelBtn.onclick=null;mask.onclick=null;input.onkeydown=null;input.onfocus=null;input.onblur=null;
      if(refreshBtn)refreshBtn.onclick=null;
      if(allBtn)allBtn.onclick=null;
      if(tabs)tabs.querySelectorAll('.pan-source-tab').forEach(t=>t.onclick=null);
      if(ok){
        const url=input.value.trim();
        if(url)PAN_CONFIG.apiBase=url;
        let arr=PAN_ALL_TYPES.filter(t=>typeSel.has(t));
        if(!arr.length)arr=PAN_ALL_TYPES.slice();
        PAN_CONFIG.diskTypes=arr;
        PAN_CONFIG.panChannels=[...channelSel];
        PAN_CONFIG.panPlugins=[...pluginSel];
        try{localStorage.setItem('wo_pan_api',PAN_CONFIG.apiBase)}catch(e){}
        try{localStorage.setItem('wo_pan_types',JSON.stringify(arr))}catch(e){}
        try{localStorage.setItem('wo_pan_channels',JSON.stringify(PAN_CONFIG.panChannels))}catch(e){}
        try{localStorage.setItem('wo_pan_plugins',JSON.stringify(PAN_CONFIG.panPlugins))}catch(e){}
      }
      resolve(ok);
    };
    if(resetBtn)resetBtn.onclick=()=>{
      input.value=PAN_DEFAULT_API;
      PAN_CONFIG.apiBase=PAN_DEFAULT_API;
      typeSel=new Set(PAN_ALL_TYPES);
      channelSel=new Set(channelList);
      pluginSel=new Set(pluginList);
      renderPane();
    };
    okBtn.onclick=()=>finish(true);
    cancelBtn.onclick=()=>finish(false);
    mask.onclick=(e)=>{if(e.target===mask)finish(false)};
    input.onkeydown=(e)=>{
      if(e.key==='Enter' && document.activeElement===input){e.preventDefault();finish(true)}
      else if(e.key==='Escape'){e.preventDefault();finish(false)}
    };

    setDefaultsFromHealth();
    updateCounts();
    renderPane();
    mask.classList.add('show');
    // 健康检查放后台跑（内部自带 try/catch 与缓存兜底），不阻塞弹窗交互
    loadHealth().catch(()=>{});
  });
}
function panApi(path){return PAN_CONFIG.apiBase.replace(/\/+$/,'')+path}

function panKeyword(t){return clean(String(t||'').replace(/[《》\[\]【】]/g,'').replace(/[(（].*?[)）]/g,''))}
function panNormUrl(u){return String(u||'').trim().replace(/[?&]+$/,'')}

async function panReq(path,body){
  const url=panApi(path);
  const fm=await fmReady();
  if(fm&&fm.req){
    // 硬超时 25s：桥接偶发挂住不返回时不能让「正在搜索」永久转圈
    let r=await Promise.race([
      fm.req(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),responseType:'json',timeout:25}),
      new Promise((_,rej)=>setTimeout(()=>rej(new Error('盘搜超时，请重试')),26000))
    ]);
    if(!r.ok)throw new Error(r.error||('HTTP '+r.status));
    return typeof r.body==='string'?JSON.parse(r.body):r.body;
  }
  // 无原生桥接（纯浏览器网页 / 桥接坏掉的壳）：走统一请求通道。
  // 盘搜服务 CORS 放行 POST，直连能过最好；一旦被拦会自动改走已内置的采集代理
  // （代理解析 h_ 查询参数透传自定义头），不会再永久挂在「正在聚合搜索网盘…」。
  const _txt=await Promise.race([
    req(url,25,true,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),
    new Promise((_,rej)=>setTimeout(()=>rej(new Error('盘搜超时，请重试')),26000))
  ]);
  if(_txt==null||_txt==='')throw new Error('请求失败：代理返回空');
  try{ return (typeof _txt==='string')?JSON.parse(_txt):_txt; }
  catch(e){ throw new Error('搜索返回内容异常'); }
}

/* 盘搜结果缓存：同一关键词 5 分钟内复用，避免重复进详情反复干等 20s+ */
const _panCache=new Map();
const PAN_CACHE_TTL=5*60*1000;
function _cacheGet(map,key){ const hit=map.get(key); if(hit&&Date.now()-hit.t<PAN_CACHE_TTL) return hit.list; map.delete(key); return null; }
function _cacheSet(map,key,list){ try{ map.set(key,{t:Date.now(),list}); }catch(e){} }

const _panInflight=new Map();
async function panSearch(kw){
  const _ck='pan:'+String(kw||'').trim();
  const _hit=_cacheGet(_panCache,_ck);
  if(_hit) return _hit;
  // 同词在飞请求共享：进详情预搜与手动点搜索不再各打一遍服务端（越打越慢）
  if(_panInflight.has(_ck)) return _panInflight.get(_ck);
  const _p=_panSearchInner(kw,_ck).finally(()=>_panInflight.delete(_ck));
  _panInflight.set(_ck,_p);
  return _p;
}
async function _panSearchInner(kw,_ck){
  // 搜索前强制使用全部 TG 频道和全部搜索插件（不受设置页取消勾选影响）
  // 只在搜索提交时同步，避免打开设置时反复刷新造成卡顿。
  try{
    if(Array.isArray(PAN_SOURCE_CONFIG.channels) && PAN_SOURCE_CONFIG.channels.length){
      PAN_CONFIG.panChannels = PAN_SOURCE_CONFIG.channels.map(x=>typeof x==='string'?x:(x.id||x.name||x.channel||'')).filter(Boolean);
    }
    if(Array.isArray(PAN_SOURCE_CONFIG.plugins) && PAN_SOURCE_CONFIG.plugins.length){
      PAN_CONFIG.panPlugins = PAN_SOURCE_CONFIG.plugins.map(x=>typeof x==='string'?x:(x.id||x.name||x.plugin||'')).filter(Boolean);
    }
  }catch(e){}
  const data=await panReq('/api/search',{kw,res:'merge',src:'all',cloud_types:PAN_CONFIG.diskTypes,channels:PAN_CONFIG.panChannels,plugins:PAN_CONFIG.panPlugins});
  const byType=(data&&data.data&&data.data.merged_by_type)||(data&&data.merged_by_type)||{};
  let out=[];
  Object.keys(byType).forEach(type=>{
    if(PAN_CONFIG.diskTypes.indexOf(type)===-1)return;
    (byType[type]||[]).forEach(item=>{
      const url=item.url||item.share_url||'';
      if(!url)return;
      out.push({
        type,
        title:clean(item.note||item.title||item.name||kw),
        url,
        password:item.password||item.pwd||'',
        datetime:item.datetime||item.time||''
      });
    });
  });
  let seen=new Set(),dedup=[];
  out.forEach(x=>{const k=x.type+'|'+panNormUrl(x.url);if(!seen.has(k)){seen.add(k);dedup.push(x)}});
  dedup.forEach((x,i)=>{x._q=panQualityScore(x.title);x._i=i});
  dedup.sort((a,b)=>b._q-a._q||a._i-b._i); // 画质关键词命中多的靠前；命中数相同保持原有相对顺序
  _cacheSet(_panCache,_ck,dedup);
  return dedup;
}
/* 盘搜：无结果或抛错时自动重试一次（间隔约 0.7s） */
async function panSearchWithRetry(kw){
  // 只在抛错（网络抖动）时重试一次；无结果不重试——服务端聚合一次约 20s，
  // 无结果再搜一遍仍是无结果，只会让用户干等一倍时间。
  try{
    return await panSearch(kw)||[];
  }catch(e1){
    if(/超时|timeout|abort/i.test(String(e1&&e1.message||e1))) throw e1; // 超时不重试，避免再等一轮
    await new Promise(r=>setTimeout(r,700));
    try{
      return await panSearch(kw);
    }catch(e2){
      throw e2||e1;
    }
  }
}

// 画质/版本关键词打分：标题里命中的关键词越多，分数越高，排序越靠前
const PAN_QUALITY_KEYWORDS=[
  '4k','8k','2160p','1080p',
  'hdr','hdr10','hdr10+','dolby vision','dovi',
  '杜比视界','杜比全景声','atmos','dolby atmos','杜比',
  'remux','bluray','blu-ray','blueray','蓝光原盘','原盘',
  'uhd','webdl','web-dl','bdrip','x265','h265','hevc','x264','h264',
  '60帧','60fps','高码率','无水印','国语','粤语','国粤','中字','双语'
];
function panQualityScore(title){
  const t=String(title||'').toLowerCase();
  let score=0;
  PAN_QUALITY_KEYWORDS.forEach(kw=>{ if(t.indexOf(kw.toLowerCase())!==-1) score++; });
  return score;
}

// 盘搜类型标签排序优先级；未列出的按全量清单顺序排在后面
const PAN_TYPE_ORDER=['quark','baidu','123','uc','115','aliyun','tianyi','xunlei'];
function panTypeRank(t){
  const i=PAN_TYPE_ORDER.indexOf(t);
  if(i>=0)return i;
  const j=PAN_ALL_TYPES.indexOf(t);
  return 100+(j<0?99:j);
}
function panTypesPresent(list){
  let m=new Map();
  list.forEach(x=>m.set(x.type,(m.get(x.type)||0)+1));
  return[...m.entries()].sort((a,b)=>panTypeRank(a[0])-panTypeRank(b[0]));
}

function renderPanSearchBox(box,allList,activeType){
  if(!box)return;
  if(!allList.length){
    box.innerHTML='<div class="pan-search-status">未搜索到网盘资源</div>';
    return;
  }
  const types=panTypesPresent(allList);
  if(!activeType||!types.some(t=>t[0]===activeType))activeType=types[0][0];
  const tabsHtml=types.map(([t,n])=>`<button class="pan-search-tab${t===activeType?' active':''}" data-type="${esc(t)}" data-label="${esc(panTypeLabel(t))}">${esc(panTypeLabel(t))} ${n}</button>`).join('');
  const list=allList.filter(x=>x.type===activeType);
  box.innerHTML=`
<div class="pan-search-tabs">${tabsHtml}</div>
<div class="pan-list">
${list.map(p=>{
  const q=extractQualityFromName(p.title||'')||extractQualityFromName(p.name||'')||extractQualityFromName(p.url||'');
  const pk=panColorKey(p.type||p.url||'');
  return `
<div class="pan-item" role="button" tabindex="0" data-type="${esc(p.type)}" data-url="${esc(p.url)}" data-pwd="${esc(p.password)}" data-title="${esc(p.title)}" data-pan="${esc(pk)}">
  <span class="pan-health-dot" data-state="${PAN_CHECK_TYPES.has(p.type)?'idle':'unsupported'}"></span>
  <div class="pan-info">
    <div class="pan-name">${esc(p.title)}</div>
    <div class="pan-meta">${q?`<span class="pan-quality">${esc(q)}</span>`:''}<span class="pan-url">${esc(p.url)}${p.password?' · 提取码 '+esc(p.password):''}</span></div>
  </div>
</div>`;
}).join('')}
</div>`;
  box.querySelectorAll('.pan-search-tab').forEach(btn=>{
    btn.onclick=(e)=>{e.stopPropagation();renderPanSearchBox(box,allList,btn.dataset.type)};
  });
  box.querySelectorAll('.copy-btn').forEach(btn=>btn.onclick=(e)=>{e.stopPropagation();copyText(btn.dataset.link)});
  box.querySelectorAll('.pan-item[data-url]').forEach(it=>{
    const open=()=>playPanSearch({type:it.dataset.type,url:it.dataset.url,password:it.dataset.pwd,title:it.dataset.title});
    it.onclick=(e)=>{e.stopPropagation();open()};
    it.onkeydown=(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}};
  });
  panHealthCheck(box,list);
}

// 按路灯（健康检测）结果过滤：仅隐藏“确认非有效”的（失效/需权限/测不准）；
// 绿灯有效、尚未检测(idle)、无法检测(unsupported，如磁力/电驴) 一律保留
function applyPanHealthFilter(box){
  if(!box)return;
  let shown=0;
  box.querySelectorAll('.pan-item').forEach(it=>{
    const dot=it.querySelector('.pan-health-dot');
    const st=dot?dot.dataset.state:'';
    const hide=(st==='bad'||st==='locked'); // uncertain=测不准，保留显示（此前藏掉导致 78 条只剩 1 条）
    it.style.display=hide?'none':'';
    if(!hide)shown++;
  });
  // 当前激活标签的数字改为“有效条数”（仅已检测的当前类型可知，其余标签仍显示总数）
  const at=box.querySelector('.pan-search-tab.active');
  if(at&&at.dataset.label)at.textContent=at.dataset.label+' '+shown;
  let note=box.querySelector('.pan-empty-note');
  if(shown===0){
    const listEl=box.querySelector('.pan-list');
    if(!note&&listEl){note=document.createElement('div');note.className='pan-search-status pan-empty-note';listEl.appendChild(note)}
    if(note)note.textContent='该类暂无有效资源';
  }else if(note){note.remove()}
}
// 检测支持类型的全部资源（不再限制每批最多30条），分批每批10条，且需先确认 App「网盘检测」开关开启
async function panHealthCheck(box,list){
  const fm=await fmReady();
  if(!fm||!fm.pan||!fm.pan.check)return;          // 无检测能力（如纯浏览器）：不过滤，保持全显示
  let cfg;
  try{ cfg=await fm.config(); }catch(e){ return; }
  if(!cfg||!cfg.driveCheck)return;                // 未开启「网盘检测」：不过滤，保持全显示
  const checkable=list.map((p,i)=>({p,i})).filter(o=>PAN_CHECK_TYPES.has(o.p.type));
  if(!checkable.length){applyPanHealthFilter(box);return}
  const dots=box.querySelectorAll('.pan-health-dot');
  for(let s=0;s<checkable.length;s+=10){
    const batch=checkable.slice(s,s+10);
    try{
      const res=await fm.pan.check(batch.map(o=>({type:o.p.type,url:o.p.url,password:o.p.password||''})));
      (res.results||[]).forEach((r,k)=>{ const dot=dots[batch[k].i]; if(dot)dot.dataset.state=r.state||'uncertain'; });
    }catch(e){}
    applyPanHealthFilter(box);                     // 每批检完即刷新过滤
  }
}
async function playPanSearch(p){
  if(_currentDetailItem){
    addHistory(_currentDetailItem);
    try{ markHistoryProgress(_currentDetailItem, Object.assign({name:p.title||p.name,url:p.url,_online:true}, p)); }catch(e){}
  }
  const fm=await fmReady();
  const filmTitle=(_currentDetailItem&&(_currentDetailItem.title||_currentDetailItem.name))||p.title||'';
  let pic='';
  try{ pic=await ensurePlayPoster(_currentDetailItem||{}, p, filmTitle); }catch(e){ try{ pic=resolvePlayPoster(_currentDetailItem||{}, p); }catch(e2){} }
  const _imgFields=pic?{pic:pic,wallPic:pic,vod_pic:pic,poster:pic,image:pic,cover:pic,vodPic:pic}:{};
  if(fm&&fm.pan&&fm.pan.play){
    try{ await fm.pan.play(Object.assign({type:p.type,url:p.url,password:p.password||'',title:filmTitle,name:filmTitle}, _imgFields)); return; }catch(e){}
  }
  if(fm&&fm.play){
    const playUrl=p.url.startsWith('magnet:')?p.url:'push://'+p.url;
    try{ await fm.play(playUrl, filmTitle, _imgFields); return; }catch(e){}
    try{ await fm.play(playUrl, filmTitle); return; }catch(e){}
  }
  // 桥接不存在/调用失败：尝试 Android intent 拉起 FongMi 播放，拉不起回落网盘网页
  if(await _tryFongmiScheme(p.url, filmTitle, pic)) return;
  location.href=p.url;
}

// 浏览器环境唤起 Fongmi App：尝试多种 scheme，任一成功即返回 true
async function _tryFongmiScheme(url, title, pic){
  // 依据：FongMi 官方 AndroidManifest 无 fongmi:// 自定义 scheme，只有 http/https/magnet 等
  // VIEW 过滤器；WebHome fork 的正道是 window.fm.pan.play（上方已先试）。
  // 浏览器/普通壳里只能用 intent:// 指定包名 com.fongmi.android.tv 尝试拉起，
  // 带 browser_fallback_url，拉不起自动回落网盘网页，不会白屏。
  if(!/Android/i.test(navigator.userAgent||'')) return false;
  let u; try{ u=new URL(url); }catch(e){ return false; }
  if(!/^https?:$/.test(u.protocol)) return false;
  const enc=encodeURIComponent;
  const intent='intent://'+u.host+u.pathname+u.search
    +'#Intent;scheme='+u.protocol.replace(':','')
    +';package=com.fongmi.android.tv'
    +';S.title='+enc(title||'')
    +';S.browser_fallback_url='+enc(url)
    +';end';
  try{
    const a=document.createElement('a');
    a.href=intent;a.style.display='none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }catch(e){ return false; }
  await new Promise(r=>setTimeout(r,900));
  return document.hidden||document.visibilityState==='hidden';
}

let _panToken=0;
function startPanSearch(box,kw,onResult){
  const tk=++_panToken;
  box.innerHTML='<div class="pan-search-status">正在聚合搜索网盘…</div>';
  panSearchWithRetry(kw).then(list=>{
    if(tk!==_panToken)return;
    renderPanSearchBox(box,list,'');
    if(typeof onResult==='function'){ try{ onResult(list); }catch(e){} }
  }).catch(e=>{
    if(tk!==_panToken)return;
    box.innerHTML='<div class="pan-search-status">盘搜失败：'+esc(e&&e.message||'网络错误')+'</div>';
    if(typeof onResult==='function'){ try{ onResult([]); }catch(e){} }
  });
}

/* ===== 纯浏览器 HLS 播放器（瓜子/麻豆等在线 m3u8）===== */
function openBrowserHlsPlayer(title, epList, headers, startIndex){
  if(!epList||!epList.length){ alert('无可用播放地址'); return; }
  let _bhpUserPicked=false;  // 用户手动选过清晰度后，不再自动强制起播档
  let mask=document.getElementById('browserHlsMask');
  if(!mask){
    mask=document.createElement('div');
    mask.id='browserHlsMask';
    mask.innerHTML=`
<style>
#browserHlsMask{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px;box-sizing:border-box}
#browserHlsMask .bhp-title{color:#fff;font-size:16px;font-weight:700;margin-bottom:10px;text-align:center;max-width:96vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#browserHlsMask video{width:min(960px,96vw);max-height:62vh;background:#000;border-radius:10px;outline:none}
#browserHlsMask .bhp-eps{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;max-width:min(960px,96vw);max-height:22vh;overflow-y:auto;margin-top:12px;padding:4px}
#browserHlsMask .bhp-ep{padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;font-size:13px;border:none;cursor:pointer}
#browserHlsMask .bhp-ep.on{background:rgba(255,255,255,0.18);color:#fff;font-weight:700}
#browserHlsMask .bhp-close{position:absolute;top:calc(var(--safe-top,0px) + 14px);right:16px;width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.15);color:#fff;border:none;font-size:22px;cursor:pointer;display:flex;align-items:center;justify-content:center}
#browserHlsMask .bhp-tip{color:rgba(255,255,255,.55);font-size:12px;margin-top:8px;text-align:center}
</style>
<button class="bhp-close" type="button" aria-label="关闭">×</button>
<div class="bhp-title"></div>
<video id="browserHlsVideo" controls playsinline webkit-playsinline referrerpolicy="no-referrer"></video>
<select class="bhp-quality" style="display:none;margin-top:10px;background:rgba(255,255,255,.12);color:#fff;border:none;padding:6px 12px;border-radius:999px;font-size:13px;cursor:pointer;outline:none"></select>
<div class="bhp-eps"></div>
<div class="bhp-tip">浏览器直连播放 · 若卡顿请切换节点或使用 App</div>`;
    document.body.appendChild(mask);
    mask.querySelector('.bhp-close').onclick=()=>closeBrowserHlsPlayer();
  }
  // 先停掉上一会话（复用 mask 时旧 hls 闭包否则无人销毁，会后台继续播）
  if(mask._destroy) try{mask._destroy()}catch(e){}
  mask.style.display='flex';
  const titleEl=mask.querySelector('.bhp-title');
  const video=mask.querySelector('#browserHlsVideo');
  const epsEl=mask.querySelector('.bhp-eps');
  titleEl.textContent=title||'在线播放';
  let hls=null;
  const _gen=(mask._gen=(mask._gen||0)+1);
  const _blobUrls=(epList||[]).map(e=>e&&e.url).filter(u=>typeof u==='string'&&u.indexOf('blob:')===0);
  function _alive(){ return mask._gen===_gen && mask.style.display!=='none'; }
  function destroyHls(){
    if(mask._gen===_gen) mask._gen++;   // 作废一切异步回调（hls.js 加载/清单解析）
    try{ video.pause(); }catch(e){}
    if(hls){ try{hls.stopLoad()}catch(e){} try{hls.detachMedia()}catch(e){} try{hls.destroy()}catch(e){} hls=null; }
    try{ video.removeAttribute('src'); video.load(); }catch(e){}
    _blobUrls.forEach(function(u){ try{ URL.revokeObjectURL(u); }catch(e){} });
    try{
      if(navigator.mediaSession){
        navigator.mediaSession.playbackState='none';
        navigator.mediaSession.metadata=null;
        ['play','pause','seekbackward','seekforward','previoustrack','nexttrack'].forEach(function(a){
          try{ navigator.mediaSession.setActionHandler(a,null); }catch(e){}
        });
      }
    }catch(e){}
  }
  // 播放结束：立即停并清媒体会话，避免播完仍挂在媒体通知上继续/循环
  video.onended=function(){ try{ closeBrowserHlsPlayer(); }catch(e){} };
  // 清晰度下拉：master 清单解析后渲染各档（实测含 1080p/3.3Mbps），-1 为 ABR 自动
  function renderQuality(hlsObj){
    try{
      const qEl=mask.querySelector('.bhp-quality');
      if(!qEl) return;
      qEl.innerHTML='';
      // 按高度降序：源站清单档位顺序是乱的（480p/1080p/360p），下拉里高档在上
      const lvs=(hlsObj.levels||[]).map(function(lv,i){ return {lv:lv, idx:i}; })
        .sort(function(a,b){ return (b.lv.height||0)-(a.lv.height||0); });
      const auto=document.createElement('option');
      auto.value='-1'; auto.textContent='自动';
      qEl.appendChild(auto);
      lvs.forEach(function(en){
        const lv=en.lv, i=en.idx;
        const h=lv.height||0;
        // 优先用清单自带 NAME（源站提供 "1080p"/"720p"），否则按高度映射标准清晰度名
        let name=String(lv.name||'').replace(/\s+/g,'');
        if(!/^\d{3,4}p$/i.test(name)){
          name = h>=1900?'1080p': h>=1180?'720p': h>=860?'480p': h>=620?'360p': h>=460?'240p': (h?(h+'p'):'');
        }
        const bw=lv.bitrate?((' · '+(lv.bitrate/1000000).toFixed(1)+'Mbps')):'';
        const res=(lv.width&&lv.height)?(lv.width+'×'+lv.height):'';
        const o=document.createElement('option');
        o.value=String(i);
        o.textContent=(name+bw)||('档'+(i+1));
        if(res) o.setAttribute('title',res);  // 原始分辨率悬停可见
        qEl.appendChild(o);
      });
      qEl.value='-1';
      qEl.style.display=lvs.length>1?'':'none';
      qEl.onchange=function(){
        _bhpUserPicked=true;
        try{ hlsObj.currentLevel=Number(qEl.value); }catch(e){}
      };
    }catch(e){}
  }
  function playUrl(url, fallbackUrl, lowStart){
    if(!_alive()) return;
    // 切集只销毁当前 hls，不作废本会话代次（destroyHls 会递增代次）
    try{ video.pause(); }catch(e){}
    if(hls){ try{hls.stopLoad()}catch(e){} try{hls.detachMedia()}catch(e){} try{hls.destroy()}catch(e){} hls=null; }
    try{ video.removeAttribute('src'); video.load(); }catch(e){}
    if(!url) return;
    if(window.Hls && Hls.isSupported()){
      hls=new Hls({
        enableWorker:true,
        // 默认带宽估算仅 500kbps，ABR 会长期停在中间档（中间档 480p/854x480）；
        // 提高默认估算，播放初期就敢升到 1080p 档。流畅档（lowStart）反过来压低估算，
        // 最低档起播防卡，带宽够 ABR 再自动升。
        abrEwmaDefaultEstimate:lowStart?400000:8000000,
        abrEwmaFastVoD:true,
        xhrSetup:function(xhr){
          try{
            if(headers){
              Object.keys(headers).forEach(k=>{
                try{ xhr.setRequestHeader(k, headers[k]); }catch(e){}
              });
            }
          }catch(e){}
        }
      });
      let fellBack=false;
      const doFallback=function(){
        if(fellBack||!fallbackUrl) return;
        fellBack=true;
        try{ if(hls){ hls.destroy(); hls=null; } }catch(e){}
        try{
          const qEl=mask.querySelector('.bhp-quality');
          if(qEl) qEl.style.display='none';
          video.removeAttribute('src');
          video.src=fallbackUrl;
          video.play().catch(function(){});
        }catch(e){}
      };
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED,function(){
        if(!_alive()){ try{hls.destroy()}catch(e){} return; }
        renderQuality(hls);
        try{
          // 起播即用最高清晰度档：源站清单档位顺序是乱的（480p/1080p/360p），按 height 找最高档。
          // nextLoadLevel 只指定下一加载档、不锁手动档（hls.js 实测：首片即请求最高档子清单），
          // 之后交还 ABR 自动调节——带宽不足会自动降档，不会一直卡在高档。
          // 注意不能用 startLevel（首片请求已发出才触发本事件，设了无效）或
          // nextLevel（会把 manualLevelIndex 置为固定值变成锁档）。
          // 用户手动选过档则尊重选择，不再强制。
          if(!_bhpUserPicked){
            let best=-1, bestH=lowStart?Infinity:0;
            (hls.levels||[]).forEach(function(lv,i){ const h=lv.height||0;
              if(lowStart?(h&&h<bestH):(h>bestH)){ bestH=h; best=i; } });
            if(best>=0){ hls.nextLoadLevel=best; }
          }
        }catch(e){}
        video.play().catch(function(){});
      });
      hls.on(Hls.Events.ERROR,function(ev,data){
        if(data&&data.fatal){
          console&&console.warn&&console.warn('[hls fatal]',data);
          // 硬错误（403/404/410、清单解析失败、密钥加载失败）重试无意义 → 降级 mp4 直链。
          // 普通转发型代理不重写 m3u8 分片时，分片直连 CDN 被拦，走这条兜底。
          const code=(data.response&&data.response.code)||0;
          const det=String(data.details||'');
          if(code===403||code===404||code===410||/MANIFEST|KEY_LOAD/i.test(det)){
            doFallback();
          }else{
            // 网络类 fatal（分片超时/卡死）：先按 hls.js 官方方式恢复媒体错误，
            // 避免一遇抖动就放弃 HLS 降到 480p 的 mp4 直链；恢复无效会再次触发 ERROR 再降级。
            try{ hls.recoverMediaError(); }catch(e){ doFallback(); }
          }
        }
      });
    }else if(video.canPlayType('application/vnd.apple.mpegurl')){
      video.src=url;
      video.play().catch(function(){});
    }else{
      alert('当前浏览器不支持 HLS，请使用 Chrome/Safari 或安装原生 App');
    }
  }
  epsEl.innerHTML='';
  const _startIdx=Math.min(Math.max(0,startIndex|0),epList.length-1);
  epList.forEach((ep,i)=>{
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='bhp-ep'+(i===_startIdx?' on':'');
    btn.textContent=ep.name||String(i+1);
    btn.onclick=()=>{
      epsEl.querySelectorAll('.bhp-ep').forEach(b=>b.classList.remove('on'));
      btn.classList.add('on');
      playUrl(ep.url, ep.mp4||'', !!ep.lowStart);
    };
    epsEl.appendChild(btn);
  });
  // 动态加载 hls.js（仅一次）
  function ensureHls(cb){
    if(window.Hls){ cb(); return; }
    const s=document.createElement('script');
    s.src='https://cdn.jsdelivr.net/npm/hls.js@1.5.15/dist/hls.min.js';
    s.onload=()=>cb();
    s.onerror=()=>{ alert('加载播放器失败，请检查网络'); };
    document.head.appendChild(s);
  }
  mask._destroy=destroyHls;
  ensureHls(()=>{ if(_alive()){ const _ep=epList[_startIdx]||epList[0]; playUrl(_ep.url, _ep.mp4||'', !!_ep.lowStart); } });
}
function closeBrowserHlsPlayer(){
  const mask=document.getElementById('browserHlsMask');
  if(!mask){ try{ stopAllMedia(); }catch(e){} return; }
  mask.style.display='none';
  if(mask._destroy) try{mask._destroy()}catch(e){}
  mask._destroy=null;
  try{ stopAllMedia(); }catch(e){}
}
// 切后台/关页时停掉浏览器播放器，避免媒体通知里继续播
try{
  window.addEventListener('pagehide',function(){ try{ closeBrowserHlsPlayer(); }catch(e){} });
}catch(e){}
// 停止页面上所有仍在播放的媒体（video/audio）。
// 关闭详情时必须调用：否则详情页 UI 关了、播放器仍在后台出声继续播。
function stopAllMedia(){
  try{
    document.querySelectorAll('video').forEach(function(v){
      try{ if(!v.paused) v.pause(); }catch(e){}
      try{ v.removeAttribute('src'); v.load(); }catch(e){}
    });
  }catch(e){}
  try{
    document.querySelectorAll('audio').forEach(function(a){
      try{ if(!a.paused) a.pause(); }catch(e){}
      try{ a.removeAttribute('src'); a.load(); }catch(e){}
    });
  }catch(e){}
  try{
    if(navigator.mediaSession){
      navigator.mediaSession.playbackState='none';
      navigator.mediaSession.metadata=null;
    }
  }catch(e){}
  // iframe 内嵌播放器（如外链播放页）：直接移除，避免其继续在后台播放
  try{
    document.querySelectorAll('iframe[data-player-iframe]').forEach(function(f){
      try{ f.src='about:blank'; f.remove(); }catch(e){}
    });
  }catch(e){}
}

function closeDetail(){
  // 走 history 栈，popstate 监听器负责关闭 UI
  try{ closeBrowserHlsPlayer(); }catch(e){}
  history.back();
}
// 主题切换

searchForm.onsubmit=e=>{e.preventDefault();hideSugg();let q=kw.value.trim();q?search(q):(_inSearchMode()?history.back():loadCategory())};

// ========== 搜索联想（TMDB：小海报 + 年份）==========
const searchSugg=$('#searchSugg');
const TMDB_IMG_SUGG='https://image.tmdb.org/t/p/w154';
let _suggSeq=0,_suggTimer=null;
const _suggCache=new Map();

function hideSugg(){searchSugg.classList.remove('show');searchSugg.innerHTML='';if(window._searchHistUpdate)_searchHistUpdate()}
function mediaTypeLabel(t){return t==='tv'?'剧集':t==='movie'?'电影':''}

function tmdbSuggest(q){
  const key=q.toLowerCase();
  if(_suggCache.has(key))return _suggCache.get(key);
  const url=`${TMDB_API}/search/multi?api_key=${TMDB_KEY}&language=zh-CN&include_adult=false&page=1&query=${encodeURIComponent(q)}`;
  const p=tmdbJSON(url).then(d=>(d.results||[])
    .filter(x=>x.media_type==='movie'||x.media_type==='tv')
    .map(x=>({
      title:x.title||x.name||x.original_title||x.original_name||'',
      year:(x.release_date||x.first_air_date||'').slice(0,4),
      poster:x.poster_path?TMDB_IMG_SUGG+x.poster_path:'',
      type:x.media_type,
      pop:x.popularity||0
    }))
    .filter(x=>x.title)
    .sort((a,b)=>b.pop-a.pop)
    .slice(0,8)
  ).catch(()=>[]);
  _suggCache.set(key,p);
  return p;
}

function renderSugg(list){
  if(!list.length){hideSugg();return}
  searchSugg.innerHTML=list.map(s=>`
<div class="sugg-item">
  <div class="sugg-poster">${s.poster?`<img loading="lazy" referrerpolicy="no-referrer" src="${esc(s.poster)}" alt="" onerror="this.onerror=null;this.outerHTML='<span class=\\'ph\\'>🎬</span>'">`:'<span class="ph">🎬</span>'}</div>
  <div class="sugg-info">
    <div class="sugg-title">${esc(s.title)}</div>
    <div class="sugg-meta">
      ${s.type?`<span class="sugg-type">${mediaTypeLabel(s.type)}</span>`:''}
      ${s.year?`<span class="sugg-year">${esc(s.year)}</span>`:''}
    </div>
  </div>
</div>`).join('');
  [...searchSugg.children].forEach((el,i)=>{
    el.addEventListener('click',()=>{
      const s=list[i];
      kw.value=s.title;
      hideSugg();
      kw.blur();
      search(s.title, s.year?{year:s.year}:undefined);   // 把联想条目的年份带进搜索，过滤掉别的年份
    });
  });
  searchSugg.classList.add('show');
  if(window._searchHistUpdate)document.getElementById('searchHistory').classList.remove('show');
}

async function onSuggInput(){
  const q=kw.value.trim();
  const minLen=/[\u4e00-\u9fa5]/.test(q)?1:2;
  if(q.length<minLen){hideSugg();return}
  const seq=++_suggSeq;
  try{
    const list=await tmdbSuggest(q);
    if(seq!==_suggSeq)return;            // 丢弃过期请求
    if(kw.value.trim()!==q)return;       // 输入已变化
    const sorted=list.slice().sort((a,b)=>b.pop-a.pop);
    renderSugg(sorted.slice(0,8));
  }catch(e){hideSugg()}
}

kw.addEventListener('input',()=>{clearTimeout(_suggTimer);_suggTimer=setTimeout(onSuggInput,260);_searchHistUpdate()});
kw.addEventListener('focus',()=>{
  document.documentElement.classList.add('search-focused');
  if (location.hash !== '#search' && !_inSearchMode())
    history.pushState({ wo: 'searchFocus' }, '', '#search');
  if(kw.value.trim())onSuggInput();
  _searchHistUpdate();
});

// ========== 搜索记录 ==========
(function(){
  const shEl=document.getElementById('searchHistory');
  if(!shEl)return;
  const CLOSE_ICON=`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6 6 18"/><path d="M6 6l12 12"/></svg>`;
  const CLOCK_ICON=`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.25"/><path d="M12 7.5v5l3.2 1.9"/></svg>`;

  function render(){
    if(!searchKwHistory.length){
      shEl.innerHTML='';
      shEl.classList.remove('show');
      return;
    }
    const histShow=searchKwHistory.slice(0,8);
    shEl.innerHTML=`<div class="sh-head"><span>搜索记录</span><span class="sh-clear" id="shClearAll">清空</span></div>`+
      histShow.map((q,i)=>`
<div class="sh-item" data-i="${i}">
  <span class="sh-kw">${CLOCK_ICON}${esc(q)}</span>
  <span class="sh-del" data-del="${i}">${CLOSE_ICON}</span>
</div>`).join('');
    shEl.querySelectorAll('.sh-item').forEach(el=>{
      el.addEventListener('click',e=>{
        if(e.target.closest('.sh-del'))return;
        const q=searchKwHistory[+el.dataset.i];
        if(!q)return;
        kw.value=q;hideSugg();shEl.classList.remove('show');kw.blur();search(q);
      });
    });
    shEl.querySelectorAll('.sh-del').forEach(el=>{
      el.addEventListener('click',e=>{
        e.stopPropagation();
        const i=+el.dataset.del;
        searchKwHistory.splice(i,1);
        saveSearchKwHistory();
        render();
      });
    });
    const clearBtn=shEl.querySelector('#shClearAll');
    if(clearBtn)clearBtn.addEventListener('click',e=>{
      e.stopPropagation();
      searchKwHistory.length=0;
      saveSearchKwHistory();
      render(); // 空记录时会移除 show
    });
  }

  function show(){ render(); shEl.classList.add('show'); }
  function hide(){ shEl.classList.remove('show'); }

  window._searchHistUpdate=function(){
    const q=kw.value.trim();
    const focused=document.documentElement.classList.contains('search-focused');
    // 无记录时不展示模块
    if(focused&&!q&&!searchSugg.classList.contains('show')&&searchKwHistory.length){show()}
    else{hide()}
  };
})();
window._searchHistUpdate=window._searchHistUpdate||function(){};
function _closeSearchBar(){
  hideSugg();
  kw.blur();
  const shEl=document.getElementById('searchHistory');
  if(shEl)shEl.classList.remove('show');
  document.documentElement.classList.remove('search-focused');
  // 顶栏模式：务必清掉 nav-search-open / 内联隐藏，否则分类 tab 会一直消失
  try{ if(typeof closeNavPanels==='function') closeNavPanels(); }catch(e){}
  if(location.hash==='#search'&&!_inSearchMode())
    history.replaceState({wo:'home'},'',location.pathname+location.search);
}
document.getElementById('searchFocusMask').addEventListener('pointerdown',function(e){
  e.preventDefault();
  e.stopPropagation();
  _closeSearchBar();
  // 吞掉这次抬手触发的后续 click，防止穿透点击到背景内容
  function swallow(ev){ ev.preventDefault(); ev.stopPropagation(); }
  document.addEventListener('click',swallow,{capture:true,once:true});
  setTimeout(()=>document.removeEventListener('click',swallow,true),400);
});
kw.addEventListener('keydown',e=>{if(e.key==='Escape')_closeSearchBar()});
// 只有点击搜索区域之外才收起联想（点击联想项由其自身的 click 处理）
document.addEventListener('pointerdown',e=>{if(!searchForm.contains(e.target))hideSugg()},true);
const AGG_ICON=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h11"/><path d="M4 12h16"/><path d="M4 17h11"/><path d="M18 4.5v5"/><path d="M15.5 7H20.5"/><path d="M18 14.5v5"/><path d="M15.5 17H20.5"/></svg>`;
const SINGLE_ICON=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h10"/></svg>`;
function syncSearchPlaceholder(){
  if(!kw) return;
  if(aggregate){
    kw.placeholder='聚合搜索全部站源…';
  }else{
    const n=(typeof site==='function'&&site())?site().name:'当前站';
    kw.placeholder='在「'+n+'」站内搜索…';
  }
}
function syncAggBtn(){
  aggBtn.innerHTML=aggregate?AGG_ICON:SINGLE_ICON;
  aggBtn.title=aggregate?'当前：聚合搜索（点击切单站）':'当前：单站搜索（点击切聚合）';
  aggBtn.setAttribute('aria-label', aggBtn.title);
  syncSearchPlaceholder();
}
syncAggBtn();
aggBtn.onclick=()=>{
  aggregate=!aggregate;
  try{ localStorage.setItem('wo_aggregate', aggregate?'1':'0'); }catch(e){}
  syncAggBtn();
};
window.__woClose=closeDetail;

/* ===== 底部搜索胶囊：点击 → focus 顶部原版搜索框 ===== */
(function(){
  const srcSearchBtn = document.getElementById('srcSearchBtn');
  const srcRow = document.getElementById('srcRow');
  if(!srcSearchBtn) return;
  srcSearchBtn.addEventListener('click', function(e){
    e.stopPropagation();
    srcRow.classList.remove('expanded');
    const dock=document.getElementById('bottomDock');
    if(dock) dock.classList.remove('expanded');
    // 直接 focus 原版 kw，触发原有 search-focused 逻辑
    setTimeout(()=>{ kw.focus(); kw.select(); }, 60);
  });
})();
/* ===== 底坞「最近观看」：汇总各站观看记录 ===== */
function syncHistoryPill(){
  const pill=document.getElementById('historyPill');
  if(!pill)return;
  const on=(typeof getNavMode==='function'&&getNavMode()==='dock') && (activeCat==='history'||activeCat==='history_all');
  pill.classList.toggle('on', !!on);
}
function openHistoryAll(e){
  // 长按已触发（弹确认框）：抑制随后的 click，避免「删完又打开历史页」
  if(_histLpFired){ _histLpFired=false; if(e){ try{ e.stopPropagation(); e.preventDefault(); }catch(_){} } return; }
  if(e){ e.stopPropagation(); e.preventDefault(); }
  const row=document.getElementById('srcRow');
  const dock=document.getElementById('bottomDock');
  if(row) row.classList.remove('expanded');
  if(dock) dock.classList.remove('expanded');
  if(typeof getNavMode==='function' && getNavMode()!=='dock'){
    // 非底坞模式忽略（顶栏用分类里的「最近」）
    return;
  }
  _catActive=true;
  activeCat='history_all';
  page=1;
  try{ setMainScrollY(0); }catch(err){}
  if(window._backTopReset) try{ _backTopReset(); }catch(err){}
  try{ renderChips(); }catch(err){}
  // 直接走 activate 逻辑
  _searchGen++;_catGen++;_catSnapshot=null;
  renderHistView();
  syncHistoryPill();
}
// 长按（560ms）底部「观看记录」按钮：弹出确认框，确定才清空；取消/点遮罩一律不删
let _histLpFired=false, _histLpBusy=false;
/** 自绘确认弹窗（App webview 无 window.confirm）：返回 Promise<boolean> */
function confirmDialog(o){
  o=o||{};
  return new Promise(function(resolve){
    let mask;
    try{
      mask=document.createElement('div');
      mask.id='histClearMask';
      mask.className='custom-modal-mask';
      mask.innerHTML='<div class="custom-modal" style="max-width:420px;width:calc(100vw - 40px)">'
        +'<div class="custom-modal-title">'+esc(o.title||'确认操作')+'</div>'
        +(o.text?'<div class="cfm-text">'+esc(o.text)+'</div>':'')
        +'<div class="custom-modal-actions">'
        +'<button class="custom-modal-btn" data-act="cancel">'+esc(o.cancelText||'取消')+'</button>'
        +'<button class="custom-modal-btn accent" data-act="ok">'+esc(o.okText||'确定')+'</button>'
        +'</div></div>';
      document.body.appendChild(mask);
    }catch(e){ resolve(false); return; }
    function close(v){
      try{ mask.classList.remove('show'); }catch(e){}
      setTimeout(function(){ try{ mask.remove(); }catch(e){} },220);
      resolve(v);
    }
    requestAnimationFrame(function(){ try{ mask.classList.add('show'); }catch(e){} });
    mask.addEventListener('click',function(e){ if(e.target===mask) close(false); });  // 点遮罩=取消
    mask.querySelectorAll('.custom-modal-btn').forEach(function(b){
      b.addEventListener('click',function(e){ e.stopPropagation(); close(b.dataset.act==='ok'); });
    });
  });
}
(function(){
  const btn=document.getElementById('srcHistoryBtn');
  const pill=document.getElementById('historyPill');
  if(!btn) return;
  btn.addEventListener('click', openHistoryAll);
  if(pill) pill.addEventListener('click', function(e){ if(e.target===pill) openHistoryAll(e); });
  // 长按清空：touch + mouse 双通道；手指移动超过 12px 视为滚动，取消触发
  var LP=560, MOVE=12;
  [btn, pill].forEach(function(el){
    if(!el) return;
    var timer=null, sx=0, sy=0, fired=false;
    function clearT(){ if(timer){ clearTimeout(timer); timer=null; } }
    function start(x,y){
      fired=false; sx=x; sy=y; clearT();
      timer=setTimeout(function(){
        timer=null; fired=true; _histLpFired=true;
        if(_histLpBusy) return;             // 父子元素（btn 在 pill 内）长按会冒泡两次，只弹一个
        _histLpBusy=true;
        try{ if(navigator.vibrate) navigator.vibrate(12); }catch(_){}
        var n=(typeof historyList!=='undefined'&&historyList)?historyList.length:0;
        if(!n){ toast('还没有观看记录'); return; }
        confirmDialog({
          title:'清空观看记录？',
          text:'共 '+n+' 条记录，删除后无法恢复。',
          okText:'确定删除', cancelText:'取消'
        }).then(function(ok){
          _histLpBusy=false;
          if(!ok){ toast('已取消，未删除'); return; }
          clearHistory(true);
        });
      }, LP);
    }
    function move(x,y){ if(!timer) return; if(Math.abs(x-sx)>MOVE||Math.abs(y-sy)>MOVE) clearT(); }
    function end(e){ clearT(); if(fired){ try{ e.preventDefault(); e.stopPropagation(); }catch(_){} } }
    // stopPropagation：srcHistoryBtn 是 historyPill 的子元素，不拦会父子各弹一次
    el.addEventListener('touchstart',function(e){ try{ e.stopPropagation(); }catch(_){} var t=e.touches[0]; start(t.clientX,t.clientY); },{passive:true});
    el.addEventListener('touchmove',function(e){ var t=e.touches[0]; move(t.clientX,t.clientY); },{passive:true});
    el.addEventListener('touchend',end,{passive:false});
    el.addEventListener('touchcancel',clearT,{passive:true});
    el.addEventListener('mousedown',function(e){ if(e.button!==0) return; try{ e.stopPropagation(); }catch(_){} start(e.clientX,e.clientY); });
    el.addEventListener('mousemove',function(e){ move(e.clientX,e.clientY); });
    el.addEventListener('mouseup',end);
    el.addEventListener('mouseleave',clearT);
    // 屏蔽右键菜单，避免长按（移动端长按会触发 contextmenu）打断
    el.addEventListener('contextmenu',function(e){ e.preventDefault(); });
  });
})();

/* ===== 底部设置：当前站源域名自定义 ===== */
(function(){
  const btn=document.getElementById('srcSettingsBtn');
  const pill=document.getElementById('settingsPill');
  if(!btn) return;
  async function openCfg(e){
    e.stopPropagation();
    const row=document.getElementById('srcRow');
    const dock=document.getElementById('bottomDock');
    if(row) row.classList.remove('expanded');
    if(dock) dock.classList.remove('expanded');
    const ok=await openSiteDomainConfig();
    if(ok){
      // 保存后立刻用新域名刷新当前站分类
      try{
        if(window._toast) window._toast('域名已更新');
        else {
          const t=document.getElementById('toast');
          if(t){ t.textContent='域名已更新'; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),1400); }
        }
      }catch(e){}
      _catActive=true;
      renderChipsSkeleton();
      try{renderSkeleton(12)}catch(eSk){content.innerHTML='<div class="empty is-loading">加载中…</div>';}
      const s=site();
      try{ await ensureCats(s); }catch(eC){}
      page=1;
      try{ ensureActiveCatLocked(s); }catch(eL){ activeCat=resolveCat(s,firstRealCat(effCats(s))); }
      renderChips(); loadCategory();
    }
  }
  btn.addEventListener('click', openCfg);
  if(pill) pill.addEventListener('click', function(e){ if(e.target===pill) openCfg(e); });
})();

// ========== 回顶按钮（可拖动 · 贴边吸附 · 记忆位置）==========
(function(){
  const btn=document.getElementById('backTop');
  if(!btn)return;
  const KEY='wo_backtop_pos';

  // 还原上次拖动后的位置（圆形悬浮球，左右各留 16px）
  function applyPos(p){
    if(!p)return;
    btn.style.top=p.top+'px';btn.style.bottom='auto';
    if(p.edge==='left'){btn.style.left='16px';btn.style.right='auto';btn.classList.add('left')}
    else{btn.style.right='16px';btn.style.left='auto';btn.classList.remove('left')}
  }
  let _saved=null;try{_saved=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){}
  if(_saved)applyPos(_saved);

  // 滚动约 4 排后出现
  function getThreshold(){const cardH=(window.innerWidth/3)*(4/3)+52;return cardH*4}
  let _ticking=false;
  function onScroll(){
    if(_ticking)return;_ticking=true;
    requestAnimationFrame(()=>{
      const y=getMainScrollY();
      btn.classList.toggle('show',y>getThreshold());
      _ticking=false;
    });
  }
  const _scrollRoot=content||window;
  _scrollRoot.addEventListener('scroll',onScroll,{passive:true});

  // 拖动逻辑：拖动结束按就近吸附到左/右边缘并记忆
  let dragging=false,moved=false,sx=0,sy=0,ox=0,oy=0,curX=0,curY=0,justDragged=false;
  const sz=()=>btn.offsetWidth||50;
  function down(e){
    const t=e.touches?e.touches[0]:e;
    const r=btn.getBoundingClientRect();
    dragging=true;moved=false;ox=r.left;oy=r.top;sx=t.clientX;sy=t.clientY;
    btn.classList.add('dragging');
  }
  function move(e){
    if(!dragging)return;
    const t=e.touches?e.touches[0]:e;
    const dx=t.clientX-sx,dy=t.clientY-sy;
    if(!moved&&(Math.abs(dx)>6||Math.abs(dy)>6))moved=true;
    if(!moved)return;
    if(e.cancelable)e.preventDefault();
    const S=sz();
    curX=Math.max(0,Math.min(window.innerWidth-S,ox+dx));
    curY=Math.max(60,Math.min(window.innerHeight-S-10,oy+dy));
    btn.style.left=curX+'px';btn.style.right='auto';
    btn.style.top=curY+'px';btn.style.bottom='auto';
  }
  function up(){
    if(!dragging)return;
    dragging=false;btn.classList.remove('dragging');
    if(!moved)return;
    justDragged=true;setTimeout(()=>{justDragged=false},400);
    const S=sz();
    const left=(curX+S/2)<window.innerWidth/2;
    const top=Math.max(60,Math.min(window.innerHeight-S-10,curY));
    const p={edge:left?'left':'right',top};
    applyPos(p);
    try{localStorage.setItem(KEY,JSON.stringify(p))}catch(e){}
  }
  btn.addEventListener('touchstart',down,{passive:true});
  btn.addEventListener('touchmove',move,{passive:false});
  btn.addEventListener('touchend',up,{passive:true});
  btn.addEventListener('touchcancel',()=>{dragging=false;btn.classList.remove('dragging')},{passive:true});
  btn.addEventListener('mousedown',e=>{
    down(e);
    const mm=ev=>move(ev),mu=ev=>{up(ev);document.removeEventListener('mousemove',mm);document.removeEventListener('mouseup',mu)};
    document.addEventListener('mousemove',mm);document.addEventListener('mouseup',mu);
  });

  btn.addEventListener('click',e=>{
    if(justDragged){e.preventDefault();e.stopPropagation();justDragged=false;return}
    setMainScrollY(0,true);
  });
  window._backTopReset=function(){ btn.classList.remove('show') };
})();

// ========== 左右滑动切换分类（非站源）；已禁用长按卡片收藏 ==========
(function(){
  if(!content)return;
  let x0=0,y0=0,t0=0,tracking=false,decided=false,horizontal=false;
  const TH=56;
  const SLOP=12;
  const MAXT=600;

  function swipable(){
    return _catActive
      && !$('#sheet').classList.contains('active')
      && !document.documentElement.classList.contains('search-focused');
  }
  function edgeBounce(dir){
    content.classList.remove('edge-l','edge-r');
    void content.offsetWidth;
    content.classList.add(dir>0?'edge-l':'edge-r');
    content.addEventListener('animationend',()=>content.classList.remove('edge-l','edge-r'),{once:true});
  }
  function go(dir){
    // dir>0：下一类（左滑）；dir<0：上一类（右滑）
    // 有二级菜单时：先在当前一级下的二级里切换；到头/尾再切一级，避免 activeCat 是二级 id 时在一级列表找不到而乱跳/滑不动
    const s=site();
    const cats=effCats(s);
    const groups=(s&&s.catGroups)||{};
    const grp=catGroupOf(s, activeCat);
    if(grp && Array.isArray(groups[grp]) && groups[grp].length){
      const items=groups[grp];
      let si=items.findIndex(c=>c[0]===activeCat);
      if(si<0) si=(activeCat===grp)?0:0;
      const sn=si+dir;
      if(sn>=0 && sn<items.length){
        activateCategory(items[sn][0], dir>0?'l':'r');
        return;
      }
      // 二级到边界 → 落到一级切换
    }
    let i=cats.findIndex(c=>c[0]===activeCat);
    if(i<0 && grp) i=cats.findIndex(c=>c[0]===grp);
    if(i<0){
      // 兜底：用 resolve 前的分组或当前展示的一级 active 芯片
      try{
        const on=document.querySelector('#chips .chip.active');
        if(on&&on.dataset&&on.dataset.id) i=cats.findIndex(c=>c[0]===on.dataset.id);
      }catch(e){}
    }
    if(i<0)i=0;
    const n=i+dir;
    if(n<0||n>=cats.length){edgeBounce(dir);return}
    activateCategory(cats[n][0], dir>0?'l':'r');
  }

  content.addEventListener('touchstart',e=>{
    _swiped=false;
    if(e.touches.length!==1){tracking=false;return}
    const t=e.touches[0];
    x0=t.clientX;y0=t.clientY;t0=Date.now();
    tracking=swipable();decided=false;horizontal=false;
  },{passive:true});

  content.addEventListener('touchmove',e=>{
    if(!tracking)return;
    const t=e.touches[0];
    const dx=t.clientX-x0,dy=t.clientY-y0;
    if(!decided){
      if(Math.abs(dx)<SLOP&&Math.abs(dy)<SLOP)return;
      decided=true;
      horizontal=Math.abs(dx)>Math.abs(dy)*1.3;
    }
  },{passive:true});

  content.addEventListener('touchend',e=>{
    if(!tracking)return;
    tracking=false;
    if(!horizontal)return;
    const t=e.changedTouches[0];
    const dx=t.clientX-x0,dy=t.clientY-y0,dt=Date.now()-t0;
    if(dt>MAXT)return;
    if(Math.abs(dx)<TH||Math.abs(dx)<Math.abs(dy)*1.3)return;
    _swiped=true;
    go(dx<0?1:-1);
  },{passive:true});

  content.addEventListener('touchcancel',()=>{tracking=false},{passive:true});

  content.addEventListener('click',e=>{
    if(_swiped){_swiped=false;e.stopPropagation();e.preventDefault()}
  },true);
})();

renderTabs();
// 首启：分类/数据未就绪前，先用类别骨架屏 + 卡片骨架屏占住首屏，避免空白跳动
try{renderChipsSkeleton()}catch(eCk){}
try{renderSkeleton(12)}catch(eSk){content.innerHTML='<div class="empty is-loading">加载中…</div>';}
(async()=>{
  // 启动时静默同步监控站最新域名（失败不影响首屏）
  try{
    const r=await syncDomainsFromMonitor();
    if(r&&r.changed>0){
      try{
        if(window._toast) window._toast('已更新 '+r.changed+' 个站源域名');
      }catch(e){}
    }
  }catch(e){}
  const s=site();
  try{ await ensureCats(s); }catch(eC){}
  try{ ensureActiveCatLocked(s); }catch(eL){
    try{ activeCat=resolveCat(s,firstRealCat(effCats(s))); }catch(e2){}
  }
  renderChips();
  loadCategory();
})();
// 建立初始哨兵，防止第一次 back 穿透退出
_ensureHome();
})();



;

/* ===== Android TV / 电视遥控器（D-pad）适配 =====
   - 方向键在卡片/按钮/输入框间移动焦点（空间导航，按屏幕位置就近选择）
   - OK/确定键触发当前焦点元素
   - 返回键交给 history（自动关弹窗/详情/退出搜索）
   - 焦点高亮放大，电视远看也清晰
   - 仅在电视环境启用（带触摸的平板/手机不受影响）；可用 ?tv=1 强制、?tv=0 关闭 */
(function(){
  'use strict';
  var ua=navigator.userAgent;
  var isTV=/\b(TV|BRAVIA|AFT[A-Z]|MiBOX|MiTV|SHIELD|GoogleTV|AndroidTV|SmartTV|NetCast|Web0S|webOS|Tizen|HbbTV|DTV)\b/i.test(ua)
        || (/Android/i.test(ua) && !('ontouchstart' in window) && !/Mobile/i.test(ua));
  if(/[?&]tv=0/.test(location.search)) return;
  if(!isTV && !/[?&]tv=1/.test(location.search)) return;
  document.documentElement.classList.add('tv-mode');

  // 焦点高亮样式
  var st=document.createElement('style');
  st.textContent=[
    '.tv-mode :focus{outline:none}',
    '.tv-mode .card,.tv-mode .src-tab,.tv-mode .chip,.tv-mode .det-res-tab,.tv-mode .pan-item,.tv-mode .pan-open-btn,.tv-mode .det-play-btn,.tv-mode #kw,.tv-mode .pan-cfg-btn,.tv-mode .pan-search-tab,.tv-mode .custom-modal-btn{transition:transform .12s ease,box-shadow .12s ease}',
    '.tv-mode .card:focus,.tv-mode .src-tab:focus,.tv-mode .chip:focus,.tv-mode .det-res-tab:focus,.tv-mode .pan-item:focus,.tv-mode .pan-open-btn:focus,.tv-mode .det-play-btn:focus,.tv-mode #kw:focus,.tv-mode .pan-cfg-btn:focus,.tv-mode .pan-search-tab:focus,.tv-mode .custom-modal-btn:focus{outline:3px solid var(--accent);outline-offset:3px;box-shadow:0 0 0 6px rgba(var(--accent-rgb),.35),0 10px 32px rgba(0,0,0,.55);transform:scale(1.05);z-index:6;position:relative;border-radius:14px}',
    '.tv-mode .det-play-btn:focus{transform:scale(1.12)}',
    '.tv-mode .card:focus{transform:scale(1.06)}'
  ].join('\n');
  document.head.appendChild(st);

  var SEL='#kw,.src-tab,.chip,.card,.det-play-btn,.det-res-tab,.pan-item,.pan-open-btn,.pan-cfg-btn,.pan-search-tab,.custom-modal-btn';
  function vis(el){
    var r=el.getBoundingClientRect();
    if(r.width<=0||r.height<=0) return false;
    if(r.bottom<-2||r.top>innerHeight+2||r.right<-2||r.left>innerWidth+2) return false;
    var s=getComputedStyle(el);
    if(s.visibility==='hidden'||s.display==='none'||parseFloat(s.opacity||'1')===0) return false;
    return true;
  }
  function scope(){
    var modal=document.querySelector('.custom-modal-mask');
    if(modal&&getComputedStyle(modal).display!=='none'&&vis(modal)) return modal;
    var sheet=document.getElementById('sheet');
    if(sheet&&sheet.classList.contains('active')) return sheet;
    return document;
  }
  function focusables(){
    var root=scope();
    var els=Array.prototype.slice.call(root.querySelectorAll(SEL)).filter(vis);
    if(root===document){
      var sheet=document.getElementById('sheet');
      if(sheet) els=els.filter(function(el){return !sheet.contains(el);});
    }
    els.forEach(function(el){if(!el.hasAttribute('tabindex'))el.setAttribute('tabindex','0');});
    return els;
  }
  function ctr(el){var r=el.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};}
  function moveFocus(dir){
    var els=focusables(); if(!els.length) return;
    var cur=document.activeElement;
    if(!cur||els.indexOf(cur)<0){els[0].focus();sf(els[0]);return;}
    var c=ctr(cur),best=null,bs=Infinity;
    for(var i=0;i<els.length;i++){
      var el=els[i]; if(el===cur) continue;
      var t=ctr(el),dx=t.x-c.x,dy=t.y-c.y,valid,along,ortho;
      if(dir==='ArrowLeft'){valid=dx<-2;along=-dx;ortho=Math.abs(dy);}
      else if(dir==='ArrowRight'){valid=dx>2;along=dx;ortho=Math.abs(dy);}
      else if(dir==='ArrowUp'){valid=dy<-2;along=-dy;ortho=Math.abs(dx);}
      else{valid=dy>2;along=dy;ortho=Math.abs(dx);}
      if(!valid) continue;
      var score=along+ortho*1.7;
      if(score<bs){bs=score;best=el;}
    }
    if(best){best.focus();sf(best);}
  }
  function sf(el){try{el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});}catch(e){try{el.scrollIntoView();}catch(_){}}}

  document.addEventListener('keydown',function(e){
    var k=e.key,ae=document.activeElement;
    if(k==='ArrowLeft'||k==='ArrowRight'||k==='ArrowUp'||k==='ArrowDown'){
      if(ae&&ae.id==='kw'&&(k==='ArrowLeft'||k==='ArrowRight')) return;
      moveFocus(k); e.preventDefault();
    }else if(k==='Enter'){
      if(ae&&ae.id==='kw') return;            // 搜索框回车走原提交逻辑
      if(ae&&ae!==document.body){ae.click();e.preventDefault();}
    }else if(k==='Backspace'||k==='Escape'||k==='BrowserBack'||k==='GoBack'||e.keyCode===4||e.keyCode===10009){
      if(ae&&ae.id==='kw'&&k==='Backspace') return;   // 搜索框退格删字
      if(history.length>1){history.back();e.preventDefault();}
    }
  });

  // 自动聚焦：详情打开→播放按钮；列表/弹窗刷新→第一个可聚焦项
  var t=null;
  var mo=new MutationObserver(function(){
    clearTimeout(t);
    t=setTimeout(function(){
      var sheet=document.getElementById('sheet');
      if(sheet&&sheet.classList.contains('active')){
        if(!sheet.contains(document.activeElement)){
          var pb=sheet.querySelector('.det-play-btn')||sheet.querySelector('.det-res-tab');
          if(pb)pb.focus();
        }
        return;
      }
      // 主页：若焦点丢失，落到第一个卡片/控件
      if(!document.activeElement||document.activeElement===document.body){
        var els=focusables(); if(els.length) els[0].focus();
      }
    },140);
  });
  mo.observe(document.body,{attributes:true,subtree:true,attributeFilter:['class']});
})();

// 加载完成标记：index.html 检测此标记，缺失（jsdelivr 被墙/文件截断语法错）时回落 GitHub Pages 源
window.__WO_APP_OK__=true;
