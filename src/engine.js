// BUILD: app-phase1-v39-20261218
// App engine: the approved One Thing Journal logic, adapted to run on live
// Supabase data and to persist changes. Mounted by App.jsx into a container.
import { SIG, DEFAULT_QUOTES, DEFAULT_CATS, DEFAULT_GOAL_CATS } from "./assets";

export function mountApp(root, opts){

/* ============================================================
   One Thing Journal: mobile mockup
   Structured for a future React port: one `state` object +
   component-style render functions + event delegation.
   In React: state -> useReducer/context, render* -> components,
   the seed `entries` -> fetched from an API, TODAY -> new Date().
   ============================================================ */

  

  

  /* ---- constants ---- */
  var TODAY = opts.today;
  var WEEKDAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  var WD_SHORT = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  var MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  
  function cloneQuotes(src){return src.map(function(x){return {q:x.q,a:x.a};});}
  function cloneCats(src){return src.map(function(c){return {id:c.id,name:c.name,color:c.color};});}

  /* ---- date helpers (local, TZ-safe) ---- */
  function parseISO(s){var p=s.split("-");return new Date(+p[0],+p[1]-1,+p[2]);}
  function toISO(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
  function addDays(s,n){var d=parseISO(s);d.setDate(d.getDate()+n);return toISO(d);}
  function weekStart(s){var d=parseISO(s);d.setDate(d.getDate()-d.getDay());return toISO(d);}
  function weekdayIdx(s){return parseISO(s).getDay();}
  function fmtLong(s){var d=parseISO(s);return WEEKDAYS[d.getDay()]+", "+MONTHS[d.getMonth()]+" "+d.getDate()+", "+d.getFullYear();}
  function fmtRange(ws){
    var a=parseISO(ws),b=parseISO(addDays(ws,6));
    var left=MONTHS[a.getMonth()]+" "+a.getDate();
    var right=(a.getMonth()===b.getMonth())?b.getDate():(MONTHS[b.getMonth()]+" "+b.getDate());
    return left+" – "+right;
  }

  /* ---- seed data ---- */
  function E(pri,sec,rating){
    function mk(x){return {t:x[0],e:x[1],a:x[2],done:(x[3]!==undefined?x[3]:(x[2]!==""&&x[2]!=null))};}
    return {
      priorities: pri.map(mk),
      secondary: sec.map(mk),
      reflection:{rating:rating||"",note:""}
    };
  }
  var entries = normEntries(opts.data.entries || {});
  // Upgrade any saved days from the old priorities/secondary shape to one + tasks.
  function normEntries(entries){ Object.keys(entries).forEach(function(d){
    var en=entries[d]; if(!en) return;
    if(en.priorities){
      var tk=(en.priorities.slice(1)||[]).concat(en.secondary||[]);
      if(!tk.some(function(x){return x&&x.t;})) tk=[blank(),blank(),blank()];
      entries[d]={ one:en.priorities[0]||blank(), tasks:tk, reflection:en.reflection||{rating:"",note:""} };
    } else {
      if(!en.one) en.one=blank();
      if(!en.tasks) en.tasks=[];
      if(!en.reflection) en.reflection={rating:"",note:""};
    }
  }); return entries; }

  /* ---- app state ---- */
  var state = {
    view: "today",          /* today | day | journal | goals | profile */
    activeDate: TODAY,
    openWeeks: {},
    openMonths: {},
    move: null,             /* {g,i} of the task being rescheduled */
    catDel: null,           /* category id pending delete confirmation */
    summaryPeriod: "week",  /* journal summary scope: week | month | ytd */
    weekOffset: 0,          /* journal top week stepper: 0=this week, +n=future */
    dayOffset: 0,           /* Today tab: 0 = today, 1 = tomorrow, -1 = yesterday (tap the day chip to cycle) */
    profilePage: null,      /* Profile sub-page: null hub | account | motivation | categories */
    overrideRest: {},       /* dates where the user chose to plan despite it being a rest day */
    onboard: { done:false, dismissed:false },  /* install-to-home-screen card; gate on a new-user flag in the real build */
    installSheet: false,    /* iOS / fallback instructions modal */
    showPw: false,
    user: opts.data.user,
    quotes: opts.data.quotes,
    categories: (opts.data.categories && opts.data.categories.length)? opts.data.categories : cloneCats(DEFAULT_CATS),
    goalCategories: (opts.data.goalCategories && opts.data.goalCategories.length)? opts.data.goalCategories : cloneCats(DEFAULT_GOAL_CATS),
    goals: Array.isArray(opts.data.goals)? opts.data.goals : [],
    goalCatDel: null,        /* goal-category id pending delete confirmation */
    goalsDoneOpen: {},       /* per-area: is the Done section expanded */
    goalEdit: null,          /* {cat,id,title,note} while adding a goal */
    goalOpen: null,          /* goal id whose detail page is open */
    goalMove: null,          /* task id showing the move-to-day options */
    goalDelConfirm: false    /* detail page: confirming goal deletion */
  };
  function restIdx(){ return (state.user.restDay==null||state.user.restDay==="") ? -1 : +state.user.restDay; }
  function isRestDay(date){ var r=restIdx(); return r>=0 && weekdayIdx(date)===r; }

  /* ---- install-to-home-screen (PWA) detection ---- */
  var pwa = { deferred:null };
  function isStandalone(){
    try{ return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone===true; }
    catch(e){ return false; }
  }
  function platform(){
    var ua=navigator.userAgent||navigator.vendor||"";
    if(/iPad|iPhone|iPod/.test(ua) && !window.MSStream) return "ios";
    if(/Android/i.test(ua)) return "android";
    return "other";
  }
  function uaStr(){ return navigator.userAgent||navigator.vendor||""; }
  function isIos(){ return /iPad|iPhone|iPod/.test(uaStr()) && !window.MSStream; }
  /* On iOS every browser is WebKit but only Safari reliably supports Add to Home Screen.
     CriOS=Chrome, FxiOS=Firefox, EdgiOS=Edge, OPiOS=Opera. */
  function isIosNonSafari(){ return isIos() && /CriOS|FxiOS|EdgiOS|OPiOS/.test(uaStr()); }
  function pwaDismiss(){ try{ localStorage.setItem("otj_install_dismissed","1"); }catch(e){} state.onboard.dismissed=true; }

  function getEntry(date){
    if(!entries[date]){
      entries[date] = { one:blank(), tasks:[blank(),blank(),blank()], reflection:{rating:"",note:""} };
    }
    return entries[date];
  }
  function blank(){return {t:"",e:"",a:"",done:false,cat:""};}
  function num(v){var n=parseFloat(v);return isNaN(n)?0:n;}
  function allItems(en){ return (en&&en.tasks) ? [en.one].concat(en.tasks) : []; }
  function totals(entry){
    var e=0,a=0;
    allItems(entry).forEach(function(x){e+=num(x.e);a+=num(x.a);});
    return {est:e,act:a};
  }
  function hm(min){return Math.floor(min/60)+"h "+String(Math.round(min%60)).padStart(2,"0")+"m";}
  function hmVar(min){var r=Math.round(min),s=r>0?"+":(r<0?"-":""),a=Math.abs(r);return s+Math.floor(a/60)+"h "+String(a%60).padStart(2,"0")+"m";}
  function dur(min){min=Math.round(min);var h=Math.floor(min/60),m=min%60;return h?(m?h+"h "+m+"m":h+"h"):m+"m";}
  function tint(hex){var x=String(hex).replace("#","");if(x.length===3){x=x[0]+x[0]+x[1]+x[1]+x[2]+x[2];}var r=parseInt(x.substr(0,2),16)||0,g=parseInt(x.substr(2,2),16)||0,b=parseInt(x.substr(4,2),16)||0;return "rgba("+r+","+g+","+b+",0.13)";}
  function catById(id){var cs=state.categories||[];for(var k=0;k<cs.length;k++){if(cs[k].id===id)return cs[k];}return null;}
  function catTag(p){if(!p.cat)return "";var c=catById(p.cat);if(!c)return "";return '<span class="ctag" style="background:'+tint(c.color)+';color:'+c.color+'"><span class="cdot" style="background:'+c.color+'"></span>'+esc(c.name)+'</span>';}
  function catChips(it){var cs=state.categories||[],out="";for(var k=0;k<cs.length;k++){var c=cs[k],sel=(it.cat===c.id);out+='<button class="cchip'+(sel?" sel":"")+'" data-action="set-cat" data-cat="'+c.id+'"'+(sel?(' style="background:'+tint(c.color)+';color:'+c.color+'"'):"")+'><span class="cdot" style="background:'+c.color+'"></span>'+esc(c.name)+'</button>';}return out;}
  function metaInner(p){var ct=catTag(p);var e=parseInt(p.e,10)||0,a=parseInt(p.a,10)||0,ts="";if(e&&a){ts="Est "+dur(e)+" \u00b7 Act "+dur(a);}else if(e){ts="Est "+dur(e);}else if(a){ts="Act "+dur(a);}if(!ct&&!ts)return "";return ct+(ts?'<span class="time">'+ts+'</span>':"");}
  function catRows(items){
    var anyAct=false;
    items.forEach(function(p){ if((parseInt(p.a,10)||0)>0) anyAct=true; });
    var fld=anyAct?"a":"e", map={}, total=0;
    items.forEach(function(p){ var mins=parseInt(p[fld],10)||0; if(mins<=0) return; var c=p.cat?catById(p.cat):null, key=c?c.id:"__none"; if(!(key in map)) map[key]=0; map[key]+=mins; total+=mins; });
    var rows=[];
    for(var key in map){ if(key==="__none") rows.push({name:"Untagged",color:"#B8B3A4",mins:map[key]}); else { var c=catById(key); rows.push({name:c.name,color:c.color,mins:map[key]}); } }
    rows.sort(function(a,b){return b.mins-a.mins;});
    return {rows:rows, total:total, anyAct:anyAct};
  }
  function catBars(rows){
    var max=(rows[0]&&rows[0].mins)||1, h="";
    rows.forEach(function(r){ var pct=Math.max(4,Math.round((r.mins/max)*100)); h+='<div class="brow"><div class="bname"><span class="bdot" style="background:'+r.color+'"></span><span class="bnm">'+esc(r.name)+'</span></div><div class="btrack"><div class="bfill" style="width:'+pct+'%;background:'+r.color+'"></div></div><div class="btime">'+dur(r.mins)+'</div></div>'; });
    return h;
  }
  function catBreakdown(entry){
    var ag=catRows(allItems(entry)); if(ag.total<=0) return "";
    return '<div class="catbreak"><div class="ctitle">'+(ag.anyAct?"Where the time went":"Planned by category")+'</div>'+catBars(ag.rows)+'</div>';
  }
  function periodSummary(){
    var p=state.summaryPeriod||"week", dates=[], label="";
    if(p==="month"){ var mk=TODAY.slice(0,7); Object.keys(entries).forEach(function(d){ if(d.slice(0,7)===mk && !isRestDay(d)) dates.push(d); }); label="This month"; }
    else if(p==="ytd"){ var yr=TODAY.slice(0,4); Object.keys(entries).forEach(function(d){ if(d.slice(0,4)===yr && d<=TODAY && !isRestDay(d)) dates.push(d); }); label="Year to date"; }
    else { var ws=weekStart(TODAY); for(var i=0;i<7;i++){ var d=addDays(ws,i); if(!isRestDay(d)) dates.push(d); } label="This week"; }
    var est=0, act=0, items=[];
    dates.forEach(function(d){ var en=entries[d]; if(!en) return; var tt=totals(en); est+=tt.est; act+=tt.act; items=items.concat(allItems(en)); });
    var ag=catRows(items);
    function seg(val,txt){ return '<button class="seg'+(p===val?" sel":"")+'" data-action="sum-period" data-p="'+val+'">'+txt+'</button>'; }
    var toggle='<div class="segctl">'+seg("week","Week")+seg("month","Month")+seg("ytd","YTD")+'</div>';
    var v=act-est, vcls="", vtxt="-", vsub="-";
    if(act>0){ vcls=(v>0?"over":"under"); vtxt=hmVar(v); vsub=(v>0?"over estimate":v<0?"under estimate":"spot on"); }
    var metrics='<div class="summary">'+
      '<div class="metric"><div class="k">Est. total</div><div class="v">'+hm(est)+'</div><div class="hm">'+Math.round(est)+' min</div></div>'+
      '<div class="metric"><div class="k">Act. total</div><div class="v">'+hm(act)+'</div><div class="hm">'+Math.round(act)+' min</div></div>'+
      '<div class="metric var"><div class="k">Variance</div><div class="v '+vcls+'">'+vtxt+'</div><div class="hm">'+vsub+'</div></div>'+
    '</div>';
    var body = ag.total>0
      ? '<div class="ctitle">'+(ag.anyAct?"Where the time went":"Planned by category")+'</div>'+catBars(ag.rows)
      : '<div class="psempty">Nothing logged for this period yet.</div>';
    return '<div class="psummary"><div class="pshead"><h2>Summary</h2><span class="cap">'+label+'</span></div>'+toggle+metrics+body+'</div>';
  }
  function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;");}

  /* ---- icons ---- */
  var ICON = {
    today:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect class="fillable" x="3.5" y="5.5" width="17" height="15" rx="3.4"/><path d="M3.5 10h17"/><path d="M8 3.3v3.3M16 3.3v3.3"/><rect x="12.6" y="12.7" width="4.7" height="4.7" rx="1.3" fill="currentColor" stroke="none"/></svg>',
    journal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect class="fillable" x="4.5" y="4" width="15" height="16" rx="2.6"/><path d="M8 9h8M8 12.5h8M8 16h5"/></svg>',
    guide:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1.05" fill="currentColor" stroke="none"/></svg>',
    goals:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.4v17.2"/><path class="fillable" d="M6 4.6h11.4l-2.7 4 2.7 4H6z"/></svg>',
    profile:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle class="fillable" cx="12" cy="8" r="3.9"/><path class="fillable" d="M5 20a7 7 0 0 1 14 0"/></svg>',
    back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14.5 5.5 8 12l6.5 6.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18" stroke-linecap="round"/></svg>',
    plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5.5v13M5.5 12h13" stroke-linecap="round"/></svg>',
    chev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 9.5 12 15l6-5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    eye:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    eyeoff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 4l16 16" stroke-linecap="round"/><path d="M9.5 9.7A2.6 2.6 0 0 0 12 14.5M6.5 6.9C3.9 8.4 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.5 0 2.8-.3 3.9-.8M17.5 15.2c2-1.4 4-3.2 4-3.2S18 5.5 12 5.5c-.6 0-1.2.1-1.7.2"/></svg>',
    check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M5 12.5l4.3 4.3L19 7.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    move:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12h11" stroke-linecap="round"/><path d="M12 7.5l4.5 4.5-4.5 4.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 5.5v13" stroke-linecap="round"/></svg>',
    grip:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
    dots:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
    moon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 14.4A8 8 0 1 1 9.6 4 6.5 6.5 0 0 0 20 14.4z" stroke-linejoin="round"/></svg>',
    share:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3.5v11" stroke-linecap="round"/><path d="M8.4 7 12 3.4 15.6 7" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 10.5H6A1.5 1.5 0 0 0 4.5 12v6.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V12A1.5 1.5 0 0 0 18 10.5h-1.5" stroke-linecap="round"/></svg>'
  };

  /* ============ install-to-home-screen card ============ */
  function markMini(){ return '<div class="mm"><div class="mmw"><span class="mmhl"></span><span class="mm-top"></span></div><div class="mm-l"></div><div class="mm-l short"></div></div>'; }

  function renderInstallCard(){
    if(state.onboard.done || state.onboard.dismissed || isStandalone()) return "";
    var primary = pwa.deferred
      ? '<button class="ic-btn primary" data-action="pwa-install">Install</button>'
      : '<button class="ic-btn primary" data-action="pwa-how">How to install</button>';
    return '<div class="installcard">'+
      '<button class="ic-x" data-action="pwa-dismiss" aria-label="Dismiss">'+ICON.x+'</button>'+
      '<div class="ic-top">'+
        '<div class="miniicon">'+markMini()+'</div>'+
        '<div class="ic-txt"><div class="ic-title">Add One Thing to your home screen</div>'+
        '<div class="ic-sub">One tap to your day. No app store needed.</div></div>'+
      '</div>'+
      '<div class="ic-actions">'+primary+'<button class="ic-btn" data-action="pwa-dismiss">Not now</button></div>'+
    '</div>';
  }

  function istep(n,html){ return '<div class="istep"><div class="n">'+n+'</div><div class="t">'+html+'</div></div>'; }
  function installSheetHTML(){
    var glyph='<span class="shareico">'+ICON.share+'</span>';
    var title, sub, steps, copy="";
    if(isIosNonSafari()){
      title="Open in Safari to install";
      sub="Add to Home Screen works in Safari. Open this page in Safari, then add it.";
      steps=istep(1,'Tap the <strong>\u00b7\u00b7\u00b7</strong> menu in the top-right')+
            istep(2,'Tap <strong>Open in Safari</strong>')+
            istep(3,'In Safari, tap '+glyph+' Share, then <strong>Add to Home Screen</strong>');
      copy='<button class="copylink" data-action="pwa-copy">Copy this page\u2019s link</button>';
    } else if(isIos()){
      title="Install on iPhone";
      sub="Add One Thing to your home screen for one-tap access.";
      steps=istep(1,'Tap the '+glyph+' <strong>Share</strong> button at the bottom of Safari')+
            istep(2,'Scroll and tap <strong>Add to Home Screen</strong>')+
            istep(3,'Tap <strong>Add</strong> in the top-right');
    } else {
      title="Install the app";
      sub="Look for the install icon in your browser address bar, or use the menu to add it.";
      steps=istep(1,'Open your browser menu')+
            istep(2,'Choose <strong>Install</strong> or <strong>Add to Home Screen</strong>');
    }
    return '<div class="sheet-wrap"><div class="sheet-bd" data-action="pwa-sheet-close"></div>'+
      '<div class="sheet" role="dialog" aria-label="Install instructions">'+
        '<div class="ic-modal-icon">'+markMini()+'</div>'+
        '<div class="ic-modal-title">'+title+'</div>'+
        '<div class="ic-modal-sub">'+sub+'</div>'+
        steps+copy+
        '<button class="gotit" data-action="pwa-sheet-close">Got it</button>'+
        '<button class="skip" data-action="pwa-skip">Skip for now</button>'+
      '</div></div>';
  }

  /* ============ render: REST DAY ============ */
  function renderRestDay(date){
    var d=parseISO(date);
    var h="";
    if(state.view==="day"){
      h+='<div class="topbar"><button class="iconbtn" data-action="back" aria-label="Back to journal">'+ICON.back+'</button><h1>Day detail</h1></div>';
    }
    /* Today tab: keep the day chip on a rest day too, so tapping always keeps cycling */
    var _rchip=(state.view==="today")?dayChip(date):"";
    h+='<div class="dayhead"><div class="dayrow1"><div class="dayname">'+WEEKDAYS[d.getDay()]+_rchip+'<span class="restchip">Rest day</span></div>'+sigMark()+'</div>';
    h+='<div class="daydate">'+MONTHS[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear()+'</div></div>';
    h+='<div class="restscreen"><div class="restmoon">'+ICON.moon+'</div>';
    h+='<div class="restbig">Your day of rest</div>';
    h+='<div class="restsub">No work planned today. Step back, recharge, and come back sharper tomorrow.</div>';
    h+='<button class="restplan" data-action="plan-rest" data-date="'+date+'">Plan anyway</button></div>';
    return h;
  }

  /* ============ render: DAY (today + archived day detail) ============ */
  /* Today tab day chip: tap cycles Today -> Tomorrow -> Yesterday -> Today */
  function dayChip(date){
    var lbl=(date===TODAY)?"Today":(date===addDays(TODAY,1)?"Tomorrow":(date===addDays(TODAY,-1)?"Yesterday":"Today"));
    return '<button class="todaychip'+(date!==TODAY?" ahead":"")+'" data-action="toggle-tomorrow" aria-label="Showing '+lbl+'. Tap to switch day.">'+lbl+'</button>';
  }
  function renderDay(date){
    var entry=getEntry(date);
    var isToday=(date===TODAY);
    var quote=state.quotes[weekdayIdx(date)];
    var d=parseISO(date);
    var t=totals(entry);
    var h="";

    if(isRestDay(date) && !state.overrideRest[date]) return renderRestDay(date);

    if(state.view==="day"){
      h+='<div class="topbar"><button class="iconbtn" data-action="back" aria-label="Back to journal">'+ICON.back+'</button><h1>Day detail</h1></div>';
    }

    h+='<div class="dayhead">';
    var _chip=(state.view==="today")?dayChip(date):(isToday?'<span class="todaychip">Today</span>':"");
    h+='<div class="dayrow1"><div class="dayname">'+WEEKDAYS[d.getDay()]+_chip+'</div>'+sigMark()+'</div>';
    h+='<div class="daydate">'+MONTHS[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear()+'</div>';
    h+='</div>';
    if(isRestDay(date)){
      h+='<div class="restbanner">'+ICON.moon+'<span>Rest day, planning anyway.</span><button data-action="mark-rest" data-date="'+date+'">Mark as rest</button></div>';
    }

    /* install-to-home-screen prompt for new users, pinned above the plan */
    if(isToday) h+=renderInstallCard();

    /* hero: The ONE Thing */
    h+=heroCard(entry.one);

    /* unified task list (no priority/secondary split) */
    h+='<div class="tasklist">';
    if(entry.tasks.length===0){
      h+='<div class="emptyrow">No tasks yet. Add one below.</div>';
    } else {
      entry.tasks.forEach(function(p,i){ h+=taskRow("task",i,p,i); });
    }
    h+='</div>';
    h+='<button class="addbtn" data-action="add-task">'+ICON.plus+' Add task</button>';

    /* daily quote, sits between the plan and the time totals */
    if(!isRestDay(date) && quote && quote.q){
      h+='<div class="dayquote"><span class="qmk"></span><p class="dq">“'+esc(quote.q)+'”</p>'+(quote.a?'<p class="dqa">'+esc(quote.a)+'</p>':'')+'</div>';
    }

    /* summary */
    var v=t.act-t.est, vcls="",vtxt="-";
    if(t.act>0){ vcls=(v>0?"over":"under"); vtxt=hmVar(v); }
    h+='<div class="summary">';
    h+='<div class="metric"><div class="k">Est. total</div><div class="v" id="tot-est">'+hm(t.est)+'</div><div class="hm">'+Math.round(t.est)+' min</div></div>';
    h+='<div class="metric"><div class="k">Act. total</div><div class="v" id="tot-act">'+hm(t.act)+'</div><div class="hm">'+Math.round(t.act)+' min</div></div>';
    h+='<div class="metric var"><div class="k">Variance</div><div class="v '+vcls+'" id="tot-var">'+vtxt+'</div><div class="hm">'+(t.act>0?(v>0?'over estimate':v<0?'under estimate':'spot on'):'-')+'</div></div>';
    h+='</div>';
    h+=catBreakdown(entry);

    /* reflection */
    h+='<div class="reflect"><h3>Did I allocate my time well today?</h3><div class="ratings">';
    [["yes","On target"],["close","Close"],["off","Off, adjust"]].forEach(function(r){
      h+='<button data-action="rate" data-r="'+r[0]+'" aria-pressed="'+(entry.reflection.rating===r[0])+'">'+r[1]+'</button>';
    });
    h+='</div><textarea data-action="note" placeholder="What ran long or short? One note to estimate better tomorrow.">'+esc(entry.reflection.note)+'</textarea></div>';

    /* goal */
    h+='<div class="goal"><div class="big">Get the right things done</div><div class="small">Thinking is the job. We are the producers of knowledge, creative ideas, and information.</div></div>';

    return h;
  }
  function timeRow(g,i,p){
    return '<div class="timerow">'+
      '<span class="tlabel">Est</span><input class="t-time" data-g="'+g+'" data-i="'+i+'" data-f="e" type="number" min="0" step="5" inputmode="numeric" value="'+esc(p.e)+'" placeholder="–" aria-label="Estimated minutes">'+
      '<span class="tlabel">Act</span><input class="t-time act" data-g="'+g+'" data-i="'+i+'" data-f="a" type="number" min="0" step="5" inputmode="numeric" value="'+esc(p.a)+'" placeholder="–" aria-label="Actual minutes">'+
      '<span class="unit">min</span>'+
    '</div>';
  }
  /* ---- Hero card: The ONE Thing ---- */
  function heroCard(p){
    return '<div class="hero'+(p.done?" done":"")+'">'+
      '<div class="cardactions"><button class="icoact" data-action="open-task" data-g="one" data-i="0" aria-label="Task options">'+ICON.dots+'</button></div>'+
      '<span class="onelabel">The ONE Thing</span>'+
      '<div class="hero-main">'+
        '<button class="check'+(p.done?" on":"")+'" data-action="toggle-done" data-g="one" data-i="0" aria-pressed="'+(!!p.done)+'" aria-label="Mark complete">'+ICON.check+'</button>'+
        '<div class="hero-body"><textarea class="t-input" rows="1" data-g="one" data-i="0" data-f="t" placeholder="The task that makes everything else easier…">'+esc(p.t)+'</textarea><div class="tmeta" data-meta="one:0">'+metaInner(p)+'</div></div>'+
      '</div>'+
      '<div class="dropcue">Release to set as the One Thing</div>'+
    '</div>';
  }
  /* ---- Compact task row ---- */
  function taskRow(g,i,p,rowIdx){
    var ph = "Task…";
    var actions='<div class="rowactions">'+
      '<button class="icoact" data-action="open-task" data-g="'+g+'" data-i="'+i+'" aria-label="Task options">'+ICON.dots+'</button>'+
    '</div>';
    return '<div class="trow'+(p.done?" done":"")+(rowIdx%2?" alt":"")+'" data-i="'+i+'">'+
      '<span class="grip" aria-hidden="true">'+ICON.grip+'</span>'+
      '<button class="check'+(p.done?" on":"")+'" data-action="toggle-done" data-g="'+g+'" data-i="'+i+'" aria-pressed="'+(!!p.done)+'" aria-label="Mark complete">'+ICON.check+'</button>'+
      '<div class="trow-body">'+
        '<div class="trow-line">'+
          '<textarea class="t-input" rows="1" data-g="'+g+'" data-i="'+i+'" data-f="t" placeholder="'+ph+'">'+esc(p.t)+'</textarea>'+
          actions+
        '</div>'+
        '<div class="tmeta" data-meta="'+g+':'+i+'">'+metaInner(p)+'</div>'+
      '</div>'+
    '</div>';
  }

  /* ============ estimation-accuracy stats ============ */
  /* Per-task accuracy = min(est,act)/max(est,act): symmetric, 0..1, no blow-ups.
     A task only counts once it has BOTH an estimate and an actual. */
  function periodStats(dates){
    var accs=[], est=0, act=0;
    dates.forEach(function(d){
      var entry=entries[d]; if(!entry) return;
      allItems(entry).forEach(function(x){
        var e=num(x.e), a=num(x.a);
        if(e>0 && a>0){ accs.push(Math.min(e,a)/Math.max(e,a)); est+=e; act+=a; }
      });
    });
    if(!accs.length) return null;
    var acc=accs.reduce(function(s,v){return s+v;},0)/accs.length;
    return {acc:acc, n:accs.length, est:est, act:act, bias:act-est};
  }
  function pct(a){return Math.round(a*100);}
  function sparkline(series){
    if(series.length<2) return '';
    var w=132,h=38,pad=5,n=series.length;
    var vals=series.map(function(s){return s.acc;});
    var lo=Math.max(0,Math.min.apply(null,vals)-0.04), hi=Math.min(1,Math.max.apply(null,vals)+0.04);
    if(hi-lo<0.1){lo=Math.max(0,lo-0.05);hi=Math.min(1,hi+0.05);}
    var pts=series.map(function(s,i){
      return [pad+i*(w-2*pad)/(n-1), h-pad-((s.acc-lo)/(hi-lo))*(h-2*pad)];
    });
    var d=pts.map(function(p,i){return (i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1);}).join(' ');
    var dir=series[n-1].acc-series[n-2].acc;
    var col=dir>0?'var(--good)':dir<0?'var(--over)':'var(--ink-soft)';
    var last=pts[n-1];
    return '<svg class="spark" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" aria-hidden="true">'+
      '<path d="'+d+'" fill="none" stroke="#D7D2C2" stroke-width="1.4"/>'+
      '<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'+
      '<circle cx="'+last[0].toFixed(1)+'" cy="'+last[1].toFixed(1)+'" r="3" fill="'+col+'"/></svg>';
  }
  function deltaPill(cur,prev,unit){
    if(prev==null) return '';
    var d=pct(cur)-pct(prev), u=(Math.abs(d)===1?'pt':unit);
    if(d>0) return '<span class="delta up">▲ '+d+' '+u+'</span>';
    if(d<0) return '<span class="delta down">▼ '+Math.abs(d)+' '+u+'</span>';
    return '<span class="delta flat">±0</span>';
  }
  function trendCard(series){
    if(!series.length) return '';
    var latest=series[series.length-1], note;
    var deltaHtml='';
    if(series.length>=2){
      var prev=series[series.length-2], d=pct(latest.acc)-pct(prev.acc);
      deltaHtml=deltaPill(latest.acc,prev.acc,'pts');
      note=d>0?'Your estimates are getting sharper.':d<0?'Estimates slipped a little lately.':'Holding steady, consistent estimates.';
    } else { note='Keep logging to see your trend take shape.'; }
    return '<div class="trendcard"><div class="trendtop">'+
      '<div><div class="tk">Estimating accuracy</div><div class="tv">'+pct(latest.acc)+'%'+deltaHtml+'</div></div>'+
      sparkline(series)+'</div><div class="tnote">'+note+'</div></div>';
  }
  function monthSummary(stats,prevAcc){
    var bias=Math.round(stats.bias);
    var tend = bias>0?('Runs long +'+bias+'m'):bias<0?('Runs short '+bias+'m'):'On the dot';
    var dcls='', dtxt='First month';
    if(prevAcc!=null){
      var d=pct(stats.acc)-pct(prevAcc);
      dcls = d>0?'up':d<0?'down':'';
      dtxt = (d>0?'▲ '+d:d<0?'▼ '+Math.abs(d):'±0')+(Math.abs(d)===1?' pt':' pts');
    }
    return '<div class="msum">'+
      '<div class="it"><div class="k">Accuracy</div><div class="v">'+pct(stats.acc)+'%</div></div>'+
      '<div class="it"><div class="k">Tendency</div><div class="v">'+tend+'</div></div>'+
      '<div class="it"><div class="k">vs prev</div><div class="v '+dcls+'">'+dtxt+'</div></div>'+
    '</div>';
  }

  /* ============ render: JOURNAL (current week + month/year archive) ============ */
  function renderJournal(){
    var curWS=weekStart(TODAY);
    var h='<div class="topbar"><h1>Journal</h1><span class="sub">'+Object.keys(entries).length+' entries</span>'+sigMark()+'</div><div class="pad" style="padding-top:0">';

    /* week navigator: this week and forward (past lives in the Archive below) */
    var _woff=state.weekOffset||0;
    var _viewWS=addDays(curWS,_woff*7);
    var _wlab=_woff===0?"This week":(_woff===1?"Next week":"In "+_woff+" weeks");
    var _pIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>';
    var _nIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
    h+='<div class="weeknav"><button class="wnav'+(_woff<=0?" off":"")+'" data-action="week-prev" aria-label="Previous week"'+(_woff<=0?" disabled":"")+'>'+_pIco+'</button>'+
       '<div class="wlabel"><div class="wl1">'+_wlab+'</div><div class="wl2">'+fmtRange(_viewWS)+'</div></div>'+
       '<button class="wnav" data-action="week-next" aria-label="Next week">'+_nIco+'</button></div>';
    h+=weekCard(_viewWS,true,true);

    /* archive: past days grouped Year > Month, with week dividers inside */
    var pastDates=Object.keys(entries).filter(function(d){return d<curWS;}).sort().reverse();
    if(pastDates.length){
      var months={}, order=[];
      pastDates.forEach(function(d){var mk=d.slice(0,7); if(!months[mk]){months[mk]=[];order.push(mk);} months[mk].push(d);});

      /* monthly accuracy series (chronological) + each month's previous-month accuracy */
      var chrono=order.slice().reverse(), statByMonth={}, prevAccByMonth={}, last=null, series=[];
      chrono.forEach(function(mk){
        var st=periodStats(months[mk]); statByMonth[mk]=st;
        prevAccByMonth[mk]=last;
        if(st){ series.push({mk:mk,acc:st.acc}); last=st.acc; }
      });

      h+='<div class="sec-head" style="padding-left:0;margin-top:26px"><h2>Archive</h2><span class="cap">'+order.length+' month'+(order.length>1?'s':'')+'</span></div>';
      h+=trendCard(series);

      var lastYear=null;
      order.forEach(function(mk,idx){
        var yr=mk.slice(0,4);
        if(yr!==lastYear){ h+='<div class="yeardiv">'+yr+'</div>'; lastYear=yr; }
        if(state.openMonths[mk]===undefined) state.openMonths[mk]=(idx===0); /* newest month open */
        h+=monthCard(mk,months[mk],state.openMonths[mk],statByMonth[mk],prevAccByMonth[mk]);
      });
    }
    h+=periodSummary();
    h+='</div>';
    return h;
  }
  function weekLabel(ws){var d=parseISO(ws);return "Week of "+MONTHS[d.getMonth()]+" "+d.getDate();}
  function monthCard(mk,dates,expanded,stats,prevAcc){
    var mi=+mk.slice(5,7)-1, act=0;
    dates.forEach(function(d){act+=totals(entries[d]).act;});
    var meta=dates.length+' day'+(dates.length>1?'s':'')+(act>0?' · '+hm(act):'')+(stats?' · '+pct(stats.acc)+'%':'');

    /* group this month's days by week so each divider can show week accuracy */
    var weeks=[], wmap={};
    dates.forEach(function(d){var ws=weekStart(d); if(!wmap[ws]){wmap[ws]=[];weeks.push(ws);} wmap[ws].push(d);});
    var body=(expanded&&stats)?monthSummary(stats,prevAcc):'';
    weeks.forEach(function(ws){
      var wd=wmap[ws], wst=periodStats(wd);
      body+='<div class="weekdiv">'+weekLabel(ws)+(wst?'<span class="wkacc"> · '+pct(wst.acc)+'% acc</span>':'')+'</div>';
      wd.forEach(function(d){ body+=dayRow(d,entries[d],totals(entries[d])); });
    });

    var h='<div class="weekcard">';
    h+='<button class="weekhead" data-action="toggle-month" data-mk="'+mk+'" aria-expanded="'+expanded+'">'+
       '<span class="wname">'+MONTHS[mi]+'</span><span class="wmeta">'+meta+'</span><span class="chev">'+ICON.chev+'</span></button>';
    if(expanded) h+='<div class="daylist">'+body+'</div>';
    h+='</div>';
    return h;
  }
  function weekCard(ws,isCur,expanded){
    var trackedAct=0, days="";
    for(var i=0;i<7;i++){
      var date=addDays(ws,i);
      if(isRestDay(date)) continue;   /* rest day isn't a journal day */
      var entry=entries[date];
      var t=entry?totals(entry):{est:0,act:0};
      trackedAct+=t.act;
      days+=dayRow(date,entry,t);
    }
    var meta=trackedAct>0?hm(trackedAct)+" tracked":"-";
    var h='<div class="weekcard'+(isCur?' cur':'')+'">';
    if(isCur){
      h+='<div class="daylist">'+days+'</div>';
    }else{
      h+='<button class="weekhead" data-action="toggle-week" data-ws="'+ws+'" aria-expanded="'+expanded+'">'+
         '<span class="wname">'+fmtRange(ws)+'</span><span class="wmeta">'+meta+'</span><span class="chev">'+ICON.chev+'</span></button>';
      if(expanded) h+='<div class="daylist">'+days+'</div>';
    }
    h+='</div>';
    return h;
  }
  function dayRow(date,entry,t){
    var d=parseISO(date), isToday=(date===TODAY), isFuture=(date>TODAY);
    var head=(entry&&entry.one&&entry.one.t)?esc(entry.one.t):"";
    var chip="";
    if(isFuture){ chip='<span class="chip future">·</span>'; }
    else if(entry&&t.act>0){
      var v=t.act-t.est, cls=v>0?"over":"under", txt=hm(t.act)+(v>0?" · +"+Math.round(v)+"m":v<0?" · "+Math.round(v)+"m":"");
      chip='<span class="chip '+cls+'">'+txt+'</span>';
    } else if(entry){ chip='<span class="chip plan">Planned</span>'; }
    else { chip='<span class="chip future">-</span>'; }

    var items = allItems(entry).filter(function(p){return p.t;});
    var done = items.filter(function(p){return p.done;}).length;
    var sub = entry ? (items.length ? done+" of "+items.length+" done" : "No tasks") : (isFuture?"Upcoming":"No entry");
    return '<div class="dayrow'+(isToday?' today':'')+'" data-action="open-day" data-date="'+date+'">'+
      '<div class="ddate">'+WD_SHORT[d.getDay()]+'<b>'+d.getDate()+'</b></div>'+
      '<div class="dtitle"><div class="h'+(head?'':' empty')+'">'+(head||"No plan yet")+'</div><div class="s">'+sub+'</div></div>'+
      chip+'</div>';
  }

  /* ============ render: GUIDE ============ */
  function renderGuide(){
    var steps=[
      ["Plan the night before","At the end of each day, spend 5–10 minutes writing tomorrow's ONE Thing and your tasks. Sit down the next morning already knowing what matters."],
      ["Estimate first","While you plan, fill the <span class=\"mark\">Estimated</span> minutes for each task. Most of us are poor at this, which is exactly why you practice it."],
      ["Track the actual","The next day, record the <span class=\"mark\">Actual</span> time each task took. The gap between estimated and actual is how you get sharper."],
      ["Line up with goals","Make sure your ONE Thing and your tasks ladder up to the bigger goals you've set for yourself."],
      ["Make it yours","Adjust anything here that doesn't fit how you work. The journal serves you, not the other way around."]
    ];
    var h='<div class="topbar"><button class="iconbtn" data-action="profile-back" aria-label="Back to profile">'+ICON.back+'</button><h1>Guide</h1></div><div class="guide">';
    h+='<p class="intro">A simple loop: plan tonight, estimate, then track what actually happened. Repeat, and your sense of time gets reliable.</p>';
    steps.forEach(function(s,i){
      h+='<div class="step"><div class="n">'+(i+1)+'</div><div class="body"><h4>'+s[0]+'</h4><p>'+s[1]+'</p></div></div>';
    });
    h+='<div class="books"><div class="k">Recommended reading</div>'+
       '<div class="b">The Effective Executive <span>by Peter Drucker</span></div>'+
       '<div class="b">The ONE Thing <span>by Gary Keller</span></div></div>';
    h+='</div>';
    return h;
  }

  /* ============ render: PROFILE ============ */
  function renderProfile(){
    var p=state.profilePage;
    if(p==="account") return profileAccount();
    if(p==="motivation") return profileMotivation();
    if(p==="categories") return profileCategories();
    if(p==="goalcats") return profileGoalCats();
    if(p==="guide") return renderGuide();
    return profileHub();
  }

  function hubRow(page,tcls,icon,title,sub,chev){
    return '<button class="prow" data-action="profile-page" data-page="'+page+'">'+
      '<span class="ptile '+tcls+'">'+icon+'</span>'+
      '<span class="pmt"><b>'+title+'</b><span>'+esc(sub)+'</span></span>'+
      '<span class="pchev">'+chev+'</span>'+
    '</button>';
  }

  function profileHub(){
    var u=state.user;
    var initials=u.name.split(/\s+/).map(function(w){return w[0];}).slice(0,2).join("").toUpperCase();
    var qIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 7h4v4c0 2.2-1.3 3.4-3.4 4M14 7h4v4c0 2.2-1.3 3.4-3.4 4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var cIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 6.5h16M4 12h16M4 17.5h10" stroke-linecap="round"/></svg>';
    var gcIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7.5 11 4l9 3.5M4 7.5v9L11 20l9-3.5v-9M4 7.5 11 11m9-3.5L11 11m0 0v9" stroke-linejoin="round"/></svg>';
    var chevR='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 5.5 15.5 12 9 18.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var nCat=state.categories.length;
    var nGCat=(state.goalCategories||[]).length;
    var h='<div class="topbar"><h1>Profile</h1>'+sigMark()+'</div><div class="profile">';
    h+='<div class="avatar">'+esc(initials||"?")+'</div>';
    h+='<div class="pname">'+esc(u.name)+'</div>'+(u.title?'<div class="prole">'+esc(u.title)+'</div>':'');
    h+='<div class="pmenu">';
    h+=hubRow("account","t-acct",ICON.profile,"Account","Name, email, phone, rest day",chevR);
    h+=hubRow("motivation","t-quote",qIco,"Daily motivation","A quote for each weekday",chevR);
    h+=hubRow("categories","t-cat",cIco,"Task categories",nCat+" categor"+(nCat===1?"y":"ies"),chevR);
    h+=hubRow("goalcats","t-goalcat",gcIco,"Goal Categories",nGCat+" area"+(nGCat===1?"":"s"),chevR);
    h+=hubRow("guide","t-guide",ICON.guide,"Guide","How the One Thing method works",chevR);
    h+='</div>';
    h+='<button class="signout" data-action="signout">Sign out</button>';
    h+='</div>';
    return h;
  }

  function profileSubTop(title){
    return '<div class="topbar"><button class="iconbtn" data-action="profile-back" aria-label="Back to profile">'+ICON.back+'</button><h1>'+title+'</h1></div>';
  }

  function profileAccount(){
    var u=state.user;
    var h=profileSubTop("Account")+'<div class="profile">';
    h+=field("name","Full name","text",u.name);
    h+=field("title",'Title <span class="opt">optional</span>',"text",u.title||"");
    h+='<div class="field"><label>Email</label><div class="inwrap"><input type="email" value="'+esc(u.email)+'" disabled></div></div>';
    h+=field("phone","Phone","tel",u.phone);
    h+='<div class="field"><label>Password</label><div class="inwrap"><input type="password" value="********" disabled></div><p class="fieldnote">To change your password, sign out and use Forgot password.</p></div>';
    h+='<div class="field"><label>Rest day <span class="opt">optional</span></label><div class="inwrap"><select data-uf2="restDay">';
    h+='<option value=""'+(u.restDay===""?" selected":"")+'>No rest day, full 7-day week</option>';
    WEEKDAYS.forEach(function(w,i){ h+='<option value="'+i+'"'+(u.restDay===String(i)?" selected":"")+'>'+w+'</option>'; });
    h+='</select></div><p class="fieldnote">On your rest day the journal skips planning, hides the day, and shows no quote.</p></div>';
    h+='<button class="savebtn" data-action="save-profile">Save changes</button>';
    h+='</div>';
    return h;
  }

  function profileMotivation(){
    var h=profileSubTop("Daily motivation")+'<div class="profile">';
    h+='<p class="qintro">A quote for each day of the week. These are yours to start, so make them your own.</p>';
    h+='<div class="qhead page"><button class="qreset" data-action="reset-quotes">Reset to defaults</button></div>';
    var rIdx=restIdx();
    state.quotes.forEach(function(qt,i){
      if(i===rIdx){
        h+='<div class="qedit rest"><div class="qday">'+WEEKDAYS[i]+'</div><div class="qrest">'+ICON.moon+'Rest day, no quote needed</div></div>';
        return;
      }
      h+='<div class="qedit">'+
        '<div class="qday">'+WEEKDAYS[i]+'</div>'+
        '<textarea class="q-input" rows="1" data-q="'+i+'" data-qf="q" placeholder="Quote…">'+esc(qt.q)+'</textarea>'+
        '<input class="qattr" data-q="'+i+'" data-qf="a" value="'+esc(qt.a)+'" placeholder="Attribution (optional)">'+
      '</div>';
    });
    h+='</div>';
    return h;
  }

  function profileCategories(){
    var h=profileSubTop("Task categories")+'<div class="profile">';
    h+='<p class="cintro">Tag tasks by type. Add, rename, recolor, or remove. These are yours.</p>';
    h+='<div class="catlist">';
    state.categories.forEach(function(c){
      if(state.catDel===c.id){
        h+='<div class="catedit catconfirm"><span class="cdot" style="background:'+c.color+'"></span><span class="cclabel">Remove \u201c'+esc(c.name)+'\u201d?</span><button class="cyes" data-action="del-cat" data-cat="'+c.id+'">Remove</button><button class="cno" data-action="cancel-del-cat">Keep</button></div>';
        return;
      }
      h+='<div class="catedit">'+
        '<input type="color" class="catswatch" data-catf="color" data-cat="'+c.id+'" value="'+esc(c.color)+'" aria-label="Color">'+
        '<input type="text" class="catname" data-catf="name" data-cat="'+c.id+'" value="'+esc(c.name)+'" placeholder="Category name">'+
        '<button class="catdel" data-action="ask-del-cat" data-cat="'+c.id+'" aria-label="Remove">'+ICON.x+'</button>'+
      '</div>';
    });
    h+='</div>';
    h+='<button class="addcat" data-action="add-cat">'+ICON.plus+' Add category</button>';
    h+='</div>';
    return h;
  }
  function field(key,label,type,val){
    return '<div class="field"><label>'+label+'</label><div class="inwrap">'+
      '<input data-uf="'+key+'" type="'+type+'" value="'+esc(val)+'"></div></div>';
  }

  /* ============ render: GOALS ============ */
  function renderGoals(){
    var cats=state.goalCategories||[];
    var h='<div class="topbar"><h1>Goals</h1>'+sigMark()+'</div>';
    if(!cats.length){
      h+='<div class="goalsempty"><p>Goals are grouped by your areas. Add an area first, then list your goals under it.</p><button class="gadd" data-action="goto-goalcats">'+ICON.plus+' Set up Goal Categories</button></div>';
      return h;
    }
    h+='<p class="gintro">What you are working toward, grouped by area. Tap the circle to mark a goal done.</p>';
    cats.forEach(function(c){
      var all=(state.goals||[]).filter(function(g){return g.cat===c.id;});
      var active=all.filter(function(g){return !g.done;});
      var done=all.filter(function(g){return g.done;});
      var editingHere=state.goalEdit && state.goalEdit.cat===c.id;
      h+='<div class="gcat">';
      var _docIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/></svg>';
      var _planBtn=c.plan? '<button class="plan has" data-action="plan-open" data-cat="'+c.id+'">'+_docIco+'Plan</button>' : '<button class="plan none" data-action="plan-add" data-cat="'+c.id+'">'+ICON.plus+'Plan</button>';
      h+='<div class="gcathead"><span class="gcatdot" style="background:'+c.color+'"></span><span class="gcatname">'+esc(c.name)+'</span>'+_planBtn+'</div>';
      h+='<div class="gcatcount">'+done.length+' / '+all.length+' done</div>';
      h+='<div class="goals">';
      active.forEach(function(g){ h+=goalRow(g,false); });
      h+='</div>';
      if(editingHere && state.goalEdit.id===null){ h+=goalEditor(null); }
      else { h+='<button class="gadd" data-action="goal-add" data-cat="'+c.id+'">'+ICON.plus+' Add a goal</button>'; }
      if(done.length){
        var open=!!state.goalsDoneOpen[c.id];
        h+='<button class="gdone-toggle'+(open?' open':'')+'" data-action="goal-done-toggle" data-cat="'+c.id+'"><span>Done ('+done.length+')</span>'+ICON.chev+'</button>';
        if(open){
          h+='<div class="goals done">';
          done.forEach(function(g){ h+=goalRow(g,true); });
          h+='</div>';
        }
      }
      h+='</div>';
    });
    return h;
  }

  function goalRow(g,isDone){
    var note=g.note? '<div class="gnote">'+esc(g.note)+'</div>':'';
    var nt=(g.tasks||[]).filter(function(t){return (t.title||"").trim();}).length;
    var chip=nt? '<span class="gtaskchip">'+nt+' task'+(nt===1?'':'s')+'</span>':'';
    return '<div class="goalrow'+(isDone?' done':'')+'" data-id="'+g.id+'">'+
      '<button class="gcheck'+(isDone?' on':'')+'" data-action="goal-done" data-id="'+g.id+'" aria-label="Toggle done">'+ICON.check+'</button>'+
      '<div class="gmain" data-action="goal-open" data-id="'+g.id+'"><div class="gtitle">'+esc(g.title)+'</div>'+note+chip+'</div>'+
      '<span class="gopen" data-action="goal-open" data-id="'+g.id+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>'+
    '</div>';
  }

  function goalEditor(id){
    var ge=state.goalEdit||{title:"",note:""};
    var delBtn=id? '<button class="gdel" data-action="goal-del" data-id="'+id+'">Delete</button>':'';
    return '<div class="goaledit">'+
      '<input class="gtitle-in" data-goalf="title" value="'+esc(ge.title||"")+'" placeholder="Goal title">'+
      '<textarea class="gnote-in" data-goalf="note" rows="2" placeholder="Notes (optional)">'+esc(ge.note||"")+'</textarea>'+
      '<div class="goaledit-actions">'+delBtn+'<span class="spacer"></span><button class="gcancel" data-action="goal-cancel">Cancel</button><button class="gsave" data-action="goal-save">Save</button></div>'+
    '</div>';
  }

  /* ============ render: GOAL DETAIL (tasks + move to a day) ============ */
  function renderGoalDetail(id){
    var g=(state.goals||[]).filter(function(x){return x.id===id;})[0];
    if(!g){ state.goalOpen=null; return renderGoals(); }
    var ar=(state.goalCategories||[]).filter(function(c){return c.id===g.cat;})[0];
    var dayIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2.4"/><path d="M4 9.5h16M12 12.5v5M9.5 15l2.5 2.5 2.5-2.5"/></svg>';
    var h='<div class="topbar"><button class="iconbtn" data-action="goal-close" aria-label="Back to goals">'+ICON.back+'</button><h1>Goal</h1></div>';
    h+='<div class="gdetail">';
    if(ar){ h+='<div class="gdarea"><span class="gcatdot" style="background:'+ar.color+'"></span>'+esc(ar.name)+'</div>'; }
    h+='<div class="gdhead"><button class="gcheck big'+(g.done?' on':'')+'" data-action="goal-done" data-id="'+g.id+'" aria-label="Toggle done">'+ICON.check+'</button><input class="gdtitle" data-gof="title" data-go="'+g.id+'" value="'+esc(g.title)+'" placeholder="Goal title"></div>';
    h+='<textarea class="gdnote" data-gof="note" data-go="'+g.id+'" rows="2" placeholder="Notes (optional)">'+esc(g.note||"")+'</textarea>';
    h+='<div class="gdtaskhead">Tasks</div>';
    h+='<div class="gdtasks">';
    var tasks=g.tasks||[];
    if(!tasks.length){ h+='<p class="gdtaskempty">No tasks yet. Add the steps that move this goal forward, then send them to a day when you are ready to work on them.</p>'; }
    tasks.forEach(function(tk){
      h+='<div class="gdtask'+(tk.done?' done':'')+'">';
      h+='<button class="scheck'+(tk.done?' on':'')+'" data-action="goal-task-done" data-task="'+tk.id+'" aria-label="Toggle done">'+ICON.check+'</button>';
      h+='<input class="gdtaskin" data-gtf="title" data-gt="'+tk.id+'" value="'+esc(tk.title)+'" placeholder="Task">';
      h+='<button class="gmovebtn" data-action="goal-move" data-task="'+tk.id+'" aria-label="Move to a day">'+dayIco+'</button>';
      h+='<button class="gtdel" data-action="goal-task-del" data-task="'+tk.id+'" aria-label="Delete task">'+ICON.x+'</button>';
      h+='</div>';
      if(state.goalMove===tk.id){
        h+='<div class="movepop"><div class="mq">Move to which day?</div><div class="mrow"><button class="mbtn" data-action="goal-move-pick" data-task="'+tk.id+'" data-when="today">Today</button><button class="mbtn" data-action="goal-move-pick" data-task="'+tk.id+'" data-when="tomorrow">Tomorrow</button><label class="mbtn cal">Pick a date<input type="date" data-gmdate="'+tk.id+'"></label></div><button class="mcancel" data-action="goal-move-cancel">Cancel</button></div>';
      }
    });
    h+='</div>';
    h+='<button class="gdaddtask" data-action="goal-task-add">'+ICON.plus+' Add task</button>';
    if(state.goalDelConfirm){
      h+='<div class="gddelrow"><span class="gddelq">Delete this goal and its tasks?</span><button class="gddelyes" data-action="goal-del" data-id="'+g.id+'">Delete</button><button class="gddelno" data-action="goal-del-cancel">Keep</button></div>';
    } else {
      h+='<button class="gddelbtn" data-action="goal-del-ask">Delete goal</button>';
    }
    h+='</div>';
    return h;
  }

  function moveGoalTaskToDate(taskId, dateISO){
    var g=(state.goals||[]).filter(function(x){return x.id===state.goalOpen;})[0]; if(!g||!g.tasks) return;
    var task=g.tasks.filter(function(t){return t.id===taskId;})[0]; if(!task) return;
    var title=(task.title||"").trim();
    if(!title){ state.goalMove=null; render(true); showToast("Name the task first"); return; }
    var entry=getEntry(dateISO), slot=-1;
    for(var i=0;i<entry.tasks.length;i++){ if(!(entry.tasks[i].t||"").trim()){ slot=i; break; } }
    if(slot>=0){ entry.tasks[slot]={t:title,e:"",a:"",done:false,cat:""}; }
    else { entry.tasks=entry.tasks.concat([{t:title,e:"",a:"",done:false,cat:""}]); }
    markDirty(dateISO);
    g.tasks=g.tasks.filter(function(t){return t.id!==taskId;});
    scheduleSave();
    state.goalMove=null; render(true);
    var lbl=(dateISO===TODAY)?"today":((dateISO===addDays(TODAY,1))?"tomorrow":parseISO(dateISO).toLocaleDateString(undefined,{month:"short",day:"numeric"}));
    showToast("Moved to "+lbl);
  }

  /* ============ category plan PDF (upload + inline viewer) ============ */
  var _planOpen=null, _pdfjs=null;
  function ensurePdfjs(){
    if(_pdfjs) return Promise.resolve(_pdfjs);
    return Promise.all([ import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url") ]).then(function(res){
      var lib=res[0]; lib.GlobalWorkerOptions.workerSrc=res[1].default; _pdfjs=lib; return lib;
    });
  }
  function pickPlanPdf(catId){
    if(!opts.planApi){ showToast("PDF storage is not set up yet"); return; }
    var inp=document.createElement("input"); inp.type="file"; inp.accept="application/pdf,.pdf";
    inp.onchange=function(){ var f=inp.files&&inp.files[0]; if(f) doUploadPlan(catId,f); };
    inp.click();
  }
  function doUploadPlan(catId,file){
    if(!opts.planApi){ showToast("PDF storage is not set up yet"); return; }
    var name=file.name||"plan.pdf";
    if(file.type!=="application/pdf" && !/\.pdf$/i.test(name)){ showToast("Please choose a PDF file"); return; }
    if(file.size>10*1024*1024){ showToast("That PDF is over 10 MB"); return; }
    showToast("Uploading plan\u2026");
    opts.planApi.upload(catId,file).then(function(){
      var cat=(state.goalCategories||[]).filter(function(c){return c.id===catId;})[0];
      if(cat){ cat.plan={name:name,size:file.size,at:new Date().toISOString()}; if(_saveT){ clearTimeout(_saveT); _saveT=null; } flushSave(); }
      render(true);
      if(_planOpen===catId){ refreshPlanBar(catId); renderPlanPdf(catId); }
      showToast("Plan uploaded");
    }).catch(function(){ render(true); showToast("Upload failed. Try again."); });
  }
  function openPlan(catId){
    var cat=(state.goalCategories||[]).filter(function(c){return c.id===catId;})[0];
    if(!cat||!cat.plan){ return; }
    closePlan();
    _planOpen=catId;
    var ov=document.createElement("div"); ov.className="planviewer"; ov.id="planviewer";
    ov.innerHTML='<div class="vbar"><button class="x" data-pa="plan-close" aria-label="Close">'+ICON.x+'</button><div class="vmeta"><div class="vt">'+esc(cat.name)+' \u00b7 Plan</div><div class="vf">'+esc(cat.plan.name||"Plan.pdf")+'</div></div><button class="more" data-pa="plan-menu" aria-label="More">'+ICON.dots+'</button></div><div class="planmenu" id="planmenu" hidden><button data-pa="plan-replace">Replace PDF</button><button class="rm" data-pa="plan-remove">Remove plan</button></div><div class="vscroll"><div id="planpages"><div class="planloading">Loading plan\u2026</div></div></div>';
    (screen.parentNode||root).appendChild(ov);
    ov.addEventListener("click",onPlanClick);
    renderPlanPdf(catId);
  }
  function onPlanClick(e){
    var t=e.target.closest("[data-pa]"); if(!t) return;
    var pa=t.dataset.pa;
    if(pa==="plan-close"){ closePlan(); }
    else if(pa==="plan-menu"){ var m=document.getElementById("planmenu"); if(m) m.hidden=!m.hidden; }
    else if(pa==="plan-replace"){ var c=_planOpen; var m2=document.getElementById("planmenu"); if(m2) m2.hidden=true; pickPlanPdf(c); }
    else if(pa==="plan-remove"){ doRemovePlan(_planOpen); }
  }
  function closePlan(){ var ov=document.getElementById("planviewer"); if(ov){ ov.removeEventListener("click",onPlanClick); ov.remove(); } _planOpen=null; }
  function refreshPlanBar(catId){ var ov=document.getElementById("planviewer"); if(!ov) return; var cat=(state.goalCategories||[]).filter(function(c){return c.id===catId;})[0]; var vf=ov.querySelector(".vf"); if(vf&&cat&&cat.plan) vf.textContent=cat.plan.name||"Plan.pdf"; }
  function doRemovePlan(catId){
    if(opts.planApi) opts.planApi.remove(catId).catch(function(){});
    var cat=(state.goalCategories||[]).filter(function(c){return c.id===catId;})[0];
    if(cat){ delete cat.plan; if(_saveT){ clearTimeout(_saveT); _saveT=null; } flushSave(); }
    closePlan(); render(true); showToast("Plan removed");
  }
  function renderPlanPdf(catId){
    var host=document.getElementById("planpages"); if(!host) return;
    host.innerHTML='<div class="planloading">Loading plan\u2026</div>';
    var _buf=null;
    opts.planApi.load(catId).then(function(blob){ return blob.arrayBuffer(); }).then(function(buf){ _buf=buf; return ensurePdfjs(); }).then(function(lib){
      return lib.getDocument({data:_buf}).promise;
    }).then(function(pdf){
      host.innerHTML="";
      var cw=host.clientWidth||300, dpr=window.devicePixelRatio||1;
      var chain=Promise.resolve();
      var make=function(pn){ return function(){ return pdf.getPage(pn).then(function(page){
        var v1=page.getViewport({scale:1}), scale=cw/v1.width;
        var vp=page.getViewport({scale:scale*dpr});
        var cv=document.createElement("canvas"); cv.className="planpage";
        cv.width=Math.floor(vp.width); cv.height=Math.floor(vp.height);
        cv.style.width=cw+"px"; cv.style.height=Math.floor(cw*v1.height/v1.width)+"px";
        host.appendChild(cv);
        return page.render({canvasContext:cv.getContext("2d"),viewport:vp}).promise;
      }); }; };
      for(var p=1;p<=pdf.numPages;p++){ chain=chain.then(make(p)); }
      return chain;
    }).catch(function(){ var hh=document.getElementById("planpages"); if(hh) hh.innerHTML='<div class="planloading">Could not load this PDF.</div>'; });
  }

  /* ============ render: GOAL CATEGORIES (profile sub-page) ============ */
  function profileGoalCats(){
    var h=profileSubTop("Goal Categories")+'<div class="profile">';
    h+='<p class="cintro">Your big areas, like companies or life lanes. Goals on the Goals tab get grouped under these. Add, rename, recolor, or remove.</p>';
    h+='<div class="catlist">';
    (state.goalCategories||[]).forEach(function(c){
      if(state.goalCatDel===c.id){
        h+='<div class="catedit catconfirm"><span class="cdot" style="background:'+c.color+'"></span><span class="cclabel">Remove \u201c'+esc(c.name)+'\u201d?</span><button class="cyes" data-action="del-goalcat" data-gcat="'+c.id+'">Remove</button><button class="cno" data-action="cancel-del-goalcat">Keep</button></div>';
        return;
      }
      h+='<div class="catedit">'+
        '<input type="color" class="catswatch" data-gcatf="color" data-gcat="'+c.id+'" value="'+esc(c.color)+'" aria-label="Color">'+
        '<input type="text" class="catname" data-gcatf="name" data-gcat="'+c.id+'" value="'+esc(c.name)+'" placeholder="Area name">'+
        '<button class="catdel" data-action="ask-del-goalcat" data-gcat="'+c.id+'" aria-label="Remove">'+ICON.x+'</button>'+
      '</div>';
    });
    h+='</div>';
    h+='<button class="addcat" data-action="add-goalcat">'+ICON.plus+' Add area</button>';
    h+='</div>';
    return h;
  }

  /* ============ bottom nav ============ */
  function renderNav(){
    var active = (state.view==="day")?"journal":state.view;
    var items=[["today","Today"],["journal","Journal"],["goals","Goals"],["profile","Profile"]];
    return items.map(function(it){
      var on=active===it[0];
      return '<button class="navitem" data-action="nav" data-view="'+it[0]+'" aria-current="'+on+'">'+
        ICON[it[0]]+'<span class="navlabel">'+it[1]+'</span><span class="navmark"></span></button>';
    }).join("");
  }

  /* ============ mount ============ */
  var screen=root.querySelector(".screen");
  var nav=root.querySelector(".bottomnav");
  var sheet=root.querySelector(".sheet-host");
  var app=root;
  var _saveT=null, _dirty={};
  function markDirty(d){ if(d) _dirty[d]=true; scheduleSave(); }
  function scheduleSave(){ if(_saveT) clearTimeout(_saveT); _saveT=setTimeout(flushSave,600); }
  /* Saving: one save at a time; a failed save puts its days back in the queue, shows a
     "not saved" bar and retries (2s, 4s, 8s ... up to 30s, and right away when back online). */
  var _saving=false, _flushAgain=false, _retryT=null, _retryN=0, _saveFailed=false;
  var saveBar=document.createElement("div"); saveBar.className="savebar"; saveBar.setAttribute("role","status"); saveBar.hidden=true;
  root.appendChild(saveBar);
  function setSaveBar(on){
    if(!on){ saveBar.hidden=true; saveBar.innerHTML=""; return; }
    var off=(typeof navigator!=="undefined" && navigator.onLine===false);
    saveBar.innerHTML='<span>'+(off?"You're offline. Your changes will save when you're back online.":"Your last changes haven't saved yet. Retrying…")+'</span>'+(off?"":'<button type="button" data-savebar="retry">Retry now</button>');
    saveBar.hidden=false;
  }
  saveBar.addEventListener("click",function(e){ if(e.target.closest("[data-savebar]")){ clearTimeout(_retryT); _retryT=null; flushSave(); } });
  function hasPending(){ return !!(_saveT || _saving || _saveFailed || Object.keys(_dirty).length); }
  function flushSave(){
    if(_saveT){ clearTimeout(_saveT); } _saveT=null; if(!opts.onChange) return;
    if(_saving){ _flushAgain=true; return; }
    if(_retryT){ clearTimeout(_retryT); _retryT=null; }
    var dates=Object.keys(_dirty), ents={};
    dates.forEach(function(d){ ents[d]=entries[d]; }); _dirty={};
    _saving=true;
    var p; try{ p=opts.onChange({entries:ents, user:state.user, quotes:state.quotes, categories:state.categories, goalCategories:state.goalCategories, goals:state.goals}); }catch(err){ p=Promise.reject(err); }
    Promise.resolve(p).then(function(){
      _saving=false; _retryN=0;
      if(_saveFailed){ _saveFailed=false; setSaveBar(false); showToast("All changes saved"); }
      if(_flushAgain || Object.keys(_dirty).length){ _flushAgain=false; flushSave(); }
    }, function(){
      _saving=false; _flushAgain=false;
      dates.forEach(function(d){ _dirty[d]=true; });
      _saveFailed=true; setSaveBar(true);
      _retryN++;
      var wait=Math.min(30000, 2000*Math.pow(2,_retryN-1));
      _retryT=setTimeout(function(){ _retryT=null; flushSave(); }, wait);
    });
  }

  function render(keepScroll){
    var sc=screen.scrollTop, v=state.view, body="";
    if(v==="today"){ var _td=state.dayOffset?addDays(TODAY,state.dayOffset):TODAY; state.activeDate=_td; body=renderDay(_td); }
    else if(v==="day"){ body=renderDay(state.activeDate); }
    else if(v==="journal"){ body=renderJournal(); }
    else if(v==="goals"){ body = state.goalOpen ? renderGoalDetail(state.goalOpen) : renderGoals(); }
    else if(v==="profile"){ body=renderProfile(); }
    screen.innerHTML = body + brandFooter();
    nav.innerHTML=renderNav();
    renderSheet();
    sizeTaskFields();
    requestAnimationFrame(sizeTaskFields);
    setTimeout(sizeTaskFields, 160);
    screen.scrollTop = keepScroll ? sc : 0;
  }
  function sigMark(){ return '<img class="brandsig" src="'+SIG+'" alt="Ralph Richardson">'; }
  function brandFooter(){
    return '<div class="appfoot"><div class="fname">One Thing Journal</div>'+
      'Brought to you by <a href="https://listwithralph.com" class="flink">ListWithRalph.com</a>'+
      '<div class="fsub">Helping you finish what matters most.</div></div>';
  }

  function autosize(el){ if(el.clientWidth<80) return; el.style.height="auto"; el.style.height=el.scrollHeight+"px"; }
  function sizeTaskFields(){ screen.querySelectorAll("textarea.t-input, textarea.q-input").forEach(autosize); }

  function updateMeta(g,i){
    var entry=getEntry(state.activeDate);
    var p = g==="one" ? entry.one : (entry.tasks[i]||null);
    if(!p) return;
    var el=screen.querySelector('.tmeta[data-meta="'+g+':'+i+'"]');
    if(el) el.innerHTML=metaInner(p);
  }
  function updateTotals(){
    var entry=getEntry(state.activeDate), t=totals(entry);
    var el;
    if(el=screen.querySelector("#tot-est")){el.textContent=hm(t.est);el.parentNode.querySelector(".hm").textContent=Math.round(t.est)+" min";}
    if(el=screen.querySelector("#tot-act")){el.textContent=hm(t.act);el.parentNode.querySelector(".hm").textContent=Math.round(t.act)+" min";}
    if(el=screen.querySelector("#tot-var")){
      var v=t.act-t.est, cls="", txt="-", sub="-";
      if(t.act>0){ cls=(v>0?"over":"under"); txt=hmVar(v); sub=(v>0?"over estimate":v<0?"under estimate":"spot on"); }
      el.className="v "+cls; el.textContent=txt; el.parentNode.querySelector(".hm").textContent=sub;
    }
  }

  /* ---- move sheet ---- */
  function shortDate(s){var d=parseISO(s);return WD_SHORT[d.getDay()]+", "+MONTHS[d.getMonth()]+" "+d.getDate();}
  function renderSheet(){
    if(state.installSheet){ sheet.innerHTML=installSheetHTML(); return; }
    if(!state.move){ sheet.innerHTML=""; return; }
    var m=state.move, src=getEntry(state.activeDate);
    var item=(m.g==="one"?src.one:src.tasks[m.i])||{t:""};
    var isOne=(m.g==="one");
    function q(label,date){return '<button class="qbtn" data-action="move-to" data-date="'+date+'">'+label+'<span class="d">'+shortDate(date)+'</span></button>';}
    var TIME_OPTS=[15,30,45,60,90,120,150,180,210,240,270,300,330,360,390,420,450,480];
    function durLabel(mn){ var h=Math.floor(mn/60),mm=mn%60; return h===0?(mm+" min"):(mm===0?(h+" hr"):(h+" hr "+mm+" min")); }
    function timeIn(f,lab,cls){
      var raw=item[f], cur=(raw===""||raw==null)?"":String(raw); if(cur==="0") cur="";
      var opts='<option value="">Set time</option>', have=false;
      for(var k=0;k<TIME_OPTS.length;k++){ var v=String(TIME_OPTS[k]), s=(v===cur); if(s) have=true; opts+='<option value="'+v+'"'+(s?' selected':'')+'>'+durLabel(TIME_OPTS[k])+'</option>'; }
      if(cur!=="" && !have) opts+='<option value="'+esc(cur)+'" selected>'+esc(cur)+' min</option>';
      return '<div class="ptime"><span class="plab">'+lab+'</span><div class="pin"><select class="t-sel'+(cls||"")+'" data-g="'+m.g+'" data-i="'+m.i+'" data-f="'+f+'" aria-label="'+lab+' time">'+opts+'</select></div></div>';
    }
    var del = isOne ? '' :
      (m.confirmDelete
        ? '<div class="delconfirm"><span>Delete this task?</span><div class="delrow"><button class="delyes" data-action="do-delete">Delete</button><button class="delno" data-action="cancel-delete">Keep</button></div></div>'
        : '<button class="paneldel" data-action="ask-delete">'+ICON.x+' Delete task</button>');
    sheet.innerHTML='<div class="sheet-wrap"><div class="sheet-bd" data-action="panel-close"></div>'+
      '<div class="sheet" role="dialog" aria-label="Task options">'+
        '<h3>'+(isOne?'The ONE Thing':'Task')+'</h3>'+
        '<div class="tasklbl">“'+esc(item.t||"Untitled task")+'”</div>'+
        '<div class="ptimes">'+timeIn("e","Estimated","")+timeIn("a","Actual"," act")+'</div>'+
        '<div class="pcatlabel">Category</div><div class="cchips">'+catChips(item)+'</div>'+
        '<div class="psec">Move to another day</div>'+
        '<div class="qrow">'+q("Tomorrow",addDays(state.activeDate,1))+q("In 2 days",addDays(state.activeDate,2))+q("Next week",addDays(state.activeDate,7))+'</div>'+
        '<div class="datepick"><label>Pick a date</label><input type="date" value="'+addDays(state.activeDate,1)+'" data-action="move-date"></div>'+
        del+
        '<button class="cancel" data-action="panel-close">Close</button>'+
      '</div></div>';
  }
  function doMove(targetDate){
    var m=state.move; if(!m||!targetDate){ state.move=null; render(true); return; }
    var src=getEntry(state.activeDate);
    var item=(m.g==="one"?src.one:src.tasks[m.i]); if(!item){ state.move=null; render(true); return; }
    var moved={t:item.t,e:item.e,a:"",done:false};   /* carry plan + estimate, reset actual */
    if(m.g==="one"){ src.one=blank(); }                /* clear the ONE Thing on this day */
    else { src.tasks.splice(m.i,1); }
    getEntry(targetDate).tasks.push(moved);            /* lands as a task on the new day */
    markDirty(state.activeDate); markDirty(targetDate);
    state.move=null;
    render(true);
    showToast("Moved to "+shortDate(targetDate));
  }
  function showToast(msg){
    var ex=app.querySelector(".toast"); if(ex) ex.remove();
    var el=document.createElement("div"); el.className="toast"; el.textContent=msg;
    app.appendChild(el);
    setTimeout(function(){ if(el.parentNode) el.remove(); },1800);
  }

  /* ---- input: text/number fields write to state without re-render ---- */
  function onInput(e){
    var el=e.target;
    if(el.dataset.g){
      var entry=getEntry(state.activeDate);
      var obj=el.dataset.g==="one"?entry.one:entry.tasks[+el.dataset.i];
      if(obj) obj[el.dataset.f]=el.value;
      if(el.dataset.f==="e"||el.dataset.f==="a") updateTotals();
      else if(el.tagName==="TEXTAREA") autosize(el);
    } else if(el.dataset.uf){
      state.user[el.dataset.uf]=el.value;
    } else if(el.dataset.q!==undefined){
      state.quotes[+el.dataset.q][el.dataset.qf]=el.value;
      if(el.tagName==="TEXTAREA") autosize(el);
    } else if(el.dataset.catf){
      var _cs=state.categories||[];
      for(var _k=0;_k<_cs.length;_k++){ if(_cs[_k].id===el.dataset.cat){ _cs[_k][el.dataset.catf]=el.value; break; } }
    } else if(el.dataset.gcatf){
      var _gcs=state.goalCategories||[];
      for(var _gk=0;_gk<_gcs.length;_gk++){ if(_gcs[_gk].id===el.dataset.gcat){ _gcs[_gk][el.dataset.gcatf]=el.value; break; } }
    } else if(el.dataset.goalf){
      if(state.goalEdit) state.goalEdit[el.dataset.goalf]=el.value;
      if(el.tagName==="TEXTAREA") autosize(el);
    } else if(el.dataset.gtf){
      var _gg=(state.goals||[]).filter(function(g){return g.id===state.goalOpen;})[0];
      if(_gg&&_gg.tasks){ for(var _gi=0;_gi<_gg.tasks.length;_gi++){ if(_gg.tasks[_gi].id===el.dataset.gt){ _gg.tasks[_gi][el.dataset.gtf]=el.value; break; } } }
    } else if(el.dataset.gof){
      var _gh=(state.goals||[]).filter(function(g){return g.id===el.dataset.go;})[0];
      if(_gh){ _gh[el.dataset.gof]=el.value; if(el.tagName==="TEXTAREA") autosize(el); }
    } else if(el.dataset.action==="note"){
      getEntry(state.activeDate).reflection.note=el.value;
    }
    if(el.dataset.g||el.dataset.action==="note") markDirty(state.activeDate);
    else if(el.dataset.uf||el.dataset.q!==undefined||el.dataset.catf||el.dataset.gcatf||el.dataset.gtf||el.dataset.gof) scheduleSave();
  }
  screen.addEventListener("input",onInput);
  sheet.addEventListener("input",onInput);

  /* ---- clicks: shared across screen + sheet ---- */
  function onClick(e){
    if(Date.now()-_dragEndAt<350) return;
    var t=e.target.closest("[data-action]"); if(!t) return;
    var a=t.dataset.action;
    if(a==="add-task"){ getEntry(state.activeDate).tasks.push(blank()); markDirty(state.activeDate); render(true);
      var ins=screen.querySelectorAll('[data-g="task"][data-f="t"]'); if(ins.length) ins[ins.length-1].focus(); }
    else if(a==="rm-task"){ getEntry(state.activeDate).tasks.splice(+t.dataset.i,1); markDirty(state.activeDate); render(true); }
    else if(a==="toggle-done"){
      var entry=getEntry(state.activeDate);
      var item=(t.dataset.g==="one"?entry.one:entry.tasks[+t.dataset.i]);
      item.done=!item.done;
      var card=t.closest(".hero,.trow,.card"); card.classList.toggle("done",item.done);
      t.classList.toggle("on",item.done); t.setAttribute("aria-pressed",item.done); markDirty(state.activeDate);
    }
    else if(a==="open-task"){ state.move={g:t.dataset.g,i:+t.dataset.i,confirmDelete:false}; render(true); }
    else if(a==="set-cat"){ var dm=state.move; if(dm){ var en=getEntry(state.activeDate); var it=(dm.g==="one"?en.one:en.tasks[dm.i]); if(it){ it.cat=(it.cat===t.dataset.cat?"":t.dataset.cat); markDirty(state.activeDate); } } render(true); }
    else if(a==="move-to"){ doMove(t.dataset.date); }
    else if(a==="panel-close"){ state.move=null; render(true); }
    else if(a==="ask-delete"){ if(state.move) state.move.confirmDelete=true; render(true); }
    else if(a==="cancel-delete"){ if(state.move) state.move.confirmDelete=false; render(true); }
    else if(a==="do-delete"){ var dm=state.move; if(dm&&dm.g==="task"){ getEntry(state.activeDate).tasks.splice(dm.i,1); markDirty(state.activeDate); } state.move=null; render(true); showToast("Task deleted"); }
    else if(a==="pwa-install"){
      if(pwa.deferred){ pwa.deferred.prompt(); pwa.deferred.userChoice.then(function(c){ if(c&&c.outcome==="accepted") state.onboard.done=true; pwa.deferred=null; render(true); }); }
      else { state.installSheet=true; render(true); }
    }
    else if(a==="pwa-how"){ state.installSheet=true; render(true); }
    else if(a==="pwa-sheet-close"){ state.installSheet=false; render(true); }
    else if(a==="pwa-skip"){ state.installSheet=false; pwaDismiss(); render(true); }
    else if(a==="pwa-copy"){ try{ navigator.clipboard && navigator.clipboard.writeText(location.href); }catch(e){} showToast("Link copied"); }
    else if(a==="pwa-dismiss"){ pwaDismiss(); render(true); }
    else if(a==="rate"){
      var en=getEntry(state.activeDate);
      en.reflection.rating = (en.reflection.rating===t.dataset.r)?"":t.dataset.r;
      t.parentNode.querySelectorAll("button").forEach(function(b){b.setAttribute("aria-pressed", b.dataset.r===en.reflection.rating);}); markDirty(state.activeDate);
    }
    else if(a==="back"){ state.view="journal"; render(); }
    else if(a==="open-day"){ state.activeDate=t.dataset.date; state.view="day"; render(); }
    else if(a==="toggle-tomorrow"){ state.dayOffset=(state.dayOffset===0?1:(state.dayOffset===1?-1:0)); render(); }
    else if(a==="profile-page"){ state.profilePage=t.dataset.page; render(); }
    else if(a==="profile-back"){ state.profilePage=null; render(); }
    else if(a==="toggle-week"){ var ws=t.dataset.ws; state.openWeeks[ws]=!state.openWeeks[ws]; render(true); }
    else if(a==="toggle-month"){ var mk=t.dataset.mk; state.openMonths[mk]=!state.openMonths[mk]; render(true); }
    else if(a==="sum-period"){ state.summaryPeriod=t.dataset.p; render(true); }
    else if(a==="week-prev"){ if((state.weekOffset||0)>0){ state.weekOffset=(state.weekOffset||0)-1; render(true); } }
    else if(a==="week-next"){ state.weekOffset=(state.weekOffset||0)+1; render(true); }
    else if(a==="toggle-pw"){ state.showPw=!state.showPw; render(true); }
    else if(a==="save-profile"){ scheduleSave(); t.classList.add("done"); t.textContent="Saved ✓"; setTimeout(function(){t.classList.remove("done");t.textContent="Save changes";},1400); }
    else if(a==="plan-rest"){ state.overrideRest[t.dataset.date]=true; render(true); }
    else if(a==="mark-rest"){ delete state.overrideRest[t.dataset.date]; render(true); }
    else if(a==="reset-quotes"){ state.quotes=cloneQuotes(DEFAULT_QUOTES); scheduleSave(); render(true); showToast("Quotes reset to defaults"); }
    else if(a==="add-cat"){ var nc={id:"c"+Date.now().toString(36),name:"New category",color:"#5A5750"}; state.categories=(state.categories||[]).concat([nc]); scheduleSave(); render(true); var ci=screen.querySelector('input[data-catf="name"][data-cat="'+nc.id+'"]'); if(ci){ ci.focus(); ci.select(); } }
    else if(a==="ask-del-cat"){ state.catDel=t.dataset.cat; render(true); }
    else if(a==="cancel-del-cat"){ state.catDel=null; render(true); }
    else if(a==="del-cat"){ var cid=t.dataset.cat; state.categories=(state.categories||[]).filter(function(c){return c.id!==cid;}); state.catDel=null; scheduleSave(); render(true); showToast("Category removed"); }
    else if(a==="add-goalcat"){ var ng={id:"gc"+Date.now().toString(36),name:"New area",color:"#2C4A87"}; state.goalCategories=(state.goalCategories||[]).concat([ng]); scheduleSave(); render(true); var gci=screen.querySelector('input[data-gcatf="name"][data-gcat="'+ng.id+'"]'); if(gci){ gci.focus(); gci.select(); } }
    else if(a==="ask-del-goalcat"){ state.goalCatDel=t.dataset.gcat; render(true); }
    else if(a==="cancel-del-goalcat"){ state.goalCatDel=null; render(true); }
    else if(a==="del-goalcat"){ var gcid=t.dataset.gcat; state.goalCategories=(state.goalCategories||[]).filter(function(c){return c.id!==gcid;}); state.goals=(state.goals||[]).filter(function(g){return g.cat!==gcid;}); state.goalCatDel=null; scheduleSave(); render(true); showToast("Area removed"); }
    else if(a==="goto-goalcats"){ state.view="profile"; state.profilePage="goalcats"; render(); }
    else if(a==="plan-add"){ pickPlanPdf(t.dataset.cat); }
    else if(a==="plan-open"){ openPlan(t.dataset.cat); }
    else if(a==="goal-add"){ state.goalEdit={cat:t.dataset.cat,id:null,title:"",note:""}; render(true); var gin=screen.querySelector('.goaledit [data-goalf="title"]'); if(gin) gin.focus(); }
    else if(a==="goal-open"){ state.goalOpen=t.dataset.id; state.goalMove=null; state.goalDelConfirm=false; render(true); }
    else if(a==="goal-close"){ var _gc=(state.goals||[]).filter(function(g){return g.id===state.goalOpen;})[0]; if(_gc&&_gc.tasks){ var _b=_gc.tasks.length; _gc.tasks=_gc.tasks.filter(function(tk){return (tk.title||"").trim();}); if(_gc.tasks.length!==_b) scheduleSave(); } state.goalOpen=null; state.goalMove=null; state.goalDelConfirm=false; render(true); }
    else if(a==="goal-task-add"){ var _ga=(state.goals||[]).filter(function(g){return g.id===state.goalOpen;})[0]; if(_ga){ if(!_ga.tasks) _ga.tasks=[]; var _ntk={id:"gt"+Date.now().toString(36),title:"",done:false}; _ga.tasks=_ga.tasks.concat([_ntk]); scheduleSave(); render(true); var _tin=screen.querySelector('input[data-gt="'+_ntk.id+'"]'); if(_tin) _tin.focus(); } }
    else if(a==="goal-task-done"){ var _gt=(state.goals||[]).filter(function(g){return g.id===state.goalOpen;})[0]; if(_gt&&_gt.tasks){ var _tk=_gt.tasks.filter(function(tk){return tk.id===t.dataset.task;})[0]; if(_tk){ _tk.done=!_tk.done; scheduleSave(); render(true); } } }
    else if(a==="goal-task-del"){ var _gx=(state.goals||[]).filter(function(g){return g.id===state.goalOpen;})[0]; if(_gx&&_gx.tasks){ _gx.tasks=_gx.tasks.filter(function(tk){return tk.id!==t.dataset.task;}); if(state.goalMove===t.dataset.task) state.goalMove=null; scheduleSave(); render(true); } }
    else if(a==="goal-move"){ state.goalMove=t.dataset.task; render(true); }
    else if(a==="goal-move-cancel"){ state.goalMove=null; render(true); }
    else if(a==="goal-move-pick"){ var _iso=(t.dataset.when==="tomorrow")?addDays(TODAY,1):TODAY; moveGoalTaskToDate(t.dataset.task, _iso); }
    else if(a==="goal-del-ask"){ state.goalDelConfirm=true; render(true); }
    else if(a==="goal-del-cancel"){ state.goalDelConfirm=false; render(true); }
    else if(a==="goal-cancel"){ state.goalEdit=null; render(true); }
    else if(a==="goal-save"){ var ge=state.goalEdit; if(ge){ var ttl=(ge.title||"").trim(); if(!ttl){ state.goalEdit=null; render(true); } else { if(ge.id){ var ag=(state.goals||[]).filter(function(x){return x.id===ge.id;})[0]; if(ag){ ag.title=ttl; ag.note=ge.note||""; } } else { state.goals=(state.goals||[]).concat([{id:"g"+Date.now().toString(36),cat:ge.cat,title:ttl,note:ge.note||"",done:false}]); } state.goalEdit=null; scheduleSave(); render(true); } } }
    else if(a==="goal-del"){ var gdid=t.dataset.id; state.goals=(state.goals||[]).filter(function(x){return x.id!==gdid;}); state.goalEdit=null; state.goalOpen=null; state.goalDelConfirm=false; scheduleSave(); render(true); showToast("Goal deleted"); }
    else if(a==="goal-done"){ var gtid=t.dataset.id; var tg=(state.goals||[]).filter(function(x){return x.id===gtid;})[0]; if(tg){ tg.done=!tg.done; if(tg.done) state.goalsDoneOpen[tg.cat]=true; scheduleSave(); render(true); } }
    else if(a==="goal-done-toggle"){ var gdc=t.dataset.cat; state.goalsDoneOpen[gdc]=!state.goalsDoneOpen[gdc]; render(true); }
    else if(a==="signout"){ if(opts.onSignOut) opts.onSignOut(); }
  }
  screen.addEventListener("click",onClick);
  screen.addEventListener("change",function(e){
    if(e.target.dataset.uf2==="restDay"){ state.user.restDay=e.target.value; scheduleSave(); render(true); }
    else if(e.target.dataset.gmdate){ if(e.target.value) moveGoalTaskToDate(e.target.dataset.gmdate, e.target.value); }
  });
  sheet.addEventListener("click",onClick);
  sheet.addEventListener("change",function(e){
    if(e.target.dataset.action==="move-date"){ doMove(e.target.value); }
    else if(e.target.dataset.f==="e"||e.target.dataset.f==="a"){ onInput(e); updateMeta(e.target.dataset.g, e.target.dataset.i); }
  });

  nav.addEventListener("click",function(e){
    var t=e.target.closest("[data-action='nav']"); if(!t) return;
    state.move=null; state.installSheet=false; state.catDel=null; state.dayOffset=0; state.profilePage=null; state.goalEdit=null; state.goalCatDel=null; state.goalOpen=null; state.goalMove=null; state.goalDelConfirm=false; state.weekOffset=0; state.view=t.dataset.view; render();
  });

  /* install-to-home-screen wiring */
  state.onboard.done = isStandalone();
  try{ if(localStorage.getItem("otj_install_dismissed")==="1") state.onboard.dismissed=true; }catch(e){}
  function _bip(e){ e.preventDefault(); pwa.deferred=e; if(state.view==="today") render(true); }
  function _ai(){ state.onboard.done=true; pwa.deferred=null; if(state.view==="today") render(true); }
  window.addEventListener("beforeinstallprompt", _bip);
  window.addEventListener("appinstalled", _ai);

  /* ---- drag to reorder tasks (grip handle = instant, long-press on the row = fallback) ----
     Phones were dropping the drag: the browser started scrolling under the finger and sent
     pointercancel. Now a non-passive touchmove blocks that scroll once a drag is live, the grip
     sets touch-action:none, and a stray pointercancel during a live touch drag is ignored until
     the finger actually lifts. */
  var _press=null, _drag=null, _dragEndAt=0, _scrollRAF=0;
  function _isEditing(el){
    var ae=document.activeElement;
    return !!(ae && (ae.tagName==="TEXTAREA"||ae.tagName==="INPUT") && el && (el===ae || ae.contains(el)));
  }
  function _rowDown(e){
    if(_drag) return;
    if(e.pointerType==="mouse" && e.button!==0) return;
    var row=null, list=null, rowSel=null, mode=null, hold=380;
    var grip=e.target.closest(".grip");
    if(state.view==="today" || state.view==="day"){
      if(e.target.closest(".icoact") || e.target.closest(".check")) return;
      row=e.target.closest(".trow"); if(!row) return;
      list=row.parentNode; if(!list || !list.classList.contains("tasklist")) return;
      rowSel=".trow"; mode="task";
    } else if(state.view==="goals"){
      if(state.goalEdit) return;
      if(e.target.closest(".gcheck") || e.target.closest(".goaledit")) return;
      row=e.target.closest(".goalrow"); if(!row) return;
      list=row.parentNode; if(!list || !list.classList.contains("goals")) return;
      rowSel=".goalrow"; mode="goal"; hold=420;
    } else { return; }
    var ps={row:row, list:list, rowSel:rowSel, mode:mode, x:e.clientX, y:e.clientY, id:e.pointerId, type:e.pointerType};
    if(grip){
      /* the grip grabs at once: no hold, no chance for the page to scroll instead */
      e.preventDefault();
      _beginDrag(ps);
      return;
    }
    if(_isEditing(e.target)) return;   /* typing in a task: let text selection work */
    _press=ps;
    _press.timer=setTimeout(function(){ var p=_press; _press=null; if(p) _beginDrag(p); }, hold);
  }
  function _dragTo(y){
    if(!_drag) return;
    _drag.lastY=y;
    _drag.ghost.style.top=(y-_drag.offY)+"px";
    if(_drag.mode==="task" && _drag.hero){
      var hr=_drag.hero.getBoundingClientRect();
      var over=(y>=hr.top && y<=hr.bottom);
      if(over!==_drag.overOne){ _drag.overOne=over; _drag.hero.classList.toggle("dropone",over); }
      if(over) return;
    }
    var before=_rowBefore(y);
    if(before!==_drag.orig && before!==_drag.orig.nextSibling){ _rowFlip(before); }
  }
  function _rowMove(e){
    if(_press && !_drag){
      if(e.pointerId!==_press.id) return;
      var tol=(_press.type==="mouse")?6:14;   /* fingers wobble while holding */
      if(Math.abs(e.clientY-_press.y)>tol || Math.abs(e.clientX-_press.x)>tol){ clearTimeout(_press.timer); _press=null; }
      return;
    }
    if(_drag){ if(e.cancelable) e.preventDefault(); _dragTo(e.clientY); }
  }
  function _touchMove(e){
    /* the key fix for phones: once a drag is live, stop the browser from scrolling */
    if(_drag){
      if(e.cancelable) e.preventDefault();
      var t=e.touches&&e.touches[0]; if(t) _dragTo(t.clientY);
    }
  }
  function _rowUp(){
    if(_press){ clearTimeout(_press.timer); _press=null; }
    if(_drag){ _endDrag(); }
  }
  function _rowCancel(e){
    if(_press){ clearTimeout(_press.timer); _press=null; }
    /* during a touch drag the finger is still down: wait for touchend instead of dropping */
    if(_drag && _drag.type==="touch") return;
    if(_drag){ _endDrag(); }
  }
  function _touchEnd(e){
    if(_drag && _drag.type==="touch" && (!e.touches || e.touches.length===0)) _endDrag();
  }
  function _ctxMenu(e){ if(_drag || _press) e.preventDefault(); }
  function _autoScroll(){
    _scrollRAF=0;
    if(!_drag || _drag.lastY==null) return;
    var sr=screen.getBoundingClientRect(), edge=70, y=_drag.lastY, v=0;
    if(y<sr.top+edge) v=-Math.ceil((sr.top+edge-y)/7);
    else if(y>sr.bottom-edge) v=Math.ceil((y-(sr.bottom-edge))/7);
    if(v){ var before=screen.scrollTop; screen.scrollTop+=Math.max(-14,Math.min(14,v)); if(screen.scrollTop!==before) _dragTo(y); }
    _scrollRAF=requestAnimationFrame(_autoScroll);
  }
  function _beginDrag(ps){
    var row=ps.row; if(!row || !row.isConnected) return;
    var rect=row.getBoundingClientRect();
    var ghost=row.cloneNode(true); ghost.classList.add("rowghost");
    ghost.style.width=rect.width+"px"; ghost.style.left=rect.left+"px"; ghost.style.top=rect.top+"px";
    document.body.appendChild(ghost);
    row.classList.add("rowsrc");
    _drag={orig:row, ghost:ghost, list:ps.list, offY:ps.y-rect.top, rowSel:ps.rowSel, mode:ps.mode, type:ps.type, lastY:ps.y,
           hero:(ps.mode==="task"?screen.querySelector(".hero"):null), overOne:false};
    if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
    try{ var _sel=window.getSelection&&window.getSelection(); if(_sel&&_sel.removeAllRanges) _sel.removeAllRanges(); }catch(_e){}
    if(navigator.vibrate){ try{navigator.vibrate(12);}catch(err){} }
    document.body.classList.add("rowreorder");
    if(!_scrollRAF) _scrollRAF=requestAnimationFrame(_autoScroll);
  }
  function _rowBefore(y){
    var rows=_drag.list.querySelectorAll(_drag.rowSel+":not(.rowsrc)");
    for(var k=0;k<rows.length;k++){ var r=rows[k].getBoundingClientRect(); if(y<r.top+r.height/2) return rows[k]; }
    return null;
  }
  function _rowFlip(before){
    var kids=Array.prototype.slice.call(_drag.list.children);
    var tops=kids.map(function(r){ return [r, r.getBoundingClientRect().top]; });
    _drag.list.insertBefore(_drag.orig, before);
    Array.prototype.forEach.call(_drag.list.children,function(r){
      if(r===_drag.orig) return;
      var prev=null; for(var k=0;k<tops.length;k++){ if(tops[k][0]===r){ prev=tops[k][1]; break; } }
      if(prev==null) return;
      var dy=prev-r.getBoundingClientRect().top;
      if(dy){ r.style.transition="none"; r.style.transform="translateY("+dy+"px)";
        requestAnimationFrame(function(){ r.style.transition="transform .18s ease"; r.style.transform=""; }); }
    });
  }
  function _endDrag(){
    if(_scrollRAF){ cancelAnimationFrame(_scrollRAF); _scrollRAF=0; }
    _drag.ghost.remove();
    _drag.orig.classList.remove("rowsrc");
    document.body.classList.remove("rowreorder");
    if(_drag.hero) _drag.hero.classList.remove("dropone");
    if(_drag.mode==="task" && _drag.overOne){
      var di=parseInt(_drag.orig.getAttribute("data-i"),10);
      var de=getEntry(state.activeDate);
      if(!isNaN(di) && de.tasks[di]){
        var promoted=de.tasks[di], oldOne=de.one;
        de.one=promoted; de.tasks.splice(di,1);
        if(oldOne && (oldOne.t||"").trim()){ de.tasks.splice(di,0,oldOne); }
        markDirty(state.activeDate);
      }
      _drag=null; _dragEndAt=Date.now(); render(true); return;
    }
    if(_drag.mode==="goal"){
      var ids=[]; _drag.list.querySelectorAll(".goalrow").forEach(function(r){ ids.push(r.getAttribute("data-id")); });
      var idset={}; ids.forEach(function(id){ idset[id]=true; });
      var byId={}; (state.goals||[]).forEach(function(g){ byId[g.id]=g; });
      var queue=ids.map(function(id){ return byId[id]; }).filter(Boolean);
      if(queue.length===ids.length){ var qi=0; state.goals=(state.goals||[]).map(function(g){ return idset[g.id]?queue[qi++]:g; }); scheduleSave(); }
    } else {
      var order=[]; _drag.list.querySelectorAll(".trow").forEach(function(r){ order.push(parseInt(r.getAttribute("data-i"),10)); });
      var entry=getEntry(state.activeDate), nt=[];
      for(var k=0;k<order.length;k++){ var it=entry.tasks[order[k]]; if(it) nt.push(it); }
      var changed=false; for(var q=0;q<order.length;q++){ if(order[q]!==q){ changed=true; break; } }
      if(changed && nt.length===entry.tasks.length){ entry.tasks=nt; markDirty(state.activeDate); }
    }
    _drag=null; _dragEndAt=Date.now();
    render(true);
  }
  screen.addEventListener("pointerdown",_rowDown);
  document.addEventListener("pointermove",_rowMove,{passive:false});
  document.addEventListener("pointerup",_rowUp);
  document.addEventListener("pointercancel",_rowCancel);
  document.addEventListener("touchmove",_touchMove,{passive:false});
  document.addEventListener("touchend",_touchEnd);
  document.addEventListener("touchcancel",_touchEnd);
  document.addEventListener("contextmenu",_ctxMenu);

  function resizeFields(){ try{ sizeTaskFields(); }catch(e){} }
  if(document.fonts && document.fonts.ready){ document.fonts.ready.then(resizeFields); }
  var _rsz=null;
  function _onResize(){ clearTimeout(_rsz); _rsz=setTimeout(resizeFields, 120); }
  window.addEventListener("resize", _onResize);

  /* ---- new day at midnight: Today follows the clock even if the app stays open ---- */
  function checkDay(){
    var now=toISO(new Date());
    if(now===TODAY) return false;
    TODAY=now; state.dayOffset=0;
    if(state.view==="today") render(true);
    return true;
  }
  var _dayIv=setInterval(checkDay, 60000);

  /* ---- leaving the app: save right away. Coming back: pick up edits made on another device ---- */
  var _hiddenAt=0, _reloading=false;
  function _busyEditing(){
    var ae=document.activeElement;
    if(ae && root.contains(ae) && (ae.tagName==="INPUT"||ae.tagName==="TEXTAREA"||ae.tagName==="SELECT")) return true;
    return !!(_drag || _press || state.move || state.goalEdit || state.goalMove || state.installSheet || state.catDel || state.goalCatDel);
  }
  function refreshFromServer(){
    if(!opts.reload || _reloading || hasPending() || _busyEditing()) return;
    _reloading=true;
    Promise.resolve(opts.reload()).then(function(d){
      _reloading=false;
      if(!d || hasPending() || _busyEditing()) return;   /* you started editing meanwhile: keep your version */
      entries=normEntries(d.entries||{});
      if(d.user) state.user=d.user;
      if(d.quotes && d.quotes.length) state.quotes=d.quotes;
      if(d.categories && d.categories.length) state.categories=d.categories;
      if(d.goalCategories && d.goalCategories.length) state.goalCategories=d.goalCategories;
      if(Array.isArray(d.goals)) state.goals=d.goals;
      render(true);
    }, function(){ _reloading=false; });
  }
  function _onVis(){
    if(document.hidden){
      _hiddenAt=Date.now();
      if(_saveT || Object.keys(_dirty).length) flushSave();
    } else {
      checkDay();
      if(_saveFailed){ flushSave(); return; }
      if(Date.now()-_hiddenAt>15000) refreshFromServer();
    }
  }
  function _onPageHide(){ if(_saveT || Object.keys(_dirty).length) flushSave(); }
  function _onOnline(){ if(_saveFailed){ setSaveBar(true); flushSave(); } }
  function _onOffline(){ if(_saveFailed) setSaveBar(true); }
  document.addEventListener("visibilitychange", _onVis);
  window.addEventListener("pagehide", _onPageHide);
  window.addEventListener("online", _onOnline);
  window.addEventListener("offline", _onOffline);

  render();

  return function destroy(){
    if(_saveT || Object.keys(_dirty).length){ flushSave(); }
    if(_retryT) clearTimeout(_retryT);
    clearInterval(_dayIv);
    document.removeEventListener("visibilitychange", _onVis);
    window.removeEventListener("pagehide", _onPageHide);
    window.removeEventListener("online", _onOnline);
    window.removeEventListener("offline", _onOffline);
    if(saveBar.parentNode) saveBar.remove();
    window.removeEventListener("beforeinstallprompt", _bip);
    window.removeEventListener("appinstalled", _ai);
    window.removeEventListener("resize", _onResize);
    document.removeEventListener("pointermove", _rowMove);
    document.removeEventListener("pointerup", _rowUp);
    document.removeEventListener("pointercancel", _rowCancel);
    document.removeEventListener("touchmove", _touchMove);
    document.removeEventListener("touchend", _touchEnd);
    document.removeEventListener("touchcancel", _touchEnd);
    document.removeEventListener("contextmenu", _ctxMenu);
    if(_scrollRAF) cancelAnimationFrame(_scrollRAF);
    if(_press){ clearTimeout(_press.timer); }
    if(_drag && _drag.ghost){ _drag.ghost.remove(); document.body.classList.remove("rowreorder"); }
    if(_rsz) clearTimeout(_rsz);
  };


}
