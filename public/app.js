"use strict";
/* ================= constants & helpers ================= */
const ROLE_LABEL = {admin:'Koordinator', medarbeider:'Medarbeider', leser:'Kun lesing'};
const ROLE_HELP = {admin:'Kan importere, endre oppsett og administrere kontoer', medarbeider:'Kan migrere brukere', leser:'Ser status, f.eks. storskjerm'};
const IC = {
  logout:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H6a2 2 0 00-2 2v12a2 2 0 002 2h3"/><path d="M16 8l4 4-4 4M20 12H9"/></svg>',
  mig:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M9 12l2 2 4-4"/></svg>',
  dash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  adm:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  close:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  arrow:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  upload:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3"/></svg>',
  download:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3"/></svg>',
  flag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/></svg>',
  undo:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/></svg>',
  full:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  hist:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/></svg>',
  logo:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h10M10 6l6 6-6 6"/><path d="M20 4v16"/></svg>'
};
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => new Intl.NumberFormat('nb-NO').format(n);
/** Varighet i ms som «12 min» eller «2 t 05 min». */
const fmtDur = ms => { const m = Math.max(0, Math.round(ms/60000)); return m < 60 ? `${m} min` : `${Math.floor(m/60)} t ${String(m%60).padStart(2,'0')} min`; };
/** En reservasjon som har vart lenger enn dette, merkes i oversikten så koordinatoren kan følge opp. */
const LONG_CLAIM_MS = 2*3600e3;
/** Snitt og median av behandlingstid for rader med kjent tid (ferdig og avvik). */
function tidStats(list){
  const v = list.filter(r=>(r.status==='ferdig'||r.status==='avvik') && r.tid!=null).map(r=>r.tid).sort((a,b)=>a-b);
  if (!v.length) return null;
  const mid = v.length>>1;
  return {n:v.length, avg:v.reduce((a,b)=>a+b,0)/v.length, median: v.length%2 ? v[mid] : (v[mid-1]+v[mid])/2};
}
const pct = (a,b) => b ? Math.round(a/b*1000)/10 : 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ls = {
  get(k,d=null){try{const v=localStorage.getItem('epjmig:'+k);return v==null?d:JSON.parse(v);}catch{return d;}},
  set(k,v){try{localStorage.setItem('epjmig:'+k,JSON.stringify(v));}catch{}}
};
/* Lys/mørk (funksjoner i theme.js: themePref(), setTheme()) */
const THEMES = [['system','System'],['light','Lys'],['dark','Mørk']];
function isDark(){ return getComputedStyle(document.documentElement).colorScheme === 'dark'; }
function themeBtn(){
  const dark = isDark();
  const ic = dark
    ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  const label = dark ? 'Bytt til lys modus' : 'Bytt til mørk modus';
  return `<button class="theme-btn" data-act="themeToggle" title="${label}" aria-label="${label}">${ic}</button>`;
}
function timeStr(ms){ if(!ms) return ''; const d=new Date(ms); const today=new Date(); const same=d.toDateString()===today.toDateString();
  return same ? d.toLocaleTimeString('nb-NO',{hour:'2-digit',minute:'2-digit'}) : d.toLocaleDateString('nb-NO',{day:'numeric',month:'short'})+' '+d.toLocaleTimeString('nb-NO',{hour:'2-digit',minute:'2-digit'}); }
function startOfDay(ms=Date.now()){const d=new Date(ms);d.setHours(0,0,0,0);return d.getTime();}
function initials(n){return (n||'?').split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'?';}
function genPassword(){ const a='abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const b=new Uint32Array(12); crypto.getRandomValues(b); return [...b].map(x=>a[x%a.length]).join(''); }

/* ================= state ================= */
const S = {
  me:null, authChecked:false, setupNeeded:false, authErr:'', authBusy:false,
  canEdit:false, readOnly:false,
  config:null, configLoaded:false, avdelinger:{}, data:new Map(), ver:0,
  names:{}, skew:0,
  cur: ls.get('cur'), edit:null, busy:false,
  view:null, avdFilter: String(ls.get('avdFilter','*')), queue: String(ls.get('queue','ny')), sheet:null, noteOpen:false, celebrate:null, search:'', avdQ:'',
  sortAvd: ls.get('sortAvd','navn'),
  logQ:{epj:'',user:'',alle:false}, doneQ:{epj:'',status:'',user:''}, doneSide:1, avvQ:'apne', avvSide:1, avvOpen:null, myLog:undefined, myQ:'', mySide:1, myPg:null, logRows:undefined, logSide:1, logPg:null, logBusy:false, myLogBusy:false, admTab: ls.get('admTab','import'), dashMode: ls.get('dashMode','total'), dashDay: 0, screen:null, screenErr:'', adminScreens:undefined,
  stale:false, lastSnap:0, es:null,
  imp:null, lastDone:null,
  adminUsers:null, titleDraft:null, kontoMsg:null,
  kunngj:[], kunngjAdmin:undefined, kEdit:null, kLukket: ls.get('kunngjLukket', {}),
  hjelp:null, hjelpAdmin:undefined, hjEdit:null
};
const now = () => Date.now() + S.skew;

/* ================= API ================= */
async function api(method, url, body){
  const opt = {method, credentials:'same-origin', headers:{}};
  if (method!=='GET'){ opt.headers['Content-Type']='application/json'; opt.body=JSON.stringify(body ?? {}); }
  let r;
  try { r = await fetch(url, opt); }
  catch { const e = new Error('Får ikke kontakt med serveren.'); e.code='network'; throw e; }
  let data = null; try { data = await r.json(); } catch {}
  if (!r.ok){
    const e = new Error(data?.error || r.statusText); e.status = r.status; e.code = data?.code;
    if (r.status===401 && S.me && !url.startsWith('/api/login')) sessionEnded();
    throw e;
  }
  return data;
}
function handleWriteErr(e){
  if (e && e.status===401) return;            // sessionEnded() har allerede tatt seg av det
  if (e && e.status===403){ toast(e.message || 'Du har ikke tilgang til dette.'); return; }
  if (e && (e.status===409 || e.status===400 || e.status===404)){ toast(e.message); return; }
  toast(e && e.code==='network' ? 'Får ikke kontakt med serveren. Prøv igjen.' : 'Kunne ikke lagre. Prøv igjen.');
  console.warn(e);
}

/* ================= derived data ================= */
let _rowsCache = {ver:-1, rows:[]};
function rows(){
  if (_rowsCache.ver === S.ver) return _rowsCache.rows;
  const out = [];
  for (const d of S.data.values()) out.push({...d, _avd:String(d.avd), _id:d.id});
  _rowsCache = {ver:S.ver, rows:out};
  return out;
}
let _avdCache = {ver:-1, map:new Map()};
/** Radene i én avdeling (nøkkel som tekst), i samme rekkefølge som rows(). Bygges én gang per S.ver. */
function avdRows(k){
  if (_avdCache.ver !== S.ver){
    const map = new Map();
    for (const r of rows()){ let list = map.get(r._avd); if (!list) map.set(r._avd, list = []); list.push(r); }
    _avdCache = {ver:S.ver, map};
  }
  return _avdCache.map.get(k) || [];
}
function st(r, t=now()){
  if (r.status==='ferdig') return 'ferdig';
  if (r.status==='avvik') return 'avvik';
  if (r.status==='delvis') return 'delvis';
  if (r.claimBy && r.claimUntil > t) return 'pagar';
  return 'ny';
}
function isDone(r){ return r.status==='ferdig' || r.status==='avvik'; }
/** Avvik som ikke er kvittert ut av koordinatoren ennå. */
function openAvvik(r){ return r.status==='avvik' && !r.kvittert; }
function nOpenAvvik(){ let n=0; for (const d of S.data.values()) if (openAvvik(d)) n++; return n; }
/** Hvor mange av `list` jeg har behandlet (ferdig eller avvik), eventuelt bare fra og med `since`. */
function myDoneCount(list, since){ return list.filter(r=>r.doneBy===S.me.id && isDone(r) && (since==null || r.doneAt>=since)).length; }
const ST_LABEL = {ferdig:'Ferdig', delvis:'Delvis ferdig', avvik:'Avvik', pagar:'Pågår', ny:'Gjenstår'};
const ST_ICON = {ferdig:'✓', delvis:'◐', avvik:'!', pagar:'●', ny:'○'};
function badge(s){return `<span class="badge ${s}">${ST_ICON[s]} ${ST_LABEL[s]}</span>`;}
function avdName(k){return S.avdelinger?.[k]?.navn || String(k);}
function avdKeys(){
  const a = S.avdelinger || {};
  return Object.keys(a).sort((x,y)=>(a[x].navn||x).localeCompare(a[y].navn||y,'nb'));
}
function checklist(){return S.config?.sjekkliste || [];}
const ICN_NA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 12h10"/></svg>';
/** Gruppen «Hent neste» henter fra: 'delvis' bare når den er valgt og det finnes delvis ferdige i utvalget, ellers 'ny' (uferdige). */
function queueMode(c){ return S.queue==='delvis' && c.delvis>0 ? 'delvis' : 'ny'; }
/** Liten tekst under et sjekkpunkt: hvem som kvitterte det, eller at det må kvitteres av en annen person. */
/** Er punkt i låst for meg akkurat nå? Gjelder punkter som må kvitteres av en annen enn den som kvitterte punktet før (annen:true).
 *  Gir null (ikke låst), eller {kort, lang}: kort tekst under punktet, lang tekst som melding. Serveren håndhever det samme. */
function checkBlock(d, e, items, i){
  const it = items[i];
  if (!it?.annen || i<1 || e.sjekk[it.id] || !S.me) return null;
  const p = items[i-1];
  if (!e.sjekk[p.id]) return {kort:`Låst til «${p.tekst}» er kvittert, av en annen enn deg`, lang:`«${p.tekst}» må kvitteres først, av en annen person enn deg.`};
  if (e.sjekk[p.id]==='na') return null; // forrige punkt er ikke aktuelt: ingenting å kontrollere
  // forrige punkt kan være krysset av lokalt og ikke lagret ennå (da er det mitt)
  const by = d.sjekk?.[p.id] ? d.sjekkAv?.[p.id] : S.me.id;
  if (by===S.me.id) return {kort:`Låst for deg: du kvitterte «${p.tekst}». En annen må kvittere dette`, lang:`«${it.tekst}» må kvitteres av en annen enn den som kvitterte «${p.tekst}».`};
  return null;
}
function checkSub(d, it, e){
  const na = e.sjekk[it.id]==='na';
  const by = d.sjekk?.[it.id] && e.sjekk[it.id] ? d.sjekkAv?.[it.id] : null;
  const txt = na ? `Ikke aktuelt${by?' · '+name(by):''}` : by ? `Kvittert av ${name(by)}` : it.annen && !e.sjekk[it.id] ? 'Må kvitteres av en annen person' : '';
  return txt ? `<span class="who">${esc(txt)}</span>` : '';
}
function counts(list, t=now()){
  const c={total:0,ferdig:0,delvis:0,avvik:0,pagar:0,ny:0};
  for (const r of list){c.total++;c[st(r,t)]++;}
  return c;
}
function name(id){
  if (!id) return '';
  return S.names[id] || (S.me && id===S.me.id ? S.me.name : 'Ukjent');
}

/* ================= data sync ================= */
function applyRows(list){
  // Live-meldinger kan komme i en annen rekkefølge enn endringene ble gjort (særlig på Cloudflare). En rad med lavere
  // versjon (v) enn den vi har, er utdatert og ignoreres, så skjermen ikke viser en eldre tilstand enn databasen.
  list = list.filter(r=>{ if (r.deleted) return true; const p=S.data.get(r.id); return !(p && p.v!=null && r.v!=null && r.v < p.v); });
  // oversikten (egen visning eller infoskjerm) feirer brukere som nettopp ble ferdige hos noen andre
  let fresh = null, b0 = null, avd0 = null;
  if ((S.screen || S.view==='dashboard') && S.configLoaded && !document.hidden){
    fresh = list.filter(r=>{ if (r.deleted || r.status!=='ferdig' || !r.doneAt || now()-r.doneAt>60e3) return false; const p=S.data.get(r.id); return !(p && p.status==='ferdig'); });
    if (fresh.length){ b0 = doneIn(null); avd0 = {}; for (const r of fresh){ const k=String(r.avd); if (!(k in avd0)) avd0[k]=doneIn(k); } } else fresh = null;
  }
  for (const r of list){ if (r.deleted) S.data.delete(r.id); else S.data.set(r.id, r); }
  // Åpen bruker endret av en annen (f.eks. noen overtok og kvitterte et punkt): ta inn avkrysningene, men ikke over mine ulagrede.
  if (S.cur!=null && S.edit){
    const r = list.find(x=>x.id===S.cur), q = Q[S.cur];
    if (r && !r.deleted && !(q && (q.pending || q.n>0))) S.edit.sjekk = {...(r.sjekk||{})};
  }
  S.ver++; schedule();
  if (fresh) dashCelebrate(fresh, b0, avd0);
}
function setUsers(list){ S.names = {}; for (const u of list||[]) S.names[u.id] = u.name; }
async function loadState(){
  const t0 = Date.now();
  const screen = S.screen; // infoskjerm: egen adresse, ingen innlogget bruker og ingen sjekkliste-kladd
  const s = await api('GET', screen ? '/api/screen/'+encodeURIComponent(screen) : '/api/state');
  S.skew = s.serverNow - Math.round((t0+Date.now())/2);
  if (!screen){ S.me = s.me; setRole(); S.kunngj = s.kunngjoringer || []; }
  S.config = !screen && S._ckDraft ? {...s.config, sjekkliste:S._ckDraft} : s.config;
  S.avdelinger = s.avdelinger || {};
  setUsers(s.users);
  S.data = new Map(s.brukere.map(r=>[r.id, r])); S.ver++;
  S.configLoaded = true; S.lastSnap = Date.now();
  if (screen) S.screenErr = '';
  schedule();
}
function setRole(){ S.canEdit = S.me?.role==='admin'; S.readOnly = S.me?.role==='leser'; }

function setLive(state, text){ const el=$('#live'); el.className='live '+state; el.querySelector('span').textContent=text; }
let reconnectT = null, reloadT = null;
function connect(){
  clearTimeout(reconnectT);
  closeEs();
  const es = new EventSource(S.screen ? '/api/screen/'+encodeURIComponent(S.screen)+'/events' : '/api/events');
  S.es = es;
  let hadError = false;
  es.onopen = ()=>{ S.stale=false; setLive('on','Live'); if (hadError){ hadError=false; loadState().catch(()=>{}); } };
  es.onmessage = ev=>{
    let m; try{ m = JSON.parse(ev.data); }catch{ return; }
    S.lastSnap = Date.now(); S.stale = false; setLive('on','Live');
    if (m.t==='hello'){ S.skew = m.serverNow - Date.now(); }
    else if (m.t==='rows') applyRows(m.rows);
    else if (m.t==='freed') freedByAdmin(m);
    else if (m.t==='config'){ S.config = S._ckDraft ? {...m.config, sjekkliste:S._ckDraft} : m.config; schedule(); }
    else if (m.t==='kunngjoringer'){ S.kunngj = m.list || []; if (S.canEdit && S.view==='admin' && S.admTab==='kunngjoringer') void loadKunngj(); schedule(); }
    else if (m.t==='users'){ setUsers(m.users); if (S.canEdit && S.view==='admin') void loadUsers(); schedule(); }
    else if (m.t==='reload'){ clearTimeout(reloadT); reloadT = setTimeout(()=>loadState().catch(()=>{}), 150); }
    else if (m.t==='me'){ api('GET','/api/me').then(r=>{ if (r.user){ S.me=r.user; setRole(); route(); } }).catch(()=>{}); }
    else if (m.t==='refresh' && S.screen){ location.reload(); }
    else if (m.t==='logout'){ sessionEnded('Du er logget ut.'); }
  };
  es.onerror = ()=>{
    hadError = true; S.stale = true;
    setLive('warn','Tilkobling brutt'); schedule();
    if (es.readyState===EventSource.CLOSED && S.screen){
      // skjermen prøver alltid igjen; er lenken slått av, viser loadState() en feilmelding
      reconnectT = setTimeout(()=>{ loadState().then(connect).catch(e=>{ if (e.status===404){ S.screenErr='Skjermlenken er ugyldig eller slått av. Be koordinatoren om en ny.'; S.data=new Map(); S.ver++; schedule(); } else connect(); }); }, 5000);
    } else if (es.readyState===EventSource.CLOSED){
      // kan skyldes utløpt innlogging – sjekk før vi prøver igjen
      api('GET','/api/me').then(r=>{ if (!r.user) sessionEnded(); else reconnectT=setTimeout(connect, 3000); })
        .catch(()=>{ reconnectT=setTimeout(connect, 5000); });
    }
  };
}
function closeEs(){ if (S.es){ try{S.es.close();}catch{} S.es=null; } }
/** Felles for utløpt økt og utlogging: steng live-forbindelsen og glem data og innlogget bruker. */
function resetSession(){
  closeEs();
  S.me=null; S.configLoaded=false; S.data=new Map(); S.ver++; S.adminUsers=null;
  setRole(); setLive('','Ikke innlogget');
}
function sessionEnded(msg){
  if (!S.me) return;
  resetSession();
  S.edit=null; S.celebrate=null; S.sheet=null;
  toast(msg || 'Innloggingen er utløpt. Logg inn på nytt.');
  render();
}

/** Koordinatoren la en av mine brukere tilbake i køen: slutt å lagre på den, så den ikke reserveres igjen av seg selv. */
function freedByAdmin(m){
  if (!S.me || m.uid!==S.me.id) return;
  const q = Q[m.id]; if (q){ clearTimeout(q.t); q.pending = null; }
  if (S.cur===m.id){ closeCur(); render(); }
  toast('Koordinatoren la en av brukerne dine tilbake i køen.', null, null, 6000);
}
/* ================= db writes (samler raske endringer) ================= */
const Q = {};
function deepMerge(a,b){ const o={...a}; for (const [k,v] of Object.entries(b)){ o[k] = (v && typeof v==='object' && !Array.isArray(v) && a[k] && typeof a[k]==='object') ? deepMerge(a[k],v) : v; } return o; }
function patchDoc(id, obj, delay=350){
  const q = Q[id] || (Q[id] = {pending:null, chain:Promise.resolve(), t:null});
  q.pending = q.pending ? deepMerge(q.pending,obj) : obj;
  clearTimeout(q.t);
  q.t = setTimeout(()=>flushDoc(id), delay);
}
function flushDoc(id){
  const q = Q[id]; if (!q) return Promise.resolve();
  clearTimeout(q.t);
  const data = q.pending; q.pending = null;
  if (data){
    q.n = (q.n||0) + 1; // lagringer som er sendt eller står i kø
    q.chain = q.chain.then(()=>api('PATCH', `/api/brukere/${id}`, data))
      .then(r=>{ q.n--; q.failed=false; if (r?.bruker){ applyRows([r.bruker]); resyncEdit(id); } })
      .catch(e=>{ q.n--; q.failed=true; handleWriteErr(e); resyncEdit(id); }); // failed: siste lagring feilet, så «tilbake» blir stående
  }
  return q.chain;
}
/** Serveren har siste ord om avkrysninger (f.eks. avviser den et punkt som må kvitteres av en annen, eller nullstiller det). Når ingen
 *  lagring venter, hentes de lokale avkrysningene derfra, så skjermen aldri viser noe som ikke er lagret. */
function resyncEdit(id){
  const q = Q[id]; if (q && (q.pending || q.n > 0)) return; // flere lagringer på vei: den siste svaret avgjør
  const d = S.data.get(id);
  if (S.cur===id && S.edit && d){ S.edit.sjekk = {...(d.sjekk||{})}; render(); }
}
/** Utfør en handling på en bruker (venter først på ventende lagringer). Returnerer raden eller null. */
async function op(id, action, body){
  await flushDoc(id);
  try {
    const r = await api('POST', `/api/brukere/${id}/${action}`, body||{});
    if (r?.bruker) applyRows([r.bruker]);
    return r?.bruker || true;
  } catch(e){ handleWriteErr(e); return null; }
}

/* ================= migrate actions ================= */
function getCur(){ return S.cur==null ? null : (S.data.get(S.cur) || null); }
function openRow(id){
  const d = S.data.get(id);
  S.cur = id; ls.set('cur', S.cur);
  S.edit = {sjekk:{...(d?.sjekk||{})}, notat:d?.notat||''};
  S.sheet=null; S.search=''; S.noteOpen=!!(d && d.notat);
  render(); window.scrollTo({top:0,behavior:'smooth'});
}
function closeCur(){ S.cur=null; S.edit=null; S.noteOpen=false; ls.set('cur',null); }
async function claim(id, {force=false}={}){ return !!(await op(id, 'claim', {force})); }
async function nextBruker(excludeId){
  if (S.busy || !S.me) return;
  if (S.readOnly){ toast('Du har bare lesetilgang.'); return; }
  S.busy = true; render();
  try{
    // Radene regnes uten den som nettopp ble parkert (den hentes ikke tilbake), så en tom delvis-gruppe faller tilbake til uferdige.
    const mode = queueMode(counts((S.avdFilter==='*' ? rows() : avdRows(S.avdFilter)).filter(r=>r._id!==excludeId)));
    const r = await api('POST','/api/next',{avd:S.avdFilter, exclude:excludeId ?? S.cur, ...(mode==='delvis' ? {status:'delvis'} : {})});
    if (r.bruker){ applyRows([r.bruker]); openRow(r.bruker.id); }
    else { closeCur(); toast(r.busy ? 'Alle ledige er tatt akkurat nå – prøv igjen.' : mode==='delvis' ? 'Ingen flere delvis ferdige her.' : 'Ingen flere brukere å migrere her.'); }
  } catch(e){ handleWriteErr(e); }
  finally { S.busy=false; render(); }
}
function toggleCheck(kid){
  const d = getCur(); if (!d || !S.edit) return;
  if (S.readOnly){ toast('Du har bare lesetilgang.'); return; }
  const v = S.edit.sjekk[kid]==='na' ? false : !S.edit.sjekk[kid]; // et punkt som er ikke aktuelt, åpnes igjen med ett trykk
  const items = checklist();
  const blocked = v ? checkBlock(d, S.edit, items, items.findIndex(x=>x.id===kid)) : null; // serveren håndhever det samme
  if (blocked){ haptic(30); toast(blocked.lang); return; }
  S.edit.sjekk[kid] = v;
  haptic(v?10:5);
  patchDoc(S.cur, {sjekk:{[kid]:v}});
  render();
}
/** «Ikke aktuelt» av/på for ett punkt. Teller som kvittert for «Ferdig», og angres med samme knapp (eller et trykk på punktet). */
function toggleNa(kid){
  const d = getCur(); if (!d || !S.edit) return;
  if (S.readOnly){ toast('Du har bare lesetilgang.'); return; }
  const v = S.edit.sjekk[kid]==='na' ? false : 'na';
  S.edit.sjekk[kid] = v;
  haptic(v?10:5);
  patchDoc(S.cur, {sjekk:{[kid]:v}});
  render();
  if (v){ const it = checklist().find(x=>x.id===kid); toast(`«${it?.tekst||''}» er markert ikke aktuelt.`, 'Angre', ()=>{ if (S.edit?.sjekk[kid]==='na') toggleNa(kid); }); }
}
function noteInput(v){
  if (S.cur==null || !S.edit) return; S.edit.notat = v;
  // «Delvis ferdig» låses opp av et notat. Bare knappen oppdateres, så ikke hele siden tegnes på nytt mens man skriver.
  const dv = $('[data-act="delvis"]');
  if (dv) dv.disabled = !(v.trim() || checklist().some(i=>S.edit.sjekk[i.id]));
  if (!S.readOnly) patchDoc(S.cur, {notat:v}, 900);
}
/** Fokuser notatfeltet etter neste tegning (valgfritt med ny plassholdertekst). */
function focusNote(placeholder){
  setTimeout(()=>{
    const ta = $('#noteTa'); if (!ta) return;
    if (placeholder) ta.placeholder = placeholder;
    ta.focus(); ta.scrollIntoView({block:'center',behavior:'smooth'});
  }, 60);
}
async function finish(status){
  const d = getCur(); if (!d || S.cur==null) return;
  const items = checklist(); const done = items.filter(i=>S.edit.sjekk[i.id]).length;
  if (status==='avvik' && !S.edit.notat.trim()){
    S.noteOpen = true; render(); haptic(30);
    focusNote('Skriv kort hva som må følges opp…');
    toast('Skriv et notat om hva avviket gjelder.'); return;
  }
  if (status==='ferdig' && done < items.length){
    haptic(30);
    toast(`${done} av ${items.length} punkter er kvittert. Kvitter ut alle (eller marker dem «Ikke aktuelt»), eller bruk «Delvis ferdig».`); return;
  }
  const id = S.cur;
  // Et notat kan beskrive et avvik. Spør før brukeren markeres ferdig, så avvik ikke forsvinner fra avvikslisten.
  let ikkeAvvik = false;
  if (status==='ferdig' && S.edit.notat.trim()){
    const svar = await modal({title:'Er dette et avvik?', text:`Brukeren har et notat:\n«${S.edit.notat.trim().slice(0,300)}»\n\nGjelder notatet noe som må følges opp, registrer det som avvik. Da kommer brukeren på avvikslisten.`,
      ok:'Registrer avvik', cancel:'Ferdig, ikke avvik', dismiss:null});
    if (svar===null || S.cur!==id) return;     // lukket uten valg: ingenting skjer
    if (svar) return finish('avvik');
    ikkeAvvik = true;
  }
  const res = await op(id, 'finish', {status, sjekk:{...S.edit.sjekk}, notat:S.edit.notat, ...(ikkeAvvik?{ikkeAvvik:true}:{})});
  if (!res){ resyncEdit(id); return; } // avvist (f.eks. to-person-regelen): vis det serveren faktisk har lagret
  S.lastDone = id;
  const cel = buildCelebration(status, d, id);
  closeCur();
  startCelebration(cel);
  if (cel.left > 0) void nextBruker(status==='delvis' ? id : undefined);   // en nettopp delvis parkert bruker hentes ikke rett tilbake   // neste reserveres i bakgrunnen mens bekreftelsen vises
}
async function undoLast(){
  const l = S.lastDone; if (l==null) return; S.lastDone=null;
  if (S.celebrate){ clearTimeout(celebrateT); S.celebrate=null; }
  while (S.busy) await sleep(80);
  // serveren slipper automatisk eventuell ny reservasjon når vi tar tilbake den forrige
  if (await claim(l, {force:true})){ openRow(l); toast('Angret'); }
  else render();
}
async function release(){
  if (S.cur==null) return; const id = S.cur;
  if (await op(id, 'release')){ closeCur(); toast('Lagt tilbake i køen'); render(); }
}
async function openFromSearch(id){
  const d = S.data.get(id); if (!d) return;
  const s = st(d);
  if (s==='ny'){
    if (await claim(id)) openRow(id);
  } else if (s==='pagar' && d.claimBy!==S.me.id){
    const ok = await modal({title:'Noen jobber med denne', text:`${name(d.claimBy)} har reservert ${d.epjId} (til ${timeStr(d.claimUntil)}). Vil du overta?`, ok:'Overta', cancel:'Avbryt'});
    if (ok && await claim(id,{force:true})) openRow(id);
  } else if (s==='pagar'){ openRow(id); }
  else {
    const ok = await modal({title:`${d.epjId} er ${ST_LABEL[s].toLowerCase()}`, text:`Behandlet av ${name(d.doneBy)} ${timeStr(d.doneAt)}.${d.notat?'\n\nNotat: '+d.notat:''}\n\nVil du åpne den på nytt?`, ok:'Gjenåpne', cancel:'Lukk'});
    if (ok && await claim(id,{force:true})) openRow(id);
  }
}
async function reopen(id){ if (await op(id, 'reopen')) toast('Lagt tilbake i køen'); }
// Kopierer tekst. Clipboard-API-et finnes bare på sikre sider (HTTPS/localhost), så over vanlig http faller vi tilbake på execCommand.
async function copyText(txt){
  if (navigator.clipboard && window.isSecureContext){
    try{ await navigator.clipboard.writeText(txt); return true; }catch{ /* prøv reserveløsningen */ }
  }
  const prev = document.activeElement;
  const ta = document.createElement('textarea');
  ta.value = txt; ta.setAttribute('readonly',''); ta.setAttribute('aria-hidden','true');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
  document.body.appendChild(ta);
  let ok = false;
  try{ ta.select(); ta.setSelectionRange(0, txt.length); ok = document.execCommand('copy'); }catch{ ok = false; }
  ta.remove();
  if (prev && prev.focus) try{ prev.focus(); }catch{}
  return ok;
}
async function copyId(txt){
  if (await copyText(txt)) { toast('Kopiert: '+txt); return; }
  const el=$('#idVal'); if(el){const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);}
  toast('Marker og kopier ID-en manuelt');
}
const LOG_LABEL = {reservert:'Reserverte', overtatt:'Overtok', 'gjenåpnet':'Gjenåpnet', ferdig:'Markerte ferdig', delvis:'Markerte delvis ferdig', avvik:'Registrerte avvik', 'frigjort':'La tilbake i køen (koordinator)', 'lagt tilbake':'La tilbake i køen', 'notat endret':'Endret notatet', 'sjekkliste endret':'Endret sjekklisten', 'avvik kvittert':'Kvitterte ut avviket', 'avvik åpnet igjen':'Angret kvitteringen av avviket', 'innlogging med Microsoft':'Logget inn med Microsoft', 'konto koblet til Microsoft':'Kontoen ble koblet til Microsoft', 'konto opprettet fra Microsoft':'Kontoen ble opprettet ved første Microsoft-innlogging', 'rolle fra Entra ID':'Fikk ny rolle fra Entra ID'};
async function showHistory(id){
  const d = S.data.get(id); if (!d) return;
  try{
    const r = await api('GET', `/api/brukere/${id}/logg`);
    const lines = r.logg.map(l=>`${timeStr(l.at)} · ${name(l.userId)} · ${LOG_LABEL[l.handling]||l.handling}${l.detaljer?.notat?': «'+l.detaljer.notat+'»':''}`);
    await modal({title:`Historikk for ${d.epjId}`, text: lines.length ? lines.join('\n') : 'Ingen hendelser registrert ennå.', ok:'Lukk', cancel:null});
  }catch(e){ handleWriteErr(e); }
}

/* ================= UI: toast / modal / tooltip ================= */
let toastT;
function toast(msg, btn, fn, ms=3200){
  const t=$('#toast'); $('#toastMsg').textContent=msg;
  const b=$('#toastBtn');
  if (btn){ b.textContent=btn; b.classList.remove('hidden'); b.onclick=()=>{t.classList.remove('on'); fn();}; } else b.classList.add('hidden');
  t.classList.add('on'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('on'), ms);
}
function modal({title,text,ok='OK',cancel='Avbryt',danger=false,input=null,value='',dismiss}){
  return new Promise(res=>{
    const root=$('#modalRoot');
    root.innerHTML = `<div class="modal-bg"><div class="modal fade" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><p style="white-space:pre-line">${esc(text)}</p>
      ${input?`<input class="input" id="mIn" placeholder="${esc(input)}" value="${esc(value)}" autocomplete="off">`:''}
      <div class="acts">${cancel?`<button class="btn ghost" id="mNo">${esc(cancel)}</button>`:''}<button class="btn ${danger?'danger':'primary'}" id="mOk">${esc(ok)}</button></div></div></div>`;
    const close=v=>{root.innerHTML='';res(v);};
    $('#mOk').onclick=()=>{ if(input){ close($('#mIn').value); } else close(true); };
    const no=$('#mNo'); if(no) no.onclick=()=>close(input?null:false);
    // dismiss: hva et klikk utenfor dialogen gir (standard: som Avbryt). Brukes når Avbryt selv er et valg.
    $('.modal-bg').onclick=e=>{ if(e.target.classList.contains('modal-bg')) close(dismiss!==undefined?dismiss:(input?null:false)); };
    if (input){ setTimeout(()=>$('#mIn').focus(),50); $('#mIn').onkeydown=e=>{ if(e.key==='Enter') $('#mOk').click(); }; }
  });
}
function showLoginLink(u, r){
  return showLinkDialog({
    title:`Innlogging for ${u.name}`,
    html:`La ${esc(u.name)} skanne QR-koden med mobilkameraet, eller send lenken. Den virker <b>én gang</b> og utløper ${esc(timeStr(r.expires_at))}. Deretter er enheten logget inn i 14 dager.`,
    url:`${location.origin}/#inn=${r.token}`,
    note:'Behandle lenken som et passord. Lager du en ny lenke, slutter denne å virke.'});
}
function showLinkDialog({title, html, url, note}){
  let svg = '';
  try{ const qr = qrcode(0,'M'); qr.addData(url); qr.make(); svg = qr.createSvgTag({cellSize:6, margin:2, scalable:true}); }
  catch{ svg = '<p>QR-koden kunne ikke lages. Bruk lenken under.</p>'; }
  return new Promise(res=>{
    const root=$('#modalRoot');
    root.innerHTML = `<div class="modal-bg"><div class="modal fade" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>
      <p>${html}</p>
      <div style="width:min(240px,100%);margin:0 auto 14px;background:#fff;padding:6px;border-radius:12px" aria-label="QR-kode">${svg}</div>
      <input class="input" id="mLink" readonly value="${esc(url)}" style="font-size:12px">
      <p class="note-sm" style="margin:8px 0 0">${esc(note)}</p>
      <div class="acts"><button class="btn ghost" id="mCopy">Kopier lenke</button><button class="btn primary" id="mOk">Ferdig</button></div></div></div>`;
    const close=()=>{root.innerHTML='';res();};
    $('#mOk').onclick=close;
    $('.modal-bg').onclick=e=>{ if(e.target.classList.contains('modal-bg')) close(); };
    $('#mLink').onfocus=e=>e.target.select();
    $('#mCopy').onclick=async()=>{
      const b=$('#mCopy'), ok=await copyText(url);
      $('#mLink').select();
      if (ok){ b.textContent='Kopiert ✓'; setTimeout(()=>{ if (b.isConnected) b.textContent='Kopier lenke'; }, 2000); toast('Lenken er kopiert'); }
      else toast('Trykk Ctrl/⌘+C for å kopiere');
    };
  });
}
function showScreenLink(scr){
  return showLinkDialog({
    title:`Lenke til «${scr.name}»`,
    html:'Åpne lenken i nettleseren på skjermen (eller skann QR-koden), og trykk «Fullskjerm». Siden oppdaterer seg selv og trenger ikke innlogging. Legg gjerne lenken som bokmerke eller startside på skjermen.',
    url:`${location.origin}/#skjerm=${scr.token}`,
    note:'Lenken gjelder bare denne skjermen. Alle som har den kan se oversikten. Mistenker du at den er delt for bredt, lag en ny lenke – den gamle slutter å virke med en gang.'});
}
const tip=$('#tip');
document.addEventListener('pointermove', e=>{
  const t = e.target.closest && e.target.closest('[data-tip]');
  if (!t){ tip.classList.remove('on'); return; }
  tip.textContent = t.getAttribute('data-tip'); tip.classList.add('on');
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = e.clientX+14, y = e.clientY+14;
  if (x+w > innerWidth-8) x = e.clientX-w-14;
  if (y+h > innerHeight-8) y = e.clientY-h-14;
  tip.style.left=x+'px'; tip.style.top=y+'px';
});
document.addEventListener('pointerleave', ()=>tip.classList.remove('on'));

/* ================= routing & render ================= */
const noData = ()=> !!S.me && S.configLoaded && !S.screen && rows().length===0;
function views(){
  const empty = noData();
  const v=[];
  if (empty) v.push({k:'info',t:'Info',i:ICN.info});
  else v.push({k:'migrer',t:'Migrer',i:IC.mig});
  v.push({k:'dashboard',t:'Oversikt',i:IC.dash});
  if (S.canEdit) v.push({k:'admin',t:'Admin',i:IC.adm,n:nOpenAvvik()});
  v.push({k:'konto',t:'Konto',i:IC.user});
  return v;
}
/** Startvisning når adressen ikke sier noe annet: oversikten på store skjermer, ellers Migrer. */
function defaultView(){ return innerWidth>=1000 ? 'dashboard' : 'migrer'; }
function route(){
  if (S.screen){ S.view='dashboard'; render(); return; }
  const h = location.hash.replace('#','');
  const ok = views().map(v=>v.k);
  if (ok.includes(h) || h==='info') S.view = h;
  else S.view = noData() ? 'info' : defaultView();
  if (S.me?.mustChange){ render(); return; }
  if (S.view==='konto') void loadMyLog();
  if (S.view==='admin' && S.canEdit){ void loadUsers(); void loadScreens(); if (S.admTab==='logg') void loadLog(); if (S.admTab==='rapport') void loadRapport(); if (S.admTab==='hjelp') void loadHjelpAdmin(); }
  S.sheet = null; S.hjelp = null;
  render(); window.scrollTo(0,0);
}
addEventListener('hashchange', route);
let rq=false;
function schedule(){ if (rq) return; rq=true; requestAnimationFrame(()=>{ rq=false; render(); }); }

/* --- DOM-morph: oppdaterer bare det som faktisk er endret (ingen blinking/omtegning) --- */
function morph(root, html){
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  patchChildren(root, tpl.content);
}
function sameNode(x,y){
  return x.nodeType===y.nodeType && x.nodeName===y.nodeName &&
    (x.nodeType!==1 || (x.getAttribute('data-key')||'')===(y.getAttribute('data-key')||''));
}
function patchChildren(a,b){
  // nøkkelbasert: elementer med data-key gjenbrukes uansett posisjon (animasjoner startes ikke på nytt)
  const keyed = new Map();
  for (const c of a.childNodes) if (c.nodeType===1 && c.hasAttribute('data-key')) keyed.set(c.getAttribute('data-key'), c);
  const isKeyed = n => n && n.nodeType===1 && n.hasAttribute('data-key');
  let cur = a.firstChild;
  for (const y of [...b.childNodes]){
    const k = y.nodeType===1 ? y.getAttribute('data-key') : null;
    let x = null;
    if (k){ x = keyed.get(k) || null; if (x){ keyed.delete(k); if (x.nodeName!==y.nodeName) x = null; } }
    else if (cur && !isKeyed(cur) && sameNode(cur,y)) x = cur;
    if (x){
      if (x === cur) cur = cur.nextSibling; else a.insertBefore(x, cur);
      patchNode(x, y);
    } else a.insertBefore(y, cur);
  }
  while (cur){ const n = cur.nextSibling; cur.remove(); cur = n; }
}
function patchNode(x,y){
  if (x.nodeType!==1){ if (x.nodeValue!==y.nodeValue) x.nodeValue=y.nodeValue; return; }
  for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
  for (const at of [...y.attributes]) if (x.getAttribute(at.name)!==at.value) x.setAttribute(at.name, at.value);
  const focused = x===document.activeElement;
  // data-keep: skjemafelt som brukeren fyller ut – verdien eies av nettleseren, ikke av render()
  if (x.tagName==='INPUT'){ if (!focused && x.type!=='file' && !x.hasAttribute('data-keep')){ const v=y.getAttribute('value')||''; if (x.value!==v) x.value=v; } return; }
  if (x.tagName==='TEXTAREA'){ if (!focused && x.value!==y.textContent) x.value=y.textContent; return; }
  if (x.tagName==='SELECT'){ patchChildren(x,y); if (x.hasAttribute('data-keep')) return; const i=[...y.options].findIndex(o=>o.hasAttribute('selected')); if (i>=0 && !focused && x.selectedIndex!==i) x.selectedIndex=i; return; }
  patchChildren(x,y);
}

function render(){
  const loggedIn = !!S.me;
  if (S.me && S.configLoaded && !S.screen){ // Info vises bare mens det ikke finnes brukere; Migrer bare når det finnes
    const e = noData();
    if (e && S.view==='migrer') S.view = 'info';
    else if (!e && S.view==='info') S.view = defaultView();
  }
  const vs = loggedIn && !S.me.mustChange ? views() : [];
  const nav = list => list.map(v=>`<a href="#${v.k}" class="${S.view===v.k?'on':''}"${v.n?` aria-label="${v.t}, ${v.n} ${v.n===1?'åpent avvik':'åpne avvik'}"`:''}>${v.i}<span>${v.t}</span>${v.n?`<b class="navcnt num" title="${v.n} ${v.n===1?'åpent avvik':'åpne avvik'}" aria-hidden="true">${v.n>99?'99+':v.n}</b>`:''}</a>`).join('');
  morph($('#topTabs'), nav(vs.filter(v=>v.k!=='konto'))); morph($('#bnav'), nav(vs));
  $('#bnav').classList.toggle('hidden', !loggedIn || !!S.me.mustChange);
  morph($('#topUser'), loggedIn ? `<a class="topuser ${S.view==='konto'?'on':''}" href="#konto" title="Konto"><span class="avatar">${esc(initials(S.me.name))}</span>${esc(S.me.name)}</a>${S.me.mustChange?'':hjelpBtn('theme-btn')}${themeBtn()}` : '');
  morph($('#banner'), loggedIn && S.me.ekteRolle && !S.screen ? rolleStripe() : '');
  const t = S.config?.tittel; $('#appTitle').textContent = t ? t : 'EPJ-migrering';
  document.title = (t ? t+' · ' : '') + 'EPJ-migrering';
  const app = $('#app');
  app.className = loggedIn && S.view==='migrer' ? 'app-mig' : '';
  let html;
  if (S.screen && S.screenErr) html = `<div class="empty" data-key="v-screen-err" style="padding:80px 16px;font-size:16px">${esc(S.screenErr)}</div>`;
  else if (!S.authChecked) html = loadingView();
  else if (!loggedIn) html = authView();
  else if (S.me.mustChange) html = mustChangeView();
  else if (!S.configLoaded) html = loadingView();
  else if (S.view==='dashboard') html = dashView();
  else if (S.view==='admin') html = adminView();
  else if (S.view==='konto') html = kontoView();
  else if (S.view==='info') html = infoView();
  else html = migView();
  morph(app, html + (loggedIn && S.hjelp && !S.me.mustChange ? hjelpDialog() : ''));
  // ark og bekreftelse ligger i eget lag – flyttes aldri, så animasjoner spilles bare én gang
  morph($('#overlay'), (loggedIn && S.view==='migrer' && S.configLoaded) ? sheetView(rows(), now()) + celebrateView() : (loggedIn && S.view==='dashboard' && S.configLoaded ? dcView() : ''));
  document.body.classList.toggle('locked', !!S.sheet);
  document.body.classList.toggle('authing', S.authChecked && (!loggedIn || !!S.me.mustChange) && !S.screen);
}
function loadingView(){
  if (S.stale) return `<div class="empty" data-key="v-load" style="padding:80px 0">Får ikke kontakt med serveren ennå. Sjekk nettverket – siden prøver videre av seg selv.</div>`;
  return `<div class="mig" data-key="v-load" style="padding-top:20px"><div class="skel" style="height:48px;margin-bottom:16px"></div><div class="skel" style="height:300px;margin-bottom:12px"></div><div class="skel" style="height:80px"></div></div>`;
}

/* ---------- INNLOGGING / FØRSTE OPPSETT ---------- */
const MS_LOGO = '<svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true" style="flex:none"><path fill="#f25022" d="M1 1h9v9H1z"/><path fill="#7fba00" d="M11 1h9v9h-9z"/><path fill="#00a4ef" d="M1 11h9v9H1z"/><path fill="#ffb900" d="M11 11h9v9h-9z"/></svg>';
/** Feilkoder fra Microsoft-innloggingen (?entra=<kode>, satt av serveren). */
const ENTRA_ERR = {
  'ingen-rolle': 'Du er logget inn hos Microsoft, men har ikke fått en rolle i EPJ-migrering. Be IT eller koordinatoren om tilgang.',
  deaktivert: 'Kontoen din er deaktivert i EPJ-migrering. Kontakt koordinatoren.',
  avbrutt: 'Innloggingen hos Microsoft ble avbrutt.',
  forsok: 'For mange forsøk. Vent 15 minutter og prøv igjen.',
  feil: 'Innloggingen med Microsoft mislyktes. Prøv igjen. Skjer det igjen, kontakt koordinatoren.',
};
function authView(){
  const err = S.authErr ? `<div class="err" role="alert">${esc(S.authErr)}</div>` : '';
  if (S.setupNeeded) return `<div class="auth fade" data-key="v-setup"><div class="card">
    <div class="logo">${IC.logo}</div>
    <h1>Førstegangsoppsett</h1>
    <p class="sub">Første gang verktøyet startes: opprett kontoen til koordinatoren. Du kan legge til medarbeidere etterpå under <b>Admin</b>.</p>
    <form data-form="setup" autocomplete="on">${err}
      <div class="field"><label for="sName">Fullt navn</label><input class="input" id="sName" name="name" data-keep required autocomplete="name"></div>
      <div class="field"><label for="sUser">Brukernavn</label><input class="input" id="sUser" name="username" data-keep required autocomplete="username" autocapitalize="off" spellcheck="false"></div>
      <div class="field"><label for="sPw">Passord <span class="muted" style="font-weight:400">(minst 8 tegn)</span></label><input class="input" id="sPw" name="password" type="password" data-keep required minlength="8" autocomplete="new-password"></div>
      <div class="field"><label for="sPw2">Gjenta passord</label><input class="input" id="sPw2" name="password2" type="password" data-keep required minlength="8" autocomplete="new-password"></div>
      <button class="btn primary" type="submit" ${S.authBusy?'disabled':''}>${S.authBusy?'Oppretter…':'Opprett koordinator og logg inn'}</button>
    </form>${S.login?.entra?`<div class="or"><span>eller</span></div><a class="btn tint ms-btn" style="margin-top:0" href="/api/auth/entra/start">${MS_LOGO} Logg inn med Microsoft</a>
    <p class="note-sm auth-foot">Med Microsoft blir den første som har rollen Koordinator i Entra ID koordinator. Lag gjerne også en koordinator med passord her, som reserve.</p>`:''}</div></div>`;
  const L = S.login || {passord:true, entra:false};
  const ms = L.entra ? `<a class="btn ${L.passord?'tint':'primary'} ms-btn" href="/api/auth/entra/start" data-key="ms">${MS_LOGO} Logg inn med Microsoft</a>` : '';
  if (!L.passord) return `<div class="auth login fade" data-key="v-login"><div class="card">
    <div class="logo">${IC.logo}</div>
    <h1>EPJ-migrering</h1>
    <p class="sub">Logg inn med jobbkontoen din</p>${err}
    ${ms}
    <p class="note-sm auth-foot">Får du ikke logget inn? Be IT eller koordinatoren om å gi deg en rolle i EPJ-migrering.</p></div></div>`;
  return `<div class="auth login fade" data-key="v-login"><div class="card">
    <div class="logo">${IC.logo}</div>
    <h1>EPJ-migrering</h1>
    <p class="sub">Logg inn for å fortsette</p>
    ${L.entra?`${err}${ms}<div class="or"><span>eller med brukernavn</span></div>`:''}
    <form data-form="login" autocomplete="on">${L.entra?'':err}
      <div class="field"><label for="lUser">Brukernavn</label><input class="input" id="lUser" name="username" placeholder="Brukernavn" data-keep required autocomplete="username" autocapitalize="off" spellcheck="false"></div>
      <div class="field"><label for="lPw">Passord</label><input class="input" id="lPw" name="password" type="password" placeholder="Passord" data-keep required autocomplete="current-password"></div>
      <button class="btn primary" type="submit" ${S.authBusy?'disabled':''}>${S.authBusy?'Logger inn…':'Logg inn'}</button>
    </form>
    <div class="or"><span>eller</span></div>
    <button class="btn tint" type="button" data-act="qrScan" ${S.authBusy?'disabled':''}>${ICN.qr.replace('<svg','<svg width="20" height="20"')} Logg inn med QR-kode</button>
    <p class="note-sm auth-foot">Har du ikke konto? Be koordinatoren om å opprette en til deg.</p></div></div>`;
}
/* ---------- QR-innlogging: skann innloggings-QR (laget av koordinator) med kameraet ----------
   QR-koden inneholder <adresse>/#inn=<engangstoken>. Tokenet sendes til /api/login-link, som er
   uendret (engangsbruk, utløp, hastighetsbegrensning). Bare koder med gyldig token-format sendes. */
let scanState = null;
function tokenFromQr(text){
  const m = /#inn=([A-Za-z0-9_-]{20,100})$/.exec(String(text).trim());
  return m ? m[1] : null;
}
function loadJsQR(){
  if (window.jsQR) return Promise.resolve();
  return new Promise((ok,fail)=>{ const s=document.createElement('script'); s.src='vendor/jsQR.js'; s.onload=ok; s.onerror=()=>fail(new Error('jsQR')); document.head.appendChild(s); });
}
function stopScan(){
  const scan = scanState; scanState = null;
  if (!scan) return;
  scan.stopped = true; cancelAnimationFrame(scan.raf);
  if (scan.stream) scan.stream.getTracks().forEach(t=>t.stop());
  scan.el.remove();
  document.removeEventListener('keydown', scan.onKey);
}
async function startScan(){
  if (scanState) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext){
    S.authErr = 'Kameraet krever en sikker tilkobling (https). Logg inn med brukernavn og passord.'; render(); return;
  }
  const el = document.createElement('div');
  el.className = 'scan-bg'; el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label','Skann QR-kode');
  el.innerHTML = `<div class="scan"><div class="scan-view"><video playsinline muted></video><div class="scan-frame"></div></div><div class="scan-msg" aria-live="polite">Starter kamera …</div><button class="btn" type="button">Avbryt</button></div>`;
  document.body.appendChild(el);
  const scan = scanState = {el, stream:null, raf:0, stopped:false, onKey:e=>{ if (e.key==='Escape') stopScan(); }};
  document.addEventListener('keydown', scan.onKey);
  el.querySelector('button').onclick = stopScan;
  const msg = t=>{ const m = el.querySelector('.scan-msg'); if (m) m.textContent = t; };
  try{
    await loadJsQR();
    scan.stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}, width:{ideal:1280}}, audio:false});
  }catch(e){
    if (scan.stopped) return; // brukeren avbrøt
    stopScan();
    S.authErr = e && e.name==='NotAllowedError'
      ? 'Kameratilgang ble avslått. Tillat kamera i nettleseren, eller logg inn med brukernavn og passord.'
      : 'Kunne ikke starte kameraet. Logg inn med brukernavn og passord.';
    render(); return;
  }
  if (scan.stopped){ scan.stream.getTracks().forEach(t=>t.stop()); return; }
  const v = el.querySelector('video'); v.srcObject = scan.stream; await v.play().catch(()=>{});
  msg('Hold QR-koden foran kameraet');
  const cv = document.createElement('canvas'), cx = cv.getContext('2d',{willReadFrequently:true});
  let last = 0, warned = 0;
  const tick = t=>{
    if (scan.stopped) return;
    scan.raf = requestAnimationFrame(tick);
    if (t-last < 120 || v.readyState < 2 || !v.videoWidth) return;
    last = t;
    const sc = Math.min(1, 640/v.videoWidth);
    cv.width = Math.round(v.videoWidth*sc); cv.height = Math.round(v.videoHeight*sc);
    cx.drawImage(v,0,0,cv.width,cv.height);
    const img = cx.getImageData(0,0,cv.width,cv.height);
    const code = window.jsQR(img.data, cv.width, cv.height, {inversionAttempts:'dontInvert'});
    if (!code || !code.data) return;
    const token = tokenFromQr(code.data);
    if (!token){ if (t-warned > 2500){ warned = t; msg('Dette er ikke en innloggings-QR for denne appen.'); } return; }
    stopScan(); void qrLogin(token);
  };
  scan.raf = requestAnimationFrame(tick);
}
async function qrLogin(token){
  S.authBusy = true; S.authErr = ''; render();
  try{ const r = await api('POST','/api/login-link',{token}); S.authBusy = false; await afterLogin(r.user); }
  catch(e){ S.authBusy = false; S.authErr = e.status ? (e.message||'Lenken virker ikke.') : 'Får ikke kontakt med serveren. Prøv igjen.'; render(); }
}
addEventListener('pagehide', stopScan);
async function afterLogin(user){
  S.me = user; setRole(); S.authErr=''; S.setupNeeded=false;
  // husk åpen bruker bare for samme konto på denne enheten
  if (ls.get('curUser')!==user.id){ S.cur=null; ls.set('cur',null); }
  ls.set('curUser', user.id);
  route();
  if (user.mustChange) return; // først nytt passord (mustChangeView), deretter lastes data
  try { await loadState(); } catch(e){ handleWriteErr(e); }
  connect();
}
async function submitAuth(kind, form){
  const f = Object.fromEntries(new FormData(form));
  if (kind==='setup' && f.password!==f.password2){ S.authErr='Passordene er ikke like.'; render(); return; }
  S.authBusy = true; S.authErr=''; render();
  try{
    const r = await api('POST', kind==='setup'?'/api/setup':'/api/login', f);
    S.authBusy=false;
    await afterLogin(r.user);
  }catch(e){ S.authBusy=false; S.authErr = e.message || 'Noe gikk galt.'; render(); const pw=form.querySelector('[type=password]'); if(pw){ pw.value=''; pw.focus(); } }
}

/* ---------- Bytt rolle (koordinator) ----------
 * Koordinator kan se og bruke appen som medarbeider eller kun lesing i denne økten. Serveren håndhever den valgte rollen;
 * kontoen er fortsatt koordinator, og man kommer alltid tilbake fra stripen øverst eller under Konto. */
const ROLLE_VALG = [['admin','Koordinator'],['medarbeider','Medarbeider'],['leser','Kun lesing']];
function rolleCard(){
  const me = S.me; if (me.role!=='admin' && !me.ekteRolle) return '';
  return `<div class="card pad" data-key="rolle-card">
    <h2>Bytt rolle</h2>
    <div class="segctl" role="radiogroup" aria-label="Rolle">${ROLLE_VALG.map(([v,l])=>`<button role="radio" aria-checked="${me.role===v}" class="${me.role===v?'on':''}" data-act="byttRolle" data-r="${v}" ${S.rolleBusy?'disabled':''}>${l}</button>`).join('')}</div>
    <p class="note-sm" style="margin:10px 0 0">Se og bruk appen slik medarbeidere og lesere gjør, med deres hjelpetekst og tilganger. Gjelder bare denne enheten til du bytter tilbake eller logger ut. Kontoen din er fortsatt koordinator.</p>
  </div>`;
}
function rolleStripe(){
  return `<div class="rolle-stripe" data-key="rolle-stripe" role="status"><span>Du ser appen som <b>${esc(ROLE_LABEL[S.me.role]||S.me.role)}</b></span><button class="btn sm" data-act="byttRolle" data-r="admin" ${S.rolleBusy?'disabled':''}>Tilbake til koordinator</button></div>`;
}
async function byttRolle(rolle){
  if (S.rolleBusy || rolle===S.me.role) return;
  S.rolleBusy = true; render();
  try{
    const r = await api('POST','/api/me/rolle',{rolle});
    S.me = r.user;
    setRole(); S.hjelp = null; S.sheet = null;
    toast(rolle==='admin' ? 'Tilbake som koordinator' : `Du ser nå appen som ${ROLE_LABEL[rolle].toLowerCase()}`);
    if (location.hash==='#admin' && rolle!=='admin') location.hash = 'konto'; else route();
  }catch(e){ handleWriteErr(e); }
  finally{ S.rolleBusy = false; render(); }
}

/* ---------- KONTO ---------- */
function kontoView(){
  const me = S.me;
  const mineTotal = myDoneCount(rows());
  const m = S.kontoMsg;
  const hist = S.myLog;
  const hrow = l=>`<tr><td class="rsub" style="white-space:nowrap">${esc(logTime(l.at))}</td><td><span class="num" style="font-weight:600">${esc(l.epjId)}</span></td><td>${esc(LOG_LABEL[l.handling]||l.handling)}${logDesc(l)?`<div class="rsub log-d">${esc(logDesc(l))}</div>`:''}</td></tr>`;
  return `<div class="adm fade konto-grid" data-key="v-konto">
    <div class="konto-side"><div class="card pad prof">
      <div class="prof-head"><div class="avatar prof-av">${esc(initials(me.name))}</div>
        <div class="grow"><div class="prof-name">${esc(me.name)}</div><div class="prof-user">${esc(me.username)}</div></div>
        <span class="badge ny">${esc(ROLE_LABEL[me.role]||me.role)}</span></div>
      <dl class="prof-stat"><div><dt>Behandlet av deg</dt><dd class="num">${fmt(mineTotal)}</dd></div></dl>
      <p class="note-sm" style="margin:0">${esc(ROLE_HELP[me.role]||'')}.</p>
      <button class="btn ghost prof-help" data-act="hjelp">${ICN.help} Hjelp for ${esc((ROLE_LABEL[me.role]||me.role).toLowerCase())}</button>
      <button class="btn prof-out" data-act="logout">${IC.logout} Logg ut</button>
    </div>
    ${rolleCard()}
    <div class="card pad">
      <h2>Utseende</h2>
      <div class="segctl" role="radiogroup" aria-label="Utseende">${THEMES.map(([v,l])=>`<button role="radio" aria-checked="${themePref()===v}" class="${themePref()===v?'on':''}" data-act="theme" data-t="${v}">${l}</button>`).join('')}</div>
      <p class="note-sm" style="margin:10px 0 0">Lys eller mørk, eller følg innstillingen på enheten.</p>
    </div>
    ${me.entra?`<div class="card pad">
      <h2>Innlogging</h2>
      <p class="note-sm" style="margin:0">Du logger inn med Microsoft-kontoen din. Passord, tofaktor og rolle styres i kommunens Entra ID, ikke her.</p>
    </div>`:`<div class="card pad">
      <h2>Bytt passord</h2>
      <form data-form="password">${m?`<div class="${m.ok?'infobox':'err'}" style="margin:0 0 12px">${esc(m.text)}</div>`:''}
        <input type="text" name="username" value="${esc(me.username)}" autocomplete="username" class="hidden" data-keep>
        <div class="field"><label for="pCur">Nåværende passord</label><input class="input" id="pCur" name="current" type="password" data-keep required autocomplete="current-password"></div>
        <div class="field"><label for="pNew">Nytt passord <span class="muted" style="font-weight:400">(minst 8 tegn)</span></label><input class="input" id="pNew" name="password" type="password" data-keep required minlength="8" autocomplete="new-password"></div>
        <div class="field"><label for="pNew2">Gjenta nytt passord</label><input class="input" id="pNew2" name="password2" type="password" data-keep required minlength="8" autocomplete="new-password"></div>
        <button class="btn primary" type="submit" style="width:100%">Lagre nytt passord</button>
      </form>
      <p class="note-sm">Andre enheter der du er innlogget, blir logget ut.</p>
    </div>`}</div>
    <div class="card pad konto-hist">
      <h2>Min historikk</h2>
      <p class="sub" style="margin-top:-4px">Hva du selv har gjort med hvilke gamle EPJ-ID-er. Nyeste først.</p>
      <form class="logf" data-form="myLogFilter"><input class="input" name="epj" placeholder="Søk i gammel EPJ-ID (begynner med)" value="${esc(S.myQ)}" autocomplete="off" aria-label="Søk i gammel EPJ-ID"><button class="btn sm primary" type="submit">Søk</button>${S.myQ?'<button class="btn sm ghost" type="button" data-act="myLogClear">Nullstill</button>':''}</form>
      ${!hist ? '<div class="skel" style="height:120px"></div>' : hist.length ? `<div class="stbl-wrap"><table class="stbl"><thead><tr><th>Tidspunkt</th><th>Gammel EPJ-ID</th><th>Handling</th></tr></thead><tbody>${hist.map(hrow).join('')}</tbody></table></div>${pager(S.myPg,'myLogPage')}` : `<p class="note-sm">${S.myQ?'Ingen treff.':'Du har ikke gjort noe ennå.'}</p>`}
    </div>
  </div>`;
}
async function submitPassword(form){
  const f = Object.fromEntries(new FormData(form));
  if (f.password!==f.password2){ S.kontoMsg={ok:false,text:'De nye passordene er ikke like.'}; render(); return; }
  try{
    await api('POST','/api/me/password',{current:f.current, password:f.password}); form.reset(); S.kontoMsg={ok:true,text:'✓ Passordet er endret.'};
    if (S.me.mustChange){ S.me.mustChange = false; S.kontoMsg = null; toast('Passordet er lagret. Velkommen!'); return afterLogin(S.me); }
  }
  catch(e){ S.kontoMsg={ok:false,text:e.message}; }
  render();
}
/** Første innlogging med startpassord fra koordinatoren: velg eget passord før noe annet. */
function mustChangeView(){
  const m = S.kontoMsg;
  return `<div class="auth fade" data-key="v-mustchange"><div class="card">
    <div class="logo">${IC.logo}</div>
    <h1>Velg ditt eget passord</h1>
    <p class="sub">Hei ${esc(S.me.name)}! Du er logget inn med et startpassord. Velg et nytt passord som bare du kjenner, før du fortsetter.</p>
    <form data-form="password">${m&&!m.ok?`<div class="err" role="alert">${esc(m.text)}</div>`:''}
      <input type="text" name="username" value="${esc(S.me.username)}" autocomplete="username" class="hidden" data-keep>
      <div class="field"><label for="mcCur">Startpassord (fra lappen)</label><input class="input" id="mcCur" name="current" type="password" data-keep required autocomplete="current-password"></div>
      <div class="field"><label for="mcNew">Nytt passord <span class="muted" style="font-weight:400">(minst 8 tegn)</span></label><input class="input" id="mcNew" name="password" type="password" data-keep required minlength="8" autocomplete="new-password"></div>
      <div class="field"><label for="mcNew2">Gjenta nytt passord</label><input class="input" id="mcNew2" name="password2" type="password" data-keep required minlength="8" autocomplete="new-password"></div>
      <button class="btn primary" type="submit" style="width:100%">Lagre og fortsett</button>
    </form>
    <p class="note-sm auth-foot"><button class="btn ghost sm" type="button" data-act="logout">Logg ut</button></p></div></div>`;
}
async function logout(){
  try{ await api('POST','/api/logout'); }catch{}
  resetSession();
  closeCur(); S.kontoMsg=null; S.myLog=undefined; S.logRows=undefined;
  location.hash=''; render();
}

/* ---------- bekreftelse etter «Ferdig» ---------- */
const CELEBRATE_MS = 2400;
function buildCelebration(status, d, id){
  const all = rows(), t = now();
  const scopeKey = S.avdFilter;
  const scope = scopeKey==='*' ? all : avdRows(scopeKey);
  const isThis = r => r._id===id;
  const total = scope.length;
  const left = scope.filter(r=>!isThis(r) && !isDone(r)).length;
  const doneNow = total - left, doneBefore = doneNow - 1;
  const sod = startOfDay();
  const mine = myDoneCount(all.filter(r=>!isThis(r)), sod) + 1;
  const where = scopeKey==='*' ? 'totalt' : 'i ' + avdName(scopeKey);
  const p0 = total ? doneBefore/total*100 : 0, p1 = total ? doneNow/total*100 : 0;
  const crossed = [25,50,75,90].find(m => p0 < m && p1 >= m);
  let title, msg, big=false;
  if (status==='avvik'){
    title = 'Avvik registrert';
    msg = 'Avviket er sendt til oppfølging.';
  } else if (status==='delvis'){
    title = 'Delvis ferdig';
    msg = 'Resten kan fullføres senere av en som kan fylle ut det som mangler.';
  } else if (left===0){
    title = scopeKey==='*' ? 'Alle brukere er migrert' : 'Avdelingen er ferdig'; big = true;
    msg = scopeKey==='*' ? 'Siste bruker er registrert.' : `Alle brukerne ${where} er migrert. Velg en ny avdeling for å fortsette.`;
  } else if (crossed){
    title = `${crossed} % behandlet`; big = true;
    msg = `${fmt(left)} igjen ${where}.`;
  } else if (mine % 10 === 0){
    title = `${mine} registrert i dag`; big = true;
    msg = `${fmt(left)} igjen ${where}.`;
  } else {
    title = 'Registrert';
    msg = left===1 ? `Én igjen ${where}.` : `${fmt(left)} igjen ${where}. ${Math.floor(p1)} % er behandlet.`;
  }
  return {key:'c'+t, status, epjId:d.epjId, title, msg, big, left, mine, pct:p1, until:t+CELEBRATE_MS};
}
let celebrateT = null;
function startCelebration(c){
  S.celebrate = c; clearTimeout(celebrateT);
  // En gammel melding (f.eks. «Ikke aktuelt … Angre» for brukeren som nettopp ble ferdig) skal ikke ligge over knappene i bekreftelsen.
  clearTimeout(toastT); $('#toast').classList.remove('on');
  haptic(c.status==='ferdig' ? [12,60,18] : 25);
  celebrateT = setTimeout(endCelebration, CELEBRATE_MS);
  render();
}
function endCelebration(){ clearTimeout(celebrateT); if (!S.celebrate) return; S.celebrate = null; render(); window.scrollTo({top:0}); }
function celebrateView(){
  const c = S.celebrate; if (!c) return '';
  const ok = c.status!=='avvik';
  return `<div class="cele ${ok?'ok':'av'}" data-act="celeNext" data-key="${c.key}" role="status" aria-live="polite">
    <div class="cele-in">
      <div class="cele-badge">        ${ok ? `<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg>` : `<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M26 15v14M26 36.5v.5"/></svg>`}</div>
      <div class="cele-id">${esc(c.epjId)}</div>
      <h2 class="cele-t">${esc(c.title)}</h2>
      <p class="cele-m">${esc(c.msg)}</p>
      <div class="cele-stats"><span><b class="num">${fmt(c.mine)}</b> av deg i dag</span><span><b class="num">${fmt(c.left)}</b> igjen</span></div>
      <div class="cele-acts">
        <button class="btn ghost" data-act="celeUndo">${IC.undo} Angre</button>
        <button class="btn ${ok?'good':'primary'}" data-act="celeNext">${c.left?'Neste nå':'Fortsett'} ${IC.arrow}</button>
      </div>
      <div class="cele-timer"><span style="animation-duration:${CELEBRATE_MS}ms"></span></div>
    </div></div>`;
}

/* ---------- MIGRER (app) ---------- */
const IC2 = {
  lock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  chev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  dots:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  clock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  tick:'<svg class="tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  na:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M6 18L18 6"/></svg>',
  pen:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>'
};
function ring(c){
  const R=80, C=2*Math.PI*R, f=c.total?c.ferdig/c.total:0, a=c.total?c.avvik/c.total:0;
  return `<div class="ring"><svg viewBox="0 0 188 188">
    <circle cx="94" cy="94" r="${R}" stroke="var(--surface-2)"/>
    <circle cx="94" cy="94" r="${R}" stroke="var(--warn)" stroke-dasharray="${(f+a)*C} ${C}" opacity="${a?1:0}"/>
    <circle cx="94" cy="94" r="${R}" stroke="var(--good)" stroke-dasharray="${f*C} ${C}" opacity="${f?1:0}"/>
  </svg><div class="c"><b class="num">${Math.floor(pct(c.ferdig+c.avvik,c.total))}%</b><span>behandlet</span></div></div>`;
}
function infoView(){
  const art = `<svg class="zero-art" viewBox="0 0 320 120" fill="none" aria-hidden="true">
    <g stroke="var(--axis)" stroke-width="1.5">
      <rect x="8" y="14" width="116" height="92" rx="12" fill="var(--surface-2)"/>
      <rect x="196" y="14" width="116" height="92" rx="12" fill="var(--surface)"/>
    </g>
    <g fill="var(--axis)"><rect x="22" y="32" width="56" height="7" rx="3.5"/><rect x="22" y="50" width="84" height="7" rx="3.5"/><rect x="22" y="68" width="68" height="7" rx="3.5"/><rect x="22" y="86" width="76" height="7" rx="3.5"/></g>
    <g fill="var(--accent)" opacity=".28"><rect x="210" y="32" width="56" height="7" rx="3.5"/><rect x="210" y="50" width="84" height="7" rx="3.5"/><rect x="210" y="68" width="68" height="7" rx="3.5"/><rect x="210" y="86" width="76" height="7" rx="3.5"/></g>
    <path d="M136 60h48" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="2 7"/>
    <path d="M178 52l8 8-8 8" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  const step = (n, tit, txt, act='') => `<li><span class="zero-n">${n}</span><div class="zero-b"><b>${tit}</b><span>${txt}</span>${act?`<div class="zero-act">${act}</div>`:''}</div></li>`;
  const go = (tab, label, cls='ghost') => `<button class="btn ${cls}" type="button" data-act="goAdmin" data-t="${tab}">${label}</button>`;
  const hero = S.canEdit
    ? `<h2>Kom i gang med migreringen</h2><p class="zero-sub">Det ligger ingen brukere i databasen ennå. Fire ting må på plass før medarbeiderne kan begynne å krysse av. Migrer-siden dukker opp av seg selv så snart brukerlisten er lastet opp.</p>`
    : `<h2>Her er det ingenting å migrere ennå</h2><p class="zero-sub">Koordinator må først laste opp listen over brukere. Så snart den er klar, dukker Migrer opp her av seg selv – du trenger ikke laste siden på nytt.</p><div class="zero-wait"><span class="zero-dot"></span>Venter på koordinator</div>`;
  const setup = !S.canEdit ? '' : `<div class="card pad info-wide"><h2>Oppsett i fire steg</h2><ol class="zero-steps">
      ${step(1,'Last opp brukerlisten','Excel eller CSV med gammel EPJ-ID og avdeling. Bare disse to kolonnene lagres. Du kan laste opp flere filer – ID-er som allerede finnes, hoppes over.',`${go('import','Gå til import','primary')}<button class="btn ghost" type="button" data-act="sampleXlsx">${IC.download} Eksempelfil (.xlsx)</button>`)}
      ${step(2,'Tilpass sjekklisten','Punktene medarbeiderne krysser av for hver bruker. Standardlisten fungerer fint å starte med, og du kan gi migreringen et navn som vises øverst og på oversikten.',go('oppsett','Gå til oppsett'))}
      ${step(3,'Gi medarbeiderne tilgang','Opprett en konto per person, og del en engangslenke eller QR-kode (gyldig i 24 timer) slik at de slipper å skrive passord på mobilen.',go('users','Gå til medarbeidere'))}
      ${step(4,'Sett opp infoskjermer (valgfritt)','Hver storskjerm får sin egen lenke som viser fremdriften live uten innlogging. Du ser om skjermen er online og kan stenge en enkelt skjerm ute.',go('infoskjerm','Gå til infoskjerm'))}
    </ol></div>`;
  const list = items => `<ul class="info-list">${items.map(x=>`<li>${x}</li>`).join('')}</ul>`;
  return `<div class="info fade" data-key="v-info">
    <div class="card pad info-hero"><div class="info-hero-t">${hero}</div><div class="zero-art-wrap">${art}<div class="zero-cap"><span>Gammel EPJ</span><span>Ny EPJ</span></div></div></div>
    ${setup}
  </div>`;
}
function migView(){
  const all = rows();
  const t = now();
  const keys = avdKeys();
  if (S.avdFilter!=='*' && !keys.includes(S.avdFilter)) S.avdFilter='*';
  const scope = S.avdFilter==='*' ? all : avdRows(S.avdFilter);
  const c = counts(scope, t);
  const sod = startOfDay();
  const mineToday = myDoneCount(all, sod);
  const mineTotal = myDoneCount(all);
  const liveCls = S.stale ? 'warn' : (S.lastSnap ? 'on' : '');

  const d = getCur();
  if (S.cur!=null && !d) closeCur();

  // Et gammelt valg av «Delvise» skal ikke slå seg på igjen av seg selv når noen senere parkerer en ny bruker.
  if (S.queue==='delvis' && !c.delvis){ S.queue='ny'; ls.set('queue','ny'); }
  let body, dock;
  if (d){
    body = curView(d, t);
    const s = st(d, t);
    const mine = !S.readOnly && ((s==='pagar' && d.claimBy===S.me.id) || s==='ny');
    // Knappene følger sjekklisten: «Ferdig» låses til alle punkter er kvittert (og sier hvor mange som gjenstår), «Delvis ferdig» gir bare
    // mening når noe gjenstår og noe er gjort eller forklart i notatet. Serveren håndhever det samme.
    const ck = checklist(), open = ck.map((it,n)=>n).filter(n=>!S.edit?.sjekk[ck[n].id]), left = open.length;
    const any = left < ck.length || !!S.edit?.notat?.trim();
    // Alt jeg selv kan kvittere er kvittert, og det som gjenstår er låst for meg (må tas av en annen): da er «Delvis ferdig» hovedhandlingen.
    // Når neste person åpner brukeren og kan kvittere resten, er det «Ferdig» som gjelder igjen.
    const waiting = left > 0 && open.every(n=>checkBlock(d, S.edit, ck, n));
    const mainBtn = waiting
      ? `<button class="btn primary grow" data-act="delvis"><span>Delvis ferdig</span> ${IC.arrow}</button>`
      : `<button class="btn good grow" data-act="done" ${left?'disabled':''}>${left ? `<span class="btn2"><span>Ferdig</span><small>${left} igjen</small></span>` : `${IC.check.replace('stroke-width="3.2"','stroke-width="2.6"')} Ferdig ${IC.arrow}`}</button>`;
    dock = mine
      ? `<button class="btn warn" data-act="avvik">${IC.flag}<span>Avvik</span></button>
         ${left && !waiting ? `<button class="btn ghost" data-act="delvis" ${any?'':'disabled'}><span>Delvis ferdig</span></button>` : ''}
         ${mainBtn}
         <button class="btn ghost more" data-act="more" aria-label="Flere valg">${IC2.dots}</button>`
      : `<button class="btn primary grow" data-act="next2" ${S.readOnly?'disabled':''}>Hent neste bruker ${IC.arrow}</button>`;
  } else {
    const qm = queueMode(c); // valgt gruppe: uferdige eller delvise
    body = `<div class="card home" data-key="home">
      ${ring(c)}
      ${S.readOnly?'':`<div class="qsel" role="group" aria-label="Hva vil du hente?"><button class="${qm==='ny'?'on':''}" data-act="queue" data-q="ny" aria-pressed="${qm==='ny'}">Uferdige <b class="num">${fmt(c.ny)}</b></button><button class="${qm==='delvis'?'on':''}" data-act="queue" data-q="delvis" aria-pressed="${qm==='delvis'}" ${c.delvis?'':'disabled'}>Delvise <b class="num">${fmt(c.delvis)}</b></button></div>`}
      <div class="lead">${qm==='delvis'?`<b class="num">${fmt(c.delvis)}</b> delvis ferdige venter på å fullføres`:`<b class="num">${fmt(c.ny)}</b> gjenstår`} ${S.avdFilter==='*'?'totalt':'i '+esc(avdName(S.avdFilter))}</div>
      <div class="tri"><span><i class="seg-ferdig"></i>${fmt(c.ferdig)} ferdig</span><span><i class="seg-delvis"></i>${fmt(c.delvis)} delvis</span><span><i class="seg-avvik"></i>${fmt(c.avvik)} avvik</span><span><i class="seg-pagar"></i>${fmt(c.pagar)} pågår</span></div>
      ${qm==='delvis'?`<button class="btn ghost" style="margin-top:14px" data-act="delvisSheet">${ST_ICON.delvis} Velg selv fra listen</button>`:''}
      ${S.readOnly?'<p class="note-sm" style="margin-top:14px">Du har bare lesetilgang. Be koordinatoren endre rollen din til Medarbeider.</p>':''}
    </div>
    <div class="mystats"><div class="card"><b class="num">${fmt(mineToday)}</b><span>Behandlet av deg i dag</span></div><div class="card"><b class="num">${fmt(mineTotal)}</b><span>Behandlet av deg totalt</span></div></div>`;
    const nLeft = qm==='delvis' ? c.delvis : c.ny;
    // Har jeg en aktiv reservasjon i utvalget (f.eks. etter «tilbake»), gir «Hent neste» den samme brukeren igjen.
    const resume = S.readOnly ? null : scope.find(r=>r.status==='ny' && r.claimBy===S.me.id && r.claimUntil>t);
    if (resume) dock = `<button class="btn primary grow" data-act="next" ${S.busy?'disabled':''}>${S.busy?'<span class="spin" style="border-color:rgba(255,255,255,.35);border-top-color:#fff;width:20px;height:20px"></span> Henter…':'Fortsett med '+esc(resume.epjId)+' '+IC.arrow}</button>`;
    else dock = `<button class="btn primary grow" data-act="next" ${S.busy||!nLeft||S.readOnly?'disabled':''}>${S.busy?'<span class="spin" style="border-color:rgba(255,255,255,.35);border-top-color:#fff;width:20px;height:20px"></span> Henter…':(nLeft?(qm==='delvis'?'Hent neste delvis ferdige ':'Hent neste bruker ')+IC.arrow:'Ingen flere her 🎉')}</button>`;
  }
  return `<div class="mig${d?' cur':''}" data-key="v-migrer">
    <div class="appbar">
      ${d?`<button class="iconbtn" data-act="back" aria-label="Tilbake til hovedsiden">${IC2.back}</button>`:''}
      <button class="avdpick" data-act="avdSheet"><span class="dot ${liveCls}"></span><span class="tx"><span class="k">Avdeling · velg eller søk</span><span class="v">${S.avdFilter==='*'?'Alle avdelinger':esc(avdName(S.avdFilter))}</span></span>${IC2.chev}</button>
      <button class="iconbtn" data-act="search" aria-label="Slå opp ID">${IC.search}</button>
      ${hjelpBtn('iconbtn', 'medarbeider', 'migrer')}
    </div>
    <div class="stripe"><span class="num">${fmt(c.ferdig+c.avvik)} / ${fmt(c.total)}</span>${segBar(c)}<span class="num">${Math.floor(pct(c.ferdig+c.avvik,c.total))}%</span></div>
    ${kunngjBanner(t)}${body}${d?ckPanel():''}
    <div class="spacer"></div>
    <div class="dock"><div class="dock-in">${dock}</div></div>
  </div>`;
}
function curView(d, t){
  const items = checklist();
  const e = S.edit || (S.edit = {sjekk:{...(d.sjekk||{})}, notat:d.notat||''});
  const done = items.filter(i=>e.sjekk[i.id]).length;
  const s = st(d, t);
  let warn = '';
  if (s==='pagar' && d.claimBy!==S.me.id) warn = `<div class="warnbox">${IC.flag.replace('<svg','<svg width="18" height="18" style="flex:none"')}<span>${esc(name(d.claimBy))} har overtatt denne brukeren.</span></div>`;
  else if (s==='ferdig' || s==='avvik' || s==='delvis') warn = `<div class="infobox">${ST_ICON[s]} Markert som ${ST_LABEL[s].toLowerCase()} av ${esc(name(d.doneBy))} ${timeStr(d.doneAt)}.</div>`;
  const minsLeft = Math.max(0, Math.round((d.claimUntil - t)/60000));
  // Reservasjonen fornyes hver gang noe lagres. Står man stille i 60 min, går den ut og brukeren blir ledig for andre.
  if (!S.readOnly && s==='ny') warn = `<div class="expbox" role="alert"><div class="expbox-t">${IC2.clock.replace('<svg','<svg width="20" height="20" style="flex:none"')}<div><b>Reservasjonen har gått ut</b><div>Ingen har gjort noe med ${esc(d.epjId)} på 60 minutter, så den er ledig for andre igjen. Det du har krysset av, er lagret.</div></div></div>
    <div class="expbox-b"><button class="btn primary" data-act="expResume" ${S.busy?'disabled':''}>Fortsett med ${esc(d.epjId)}</button><button class="btn ghost" data-act="expNext" ${S.busy?'disabled':''}>Hent neste bruker ${IC.arrow}</button></div></div>`;
  else if (!S.readOnly && s==='pagar' && d.claimBy===S.me.id && minsLeft<=5) warn = `<div class="warnbox" role="status">${IC2.clock.replace('<svg','<svg width="18" height="18" style="flex:none"')}<span class="grow">Reservasjonen går ut om ${minsLeft<1?'under ett minutt':minsLeft+' min'} hvis ingenting lagres.</span><button class="btn sm ghost" data-act="extend">Forleng 60 min</button></div>`;
  const timer = (s==='pagar' && d.claimBy===S.me.id) ? `<span class="timer ${minsLeft<5?'low':''}">${IC2.clock}${minsLeft} min</span>`
    : s==='ny' ? `<span class="timer low">${IC2.clock}Utløpt</span>` : badge(s);
  const showNote = S.noteOpen || e.notat;
  return `<article class="card pcard enter" data-key="cur-${esc(S.cur)}">
    <div class="pt">
      <div class="pt-top"><span class="idlbl">Gammel EPJ-ID</span>${timer}</div>
      <div class="idrow"><div class="idval num" id="idVal" data-act="copy">${esc(d.epjId)}</div>
        <button class="iconbtn" data-act="copy" aria-label="Kopier ID">${IC.copy}</button></div>
      <div class="meta"><span class="badge ny">${esc(avdName(d.avd))}</span></div>
      <div class="cprog"><span>${done} av ${items.length}</span><div class="bar"><span style="width:${items.length?done/items.length*100:0}%"></span></div></div>
    </div>
    ${warn}
    <ul class="checks">${items.map((i,n)=>{ const b = checkBlock(d,e,items,n), hasInfo = !!(i.info || i.bilder?.length), open = hasInfo && S.infoOpen===i.id;
      const na = e.sjekk[i.id]==='na', ro = S.readOnly;
      return `<li><div class="ckrow${na?' na':''}"><button class="check ${na?'na':e.sjekk[i.id]?'on':''}${b?' locked':''}" data-act="check" data-k="${esc(i.id)}"${b?' aria-disabled="true"':''}${na?' aria-label="'+esc(i.tekst)+': ikke aktuelt. Trykk for å angre."':''}><span class="box">${b?IC2.lock:na?ICN_NA:IC.check}</span><span class="t">${esc(i.tekst)}${b?`<span class="who">${esc(b.kort)}</span>`:checkSub(d,i,e)}</span></button>${ro||(e.sjekk[i.id]&&!na)?'':`<button class="ckna${na?' on':''}" data-act="ckNa" data-k="${esc(i.id)}" aria-pressed="${na}" aria-label="${na?'Angre ikke aktuelt':'Ikke aktuelt'}: ${esc(i.tekst)}" title="${na?'Angre «Ikke aktuelt»':'Ikke aktuelt for denne brukeren'}">${IC2.na}</button>`}${hasInfo?`<button class="ckinfo${open?' on':''}" data-act="ckInfo" data-k="${esc(i.id)}" aria-expanded="${open?'true':'false'}" aria-controls="ckpanel" aria-label="Instruksjon: ${esc(i.tekst)}">${ICN.info}</button>`:''}</div></li>`; }).join('')}</ul>
    <div class="note">${showNote
      ? `<label for="noteTa">Notat <span class="muted" style="font-weight:400">(påkrevd ved avvik)</span></label><textarea class="input" id="noteTa" data-in="note" rows="3" maxlength="5000" placeholder="F.eks. mangler vedtak, må avklares med saksbehandler">${esc(e.notat)}</textarea><p class="note-sm" style="margin:6px 0 0">Ikke skriv sensitive opplysninger i notatet, som navn, fødselsnummer eller helseopplysninger. Bruk den gamle EPJ-ID-en og beskriv bare hva som mangler.</p>`
      : `<button class="addnote" data-act="noteOpen">${IC2.pen} Legg til notat</button>`}</div>
  </article>`;
}
/** Instruksjonen til et sjekkpunkt: sidepanel ved siden av kortet på store skjermer, ark fra bunnen på mobil. */
function infoItem(){ return S.infoOpen ? checklist().find(i=>i.id===S.infoOpen && (i.info || i.bilder?.length)) || null : null; }
function ckPanel(){
  const it = infoItem(); if (!it) return '';
  const n = checklist().indexOf(it)+1;
  return `<div class="sheet-bg ckdlg-bg" data-act="ckInfoClose"><div class="sheet ckdlg" data-act="noop" id="ckpanel" role="dialog" aria-modal="true" aria-labelledby="ckDlgH">
    <div class="sheet-h"><div><div class="ckpanel-k">Instruksjon · punkt ${n}</div><h3 id="ckDlgH">${esc(it.tekst)}</h3></div><button class="iconbtn" data-act="ckInfoClose" aria-label="Lukk instruksjonen">${IC.close}</button></div>
    <div class="sheet-b ckpanel-b">${it.info?`<div class="ckinfo-txt">${esc(it.info)}</div>`:''}${it.bilder?.length?`<div class="ckimgs">${it.bilder.map((bb,k)=>`<a href="/api/bilder/${esc(bb)}" target="_blank" rel="noopener" aria-label="Åpne bilde ${k+1} i full størrelse"><img src="/api/bilder/${esc(bb)}" alt="Bilde ${k+1} til «${esc(it.tekst)}»" loading="lazy"></a>`).join('')}</div>`:''}</div>
    <div class="ckedit-f"><button class="btn primary" data-act="ckInfoClose">Lukk</button></div>
  </div></div>`;
}
function sheetView(all, t){
  if (S.sheet==='avd'){
    const opt = (k, nm, list) => { const c = counts(list, t); return `<button class="opt" data-act="pickAvd" data-avd="${esc(k)}"><div class="grow"><div class="nm">${esc(nm)}</div><div class="sm">${fmt(c.ny)} gjenstår · ${fmt(c.ferdig+c.avvik)} av ${fmt(c.total)} behandlet</div>${segBar(c)}</div>${S.avdFilter===k?IC2.tick:'<span style="width:22px"></span>'}</button>`; };
    const q = S.avdQ.trim().toLowerCase();
    const all_ = avdKeys();
    let keys = all_;
    if (q){
      if (/[%*]/.test(q)){ // wildcard: % eller * = hvilke som helst tegn; hele navnet må passe mønsteret
        const re = new RegExp('^' + q.split(/[%*]+/).map(x=>x.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*') + '$', 'i');
        keys = all_.filter(k=>re.test(avdName(k)) || re.test(String(k)));
      } else {
        const exact = all_.filter(k=>avdName(k).toLowerCase()===q || String(k).toLowerCase()===q);
        const words = q.split(/\s+/).filter(Boolean);
        const hit = (n, w) => /^\d+$/.test(w) ? new RegExp('(?<!\\d)'+w+'(?!\\d)').test(n) : n.includes(w); // tall matcher hele tall: "1" treffer ikke "10"
        keys = exact.length ? exact : all_.filter(k=>{ const n=avdName(k).toLowerCase(); return words.every(w=>hit(n,w)) || String(k).toLowerCase()===q; });
      }
    }
    return `<div class="sheet-bg" data-act="closeSheet" data-key="sheet-avd"><div class="sheet" data-act="noop"><div class="grab"></div>
      <div class="sheet-h"><h3>Velg avdeling</h3><button class="btn sm ghost" data-act="closeSheet">Lukk</button></div>
      <div class="searchbox">${IC.search}<input class="input" id="avdIn" data-in="avdq" placeholder="Søk etter avdeling (% eller * som wildcard)" value="${esc(S.avdQ)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="font-family:inherit;font-size:16px"></div>
      <div class="sheet-b">${opt('*','Alle avdelinger',all)}${keys.map(k=>opt(k, avdName(k), avdRows(k))).join('')}${q && !keys.length ? '<p class="note-sm" style="padding:8px 10px">Ingen avdelinger med dette navnet.</p>' : ''}</div></div></div>`;
  }
  if (S.sheet==='delvis'){
    const list = (S.avdFilter==='*' ? all : avdRows(S.avdFilter)).filter(r=>r.status==='delvis').sort((a,b)=>(a.doneAt||0)-(b.doneAt||0));
    return `<div class="sheet-bg" data-act="closeSheet" data-key="sheet-delvis"><div class="sheet tall" data-act="noop"><div class="grab"></div>
      <div class="sheet-h"><h3>Delvis ferdige</h3><button class="btn sm ghost" data-act="closeSheet">Lukk</button></div>
      <div class="sheet-b"><p class="note-sm" style="padding:8px 10px">${S.avdFilter==='*'?'Alle avdelinger':esc(avdName(S.avdFilter))}. Velg en bruker for å åpne den på nytt, kvittere ut det som mangler og markere den ferdig.</p>
      ${list.length?list.map(r=>`<button class="row" data-act="open" data-open="${esc(r._id)}"><div class="grow"><div class="rid">${esc(r.epjId)}</div><div class="rsub">${esc(avdName(r._avd))} · ${esc(name(r.doneBy))} ${esc(timeStr(r.doneAt))}</div></div>${badge('delvis')}</button>`).join(''):'<p class="note-sm" style="padding:8px 10px">Ingen delvis ferdige her.</p>'}</div></div></div>`;
  }
  if (S.sheet==='search'){
    const q = S.search.trim().toLowerCase();
    let res = [];
    if (q) res = all.filter(r=>String(r.epjId).toLowerCase().includes(q)).sort((a,b)=>{const ax=String(a.epjId).toLowerCase()===q?0:1, bx=String(b.epjId).toLowerCase()===q?0:1; return ax-bx || String(a.epjId).localeCompare(String(b.epjId),'nb',{numeric:true});}).slice(0,50);
    return `<div class="sheet-bg" data-act="closeSheet" data-key="sheet-search"><div class="sheet tall" data-act="noop"><div class="grab"></div>
      <div class="sheet-h"><h3>Slå opp bruker</h3><button class="btn sm ghost" data-act="closeSheet">Ferdig</button></div>
      <div class="searchbox">${IC.search}<input class="input" id="searchIn" data-in="search" inputmode="search" enterkeyhint="search" placeholder="Gammel EPJ-ID" value="${esc(S.search)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
      <div class="sheet-b">${!q?'<p class="note-sm" style="padding:8px 10px">Skriv hele eller deler av ID-en.</p>':res.length?res.map(r=>{const s=st(r,t);return `<button class="row" data-act="open" data-open="${esc(r._id)}"><div class="grow"><div class="rid">${esc(r.epjId)}</div><div class="rsub">${esc(avdName(r._avd))}${r.doneBy&&(s==='ferdig'||s==='avvik'||s==='delvis')?' · '+esc(name(r.doneBy)):''}${s==='pagar'?' · '+esc(name(r.claimBy)):''}</div></div>${badge(s)}</button>`}).join(''):'<p class="note-sm" style="padding:8px 10px">Ingen treff.</p>'}</div></div></div>`;
  }
  if (S.sheet==='more'){
    return `<div class="sheet-bg" data-act="closeSheet" data-key="sheet-more"><div class="sheet" data-act="noop"><div class="grab"></div>
      <div class="sheet-b">
        <button class="opt" data-act="copy">${IC.copy.replace('<svg','<svg class="ic"')}<div class="grow"><div class="nm">Kopier EPJ-ID</div></div></button>
        <button class="opt" data-act="noteOpen">${IC2.pen.replace('<svg','<svg class="ic"')}<div class="grow"><div class="nm">Skriv notat</div></div></button>
        <button class="opt" data-act="extend">${IC2.clock.replace('<svg','<svg class="ic"')}<div class="grow"><div class="nm">Forleng reservasjonen</div><div class="sm">60 nye minutter</div></div></button>
        <button class="opt" data-act="history">${IC.hist.replace('<svg','<svg class="ic"')}<div class="grow"><div class="nm">Vis historikk</div><div class="sm">Hvem har gjort hva med denne brukeren</div></div></button>
        <button class="opt danger" data-act="release">${IC.undo.replace('<svg','<svg class="ic" style="color:var(--crit)"')}<div class="grow"><div class="nm">Legg tilbake i køen</div><div class="sm">Andre kan ta denne brukeren</div></div></button>
      </div></div></div>`;
  }
  return '';
}

/* ---------- DASHBOARD ---------- */
function segBar(c){
  const parts = ['ferdig','delvis','avvik','pagar','ny'].filter(k=>c[k]>0);
  if (!c.total) return `<div class="bar"></div>`;
  return `<div class="bar">${parts.map(k=>`<span class="seg-${k}" style="width:${c[k]/c.total*100}%" data-tip="${ST_LABEL[k]}: ${fmt(c[k])} (${pct(c[k],c.total)} %)"></span>`).join('')}</div>`;
}
function dashHead(t){
  const m = S.dashMode;
  return `<div class="dash-head"><div><div class="idlbl">Statusoversikt</div><h1>${esc(S.config?.tittel || 'EPJ-migrering')}</h1></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${S.screen?'':`<div class="segctl" role="tablist"><button role="tab" aria-selected="${m==='total'}" class="${m==='total'?'on':''}" data-act="dashMode" data-m="total">Totalt</button><button role="tab" aria-selected="${m==='dag'}" class="${m==='dag'?'on':''}" data-act="dashMode" data-m="dag">Dag</button></div>`}
    <span class="sub">Oppdatert ${new Date(S.lastSnap||t).toLocaleTimeString('nb-NO',{hour:'2-digit',minute:'2-digit'})}</span><button class="btn sm ghost" data-act="fs">${IC.full} Fullskjerm</button></div></div>`;
}
function dayBounds(off){
  const a = new Date(); a.setHours(0,0,0,0); a.setDate(a.getDate()-off);
  const b = new Date(a); b.setDate(b.getDate()+1);
  return [a.getTime(), b.getTime()];
}
/* ---------- mange avdelinger / medarbeidere / avvik ----------
   Vanlig visning: hele listen, med scrolling inni kortet (kortene vokser ikke). Infoskjerm og fullskjerm
   kan ikke scrolles: der vises en fast mengde per side, og siden bytter av seg selv hvert ROTATE_MS. */
const ROTATE_MS = 10000;
const fixedLayout = ()=> !!S.screen || !!document.fullscreenElement;
let rotWanted = false, rotTick = 0;
function paged(items, size){
  const fixed = fixedLayout();
  if (!fixed || items.length<=size) return {items, pages:1, page:0, fixed, size, total:items.length};
  rotWanted = true;
  const pages = Math.ceil(items.length/size);
  const page = Math.floor(Date.now()/ROTATE_MS) % pages;
  return {items:items.slice(page*size,(page+1)*size), pages, page, fixed, size, total:items.length};
}
const pageNote = p => p.pages>1 ? `<span class="pgnote">Side ${p.page+1} av ${p.pages} · ${fmt(p.total)} totalt</span>` : '';
const scrolly = p => p.fixed ? '' : ' scrolly';
// tomme rader på siste side holder høyden lik, så fullskjerm-skaleringen ikke hopper
const fillRows = (p, mk) => p.pages>1 ? Array.from({length:p.size-p.items.length}, mk).join('') : '';
setInterval(()=>{ if (!rotWanted || document.hidden || S.view!=='dashboard') return; const k = Math.floor(Date.now()/ROTATE_MS); if (k!==rotTick){ rotTick=k; schedule(); } }, 1000);

/* ---------- varsel på oversikten når noen fullfører en bruker ---------- */
function doneIn(avd){ let n=0, t=0; for (const r of S.data.values()){ if (avd!=null && String(r.avd)!==avd) continue; t++; if (isDone(r)) n++; } return {n, t}; }
let dcT = null;
function dashCelebrate(fresh, b0, avd0){
  const b1 = doneIn(null);
  const step = x=>Math.floor(10*x.n/Math.max(1,x.t));
  const avdDone = Object.keys(avd0).filter(k=>{ const a=doneIn(k); return a.t>0 && a.n>=a.t && avd0[k].n<avd0[k].t; });
  const all = b1.t>0 && b1.n>=b1.t && b0.n<b0.t;
  const pctUp = b1.t>=20 && step(b1)>step(b0);
  const stats = `${fmt(b1.n)} av ${fmt(b1.t)} behandlet · ${Math.floor(pct(b1.n,b1.t))} %`;
  const active = S.dc && S.dc.until>Date.now() ? S.dc : null;
  let c;
  if (all) c = {kind:'big', title:'Alle brukere er behandlet!', msg:`${fmt(b1.t)} av ${fmt(b1.t)} er ferdig eller har avvik.`};
  else if (avdDone.length) c = {kind:'big', title:`${avdDone.map(avdName).join(' og ')} er ferdig!`, msg:`Alle brukere i ${avdDone.length>1?'avdelingene':'avdelingen'} er behandlet.`};
  else if (pctUp) c = {kind:'big', title:`${step(b1)*10} % behandlet!`, msg:'Fortsett det gode arbeidet.'};
  else if (active && active.kind==='big') return;
  else c = {kind:'n', title:'Ny bruker ferdig'};
  // hvem og hvor: en linje per avdeling (nyeste sist), akkumulert mens varselet står
  const items = (active ? active.items : []).map(x=>({...x}));
  for (const r of fresh){
    const k = String(r.avd), a = doneIn(k), who = name(r.doneBy) || 'Noen';
    let it = items.find(x=>x.k===k);
    if (!it){ it = {k, avd:avdName(k), who:[], cnt:0}; items.push(it); }
    it.cnt++; it.n = a.n; it.t = a.t; if (!it.who.includes(who)) it.who.push(who);
  }
  const cnt = fresh.length + (active && active.kind==='n' ? active.cnt : 0);
  if (c.kind==='n') c.title = cnt===1 ? 'Ny bruker ferdig' : `${cnt} nye brukere ferdig`;
  c.cnt = cnt; c.items = items.slice(-3); c.total = {n:b1.n, t:b1.t};
  const dur = c.kind==='big' ? 8000 : 6000;
  S.dc = {...c, stats, key:'dc'+Date.now(), until:Date.now()+dur};
  // Fyrverkeri bare ved milepæler (avdeling ferdig, hver 10. prosent, alt ferdig). Hver enkelt ferdig bruker vises bare med det lille infokortet.
  if (c.kind==='big') fireworks(26, 6500);
  clearTimeout(dcT); dcT = setTimeout(()=>{ S.dc=null; render(); }, dur);
  schedule();
}

/* fyrverkeri på canvas: lett, uten biblioteker. Flere kall mens det pågår forlenger showet. */
const FW = {cv:null, cx:null, parts:[], rockets:[], queue:[], raf:0, last:0, w:0, h:0, dpr:1};
const FW_COLORS = ['#3fae7a','#6fb1e0','#e0a43a','#ffffff','#5ee0d0','#9cc9ea'];
function fireworks(bursts, spanMs){
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const t = performance.now();
  for (let i=0;i<bursts;i++) FW.queue.push(t + (bursts>1 ? i*spanMs/bursts : 0) + Math.random()*spanMs/Math.max(1,bursts)*.6);
  if (FW.cv) return;
  const cv = FW.cv = document.createElement('canvas');
  cv.className = 'fw'; cv.setAttribute('aria-hidden','true');
  document.body.appendChild(cv); FW.cx = cv.getContext('2d');
  const size = ()=>{ FW.dpr = Math.min(2, devicePixelRatio||1); FW.w = innerWidth; FW.h = innerHeight; cv.width = FW.w*FW.dpr; cv.height = FW.h*FW.dpr; };
  size(); FW.last = t; FW.raf = requestAnimationFrame(fwTick);
}
function fwBurst(x, y, color, n){
  const hue2 = FW_COLORS[Math.floor(Math.random()*FW_COLORS.length)];
  for (let i=0;i<n;i++){
    const a = Math.random()*Math.PI*2, v = (.6+Math.random()*.4) * (FW.h*.55) * (Math.random()<.5?1:.7);
    FW.parts.push({x, y, vx:Math.cos(a)*v*.9, vy:Math.sin(a)*v*.9, life:1, dec:.45+Math.random()*.35, c:i%3===0?hue2:color, r:1.6+Math.random()*1.8});
  }
}
function fwTick(t){
  const {cx, w, h, dpr} = FW, dt = Math.min(.05, (t-FW.last)/1000); FW.last = t;
  while (FW.queue.length && FW.queue.some(q=>q<=t)){
    const i = FW.queue.findIndex(q=>q<=t); FW.queue.splice(i,1);
    const tx = w*(.12+Math.random()*.76), ty = h*(.12+Math.random()*.38);
    FW.rockets.push({x:tx+(Math.random()-.5)*w*.1, y:h, tx, ty, c:FW_COLORS[Math.floor(Math.random()*FW_COLORS.length)]});
  }
  cx.setTransform(1,0,0,1,0,0); cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = 'rgba(0,0,0,.22)'; cx.fillRect(0,0,w*dpr,h*dpr);
  cx.globalCompositeOperation = 'lighter'; cx.setTransform(dpr,0,0,dpr,0,0);
  for (const r of FW.rockets){
    const dx = r.tx-r.x, dy = r.ty-r.y, d = Math.hypot(dx,dy), step = Math.min(d, h*1.1*dt);
    r.x += dx/d*step; r.y += dy/d*step;
    cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(r.x, r.y, 2, 0, 7); cx.fill();
    if (d-step < 4){ r.done = true; fwBurst(r.x, r.y, r.c, 64); }
  }
  FW.rockets = FW.rockets.filter(r=>!r.done);
  for (const p of FW.parts){
    p.vx *= 1-1.6*dt; p.vy = p.vy*(1-1.6*dt) + h*.22*dt; p.x += p.vx*dt; p.y += p.vy*dt; p.life -= p.dec*dt;
    if (p.life > 0){ cx.globalAlpha = Math.max(0,p.life); cx.fillStyle = p.c; cx.beginPath(); cx.arc(p.x, p.y, p.r*Math.max(.4,p.life), 0, 7); cx.fill(); }
  }
  cx.globalAlpha = 1; FW.parts = FW.parts.filter(p=>p.life>0);
  if (FW.queue.length || FW.rockets.length || FW.parts.length) FW.raf = requestAnimationFrame(fwTick);
  else { FW.cv.remove(); FW.cv = FW.cx = null; }
}
/* Stor overskrift ved milepæler, og et diskret infokort nederst med hvem som ble ferdig og hvor langt avdelingen har kommet. */
function dcView(){
  const c = S.dc; if (!c) return '';
  const big = c.kind==='big', p = c.total.t ? c.total.n/c.total.t*100 : 0;
  const lines = c.items.map(it=>{ const who = it.who.slice(0,3).join(', ') + (it.who.length>3?' +'+(it.who.length-3):'');
    return `<div class="dc-l"><span class="dc-who">${esc(who)}</span><span class="dc-avd">${esc(it.avd)}</span><span class="dc-n num">${fmt(it.n)}/${fmt(it.t)}</span></div>`; }).join('');
  return `<div class="dc ${big?'big':''}" data-key="${c.key}" role="status" aria-live="polite">
    ${big?`<div class="dc-hero"><div class="dc-t">${esc(c.title)}</div>${c.msg?`<div class="dc-m">${esc(c.msg)}</div>`:''}</div>`:''}
    <div class="dc-card"><svg class="dc-ok" viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg>
      <div class="dc-body"><div class="dc-h">${big?esc(c.items.length?'Sist ferdig':c.title):esc(c.title)}</div>${lines}
        <div class="dc-bar"><span style="width:${p.toFixed(1)}%"></span></div><div class="dc-s">${esc(c.stats)}</div></div></div></div>`;
}
/** Nøkkeltall-kort i oversikten: etikett, verdi, undertekst og valgfri fargeprikk. */
function kpi(l, v, sub, color){
  return `<div class="card kpi"><div class="l">${color?`<i style="background:${color}"></i>`:''}${l}</div><div class="v num">${v}</div><div class="s">${sub}</div></div>`;
}
function dagView(){
  rotWanted = false;
  const all = rows(), t = now();
  const off = S.dashDay, [d0,d1] = dayBounds(off);
  const done = all.filter(r=>isDone(r) && r.doneAt>=d0 && r.doneAt<d1);
  const nFerdig = done.filter(r=>r.status==='ferdig').length, nAvvik = done.length-nFerdig;
  const who = new Set(done.map(r=>r.doneBy));
  const hours = Array.from({length:24},(_,h)=>({h,n:0}));
  for (const r of done) hours[new Date(r.doneAt).getHours()].n++;
  const act = hours.filter(x=>x.n>0);
  const perHour = act.length ? done.length/act.length : 0;
  const hm = ms=>new Date(ms).toLocaleTimeString('nb-NO',{hour:'2-digit',minute:'2-digit'});
  const times = done.map(r=>r.doneAt);
  const span = done.length ? `${hm(Math.min(...times))}–${hm(Math.max(...times))}` : '–';
  const lo = Math.min(7, ...act.map(x=>x.h)), hi = Math.max(16, ...act.map(x=>x.h));
  const bars = hours.filter(x=>x.h>=lo && x.h<=hi).map(x=>({n:x.n, label:String(x.h).padStart(2,'0'), tip:`kl. ${String(x.h).padStart(2,'0')}–${String((x.h+1)%24).padStart(2,'0')}: ${x.n} behandlet`}));
  const title = new Date(d0).toLocaleDateString('nb-NO',{weekday:'long',day:'numeric',month:'long'});
  const nav = `<div class="daynav"><button class="iconbtn" data-act="dayStep" data-d="1" aria-label="Forrige dag">‹</button><div class="daytitle"><b>${off===0?'I dag':off===1?'I går':esc(title)}</b>${off<2?`<span>${esc(title)}</span>`:''}</div><button class="iconbtn" data-act="dayStep" data-d="-1" aria-label="Neste dag" ${off===0?'disabled':''}>›</button>${off?`<button class="btn sm ghost" data-act="dayStep" data-d="0">I dag</button>`:''}</div>`;
  // per avdeling denne dagen
  const per = avdKeys().map(k=>{ const list=avdRows(k); const dd=done.filter(r=>r._avd===k); const cc=counts(list,t);
    return {k, navn:avdName(k), n:dd.length, ferdig:dd.filter(r=>r.status==='ferdig').length, avvik:dd.filter(r=>r.status==='avvik').length, rest:cc.ny+cc.pagar}; })
    .sort((a,b)=>b.n-a.n || a.navn.localeCompare(b.navn,'nb'));
  const maxN = Math.max(1, ...per.map(a=>a.n));
  const ppl = {}; for (const r of done){ const p=ppl[r.doneBy]||(ppl[r.doneBy]={id:r.doneBy,n:0,avvik:0}); p.n++; if(r.status==='avvik') p.avvik++; }
  const people = Object.values(ppl).sort((a,b)=>b.n-a.n);
  const avv = done.filter(r=>r.status==='avvik').sort((a,b)=>b.doneAt-a.doneAt);
  const pA = paged(per.filter(a=>a.n||a.rest), 8), pP = paged(people, 6), pV = paged(avv, 4);
  const empty = `<p class="note-sm" style="padding:8px 2px">Ingen behandlet ${off===0?'ennå i dag':'denne dagen'}.</p>`;
  return `<div class="fade" data-key="v-dashboard-dag">
  ${dashHead(t)}
  ${nav}
  <div class="grid">
    <div class="span-12 kpis">
      ${kpi('Behandlet', fmt(done.length), off===0?`${fmt(done.filter(r=>r.doneAt>=t-3600e3).length)} siste time`:'denne dagen')}
      ${kpi('Ferdig', fmt(nFerdig), done.length?pct(nFerdig,done.length)+' % av dagens':'–', 'var(--good)')}
      ${kpi('Avvik', fmt(nAvvik), 'til oppfølging', 'var(--warn)')}
      ${kpi('Medarbeidere', fmt(who.size), who.size===1?'var aktiv':'var aktive')}
      ${kpi('Per time', fmt(Math.round(perHour)), 'snitt i aktive timer')}
      ${kpi('Aktivitet', span, 'første – siste')}
    </div>
    <div class="card pad span-12"><h2>Behandlet per time</h2>${barChart(bars,'Behandlede brukere per time')}</div>
    <div class="card pad span-8">
      <h2>Avdelinger ${pageNote(pA)}</h2>
      ${per.some(a=>a.n)?`<div class="tbl-wrap${scrolly(pA)}"><table><thead><tr><th>Avdeling</th><th class="avd-bar">Behandlet</th><th class="r">Ferdig</th><th class="r">Avvik</th><th class="r">Gjenstår totalt</th></tr></thead>
        <tbody>${pA.items.map(a=>`<tr><td><b style="font-weight:600">${esc(a.navn)}</b></td><td class="avd-bar"><div class="bar"><span class="seg-ferdig" style="width:${a.n/maxN*100}%"></span></div></td><td class="r num">${fmt(a.ferdig)}</td><td class="r num">${a.avvik?`<span class="badge avvik">${fmt(a.avvik)}</span>`:'0'}</td><td class="r num">${fmt(a.rest)}</td></tr>`).join('')}${fillRows(pA,()=>'<tr class="fill" aria-hidden="true"><td colspan="5">&nbsp;</td></tr>')}</tbody></table></div>`:empty}
    </div>
    <div class="card pad span-4 people">
      <h2>Medarbeidere ${pageNote(pP)}</h2>
      <div class="${scrolly(pP).trim()}">${people.length?pP.items.map(p=>`<div class="row"><div class="avatar">${esc(initials(name(p.id)))}</div><div class="grow"><div style="font-weight:600">${esc(name(p.id))}</div>${p.avvik?`<div class="rsub">${fmt(p.avvik)} avvik</div>`:''}</div><b class="num" style="font-size:20px">${fmt(p.n)}</b></div>`).join('')+fillRows(pP,()=>'<div class="row fill" aria-hidden="true"><div class="avatar">&nbsp;</div><div class="grow"><div>&nbsp;</div></div><b class="num" style="font-size:20px">&nbsp;</b></div>'):empty}</div>
    </div>
    ${avv.length?`<div class="card pad span-12"><h2>Avvik ${off===0?'i dag':'denne dagen'} <span class="badge avvik" style="margin-left:6px">${fmt(avv.length)}</span> ${pageNote(pV)}</h2><div class="${scrolly(pV).trim()}">${pV.items.map(r=>`<div class="row" style="align-items:flex-start"><div class="grow"><div><span class="rid">${esc(r.epjId)}</span> <span class="rsub">· ${esc(avdName(r._avd))}</span></div><div style="font-size:14px;margin:3px 0">${esc(r.notat||'')}</div><div class="rsub">${esc(name(r.doneBy))} · ${hm(r.doneAt)}</div></div></div>`).join('')}</div></div>`:''}
  </div></div>`;
}
function dashView(){
  if (S.dashMode==='dag' && !S.screen) return dagView();
  rotWanted = false;
  const all = rows(), t = now();
  const c = counts(all, t);
  const behandlet = c.ferdig + c.avvik;
  const sod = startOfDay(), hourAgo = t-3600e3;
  const finished = all.filter(r=>isDone(r) && r.doneAt);
  const today = finished.filter(r=>r.doneAt>=sod).length;
  const lastHour = finished.filter(r=>r.doneAt>=hourAgo).length;
  // per dag siste 14 dager
  const days = []; for (let i=13;i>=0;i--){ const d0 = startOfDay(t - i*86400e3); days.push({d0, n:0}); }
  for (const r of finished){ const d0=startOfDay(r.doneAt); const x=days.find(d=>d.d0===d0); if(x) x.n++; }
  const active = days.filter(d=>d.n>0 && d.d0<sod);
  const avgDay = active.length ? active.reduce((a,b)=>a+b.n,0)/active.length : (today||0);
  const remaining = c.ny + c.pagar;
  const estDays = avgDay>0 ? Math.ceil(remaining/avgDay) : null;
  const activeNow = new Set(all.filter(r=>st(r,t)==='pagar').map(r=>r.claimBy)).size;

  // per avdeling
  const per = avdKeys().map(k=>{ const list = avdRows(k); const cc = counts(list, t); return {k, navn:avdName(k), ...cc, p:pct(cc.ferdig+cc.avvik, cc.total), tid:tidStats(list)}; });
  const tidAlle = tidStats(all);
  // Pågår nå: lengst først. Infoskjermen viser ikke dette (EPJ-ID og navn).
  const pagaar = S.screen ? [] : all.filter(r=>st(r,t)==='pagar').sort((a,b)=>(a.claimAt||t)-(b.claimAt||t));
  const nLong = pagaar.filter(r=>r.claimAt && t-r.claimAt>LONG_CLAIM_MS).length;
  const sorters = {navn:(a,b)=>a.navn.localeCompare(b.navn,'nb'), p:(a,b)=>b.p-a.p || a.navn.localeCompare(b.navn,'nb'), ny:(a,b)=>b.ny-a.ny, avvik:(a,b)=>b.avvik-a.avvik};
  per.sort(sorters[S.sortAvd]||sorters.navn);
  if (fixedLayout()) per.sort((a,b)=>b.avvik-a.avvik || (b.ny+b.pagar)-(a.ny+a.pagar) || a.navn.localeCompare(b.navn,'nb')); // uten scrolling: det som trenger mest først
  // per person
  const ppl = {};
  for (const r of finished){ const p = ppl[r.doneBy] || (ppl[r.doneBy]={id:r.doneBy,total:0,today:0,avvik:0}); p.total++; if (r.doneAt>=sod) p.today++; if(r.status==='avvik') p.avvik++; }
  const people = Object.values(ppl).sort((a,b)=>b.today-a.today || b.total-a.total);
  const avvik = all.filter(openAvvik).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
  const pA = paged(per, 8), pP = paged(people, 6), pV = paged(avvik.slice(0,100), 4);

  const thS = (k,l,cls='') => `<th class="sort ${cls}" data-act="sort" data-sort="${k}">${l}${S.sortAvd===k?' ↓':''}</th>`;

  return `<div class="fade" data-key="v-dashboard">
  ${dashHead(t)}
  <div class="grid">
    <div class="card pad span-12">
      <div class="hero">
        <div><div class="pct num">${Math.floor(pct(behandlet,c.total))}<small>%</small></div><div class="sub" style="margin-top:6px">behandlet av ${fmt(c.total)} brukere</div></div>
        <div>${segBar(c)}
          <div class="legend"><span><i class="seg-ferdig"></i>Ferdig ${fmt(c.ferdig)}</span><span><i class="seg-delvis"></i>Delvis ${fmt(c.delvis)}</span><span><i class="seg-avvik"></i>Avvik ${fmt(c.avvik)}</span><span><i class="seg-pagar"></i>Pågår ${fmt(c.pagar)}</span><span><i class="seg-ny"></i>Gjenstår ${fmt(c.ny)}</span></div></div>
      </div>
    </div>
    <div class="span-12 kpis k7">
      ${kpi('Ferdig', fmt(c.ferdig), pct(c.ferdig,c.total)+' % av totalt', 'var(--good)')}
      ${kpi('Avvik', fmt(c.avvik), c.avvik&&avvik.length<c.avvik?`${fmt(avvik.length)} til oppfølging`:'til oppfølging', 'var(--warn)')}
      ${kpi('Gjenstår', fmt(c.ny+c.pagar), fmt(c.pagar)+' under arbeid nå', 'var(--rest)')}
      ${kpi('I dag', fmt(today), fmt(lastHour)+' siste time')}
      ${kpi('Aktive nå', fmt(activeNow), activeNow===1?'medarbeider':'medarbeidere')}
      ${kpi('Estimat', estDays==null?'–':(estDays===0?'Ferdig':'~'+fmt(estDays)+' d'), avgDay?`snitt ${fmt(Math.round(avgDay))} per arbeidsdag`:'for lite data ennå')}
      ${kpi('Tid per bruker', tidAlle?fmtDur(tidAlle.avg):'–', tidAlle?`snitt · median ${fmtDur(tidAlle.median)}`:'ingen målinger ennå')}
    </div>
    ${pagaar.length?pagaarCard(pagaar, nLong, t):''}
    <div class="card pad span-8">
      <h2>Status per avdeling ${pageNote(pA)}</h2>
      ${per.length?`<div class="tbl-wrap${scrolly(pA)}"><table>
        <thead><tr>${thS('navn','Avdeling')}<th class="avd-bar">Fremdrift</th>${thS('p','Behandlet','r')}<th class="r">Ferdig</th>${thS('avvik','Avvik','r')}<th class="r">Pågår</th>${thS('ny','Gjenstår','r')}<th class="r" title="Snitt behandlingstid per bruker">Tid/bruker</th></tr></thead>
        <tbody>${pA.items.map(a=>`<tr><td><b style="font-weight:600">${esc(a.navn)}</b></td><td class="avd-bar">${segBar(a)}</td><td class="r num"><b>${Math.floor(a.p)} %</b></td><td class="r num">${fmt(a.ferdig)}</td><td class="r num">${a.avvik?`<span class="badge avvik">${fmt(a.avvik)}</span>`:'0'}</td><td class="r num">${fmt(a.pagar)}</td><td class="r num">${fmt(a.ny)}</td><td class="r num">${a.tid?fmtDur(a.tid.avg):'–'}</td></tr>`).join('')}${fillRows(pA,()=>'<tr class="fill" aria-hidden="true"><td colspan="8">&nbsp;</td></tr>')}</tbody></table></div>`:'<div class="empty">Ingen avdelinger ennå.</div>'}
    </div>
    <div class="card pad span-4 people">
      <h2>Medarbeidere ${pageNote(pP)}</h2>
      <div class="${scrolly(pP).trim()}">${people.length?pP.items.map(p=>`<div class="row"><div class="avatar">${esc(initials(name(p.id)))}</div><div class="grow"><div style="font-weight:600">${esc(name(p.id))}</div><div class="rsub">${fmt(p.total)} totalt${p.avvik?` · ${fmt(p.avvik)} avvik`:''}</div></div><div style="text-align:right"><b class="num" style="font-size:18px">${fmt(p.today)}</b><div class="rsub">i dag</div></div></div>`).join('')+fillRows(pP,()=>'<div class="row fill" aria-hidden="true"><div class="avatar">&nbsp;</div><div class="grow"><div>&nbsp;</div><div class="rsub">&nbsp;</div></div><div><b class="num" style="font-size:18px">&nbsp;</b></div></div>'):'<div class="empty">Ingen har fullført brukere ennå.</div>'}</div>
    </div>
    <div class="card pad span-7"><h2>Behandlet per dag · siste 14 dager</h2>${dayChart(days)}</div>
    <div class="card pad span-5"><h2>Avvik til oppfølging ${avvik.length?`<span class="badge avvik" style="margin-left:6px">${fmt(avvik.length)}</span>`:''} ${pageNote(pV)}</h2>
      ${S.screen?`<p class="sub" style="margin:4px 0 0">${avvik.length?`${fmt(avvik.length)} ${avvik.length===1?'bruker':'brukere'} trenger oppfølging. Detaljer vises kun for innloggede.`:(c.avvik?'Alle avvik er kvittert ut.':'Ingen avvik registrert.')}</p>`:avvik.length?`<div class="${scrolly(pV).trim()}">${pV.items.map(r=>`<div class="row" style="align-items:flex-start"><div class="grow"><div><span class="rid">${esc(r.epjId)}</span> <span class="rsub">· ${esc(avdName(r._avd))}</span></div><div style="font-size:14px;margin:3px 0">${esc(r.notat||'')}</div><div class="rsub">${esc(name(r.doneBy))} · ${timeStr(r.doneAt)}</div></div>${S.readOnly?'':`<button class="btn sm ghost" data-act="reopen" data-reopen="${esc(r._id)}">Gjenåpne</button>`}</div>`).join('')}</div>`:`<div class="empty">${c.avvik?'Alle avvik er kvittert ut 👍':'Ingen avvik registrert 👍'}</div>`}
    </div>
  </div></div>`;
}
/** «Pågår nå»: hvem jobber med hvilken bruker, og hvor lenge. Lange reservasjoner merkes, og koordinatoren kan legge dem tilbake i køen. */
function pagaarCard(list, nLong, t){
  const pg = paged(list, 5);
  return `<div class="card pad span-12"><h2>Pågår nå <span class="badge pagar" style="margin-left:6px">${fmt(list.length)}</span>${nLong?` <span class="badge avvik" style="margin-left:4px">${fmt(nLong)} over ${LONG_CLAIM_MS/3600e3} t</span>`:''} ${pageNote(pg)}</h2>
    <div class="${scrolly(pg).trim()}">${pg.items.map(r=>{ const dur = r.claimAt ? t-r.claimAt : null, long = dur!=null && dur>LONG_CLAIM_MS;
      return `<div class="row"><div class="avatar">${esc(initials(name(r.claimBy)))}</div><div class="grow"><div><span class="rid">${esc(r.epjId)}</span> <span class="rsub">· ${esc(avdName(r._avd))}</span></div><div class="rsub">${esc(name(r.claimBy))} · ${dur==null?'startet før tidsmåling':'i '+fmtDur(dur)}${long?' <span class="badge avvik">lenge</span>':''}</div></div>${S.canEdit?`<button class="btn sm ghost" data-act="freeRow" data-id="${esc(r._id)}">Legg tilbake i køen</button>`:''}</div>`; }).join('')}</div></div>`;
}
function dayChart(days){
  return barChart(days.map(d=>{ const dt=new Date(d.d0); return {n:d.n, label:`${dt.getDate()}.${dt.getMonth()+1}`, tip:`${dt.toLocaleDateString('nb-NO',{weekday:'short',day:'numeric',month:'short'})}: ${d.n} behandlet`}; }),'Behandlede brukere per dag');
}
function barChart(items, aria){
  const W=640,H=200,pl=30,pr=8,pt=14,pb=26;
  const max = Math.max(4, ...items.map(d=>d.n));
  const step = Math.ceil(max/4/5)*5 || 1; const top = Math.ceil(max/step)*step;
  const bw = (W-pl-pr)/items.length;
  const y = v => pt + (H-pt-pb)*(1-v/top);
  let g = '';
  for (let v=0; v<=top; v+=step){ g += `<line x1="${pl}" x2="${W-pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${pl-6}" y="${y(v)+4}" text-anchor="end">${v}</text>`; }
  const bars = items.map((d,i)=>{
    const x = pl + i*bw + bw*.18, w = bw*.64, h = (H-pt-pb)*(d.n/top);
    const r = Math.min(4, w/2, h);
    const path = h>0 ? `<path d="M${x},${y(0)} V${y(d.n)+r} Q${x},${y(d.n)} ${x+r},${y(d.n)} H${x+w-r} Q${x+w},${y(d.n)} ${x+w},${y(d.n)+r} V${y(0)} Z" fill="var(--accent)"/>` : '';
    const tl = (i%2===items.length%2 || items.length<=7) ? `<text x="${x+w/2}" y="${H-8}" text-anchor="middle">${esc(d.label)}</text>` : '';
    return `<g data-tip="${esc(d.tip)}">${path}<rect x="${pl+i*bw}" y="${pt}" width="${bw}" height="${H-pt-pb}" fill="transparent"/>${tl}</g>`;
  }).join('');
  return `<svg class="daychart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${g}<line x1="${pl}" x2="${W-pr}" y1="${y(0)}" y2="${y(0)}" stroke="var(--axis)"/>${bars}</svg>`;
}

/* ---------- ADMIN ---------- */
async function loadScreens(){
  try{ const r = await api('GET','/api/screens'); if (JSON.stringify(S.adminScreens)!==JSON.stringify(r.screens)){ S.adminScreens = r.screens; schedule(); } }
  catch(e){ handleWriteErr(e); }
}
const ICN = {
  help:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.8"/><circle cx="12" cy="17" r=".6" fill="currentColor"/></svg>',
  info:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".6" fill="currentColor"/></svg>',
  key:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/></svg>',
  block:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>',
  pencil:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.1 2.1 0 00-3-3L5 17v3z"/><path d="M14.5 7.5l3 3"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  qr:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3m4 0v4h-4m-3-2v2m0-7v1"/></svg>',
  refresh:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 00-14.9-3M4 4v4h4"/><path d="M4 13a8 8 0 0014.9 3M20 20v-4h-4"/></svg>',
  shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>',
  link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>',
};
// Lange IPv6-adresser (f.eks. 2a02:a18:8811:105:ac71:c0e1:4668:d9ed) gjør tabellene for brede. Vis en kortform, full adresse i verktøytipset.
function ipKort(ip){
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  if (ip.length <= 20) return ip;
  if (ip.includes(':')){ const g = ip.split(':'); return `${g[0]}:${g[1]}:…:${g[g.length-1]}`; }
  return ip.slice(0,18)+'…';
}
function ipSpan(ip, ukjent){
  if (!ip) return `<span class="conn-ip">${esc(ukjent)}</span>`;
  const k = ipKort(ip);
  return k===ip ? `<span class="conn-ip">${esc(ip)}</span>` : `<span class="conn-ip" data-tip="${esc(ip)}" aria-label="${esc(ip)}">${esc(k)}</span>`;
}
function connList(list){
  return `<div class="conns">${list.map(c=>`<div class="conn">${ipSpan(c.ip,'ukjent IP')}<span class="conn-dev">${esc(c.device)}</span><span class="conn-t">siden ${timeStr(c.since)}</span></div>`).join('')}</div>`;
}
function screenCard(){
  const list = S.adminScreens;
  const nOn = list ? list.filter(x=>x.online).length : 0;
  const row = x => {
    const c = x.conns[0];
    return `<tr>
      <td><b style="font-weight:600">${esc(x.name)}</b>${x.allow&&x.allow.length?`<div class="rsub" title="${esc(x.allow.join(', '))}">${x.allow.length===1?esc(x.allow[0]):x.allow.length+' tillatte nettverk'}</div>`:''}</td>
      <td>${x.online?'<span class="pill-on"><span class="dot on"></span>Online</span>':'<span class="pill-off"><span class="dot"></span>Offline</span>'}</td>
      <td>${c?`${ipSpan(c.ip,'ukjent')}${x.conns.length>1?` <span class="rsub">+${x.conns.length-1}</span>`:''}`:'<span class="rsub">–</span>'}</td>
      <td>${c?esc(c.device):'<span class="rsub">–</span>'}</td>
      <td class="rsub">${x.online?'Nå':(x.last_seen?timeStr(x.last_seen):'Aldri tilkoblet')}</td>
      <td class="r"><div class="ibtns" style="justify-content:flex-end">
        <button class="ibtn" data-act="scrShow" data-sid="${x.id}" data-tip="Vis lenke / QR-kode" aria-label="Vis lenke / QR-kode for ${esc(x.name)}">${ICN.qr}</button>
        <button class="ibtn" data-act="scrRefresh" data-sid="${x.id}" ${x.online?'':'disabled'} data-tip="${x.online?'Last inn denne skjermen på nytt':'Skjermen er ikke online'}" aria-label="Last inn ${esc(x.name)} på nytt">${ICN.refresh}</button>
        <button class="ibtn" data-act="scrRename" data-sid="${x.id}" data-tip="Gi nytt navn" aria-label="Gi ${esc(x.name)} nytt navn">${ICN.pencil}</button>
        <button class="ibtn" data-act="scrAllow" data-sid="${x.id}" data-tip="${x.allow&&x.allow.length?'Begrenset til bestemte IP-adresser':'IP-begrensning (åpen for alle med lenken)'}" aria-label="IP-begrensning for ${esc(x.name)}">${ICN.shield}</button>
        <button class="ibtn" data-act="scrNew" data-sid="${x.id}" data-tip="Lag ny lenke – den gamle slutter å virke" aria-label="Lag ny lenke for ${esc(x.name)}">${ICN.link}</button>
        <button class="ibtn danger" data-act="scrDel" data-sid="${x.id}" data-tip="Slett skjermen og lenken" aria-label="Slett ${esc(x.name)}">${ICN.trash}</button>
      </div></td></tr>`;
  };
  return `<div class="card pad">
    <h2>Infoskjermer uten innlogging</h2>
    <p class="sub" style="margin-top:-4px;line-height:1.6">Hver skjerm får sin egen lenke som viser statusoversikten live – uten at noen må logge inn. Da ser du hvilken skjerm som er hvilken, og kan stenge én ute uten å påvirke de andre. Skjermene viser bare antall og fremdrift per avdeling og medarbeidere med initialer (f.eks. «KN»). <b>Ingen EPJ-ID-er eller notater.</b> Alle som har en lenke kan se oversikten, så ikke del den utenfor kontoret.</p>
    ${!list?'<div class="skel" style="height:90px"></div>':`<div class="stbl-wrap"><div class="stbl-bar">
      <div class="stat ${nOn>0?'on':''}"><span class="dot ${nOn>0?'on':''}"></span>${list.length?`${nOn} av ${list.length} ${list.length===1?'skjerm':'skjermer'} online`:'Ingen skjermer ennå'}</div>
      <div class="ibtns" style="align-items:center">${nOn>1?`<button class="ibtn" data-act="scrRefresh" data-tip="Last inn alle skjermer på nytt" aria-label="Last inn alle skjermer på nytt">${ICN.refresh}</button>`:''}<button class="btn sm primary" data-act="scrAdd">${IC.plus} Ny skjerm</button></div>
    </div>${list.length?`<table class="stbl"><thead><tr><th>Skjerm</th><th>Status</th><th>IP-adresse</th><th>Enhet</th><th>Sist sett</th><th class="r">Handlinger</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>`:''}</div>`}
    ${list&&!list.length?'<p class="note-sm">Trykk «Ny skjerm», gi den et navn (f.eks. «Resepsjon»), og åpne lenken på skjermen.</p>':''}
  </div>`;
}
async function loadMyLog(){
  const side = S.mySide;
  S.myLogBusy = true;
  try{
    const q = new URLSearchParams({side}); if (S.myQ.trim()) q.set('epj', S.myQ.trim());
    const r = await api('GET','/api/me/logg?'+q);
    S.myLog = r.logg; S.myPg = {side:r.side, sider:r.sider, total:r.total}; S.mySide = r.side;
  }catch(e){ S.myLog = []; S.myPg = null; handleWriteErr(e); }
  finally{ S.myLogBusy = false; schedule(); }
}
async function loadRapport(){
  S.rapBusy = true; S.rapErr = '';
  try{ S.rap = await api('GET','/api/rapport'); }
  catch(e){ S.rapErr = e.message || 'Kunne ikke hente rapporten.'; }
  S.rapBusy = false; render();
}
/** Rapport: status, tidsbruk og deltakelse per avdeling og totalt. Kan skrives ut (eller lagres som PDF) og lastes ned som CSV. */
function rapportCard(){
  const r = S.rap;
  const head = `<div class="rap-head"><div><h2 style="margin:0">Rapport${r?.tittel?' · '+esc(r.tittel):''}</h2><p class="sub" style="margin:4px 0 0">${r?'Laget '+esc(logTime(r.generert)):'Henter …'}</p></div>
    <div class="rap-acts"><button class="btn ghost sm" data-act="rapRefresh">Oppdater</button><button class="btn ghost sm" data-act="rapPrint">Skriv ut / PDF</button><a class="btn ghost sm" href="/api/rapport.csv" download>${IC.download} CSV</a></div></div>`;
  if (S.rapErr) return `<div class="card pad">${head}<div class="empty">${esc(S.rapErr)}</div></div>`;
  if (!r) return `<div class="card pad">${head}<div class="skel" style="height:220px"></div></div>`;
  const T = r.total, d = ms=>ms==null?'–':fmtDur(ms), dt = ms=>ms?new Date(ms).toLocaleDateString('nb-NO'):'–';
  const timer = ms=>fmt(Math.round(ms/360000)/10)+' t';
  const avdRow = (a, tot) => `<tr${tot?' class="rap-tot"':''}><td>${tot?'<b>Totalt</b>':esc(a.navn)}</td><td class="r num">${fmt(a.brukere)}</td><td class="r num">${fmt(a.ferdig)}</td><td class="r num">${a.avvik?`<span class="badge avvik">${fmt(a.avvik)}</span>`:'0'}</td><td class="r num">${fmt(a.delvis)}</td><td class="r num">${fmt(a.pagar+a.gjenstar)}</td><td class="r num"><b>${fmt(a.behandletPct)} %</b></td><td class="r num">${fmt(a.deltakere)}</td><td class="r num">${d(a.tid.snitt)}</td><td class="r num">${d(a.tid.median)}</td><td class="r num">${a.tid.sum?timer(a.tid.sum):'–'}</td></tr>`;
  const C = a => ({ferdig:a.ferdig, delvis:a.delvis, avvik:a.avvik, pagar:a.pagar, ny:a.gjenstar, total:a.brukere});
  const KEYS = ['ferdig','avvik','delvis','pagar','ny'];
  const legend = c => `<div class="legend">${KEYS.map(k=>`<span><i class="seg-${k}"></i>${ST_LABEL[k]} <b class="num">${fmt(c[k])}</b> <span class="rsub">(${fmt(pct(c[k],c.total))} %)</span></span>`).join('')}</div>`;
  // Fremdrift per avdeling: én stolpe per avdeling, mest behandlet øverst
  const avdS = [...r.avdelinger].sort((a,b)=>b.behandletPct-a.behandletPct || a.navn.localeCompare(b.navn,'nb'));
  const avdBars = avdS.length ? `<div class="hb">${avdS.map(a=>`<div class="hb-n" title="${esc(a.navn)}">${esc(a.navn)}</div><div class="hb-t">${segBar(C(a))}</div><div class="hb-v num"><b>${fmt(a.behandletPct)} %</b> <span class="rsub">${fmt(a.ferdig+a.avvik)}/${fmt(a.brukere)}</span></div>`).join('')}</div>` : '<div class="empty">Ingen avdelinger ennå.</div>';
  // Behandlet per dag: kalenderdager fra første til siste dag med aktivitet (maks 31 siste)
  let dagItems = [];
  if (r.dager?.length){
    const map = new Map(r.dager.map(x=>[x.dag, x]));
    const d0 = new Date(r.dager[0].dag+'T12:00:00'), d1 = new Date(r.dager[r.dager.length-1].dag+'T12:00:00');
    for (let d=new Date(d0); d<=d1; d=new Date(d.getFullYear(), d.getMonth(), d.getDate()+1, 12)){
      const k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, x = map.get(k) || {ferdig:0, avvik:0};
      dagItems.push({n:x.ferdig+x.avvik, label:`${d.getDate()}.${d.getMonth()+1}`, tip:`${d.toLocaleDateString('nb-NO',{weekday:'short',day:'numeric',month:'short'})}: ${fmt(x.ferdig+x.avvik)} behandlet (${fmt(x.ferdig)} ferdig, ${fmt(x.avvik)} avvik)`});
    }
    dagItems = dagItems.slice(-31);
  }
  const best = dagItems.reduce((m,x)=>x.n>m.n?x:m, {n:0});
  // Tid per bruker per avdeling: snitt, lengst øverst
  const tidS = r.avdelinger.filter(a=>a.tid.snitt!=null).sort((a,b)=>b.tid.snitt-a.tid.snitt);
  const tidMax = Math.max(1, ...tidS.map(a=>a.tid.snitt));
  const tidBars = tidS.length ? `<div class="hb">${tidS.map(a=>`<div class="hb-n" title="${esc(a.navn)}">${esc(a.navn)}</div><div class="hb-t"><div class="bar" data-tip="${esc(a.navn)}: snitt ${d(a.tid.snitt)}, median ${d(a.tid.median)} (${fmt(a.tid.malt)} målt)"><span class="hb-acc" style="width:${a.tid.snitt/tidMax*100}%"></span></div></div><div class="hb-v num"><b>${d(a.tid.snitt)}</b> <span class="rsub">median ${d(a.tid.median)}</span></div>`).join('')}</div>
    ${T.tid.snitt!=null?`<p class="note-sm" style="margin:8px 0 0">Snitt for alle: <b>${d(T.tid.snitt)}</b> per bruker.</p>`:''}` : '<div class="empty">Ingen tidsmålinger ennå.</div>';
  // «Ikke aktuelt» per sjekkpunkt: vises bare når noe er markert. Mange på samme punkt kan bety at punktet bør endres.
  const sp = r.sjekkpunkter || [], naMax = Math.max(1, ...sp.map(x=>x.ikkeAktuelt));
  const naBars = sp.some(x=>x.ikkeAktuelt) ? `<section class="rap-sec rap-wide"><h3 class="rap-h">Ikke aktuelt per sjekkpunkt</h3><div class="hb">${sp.map(x=>`<div class="hb-n" title="${esc(x.tekst)}">${x.nr}. ${esc(x.tekst)}</div><div class="hb-t"><div class="bar" data-tip="${esc(x.tekst)}: ${fmt(x.ikkeAktuelt)} ikke aktuelt, ${fmt(x.kvittert)} kvittert"><span class="hb-na" style="width:${x.ikkeAktuelt/naMax*100}%"></span></div></div><div class="hb-v num"><b>${fmt(x.ikkeAktuelt)}</b> <span class="rsub">brukere</span></div>`).join('')}</div>
    <p class="note-sm" style="margin:8px 0 0">Antall brukere der punktet er markert «Ikke aktuelt». Teller som kvittert når brukeren markeres ferdig.</p></section>` : '';
  const P = T.brukere ? (T.ferdig+T.avvik)/T.brukere : 0, R = 52, Cc = 2*Math.PI*R;
  return `<div class="card pad rapport">${head}
    <div class="rap-hero">
      <div class="rap-ring" role="img" aria-label="${fmt(T.behandletPct)} prosent behandlet"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--surface)" stroke-width="12"/><circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--good)" stroke-width="12" stroke-linecap="${P>0&&P<1?'round':'butt'}" stroke-dasharray="${(Cc*P).toFixed(1)} ${Cc.toFixed(1)}" transform="rotate(-90 60 60)"/></svg><div class="rap-ring-v"><b class="num">${fmt(T.behandletPct)} %</b><span>behandlet</span></div></div>
      <div class="rap-hero-b"><div class="rap-big"><b class="num">${fmt(T.ferdig+T.avvik)}</b> av ${fmt(T.brukere)} brukere er migrert</div>
        <div class="rap-bigbar">${segBar(C(T))}</div>${legend(C(T))}</div>
    </div>
    <div class="kpis" style="margin:14px 0">
      ${kpi('Migrert', fmt(T.ferdig+T.avvik), `${fmt(T.behandletPct)} % av ${fmt(T.brukere)} brukere`, 'var(--good)')}
      ${kpi('Avvik', fmt(T.avvik), T.ferdig+T.avvik?fmt(pct(T.avvik,T.ferdig+T.avvik))+' % av behandlede':'–', 'var(--warn)')}
      ${kpi('Gjenstår', fmt(T.gjenstar+T.pagar+T.delvis), `${fmt(T.delvis)} delvis · ${fmt(T.pagar)} pågår`, 'var(--rest)')}
      ${kpi('Ansatte deltatt', fmt(T.deltakere), `${fmt(T.arbeidsdager)} arbeidsdager`)}
      ${kpi('Tid per bruker', d(T.tid.snitt), T.tid.malt?`snitt · median ${d(T.tid.median)}`:'ingen målinger ennå')}
      ${kpi('Samlet tidsbruk', T.tid.sum?timer(T.tid.sum):'–', `${fmt(T.tid.malt)} brukere med målt tid`)}
    </div>
    <p class="note-sm">Periode: ${dt(T.forste)} – ${dt(T.siste)}. Tid per bruker er fra reservasjonen startet til brukeren ble markert ferdig eller avvik (øktene legges sammen hvis brukeren er behandlet flere ganger). Brukere behandlet før tidsmålingen kom, er ikke med i tidstallene.</p>
    <div class="rap-grid">
      <section class="rap-sec"><h3 class="rap-h">Fremdrift per avdeling</h3>${avdBars}</section>
      <section class="rap-sec"><h3 class="rap-h">Behandlet per dag${best.n?` <span class="rsub">· beste dag ${fmt(best.n)}</span>`:''}</h3>${dagItems.length?barChart(dagItems,'Behandlede brukere per dag'):'<div class="empty">Ingen brukere behandlet ennå.</div>'}</section>
      <section class="rap-sec rap-wide"><h3 class="rap-h">Tid per bruker, per avdeling</h3>${tidBars}</section>
      ${naBars}
    </div>
    <h3 class="rap-h rap-detail">Detaljer per avdeling</h3>
    <div class="tbl-wrap"><table class="rap-tbl"><thead><tr><th>Avdeling</th><th class="r">Brukere</th><th class="r">Ferdig</th><th class="r">Avvik</th><th class="r">Delvis</th><th class="r">Gjenstår</th><th class="r">Behandlet</th><th class="r">Ansatte</th><th class="r">Tid snitt</th><th class="r">Median</th><th class="r">Samlet</th></tr></thead>
      <tbody>${r.avdelinger.map(a=>avdRow(a)).join('')}${avdRow(T, true)}</tbody></table></div>
  </div>`;
}
async function loadLog(){
  S.logBusy = true; S.logErr = '';
  try{
    const q = new URLSearchParams({side:S.logSide});
    if (S.logQ.epj.trim()) q.set('epj', S.logQ.epj.trim());
    if (S.logQ.user) q.set('user', S.logQ.user);
    if (S.logQ.alle) q.set('alle','1');
    const r = await api('GET','/api/logg?'+q);
    S.logRows = r.logg; S.logPg = {side:r.side, sider:r.sider, total:r.total}; S.logSide = r.side;
  }catch(e){ S.logErr = e.message || 'Kunne ikke hente loggen.'; S.logRows = []; S.logPg = null; handleWriteErr(e); }
  finally{ S.logBusy = false; schedule(); }
}
function pager(pg, act){
  if (!pg || !pg.total) return '';
  const first = (pg.side-1)*25+1, last = Math.min(pg.total, pg.side*25);
  return `<div class="pager"><span class="rsub">${fmt(first)}–${fmt(last)} av ${fmt(pg.total)}</span>
    <div class="ibtns"><button class="btn ghost sm" data-act="${act}" data-d="-1" ${pg.side<=1?'disabled':''}>← Forrige</button>
    <span class="rsub" style="align-self:center">Side ${pg.side} av ${pg.sider}</span>
    <button class="btn ghost sm" data-act="${act}" data-d="1" ${pg.side>=pg.sider?'disabled':''}>Neste →</button></div></div>`;
}
const logTime = ms=>new Date(ms).toLocaleString('nb-NO',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
function logDesc(l){
  const d = l.detaljer; if (!d) return '';
  if (d.feil) return d.feil;
  if (l.handling==='sjekkliste endret'){ const it = checklist().find(x=>x.id===d.punkt); return `«${it?it.tekst:d.punkt}» ${d.på==='na'?'markert ikke aktuelt':d.på?'krysset av':'fjernet'}`; }
  if (l.handling==='avvik' || l.handling==='avvik kvittert') return d.notat ? '«'+d.notat+'»' : '';
  if (l.handling==='avvik åpnet igjen') return d.kvittertAv ? 'var kvittert av '+name(d.kvittertAv)+(d.kvittertAt?' '+timeStr(d.kvittertAt):'') : '';
  if (l.handling==='overtatt') return d.fra ? 'overtok fra '+name(d.fra) : '';
  if (l.handling==='frigjort') return d.fra ? 'fra '+name(d.fra)+(d.siden?' (reservert '+timeStr(d.siden)+')':'') : '';
  if (l.handling==='ferdig' && d.ikkeAvvik) return 'notatet ble bekreftet som ikke avvik';
  if (l.handling==='gjenåpnet') return d.fra ? 'var '+d.fra : '';
  return Object.entries(d).map(([k,v])=>`${k}: ${Array.isArray(v)?v.join(', '):v}`).join(' · ');
}
/* ---- Ferdige migreringer (admin): alt som er markert ferdig eller avvik, med sjekkliste, notat, hvem og når ---- */
const DONE_PAGE = 25;
function doneRows(){
  const q = S.doneQ, epj = q.epj.trim().toLowerCase();
  return [...S.data.values()].filter(d=>(isDone(d) || d.status==='delvis')
      && (!q.status || d.status===q.status)
      && (!q.user || String(d.doneBy)===q.user)
      && (!epj || String(d.epjId).toLowerCase().startsWith(epj)))
    .sort((a,b)=>(b.doneAt||0)-(a.doneAt||0) || b.id-a.id);
}
function doneCard(){
  const all = doneRows(), q = S.doneQ, items = checklist();
  const sider = Math.max(1, Math.ceil(all.length/DONE_PAGE));
  S.doneSide = Math.min(Math.max(1, S.doneSide), sider);
  const pageRows = all.slice((S.doneSide-1)*DONE_PAGE, S.doneSide*DONE_PAGE);
  const who = [...new Set([...S.data.values()].filter(d=>d.doneBy).map(d=>d.doneBy))].sort((a,b)=>name(a).localeCompare(name(b),'nb'));
  const tr = d=>{
    const hit = items.filter(i=>d.sjekk?.[i.id]), miss = items.filter(i=>!d.sjekk?.[i.id]), na = items.filter(i=>d.sjekk?.[i.id]==='na'), ok = hit.filter(i=>d.sjekk[i.id]!=='na');
    return `<tr data-key="done-${d.id}">
      <td><span class="num" style="font-weight:600">${esc(d.epjId)}</span><div class="rsub">${esc(avdName(d.avd))}</div></td>
      <td>${badge(d.status)}</td>
      <td style="white-space:normal;min-width:200px"><b style="font-weight:600">${hit.length}/${items.length}</b>${ok.length?`<div class="rsub">✓ ${ok.map(i=>esc(i.tekst)).join(', ')}</div>`:''}${na.length?`<div class="rsub">Ikke aktuelt: ${na.map(i=>esc(i.tekst)).join(', ')}</div>`:''}${miss.length?`<div class="rsub">Ikke krysset av: ${miss.map(i=>esc(i.tekst)).join(', ')}</div>`:''}</td>
      <td style="white-space:pre-wrap;min-width:180px;max-width:360px">${d.notat?esc(d.notat):'<span class="rsub">–</span>'}</td>
      <td>${esc(name(d.doneBy)||'Ukjent')}<div class="rsub">${esc(d.doneAt?logTime(d.doneAt):'')}</div></td>
      <td><button class="btn sm ghost" data-act="reopenAdm" data-reopen="${d.id}">Legg tilbake</button></td></tr>`;
  };
  return `<div class="card pad">
    <h2>Ferdige migreringer</h2>
    <p class="sub" style="margin-top:-4px;line-height:1.6">Alle brukere som er markert ferdig, delvis ferdig eller med avvik: hva som er krysset av, notat, hvem som behandlet dem og når. «Legg tilbake» sender brukeren tilbake i køen for ny sjekk. Avkrysninger og notat beholdes, og gjenåpningen logges.</p>
    <form class="logf" data-form="doneFilter">
      <input class="input" name="epj" placeholder="Gammel EPJ-ID (begynner med)" value="${esc(q.epj)}" autocomplete="off" aria-label="Gammel EPJ-ID">
      <select class="input" name="status" aria-label="Status"><option value="">Ferdig, delvis og avvik</option><option value="ferdig" ${q.status==='ferdig'?'selected':''}>Bare ferdige</option><option value="delvis" ${q.status==='delvis'?'selected':''}>Bare delvis ferdige</option><option value="avvik" ${q.status==='avvik'?'selected':''}>Bare avvik</option></select>
      <select class="input" name="user" aria-label="Behandlet av"><option value="">Alle medarbeidere</option>${who.map(u=>`<option value="${u}" ${String(u)===String(q.user)?'selected':''}>${esc(name(u))}</option>`).join('')}</select>
      <button class="btn sm primary" type="submit">Søk</button>
    </form>
    ${pageRows.length ? `<div class="stbl-wrap"><table class="stbl"><thead><tr><th>Gammel EPJ-ID</th><th>Status</th><th>Sjekkliste</th><th>Notat</th><th>Behandlet av</th><th></th></tr></thead><tbody>${pageRows.map(tr).join('')}</tbody></table></div>
      ${pager({side:S.doneSide, sider, total:all.length},'donePage')}`
      : '<p class="note-sm">Ingen ferdige migreringer funnet.</p>'}
  </div>`;
}
/* ---- Avvik (admin): åpne avvik til oppfølging, med mulighet for å se på dem og kvittere dem ut ---- */
function avvikRows(){
  const f = S.avvQ;
  return [...S.data.values()].filter(d=>d.status==='avvik' && (f==='alle' || (f==='kvittert' ? !!d.kvittert : !d.kvittert)))
    .sort((a,b)=> f==='kvittert' ? (b.kvittert.at-a.kvittert.at) : ((a.doneAt||0)-(b.doneAt||0)) || a.id-b.id); // åpne: eldste først
}
function avvikCard(){
  const all = [...S.data.values()].filter(d=>d.status==='avvik');
  const nOpen = all.filter(d=>!d.kvittert).length, nKv = all.length-nOpen;
  const list = avvikRows();
  const sider = Math.max(1, Math.ceil(list.length/DONE_PAGE));
  S.avvSide = Math.min(Math.max(1, S.avvSide), sider);
  const pageRows = list.slice((S.avvSide-1)*DONE_PAGE, S.avvSide*DONE_PAGE);
  const seg = (k,l,n)=>`<button role="tab" aria-selected="${S.avvQ===k}" class="${S.avvQ===k?'on':''}" data-act="avvQ" data-q="${k}">${l} <span class="num">${fmt(n)}</span></button>`;
  const tr = d=>`<tr data-key="avv-${d.id}">
      <td><span class="num" style="font-weight:600">${esc(d.epjId)}</span><div class="rsub">${esc(avdName(d.avd))}</div></td>
      <td style="white-space:pre-wrap;min-width:200px;max-width:420px">${d.notat?esc(d.notat.length>240?d.notat.slice(0,240)+' …':d.notat):'<span class="rsub">–</span>'}</td>
      <td>${esc(name(d.doneBy)||'Ukjent')}<div class="rsub">${esc(d.doneAt?logTime(d.doneAt):'')}</div></td>
      <td>${d.kvittert?`<span class="badge ferdig">✓ Kvittert</span><div class="rsub">${esc(name(d.kvittert.by)||'Ukjent')} · ${esc(logTime(d.kvittert.at))}</div>`:'<span class="badge avvik">Åpent</span>'}</td>
      <td><button class="btn sm ${d.kvittert?'ghost':'primary'}" data-act="avvOpen" data-id="${d.id}">${d.kvittert?'Se på':'Se på og kvitter'}</button></td></tr>`;
  return `<div><div class="card pad">
    <h2>Avvik</h2>
    <p class="sub" style="margin-top:-4px;line-height:1.6">Brukere som er meldt med avvik. Åpne avviket, les notatet og følg det opp. Når det er ordnet, kvitterer du det ut. Navnet ditt og tidspunktet lagres, og kvitteringen logges. Antall åpne avvik vises ved Admin i menyen.</p>
    <div class="segctl" role="tablist" style="margin-bottom:12px">${seg('apne','Åpne',nOpen)}${seg('kvittert','Kvittert ut',nKv)}${seg('alle','Alle',all.length)}</div>
    ${pageRows.length ? `<div class="stbl-wrap"><table class="stbl"><thead><tr><th>Gammel EPJ-ID</th><th>Avviksnotat</th><th>Meldt av</th><th>Status</th><th></th></tr></thead><tbody>${pageRows.map(tr).join('')}</tbody></table></div>
      ${pager({side:S.avvSide, sider, total:list.length},'avvPage')}`
      : `<p class="note-sm">${S.avvQ==='apne'?(all.length?'Ingen åpne avvik. Alle er kvittert ut 👍':'Ingen avvik er meldt.'):S.avvQ==='kvittert'?'Ingen avvik er kvittert ut ennå.':'Ingen avvik er meldt.'}</p>`}
  </div>${S.avvOpen?avvikDialog():''}</div>`;
}
function avvikDialog(){
  const o = S.avvOpen, d = S.data.get(o.id);
  if (!d || d.status!=='avvik') return `<div class="sheet-bg ckedit-bg" role="dialog" aria-modal="true" aria-labelledby="avvH"><div class="sheet ckedit">
      <div class="sheet-h"><div><div class="ckpanel-k">Avvik</div><h3 id="avvH">${esc(d?.epjId||'')}</h3></div><button class="iconbtn" data-act="avvClose" aria-label="Lukk">${IC.close}</button></div>
      <div class="sheet-b ckedit-b"><p class="sub">Brukeren står ikke lenger som avvik. Noen kan ha lagt den tilbake i køen.</p></div>
      <div class="ckedit-f"><button class="btn primary" data-act="avvClose">Lukk</button></div></div></div>`;
  const items = checklist();
  const miss = items.filter(i=>!d.sjekk?.[i.id]), na = items.filter(i=>d.sjekk?.[i.id]==='na'), ok = items.filter(i=>d.sjekk?.[i.id] && d.sjekk[i.id]!=='na');
  const kv = d.kvittert;
  const log = o.logg===undefined ? '<div style="display:flex;gap:10px;align-items:center"><span class="spin"></span><span class="rsub">Henter historikk …</span></div>'
    : o.logg.length ? `<ul class="avv-log">${o.logg.slice(0,12).map(l=>{ const x = logDesc(l); return `<li><span class="rsub">${esc(logTime(l.at))}</span> ${esc(name(l.userId)||'Ukjent')}: ${esc(LOG_LABEL[l.handling]||l.handling)}${x?` <span class="rsub">${esc(x)}</span>`:''}</li>`; }).join('')}</ul>` : '<p class="note-sm">Ingen historikk.</p>';
  return `<div class="sheet-bg ckedit-bg" role="dialog" aria-modal="true" aria-labelledby="avvH">
    <div class="sheet ckedit">
      <div class="sheet-h"><div><div class="ckpanel-k">Avvik · ${esc(avdName(d.avd))}</div><h3 id="avvH" class="num">${esc(d.epjId)}</h3></div><button class="iconbtn" data-act="avvClose" aria-label="Lukk">${IC.close}</button></div>
      <div class="sheet-b ckedit-b">
        <div class="field"><label>Avviksnotat</label><div class="avv-notat">${d.notat?esc(d.notat):'<span class="rsub">Ingen notat.</span>'}</div>
          <p class="note-sm" style="margin:6px 0 0">Meldt av ${esc(name(d.doneBy)||'ukjent')} ${esc(d.doneAt?logTime(d.doneAt):'')}.</p></div>
        <div class="field"><label>Sjekkliste <span class="muted" style="font-weight:400">(${items.length-miss.length} av ${items.length})</span></label>
          ${ok.length?`<p class="note-sm" style="margin:2px 0">✓ ${ok.map(i=>esc(i.tekst)).join(', ')}</p>`:''}${na.length?`<p class="note-sm" style="margin:2px 0">Ikke aktuelt: ${na.map(i=>esc(i.tekst)).join(', ')}</p>`:''}${miss.length?`<p class="note-sm" style="margin:2px 0">Ikke krysset av: ${miss.map(i=>esc(i.tekst)).join(', ')}</p>`:''}</div>
        <div class="field"><label>Historikk</label>${log}</div>
        ${kv ? `<div class="infobox">✓ Kvittert ut av ${esc(name(kv.by)||'ukjent')} ${esc(logTime(kv.at))}.${kv.notat?`<div style="white-space:pre-wrap;margin-top:6px">${esc(kv.notat)}</div>`:''}</div>`
          : `<div class="field"><label for="avvKom">Hva ble gjort? <span class="muted" style="font-weight:400">(valgfritt)</span></label><textarea class="input" id="avvKom" data-in="avvKom" rows="3" style="min-height:90px" maxlength="1000" placeholder="F.eks. vedtak lagt inn etter avklaring med saksbehandler">${esc(o.kom||'')}</textarea>
          <p class="note-sm" style="margin:6px 0 0">Ikke skriv pasientopplysninger her.</p></div>`}
      </div>
      <div class="ckedit-f" style="flex-wrap:wrap">
        <button class="btn ghost" data-act="reopenAdm" data-reopen="${d.id}" style="margin-right:auto" ${o.busy?'disabled':''}>Legg tilbake i køen</button>
        <button class="btn ghost" data-act="avvClose">Lukk</button>
        ${kv ? `<button class="btn ghost" data-act="avvAngre" ${o.busy?'disabled':''}>Angre kvittering</button>` : `<button class="btn primary" data-act="avvKvitter" ${o.busy?'disabled':''}>${o.busy?'<span class="spin"></span> ':''}Kvitter ut</button>`}
      </div>
    </div></div>`;
}
async function avvikAction(method){
  const o = S.avvOpen; if (!o || o.busy) return;
  o.busy = true; render();
  try{
    const r = await api(method, `/api/brukere/${o.id}/kvitter`, method==='POST' ? {notat:(o.kom||'').trim()} : {});
    if (r?.bruker) applyRows([r.bruker]);
    toast(method==='POST' ? '✓ Avviket er kvittert ut' : 'Kvitteringen er angret. Avviket er åpent igjen.');
    if (method==='POST') S.avvOpen = null; else { o.busy = false; o.logg = undefined; void loadAvvikLog(o); }
  } catch(e){ o.busy = false; handleWriteErr(e); }
  render();
}
async function loadAvvikLog(o){
  try{ const r = await api('GET', `/api/brukere/${o.id}/logg`); if (S.avvOpen===o) o.logg = r.logg || []; }
  catch{ if (S.avvOpen===o) o.logg = []; }
  schedule();
}
function logCard(){
  const entries = S.logRows, q = S.logQ;
  const users = (S.adminUsers||[]).slice().sort((a,b)=>a.name.localeCompare(b.name,'nb'));
  const tr = l=>`<tr>
      <td class="rsub" style="white-space:nowrap">${esc(logTime(l.at))}</td>
      <td>${l.epjId?`<span class="num" style="font-weight:600">${esc(l.epjId)}</span>`:'<span class="rsub">–</span>'}</td>
      <td>${esc(l.userId?name(l.userId):'Ukjent')}</td>
      <td>${esc(LOG_LABEL[l.handling]||l.handling)}${logDesc(l)?`<div class="rsub log-d">${esc(logDesc(l))}</div>`:''}</td></tr>`;
  return `<div class="card pad">
    <h2>Logg</h2>
    <p class="sub" style="margin-top:-4px;line-height:1.6">Hvem har gjort hva med en gammel EPJ-ID: reservert, overtatt, sjekkliste og notat endret, ferdig, avvik og gjenåpnet. Notatenes innhold vises ikke her, bare at de ble endret. Loggen beholdes selv om brukerlista slettes.</p>
    <form class="logf" data-form="logFilter">
      <input class="input" name="epj" placeholder="Gammel EPJ-ID (begynner med)" value="${esc(q.epj)}" autocomplete="off" aria-label="Gammel EPJ-ID">
      <select class="input" name="user" aria-label="Medarbeider"><option value="">Alle medarbeidere</option>${users.map(u=>`<option value="${u.id}" ${String(u.id)===String(q.user)?'selected':''}>${esc(u.name)}</option>`).join('')}</select>
      <label class="logchk"><input type="checkbox" name="alle" ${q.alle?'checked':''}> Vis også administrative hendelser</label>
      <button class="btn sm primary" type="submit">Søk</button>
    </form>
    ${!entries ? '<div class="skel" style="height:120px"></div>' : entries.length ? `<div class="stbl-wrap"><table class="stbl"><thead><tr><th>Tidspunkt</th><th>Gammel EPJ-ID</th><th>Medarbeider</th><th>Handling</th></tr></thead><tbody>${entries.map(tr).join('')}</tbody></table></div>
      ${pager(S.logPg,'logPage')}`
      : `<p class="note-sm">${S.logErr?esc(S.logErr):'Ingen hendelser funnet.'}</p>`}
  </div>`;
}
async function loadUsers(){
  try{ const r = await api('GET','/api/users'); S.adminUsers = r.users; schedule(); }
  catch(e){ handleWriteErr(e); }
}
function usersCard(){
  const list = S.adminUsers;
  const roleOpts = sel => Object.entries(ROLE_LABEL).map(([k,v])=>`<option value="${k}" ${k===sel?'selected':''}>${v}</option>`).join('');
  const nOn = list ? list.filter(u=>u.online).length : 0;
  const nAct = list ? list.filter(u=>u.active).length : 0;
  const nUbrukt = list ? list.filter(u=>u.ubrukt && u.id!==S.me.id).length : 0;
  const row = u => {
    const c = u.conns && u.conns[0];
    const me = u.id===S.me.id;
    const status = !u.active ? '<span class="pill-off"><span class="dot"></span>Deaktivert</span>'
      : u.online ? '<span class="pill-on"><span class="dot on"></span>Online</span>'
      : '<span class="pill-off"><span class="dot"></span>Offline</span>';
    return `<tr class="${u.active?'':'off'}" data-key="u${u.id}">
      <td class="c-name"><b style="font-weight:600">${esc(u.name)}</b>${me?' <span class="muted">(deg)</span>':''}<div class="rsub">${u.entra?`<span class="ms-tag" title="Logger inn med Microsoft (Entra ID)">${MS_LOGO.replace(/18/g,'11')} Microsoft</span> `:''}${esc(u.username)}</div></td>
      <td class="c-role"><select class="input" data-chg="uRole" data-uid="${u.id}" ${u.active&&!u.entra?'':'disabled'} ${u.entra?'title="Rollen styres i Entra ID"':''} aria-label="Rolle for ${esc(u.name)}">${roleOpts(u.role)}</select></td>
      <td class="c-status">${status}</td>
      <td data-l="IP-adresse">${c?`${ipSpan(c.ip,'ukjent')}${u.conns.length>1?` <span class="rsub">+${u.conns.length-1}</span>`:''}`:'<span class="rsub">–</span>'}</td>
      <td data-l="Enhet">${c?esc(c.device):'<span class="rsub">–</span>'}</td>
      <td class="r num" data-l="Behandlet">${fmt(u.behandlet)}</td>
      <td class="rsub" data-l="Sist innlogget">${u.online?'Nå':(u.last_login?timeStr(u.last_login):'Aldri innlogget')}</td>
      <td class="r c-act"><div class="ibtns" style="justify-content:flex-end">
        ${u.entra?'':`${S.login?.passord===false?'':`<button class="ibtn" data-act="uLink" data-uid="${u.id}" ${u.active?'':'disabled'} data-tip="Innloggingslenke / QR-kode" aria-label="Innloggingslenke for ${esc(u.name)}">${ICN.qr}</button>`}
        <button class="ibtn" data-act="uPw" data-uid="${u.id}" data-tip="Sett nytt passord" aria-label="Nytt passord for ${esc(u.name)}">${ICN.key}</button>`}
        ${!me&&u.ubrukt?`<button class="ibtn danger" data-act="uDel" data-uid="${u.id}" data-tip="Slett kontoen (ingen registrert arbeid)" aria-label="Slett ${esc(u.name)}">${IC.trash}</button>`:''}
        ${me?'':`<button class="ibtn ${u.active?'danger':''}" data-act="uActive" data-uid="${u.id}" data-tip="${u.active?'Deaktiver kontoen':'Aktiver kontoen'}" aria-label="${u.active?'Deaktiver':'Aktiver'} ${esc(u.name)}">${u.active?ICN.block:IC.check}</button>`}
      </div></td></tr>`;
  };
  return `<div class="card pad">
    <h2>Medarbeidere og tilgang</h2>
    <p class="sub" style="margin-top:-4px;line-height:1.6">Opprett en konto per person. <b>Medarbeider</b> kan migrere, <b>Kun lesing</b> kan se status, <b>Koordinator</b> har full tilgang. Del adressen <code>${esc(location.origin)}/#migrer</code> (mobil) eller <code>${esc(location.origin)}/#dashboard</code> (oversikt). For skjermer uten innlogging, se fanen Infoskjerm.${S.login?.entra?` <b>Microsoft-innlogging er slått på${S.login.passord?' (i tillegg til passord)':''}.</b> Kontoer opprettes automatisk første gang noen med en rolle i Entra ID logger inn, og en konto med brukernavn lik personens hele e-postadresse kobles til Microsoft.`:''}</p>
    ${S.newUserOpen?`<form data-form="newUser" class="newuser">
      <h3 style="margin:0 0 12px;font-size:16px">Ny konto</h3>
      <div class="two">
        <div class="field"><label for="nuName">Fullt navn</label><input class="input" id="nuName" name="name" data-keep required></div>
        <div class="field"><label for="nuUser">Brukernavn</label><input class="input" id="nuUser" name="username" data-keep required autocapitalize="off" spellcheck="false" placeholder="f.eks. kari.nordmann"></div>
        <div class="field"><label for="nuRole">Rolle</label><select class="input" id="nuRole" name="role" data-keep>${roleOpts('medarbeider')}</select></div>
        <div class="field"><label for="nuPw">Midlertidig passord</label><div style="display:flex;gap:8px"><input class="input" id="nuPw" name="password" data-keep required minlength="8" autocomplete="off"><button class="btn ghost" type="button" data-act="genPw" style="flex:none">Lag</button></div></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" type="submit">${IC.plus} Opprett konto</button><button class="btn ghost" type="button" data-act="uNewClose">Avbryt</button></div>
      <p class="note-sm">Gi passordet til personen. De kan bytte det selv under <b>Konto</b>. Du kan også sende en innloggingslenke/QR-kode fra tabellen.</p>
    </form>`:''}
    ${S.bulkOpen?bulkForm(roleOpts):''}
    ${S.startpw?startpwCard():''}
    ${!list ? '<div class="skel" style="height:120px"></div>' : `<div class="stbl-wrap"><div class="stbl-bar">
      <div class="stat ${nOn>0?'on':''}"><span class="dot ${nOn>0?'on':''}"></span>${nOn} av ${nAct} ${nAct===1?'konto':'kontoer'} online</div>
      <div class="ibtns" style="align-items:center">${S.newUserOpen||S.bulkOpen?'':`${nUbrukt?`<button class="btn sm ghost" data-act="uDelUnused">${IC.trash} Slett ubrukte (${fmt(nUbrukt)})</button>`:''}<button class="btn sm ghost" data-act="uFresh">${ICN.key} Nye startpassord</button><button class="btn sm ghost" data-act="uBulk">${IC.upload} Importer mange</button><button class="btn sm primary" data-act="uNew">${IC.plus} Ny konto</button>`}</div>
    </div><table class="stbl"><thead><tr><th>Navn</th><th>Rolle</th><th>Status</th><th>IP-adresse</th><th>Enhet</th><th class="r">Behandlet</th><th>Sist innlogget</th><th class="r">Handlinger</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`}
  </div>`;
}
/* ---- Masseimport av kontoer og utskrift av startpassord ---- */
function bulkForm(roleOpts){
  const b = S.bulk || {};
  return `<form data-form="bulkUsers" class="newuser">
    <h3 style="margin:0 0 8px;font-size:16px">Importer mange medarbeidere</h3>
    <p class="note-sm" style="margin:0 0 10px">Fyll ut Excel-malen og last den opp, eller lim inn lista. Én person per linje: <b>navn</b>, og eventuelt <b>brukernavn</b> og <b>rolle</b> (medarbeider, leser eller koordinator). Uten brukernavn lages det av navnet (kari.nordmann). Alle får et startpassord som må byttes ved første innlogging.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px"><button class="btn sm ghost" type="button" data-act="bulkMal">${IC.download} Excel-mal (.xlsx)</button><button class="btn sm ghost" type="button" data-act="bulkMalCsv">${IC.download} CSV-mal</button><label class="btn sm ghost" style="cursor:pointer">${IC.upload} Last opp utfylt mal<input type="file" data-chg="bulkFile" accept=".xlsx,.xls,.csv,.txt" class="hidden"></label></div>
    ${b.file?`<p class="note-sm" style="margin:0 0 8px">Hentet ${fmt(b.fileCount||0)} ${b.fileCount===1?'person':'personer'} fra <b>${esc(b.file)}</b>. Se over lista før du oppretter kontoene.</p>`:''}
    <div class="field"><label for="buText">Liste</label><textarea class="input" id="buText" name="text" rows="7" data-keep data-in="bulkText" required placeholder="Kari Nordmann&#10;Ola Hansen;ola.h;leser&#10;Per Olsen">${esc(b.text||'')}</textarea></div>
    <div class="field"><label for="buRole">Rolle når den ikke er oppgitt</label><select class="input" id="buRole" name="role" data-keep>${roleOpts('medarbeider')}</select></div>
    ${b.busy?`<p class="sub"><span class="spin"></span> Oppretter ${fmt(b.done||0)} av ${fmt(b.total||0)} …</p>`:''}
    ${b.errors?.length?`<div class="err" style="margin:0 0 12px">${fmt(b.errors.length)} ble ikke opprettet:<br>${b.errors.slice(0,20).map(e=>`${esc(e.name||e.username||'(tom)')}: ${esc(e.error)}`).join('<br>')}${b.errors.length>20?'<br>…':''}</div>`:''}
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" type="submit" ${b.busy?'disabled':''}>${IC.plus} Opprett kontoer</button><button class="btn ghost" type="button" data-act="uBulkClose">Lukk</button></div>
  </form>`;
}
/** Startpassordene vises bare her, rett etter at de er laget. Lappene skrives ut én per person. */
function startpwCard(){
  const p = S.startpw, url = location.origin + '/#migrer';
  return `<div class="newuser startpw">
    <h3 style="margin:0 0 6px;font-size:16px">Startpassord for ${fmt(p.list.length)} ${p.list.length===1?'konto':'kontoer'}</h3>
    <p class="note-sm" style="margin:0 0 10px"><b>Passordene vises bare nå.</b> Skriv ut lappene eller last ned lista før du lukker. Hver person må velge eget passord første gang de logger inn. Mister noen lappen, lager du et nytt startpassord.</p>
    <div class="tbl-wrap" style="max-height:260px;overflow:auto"><table><thead><tr><th>Navn</th><th>Brukernavn</th><th>Startpassord</th><th>Rolle</th></tr></thead>
      <tbody>${p.list.map(u=>`<tr><td>${esc(u.name)}</td><td><code>${esc(u.username)}</code></td><td><code>${esc(u.password)}</code></td><td>${esc(ROLE_LABEL[u.role]||u.role)}</td></tr>`).join('')}</tbody></table></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn primary" data-act="pwPrint">Skriv ut lapper</button><button class="btn ghost" data-act="pwCsv">${IC.download} Last ned liste (CSV)</button><button class="btn ghost" data-act="pwClose">Ferdig</button></div>
    <div class="lapper" aria-hidden="true">${p.list.map(u=>`<div class="lapp"><div class="lapp-t">${esc(S.config?.tittel||'EPJ-migrering')}</div><div class="lapp-n">${esc(u.name)}</div>
      <dl><dt>Adresse</dt><dd>${esc(url)}</dd><dt>Brukernavn</dt><dd><code>${esc(u.username)}</code></dd><dt>Startpassord</dt><dd><code>${esc(u.password)}</code></dd></dl>
      <div class="lapp-f">Du må velge ditt eget passord første gang du logger inn. Kast lappen etterpå.</div></div>`).join('')}</div>
  </div>`;
}
/** «Kari Nordmann;kari.n;leser» → {name, username, role}. Første linje hoppes over hvis den ser ut som en overskrift. */
function parseBulk(text, defRole){
  const lines = String(text).split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const out = [];
  for (const [i,l] of lines.entries()){
    const parts = l.split(l.includes('\t') ? '\t' : l.includes(';') ? ';' : ',').map(x=>x.trim());
    if (i===0 && /^(fullt\s+)?navn$/i.test(parts[0])) continue;
    out.push({name:parts[0], username:parts[1]||'', role:parts[2]||defRole});
  }
  return out;
}
const BULK_MAL = [['Navn','Brukernavn','Rolle'],
  ['Kari Nordmann','','medarbeider'], ['Ola Hansen','ola.h','leser'], ['Per Olsen','','koordinator']];
/** Mal for «Importer mange»: arket «Kontoer» leses, arket «Veiledning» forklarer kolonnene. */
function downloadBulkMal(){
  if (typeof XLSX==='undefined'){ toast('Excel-leseren lastet ikke. Last siden på nytt.'); return; }
  const ws = XLSX.utils.aoa_to_sheet(BULK_MAL.map((r,i)=>i===0?r:r.map(v=>({t:'s', v, z:'@'}))));
  ws['!cols'] = [{wch:28},{wch:20},{wch:16}];
  const help = XLSX.utils.aoa_to_sheet([
    ['Slik fyller du ut arket «Kontoer»'],
    ['• Én person per rad. Første rad er overskrift og skal stå.'],
    ['• Navn (påkrevd): fullt navn, slik det skal vises i appen.'],
    ['• Brukernavn (valgfritt): små bokstaver, tall, punktum, bindestrek. Tomt felt gir fornavn.etternavn (æ→ae, ø→o, å→aa).'],
    ['• Rolle (valgfritt): medarbeider, leser eller koordinator. Tomt felt gir rollen du velger i appen.'],
    ['• Radene med Kari, Ola og Per er eksempler. Slett dem før du laster opp.'],
    ['• Alle får et startpassord som vises én gang i appen og må byttes ved første innlogging.'],
  ]);
  help['!cols'] = [{wch:110}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Kontoer');
  XLSX.utils.book_append_sheet(wb, help, 'Veiledning');
  XLSX.writeFile(wb, 'kontoer-mal.xlsx');
}
function downloadBulkMalCsv(){
  const csv = '\uFEFF' + BULK_MAL.map(r=>r.join(';')).join('\r\n') + '\r\n';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  a.download = 'kontoer-mal.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
}
/** Les utfylt mal (xlsx/csv) inn i tekstfeltet, så koordinatoren ser lista før kontoene opprettes. */
async function handleBulkFile(f){
  if (!f) return;
  if (typeof XLSX==='undefined'){ toast('Excel-leseren lastet ikke. Last siden på nytt.'); return; }
  try{
    const buf = await f.arrayBuffer();
    let wb;
    if (/\.(csv|txt)$/i.test(f.name)){
      let text; try { text = new TextDecoder('utf-8', {fatal:true}).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
      wb = XLSX.read(text.replace(/^\uFEFF/, ''), {type:'string', raw:true});
    } else wb = XLSX.read(buf, {type:'array'});
    const name = wb.SheetNames.find(n=>/konto/i.test(n)) || wb.SheetNames[0];
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], {header:1, raw:false, defval:''});
    const list = bulkFromRows(aoa);
    if (!list.length){ toast('Fant ingen navn i fila.'); return; }
    if (list.length > 2000){ toast('Fila har mer enn 2000 rader. Del den opp.'); return; }
    S.bulk = {...(S.bulk||{}), text: list.map(r=>r.join('\t')).join('\n'), file:f.name, fileCount:list.length, errors:null};
    render();
    const ta = $('#buText'); if (ta) ta.value = S.bulk.text; // render() lar et fokusert felt være i fred
  }catch(e){ console.warn(e); toast('Kunne ikke lese fila. Er det en gyldig Excel/CSV?'); }
}
/** Rader fra arket → [navn, brukernavn, rolle]. Finner kolonnene på overskriften, ellers A, B, C. */
function bulkFromRows(aoa){
  const clean = v=>String(v??'').replace(/[\t\r\n]+/g,' ').trim();
  let hi = aoa.findIndex(r=>r.some(c=>clean(c)!==''));
  if (hi<0) return [];
  const H = aoa[hi].map(h=>clean(h).toLowerCase());
  let cn = H.findIndex(h=>/navn/.test(h) && !/bruker/.test(h)), cu = H.findIndex(h=>/brukernavn|användar|username/.test(h)), cr = H.findIndex(h=>/rolle|role/.test(h));
  const header = cn>=0 || cu>=0 || cr>=0;
  if (!header){ cn=0; cu=1; cr=2; } else if (cn<0) cn = [0,1,2].find(i=>i!==cu && i!==cr);
  const out = [];
  for (const r of aoa.slice(header?hi+1:hi)){
    const n = clean(r[cn]); if (!n) continue;
    const row = [n, cu>=0?clean(r[cu]):'', cr>=0?clean(r[cr]):''];
    while (row.length>1 && !row[row.length-1]) row.pop();
    out.push(row);
  }
  return out;
}
async function runBulk(path, chunks){
  const created = [], errors = [];
  for (const body of chunks){
    try{ const r = await api('POST', path, body); created.push(...r.created); errors.push(...r.errors.map(e=>({...e}))); }
    catch(e){ errors.push({name:'', error:e.message||'Feil'}); break; }
    if (S.bulk) { S.bulk.done = created.length + errors.length; render(); }
  }
  return {created, errors};
}
async function submitBulk(form){
  const f = Object.fromEntries(new FormData(form));
  const list = parseBulk(f.text, f.role);
  if (!list.length){ toast('Lista er tom.'); return; }
  S.bulk = {text:f.text, busy:true, done:0, total:list.length}; render();
  const chunks = []; for (let i=0;i<list.length;i+=25) chunks.push({users:list.slice(i,i+25)});
  const {created, errors} = await runBulk('/api/users/bulk', chunks);
  S.bulk = {text: errors.length ? errors.map(e=>e.name).filter(Boolean).join('\n') : '', busy:false, errors};
  if (!errors.length) S.bulkOpen = false;
  if (created.length){ S.startpw = {list:created}; toast(`${created.length} ${created.length===1?'konto':'kontoer'} opprettet.`); }
  await loadUsers(); render();
}
async function deleteUsers(list){
  let n = 0; const hoppet = [];
  for (let i=0;i<list.length;i+=200){
    try{ const r = await api('POST','/api/users/slett',{ids:list.slice(i,i+200).map(u=>u.id)}); n += r.slettet.length; hoppet.push(...r.hoppet); }
    catch(e){ toast(e.message||'Kunne ikke slette.'); break; }
  }
  if (n) toast(`${n} ${n===1?'konto':'kontoer'} slettet.`);
  if (hoppet.length) toast(`${hoppet.length} ble ikke slettet: ${hoppet[0].grunn}`);
  await loadUsers(); render();
}
/** Manuell migreringsliste som Excel: Oversikt, Alle brukere og ett ark per avdeling. Bygges i nettleseren fra /api/migreringsliste. */
async function downloadMigreringsliste(){
  if (typeof XLSX==='undefined'){ toast('Excel-leseren lastet ikke. Last siden på nytt.'); return; }
  S.mlBusy = true; render();
  try{
    const l = await api('GET','/api/migreringsliste');
    const T = ms=>ms?new Date(ms).toLocaleString('nb-NO',{dateStyle:'short',timeStyle:'short'}):'';
    const S_ = v=>({t:'s', v:String(v??'')});
    const head = (medAvd)=>[...(medAvd?['Avdeling']:[]), 'EPJ-ID', 'Status', 'Behandlet / reservert av', 'Tidspunkt', ...l.sjekkliste.map(i=>`${i.nr}. ${i.tekst}`), 'Mangler sjekkpunkt', 'Notat / avvik', 'Utført manuelt av', 'Dato'];
    const line = (r, medAvd)=>[...(medAvd?[r.avdeling]:[]), r.epjId, r.status, r.hvem, T(r.tidspunkt), ...r.sjekk.map((v,i)=>v?((v==='na'?'Ikke aktuelt':'✓')+(r.sjekkAv[i]?' '+r.sjekkAv[i]:'')):'☐'), r.mangler.join(', '), r.notat, '', ''];
    const sheet = (rows, medAvd)=>{
      const ws = XLSX.utils.aoa_to_sheet([head(medAvd), ...rows.map(r=>line(r,medAvd).map(S_))]);
      ws['!cols'] = [...(medAvd?[{wch:24}]:[]), {wch:14},{wch:13},{wch:20},{wch:15}, ...l.sjekkliste.map(()=>({wch:14})), {wch:14},{wch:40},{wch:18},{wch:11}];
      ws['!autofilter'] = {ref: XLSX.utils.encode_range({s:{r:0,c:0}, e:{r:rows.length, c:head(medAvd).length-1}})};
      ws['!freeze'] = {xSplit:0, ySplit:1};
      return ws;
    };
    const avd = [...new Set(l.rader.map(r=>r.avdeling))];
    const cnt = rows=>{ const c={}; for (const r of rows) c[r.status]=(c[r.status]||0)+1; return c; };
    const ST = ['Gjenstår','Pågår','Delvis ferdig','Avvik','Ferdig'];
    const ov = [
      [`Manuell migreringsliste${l.tittel?' – '+l.tittel:''}`],
      [`Laget ${T(l.generert)}. ${l.rader.length} brukere i ${avd.length} avdelinger.`],
      ['Bruk lista hvis systemet ikke er tilgjengelig. Kryss av sjekkpunktene (☐ → ✓), skriv hvem som gjorde jobben og dato, og legg det inn i systemet når det er oppe igjen.'],
      [],
      ['Sjekkpunkter'],
      ...l.sjekkliste.flatMap(i=>[[`${i.nr}. ${i.tekst}${i.annen?' (kontrolleres av en annen enn den som gjorde punktet før)':''}`], ...(i.info?[[`     ${i.info.split('\n').map(s=>s.trim()).filter(Boolean).join(' · ')}`]]:[])]),
      [],
      ['Avdeling', 'Brukere', ...ST],
      ...avd.map(a=>{ const rows=l.rader.filter(r=>r.avdeling===a), c=cnt(rows); return [a, rows.length, ...ST.map(k=>c[k]||0)]; }),
      ['Totalt', l.rader.length, ...ST.map(k=>cnt(l.rader)[k]||0)],
    ];
    const wsO = XLSX.utils.aoa_to_sheet(ov); wsO['!cols'] = [{wch:34},{wch:9},...ST.map(()=>({wch:13}))];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsO, 'Oversikt');
    XLSX.utils.book_append_sheet(wb, sheet(l.rader, true), 'Alle brukere');
    const used = new Set(['oversikt','alle brukere']);
    for (const a of avd){
      let n = (a||'Uten avdeling').replace(/[\\/?*\[\]:]/g,'-').slice(0,31).trim() || 'Avdeling', base = n, i = 2;
      while (used.has(n.toLowerCase())){ const suf = ` (${i++})`; n = base.slice(0, 31-suf.length)+suf; }
      used.add(n.toLowerCase());
      XLSX.utils.book_append_sheet(wb, sheet(l.rader.filter(r=>r.avdeling===a), false), n);
    }
    XLSX.writeFile(wb, `migreringsliste-${new Date().toISOString().slice(0,10)}.xlsx`);
    toast('Migreringslista er lastet ned.');
  }catch(e){ toast(e.message||'Kunne ikke lage migreringslista.'); }
  finally{ S.mlBusy = false; render(); }
}
/* ---- Kunngjøringer: banner på migreringssiden, redigeres under Admin → Kunngjøringer ---- */
const NIVA_LABEL = {info:'Info', viktig:'Viktig'};
/** Aktive kunngjøringer som ikke er utløpt og ikke lukket av meg (lukking huskes per versjon, så en endret kunngjøring vises igjen). */
function kunngjSynlige(t=now()){ return (S.kunngj||[]).filter(k=>k.aktiv && (k.til==null || k.til>t) && S.kLukket?.[k.id]!==k.v); }
function kunngjBanner(t){
  const list = kunngjSynlige(t);
  if (!list.length) return '';
  return `<div class="kunngj" role="region" aria-label="Kunngjøringer">${list.map(k=>`<div class="kunngj-i ${k.niva==='viktig'?'viktig':'info'}" data-key="kg-${k.id}-${k.v}" ${k.niva==='viktig'?'role="alert"':''}>
    ${(k.niva==='viktig'?IC.flag:ICN.info).replace('<svg','<svg width="18" height="18" style="flex:none" aria-hidden="true"')}
    <div class="grow"><span class="kunngj-k">${k.niva==='viktig'?'Viktig':'Kunngjøring'}</span><div class="kunngj-t">${esc(k.tekst)}</div></div>
    <button class="iconbtn" data-act="kLukk" data-id="${k.id}" aria-label="Lukk kunngjøringen">${IC.close}</button></div>`).join('')}</div>`;
}
async function loadKunngj(){
  if (S._kLoading) return; S._kLoading = true;
  try{ const r = await api('GET','/api/kunngjoringer'); S.kunngjAdmin = r.kunngjoringer; schedule(); }
  catch(e){ if (S.kunngjAdmin===undefined) S.kunngjAdmin = []; handleWriteErr(e); }
  finally{ S._kLoading = false; }
}
function kunngjOf(t){ return S.kunngjAdmin?.find(k=>k.id===+t.dataset.id); }
const dtLocal = ms => { if (!ms) return ''; const d = new Date(ms); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,16); };
const dtKort = ms => new Date(ms).toLocaleString('nb-NO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function kunngjStatus(k, t=now()){
  if (k.til!=null && k.til<=t) return `<span class="badge ny">Utløpt ${esc(dtKort(k.til))}</span>`;
  if (!k.aktiv) return '<span class="badge ny">Av</span>';
  return `<span class="badge ferdig">Vises${k.til!=null?' til '+esc(dtKort(k.til)):''}</span>`;
}
function kunngjCard(){
  const list = S.kunngjAdmin;
  if (list===undefined) void loadKunngj();
  const t = now();
  const rows = (list||[]).map(k=>`<div class="kg-row" data-key="kga-${k.id}">
      <div class="grow"><div class="kg-meta">${k.niva==='viktig'?'<span class="badge avvik">Viktig</span>':'<span class="badge pagar">Info</span>'} ${kunngjStatus(k, t)} <span class="note-sm" style="margin:0">Lagt inn ${esc(dtKort(k.opprettet))}</span></div>
      <div class="kunngj-t">${esc(k.tekst)}</div></div>
      <div class="kg-acts"><button class="btn sm ghost" data-act="kAktiv" data-id="${k.id}" ${k.til!=null&&k.til<=t?'disabled':''}>${k.aktiv?'Slå av':'Slå på'}</button><button class="iconbtn" data-act="kRed" data-id="${k.id}" aria-label="Rediger">${ICN.pencil}</button><button class="iconbtn" data-act="kSlett" data-id="${k.id}" aria-label="Slett">${IC.trash}</button></div>
    </div>`).join('');
  return `<div><div class="card pad">
    <h2>Kunngjøringer</h2>
    <p class="sub" style="margin-top:-4px">Vises som banner øverst på migreringssiden for alle innloggede, med en gang. Hver medarbeider kan lukke en kunngjøring; endrer du den, vises den igjen.</p>
    <div style="margin-bottom:12px"><button class="btn primary" data-act="kNy">${IC.plus} Ny kunngjøring</button></div>
    ${list===undefined?'<div style="display:flex;gap:12px;align-items:center"><span class="spin"></span><span class="sub" style="margin:0">Henter …</span></div>':(rows?`<div class="kg-list">${rows}</div>`:'<p class="note-sm">Ingen kunngjøringer ennå.</p>')}
    <p class="note-sm">Ikke skriv pasientopplysninger i kunngjøringer.</p>
  </div>${S.kEdit?kunngjDialog():''}</div>`;
}
function kunngjDialog(){
  const k = S.kEdit;
  return `<div class="sheet-bg ckedit-bg" role="dialog" aria-modal="true" aria-labelledby="kEditH">
    <div class="sheet ckedit">
      <div class="sheet-h"><div><div class="ckpanel-k">Kunngjøring</div><h3 id="kEditH">${k.id?'Rediger kunngjøring':'Ny kunngjøring'}</h3></div><button class="iconbtn" data-act="kEditClose" aria-label="Lukk">${IC.close}</button></div>
      <div class="sheet-b ckedit-b">
        <div class="field"><label for="kTekst">Tekst</label><textarea class="input" id="kTekst" data-in="kTekst" rows="4" maxlength="500" placeholder="F.eks. Ny EPJ er nede mellom 12 og 13. Vent med å kvittere til den er oppe igjen.">${esc(k.tekst)}</textarea></div>
        <div class="two">
          <div class="field"><label for="kNiva">Type</label><select class="input" id="kNiva" data-chg="kNiva">${Object.entries(NIVA_LABEL).map(([v,l])=>`<option value="${v}" ${k.niva===v?'selected':''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="kTil">Skjules automatisk <span class="muted" style="font-weight:400">(valgfritt)</span></label><input class="input" type="datetime-local" id="kTil" data-chg="kTil" value="${esc(dtLocal(k.til))}"></div>
        </div>
        <label class="ckann" style="margin:4px 0 8px"><input type="checkbox" id="kAktivIn" data-chg="kAktivIn" ${k.aktiv?'checked':''}> Vis nå</label>
      </div>
      <div class="ckedit-f"><button class="btn ghost" data-act="kEditClose">Avbryt</button><button class="btn primary" data-act="kEditSave" ${k.busy?'disabled':''}>${k.id?'Lagre':'Publiser'}</button></div>
    </div></div>`;
}
async function saveKunngj(){
  const k = S.kEdit; if (!k || k.busy) return;
  const til = $('#kTil')?.value ? new Date($('#kTil').value).getTime() : null;
  const body = {tekst:($('#kTekst')?.value ?? k.tekst).trim(), niva:k.niva, aktiv:!!k.aktiv, til};
  if (!body.tekst){ toast('Skriv inn en tekst.'); return; }
  k.busy = true; render();
  try{
    if (k.id) await api('PATCH', `/api/kunngjoringer/${k.id}`, body); else await api('POST', '/api/kunngjoringer', body);
    S.kEdit = null; toast(k.id ? '✓ Kunngjøringen er lagret' : (body.aktiv ? '✓ Kunngjøringen vises nå' : '✓ Kunngjøringen er lagret (av)'));
    await loadKunngj();
  } catch(e){ k.busy = false; render(); handleWriteErr(e); }
}
function adminView(){
  if (!S.canEdit) return `<div class="empty">Kun for koordinator.</div>`;
  const all = rows();
  const imp = S.imp;
  let impHtml = '';
  if (imp && imp.stage==='map'){
    const opts = sel => imp.headers.map((h,i)=>`<option value="${i}" ${i===sel?'selected':''}>${esc(h||('Kolonne '+(i+1)))}</option>`).join('');
    const p = imp.preview;
    impHtml = `<div style="margin-top:16px">
      <div class="two">
        ${imp.sheets.length>1?`<div class="field"><label>Ark</label><select class="input" data-chg="impSheet">${imp.sheets.map(s=>`<option ${s===imp.sheet?'selected':''}>${esc(s)}</option>`).join('')}</select></div>`:''}
        <div class="field"><label>Kolonne med gammel EPJ-ID</label><select class="input" data-chg="impId">${opts(imp.ci)}</select></div>
        <div class="field"><label>Kolonne med avdeling</label><select class="input" data-chg="impAvd"><option value="-1" ${imp.ca===-1?'selected':''}>(ingen – alt i én avdeling)</option>${opts(imp.ca)}</select></div>
      </div>
      <div class="stats-inline"><span class="badge pagar">${fmt(p.nye.length)} nye</span><span class="badge ny">${fmt(p.avd.size)} avdelinger</span>${p.finnes?`<span class="badge ny">${fmt(p.finnes)} finnes fra før (hoppes over)</span>`:''}${p.dup?`<span class="badge avvik">${fmt(p.dup)} duplikater i fila</span>`:''}${p.tomme?`<span class="badge ny">${fmt(p.tomme)} tomme rader</span>`:''}</div>
      <div class="tbl-wrap" style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:12px"><table><thead><tr><th>Avdeling</th><th class="r">Nye brukere</th></tr></thead><tbody>${[...p.avd.entries()].sort((a,b)=>a[0].localeCompare(b[0],'nb')).map(([n,v])=>`<tr><td>${esc(n)}</td><td class="r num">${fmt(v)}</td></tr>`).join('')}</tbody></table></div>
      <p class="note-sm">Eksempel: ${p.nye.slice(0,3).map(x=>`<code>${esc(x.id)}</code> → ${esc(x.avd)}`).join(', ')||'–'}</p>
      <p class="note-sm">Personvern: kun de to valgte kolonnene sendes til serveren og lagres. Andre kolonner (navn, fødselsnummer o.l.) forlater aldri nettleseren.</p>
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn ghost" data-act="impCancel">Avbryt</button><button class="btn primary" data-act="impGo" ${p.nye.length?'':'disabled'} style="flex:1">Importer ${fmt(p.nye.length)} brukere</button></div>
    </div>`;
  } else if (imp && imp.stage==='run'){
    const progress = imp.total ? Math.round(100*(imp.done||0)/imp.total) : 0;
    impHtml = imp.total ? `<div class="imp-run" role="status" aria-live="polite"><div class="imp-run-h"><span class="spin"></span><b>${esc(imp.label||'Importerer')} ${fmt(imp.done||0)} av ${fmt(imp.total)} brukere</b><span class="num">${progress} %</span></div><div class="imp-track"><span style="width:${progress}%"></span></div><p class="note-sm" style="margin:8px 0 0">Ikke lukk siden mens importen pågår.</p></div>`
      : `<div style="margin-top:16px;display:flex;gap:12px;align-items:center"><span class="spin"></span><p class="sub" style="margin:0">${esc(imp.label||'Jobber…')}</p></div>`;
  } else if (imp && imp.stage==='done'){
    impHtml = importSummary(imp.sum);
  }
  const items = checklist();
  const tittel = S.titleDraft ?? S.config?.tittel ?? '';
  const tab = ['users','import','ferdige','avvik','rapport','oppsett','kunngjoringer','hjelp','infoskjerm','logg','eksport','om'].includes(S.admTab) ? S.admTab : 'import';
  const TABS = [['users','Medarbeidere'],['import','Import'],['ferdige','Ferdige'],['avvik','Avvik'],['rapport','Rapport'],['oppsett','Oppsett'],['kunngjoringer','Kunngjøringer'],['hjelp','Hjelp'],['infoskjerm','Infoskjerm'],['logg','Logg'],['eksport','Eksport og sikkerhetskopi'],['om','Om appen']];
  const body = {
    users: `${usersCard()}`,
    import: `<div>
    <div class="card pad">
      <h2>Last opp Excel</h2>
      <p class="sub" style="margin-top:-4px">Fila trenger én kolonne med gammel EPJ-ID og én med avdeling. Første rad brukes som overskrift. Du kan laste opp flere filer – ID-er som allerede finnes, hoppes over og beholder status.</p>
      <div style="margin-bottom:12px"><button class="btn ghost" type="button" data-act="sampleXlsx">${IC.download} Last ned eksempelfil (.xlsx)</button></div>
      ${imp && (imp.stage==='run'||imp.stage==='done') ? '' : `<label class="drop" id="drop">${IC.upload}<div style="font-weight:600;margin-top:6px">Velg eller slipp .xlsx / .xls / .csv</div><div class="note-sm">Fila leses i nettleseren – bare ID og avdeling lagres</div><input type="file" id="fileIn" data-chg="file" accept=".xlsx,.xls,.csv" class="hidden"></label>`}
      ${impHtml}
    </div>
    </div>`,
    oppsett: `<div>
    <div class="card pad">
      <h2>Oppsett</h2>
      <div class="field"><label for="titleIn">Navn på migreringen (vises øverst og på dashboardet)</label><input class="input" id="titleIn" data-in="title" value="${esc(tittel)}" placeholder="F.eks. Gjøvik kommune – migrering til ny EPJ"></div>
      <div class="field"><label>Sjekkliste per bruker</label>
        <p class="note-sm" style="margin:0 0 10px">Hvert punkt kan ha en instruksjon med tekst og bilder: hva medarbeideren skal gjøre og sjekke. Trykk på <b>i</b>-ikonet ved punktet for å legge den til. Under migreringen åpnes den i en dialogboks fra det samme ikonet.</p>
        <div id="ckList">${items.map((it,i)=>`<div class="cib" data-key="ck-${esc(it.id)}" data-bilder="${esc((it.bilder||[]).join(','))}" data-info="${esc(it.info||'')}"><div class="ci"><span class="ci-nr num">${i+1}.</span><input class="input" data-ck="${esc(it.id)}" data-in="ck" value="${esc(it.tekst)}" aria-label="Sjekkpunkt ${i+1}"><label class="ckann" title="Punktet må kvitteres av en annen enn den som kvitterte punktet over"><input type="checkbox" data-annen data-in="ck" ${it.annen?'checked':''} ${i===0?'disabled':''}> Annen person</label><button class="iconbtn ci-ins${it.info||it.bilder?.length?' has':''}" data-act="ckEdit" data-i="${i}" data-tip="${it.info||it.bilder?.length?`Rediger instruksjon${it.bilder?.length?` (${it.bilder.length} ${it.bilder.length===1?'bilde':'bilder'})`:''}`:'Legg til instruksjon'}" aria-label="${it.info||it.bilder?.length?'Rediger instruksjon':'Legg til instruksjon'} for punkt ${i+1}">${ICN.info}</button><button class="iconbtn" data-act="ckUp" data-i="${i}" aria-label="Flytt opp" ${i===0?'disabled':''}>${IC.up}</button><button class="iconbtn" data-act="ckDel" data-i="${i}" aria-label="Fjern">${IC.trash}</button></div></div>`).join('')}</div>
        ${S.ckEdit?ckEditDialog():''}
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="ckAdd">${IC.plus} Legg til punkt</button><button class="btn sm primary" data-act="cfgSave">Lagre oppsett</button>${S._ckDraft||S.titleDraft!=null?'<span class="note-sm" style="align-self:center">Ulagrede endringer</span>':''}</div>
      </div>
    </div>
    </div>`,
    ferdige: doneCard(),
    avvik: avvikCard(),
    rapport: rapportCard(),
    om: omCard(),
    kunngjoringer: kunngjCard(),
    hjelp: hjelpCard(),
    infoskjerm: screenCard(),
    logg: logCard(),
    eksport: `<div>
    <div class="card pad" style="margin-bottom:16px">
      <h2>Manuell migreringsliste</h2>
      <p class="sub" style="margin-top:-4px;line-height:1.6">Hele lista med status, hvem som har gjort hva, hvert sjekkpunkt (kvittert av hvem, eller åpent) og notater og avvik. Det som gjenstår står først i hver avdeling. Hvis systemet skulle falle ut, kan arbeidet fortsette på papir eller i Excel. Det er egne kolonner for hvem som gjorde jobben manuelt, og når.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="mlXlsx" ${all.length&&!S.mlBusy?'':'disabled'}>${S.mlBusy?'<span class="spin"></span> Lager fila …':IC.download+' Last ned som Excel'}</button><a class="btn ghost" href="/api/migreringsliste.csv" download>${IC.download} Last ned som CSV</a></div>
      <p class="note-sm">Excel-fila har et oversiktsark med sjekkpunktene og status per avdeling, et ark med alle brukere og ett ark per avdeling, med filter på kolonnene. Last ned en ny kopi jevnlig, for eksempel ved slutten av hver dag. Fila inneholder notater, så oppbevar den trygt og slett den når den ikke trengs lenger.</p>
    </div>
    <div class="card pad">
      <h2>Eksport og opprydding</h2>
      <p class="sub" style="margin-top:-4px">${fmt(all.length)} brukere i ${fmt(avdKeys().length)} avdelinger.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn ghost" href="/api/export.csv" download>${IC.download} Last ned status som CSV</a><a class="btn ghost" href="/api/backup" download>${IC.download} Last ned sikkerhetskopi</a><button class="btn danger" data-act="wipe" ${all.length?'':'disabled'}>${IC.trash} Slett alle brukere</button></div>
      <p class="note-sm">CSV-en åpnes direkte i Excel (semikolon-separert, UTF-8). Sikkerhetskopien er hele databasen (.sqlite) inkludert kontoer og passord-hasher – oppbevar den trygt. Gjenopprett ved å stoppe appen og erstatte databasefila.</p>
    </div>
    </div>`,
  }[tab];
  const nAvv = nOpenAvvik();
  return `<div class="adm fade" data-key="v-admin">
    <div class="segctl adm-tabs" role="tablist">${TABS.map(([k,l])=>`<button role="tab" aria-selected="${k===tab}" class="${k===tab?'on':''}" data-act="admTab" data-t="${k}">${l}${k==='avvik'&&nAvv?` <b class="navcnt num" aria-label="${nAvv} åpne">${nAvv>99?'99+':nAvv}</b>`:''}</button>`).join('')}</div>
    <div data-key="adm-${tab}">${body}</div>
  </div>`;
}
/* ---- Hjelp: «?»-knappen viser hjelp tilpasset rollen. Koordinator endrer teksten under Admin → Hjelp ---- */
/** Hjelp-knapp. rolle: vis hjelpen for en annen rolle (bare koordinator). fra='migrer': på Migrer-siden ser koordinator medarbeiderhjelpen. */
function hjelpBtn(cls, rolle='', fra=''){ return `<button class="${cls}" data-act="hjelp"${rolle?` data-rolle="${rolle}"`:''}${fra?` data-fra="${fra}"`:''} title="Hjelp" aria-label="Hjelp" aria-haspopup="dialog">${ICN.help}</button>`; }
/** Enkel formatering av hjelpeteksten: «## » overskrift, «- » punkt i liste, ellers avsnitt. Alt escapes. */
function hjelpHtml(tekst){
  const out = []; let ul = null, p = null;
  const flush = ()=>{ if (ul){ out.push(`<ul>${ul.join('')}</ul>`); ul = null; } if (p){ out.push(`<p>${p.join('<br>')}</p>`); p = null; } };
  for (const raw of String(tekst||'').split('\n')){
    const l = raw.trim();
    if (!l){ flush(); continue; }
    const h = l.match(/^#{1,3}\s(.*)$/), li = l.match(/^[-*•]\s(.*)$/);
    if (h){ flush(); out.push(`<h4>${esc(h[1].trim())}</h4>`); }
    else if (li){ if (p) flush(); (ul ||= []).push(`<li>${esc(li[1].trim())}</li>`); }
    else { if (ul) flush(); (p ||= []).push(esc(l)); }
  }
  flush();
  return `<div class="hjelp-txt">${out.join('')}</div>`;
}
function hjelpBilderHtml(bilder, alt){ return bilder?.length ? `<div class="ckimgs">${bilder.map((b,k)=>`<a href="/api/bilder/${esc(b)}" target="_blank" rel="noopener" aria-label="Åpne bilde ${k+1} i full størrelse"><img src="/api/bilder/${esc(b)}" alt="${esc(alt)} – bilde ${k+1}" loading="lazy"></a>`).join('')}</div>` : ''; }
async function openHjelp(rolle, fra){
  const r = rolle && (S.me?.role==='admin' || rolle==='medarbeider') ? rolle : S.me?.role; // medarbeiderhjelpen (Migrer-siden) kan alle se
  S.hjelp = {rolle:r, fra, data:null}; render();
  try{ const d = await api('GET', '/api/hjelp' + (r!==S.me.role ? '?rolle='+encodeURIComponent(r) : '')); if (S.hjelp?.rolle===r){ S.hjelp.data = d.hjelp; render(); setTimeout(()=>$('#hjelpDlg .iconbtn')?.focus(),30); } }
  catch(e){ S.hjelp = null; render(); handleWriteErr(e); }
}
function hjelpDialog(){
  const h = S.hjelp, d = h.data, egen = h.rolle===S.me.role, mig = h.fra==='migrer' && !egen;
  const kicker = mig ? 'Hjelp · Migrering' : `Hjelp · ${esc(ROLE_LABEL[h.rolle]||h.rolle)}${egen?'':' (forhåndsvisning)'}`;
  const tittel = mig ? 'Slik migrerer du' : egen ? 'Hjelp for deg' : 'Slik ser '+esc((ROLE_LABEL[h.rolle]||h.rolle).toLowerCase())+' hjelpen';
  return `<div class="sheet-bg ckdlg-bg" data-key="hjelp-dlg" data-act="hjelpClose"><div class="sheet ckdlg" data-act="noop" id="hjelpDlg" role="dialog" aria-modal="true" aria-labelledby="hjelpH">
    <div class="sheet-h"><div><div class="ckpanel-k">${kicker}</div><h3 id="hjelpH">${tittel}</h3></div><button class="iconbtn" data-act="hjelpClose" aria-label="Lukk hjelpen">${IC.close}</button></div>
    <div class="sheet-b ckpanel-b">${d ? (hjelpHtml(d.tekst) + hjelpBilderHtml(d.bilder, 'Hjelp')) : '<div style="display:flex;gap:12px;align-items:center"><span class="spin"></span><span class="sub" style="margin:0">Henter …</span></div>'}</div>
  </div></div>`;
}
async function loadHjelpAdmin(){
  try{ const r = await api('GET','/api/hjelp/alle'); S.hjelpAdmin = r.hjelp; schedule(); }
  catch(e){ if (S.hjelpAdmin===undefined) S.hjelpAdmin = []; handleWriteErr(e); }
}
function hjelpCard(){
  const list = S.hjelpAdmin;
  const kort = h=>`<div class="card pad hj-kort" data-key="hj-${h.rolle}">
    <div class="hj-kort-h"><h3>${esc(ROLE_LABEL[h.rolle]||h.rolle)}</h3>${h.standard?'<span class="badge ny">Standardtekst</span>':`<span class="badge ferdig">Endret</span>`}</div>
    ${h.standard?'':`<p class="note-sm" style="margin:0 0 8px">Sist endret ${esc(dtKort(h.endret))}${h.endretAv?' av '+esc(h.endretAv):''}</p>`}
    <div class="hj-prev">${hjelpHtml(h.tekst)}${h.bilder.length?`<p class="note-sm">${h.bilder.length} ${h.bilder.length===1?'bilde':'bilder'}</p>`:''}</div>
    <div class="hj-knapper"><button class="btn sm primary" data-act="hjEdit" data-rolle="${h.rolle}">${ICN.pencil} Rediger</button><button class="btn sm ghost" data-act="hjelp" data-rolle="${h.rolle}">Forhåndsvis</button>${h.standard?'':`<button class="btn sm ghost" data-act="hjReset" data-rolle="${h.rolle}">Tilbakestill</button>`}</div>
  </div>`;
  return `<div>
    <div class="card pad" style="margin-bottom:16px">
      <h2>Hjelp</h2>
      <p class="sub" style="margin-top:-4px">Hjelpen åpnes fra <b>?</b>-knappen øverst, ved siden av søk på Migrer-siden og under Konto. Hver rolle ser sin egen tekst.</p>
      <p class="note-sm" style="margin:0">Formatering: <code>## Overskrift</code> og <code>- punkt</code>. Kort stikkordsform fungerer best. Ikke skriv pasientopplysninger.</p>
    </div>
    ${list===undefined?'<div style="display:flex;gap:12px;align-items:center"><span class="spin"></span><span class="sub" style="margin:0">Henter …</span></div>':`<div class="hj-grid">${list.map(kort).join('')}</div>`}
  ${S.hjEdit?hjEditDialog():''}</div>`;
}
function hjEditDialog(){
  const ed = S.hjEdit, b = ed.bilder;
  return `<div class="sheet-bg ckedit-bg" role="dialog" aria-modal="true" aria-labelledby="hjEditH">
    <div class="sheet ckedit hj-edit">
      <div class="sheet-h"><div><div class="ckpanel-k">Hjelp</div><h3 id="hjEditH">${esc(ROLE_LABEL[ed.rolle]||ed.rolle)}</h3></div><button class="iconbtn" data-act="hjEditClose" aria-label="Lukk">${IC.close}</button></div>
      <div class="sheet-b ckedit-b">
        <div class="hj-edit-cols">
          <div class="field"><label for="hjTekst">Tekst <span class="muted" style="font-weight:400">(## overskrift, - punkt)</span></label><textarea class="input" id="hjTekst" data-in="hjTekst" rows="16" maxlength="4000">${esc(ed.tekst)}</textarea></div>
          <div class="field"><label>Slik blir det</label><div class="hj-prev hj-live">${hjelpHtml(ed.tekst)}</div></div>
        </div>
        <div class="field"><label>Bilder <span class="muted" style="font-weight:400">(opptil fire)</span></label>
          <div class="ci-imgs">${b.map(x=>`<span class="ci-img"><img src="/api/bilder/${esc(x)}" alt="Bilde i hjelpen" loading="lazy"><button class="iconbtn" data-act="hjImgDel" data-b="${esc(x)}" aria-label="Fjern bildet">${IC.close}</button></span>`).join('')}${b.length<4?`<label class="btn sm ghost ci-add">${ed.busy?'<span class="spin"></span> Laster opp …':IC.plus+' Legg til bilde'}<input type="file" class="hidden" accept="image/png,image/jpeg,image/webp" data-chg="hjImg" ${ed.busy?'disabled':''}></label>`:''}</div>
          <p class="note-sm" style="margin:6px 0 0">PNG, JPEG eller WebP. <b>Tips:</b> beskjær skjermbildet til den delen som gjelder, så blir det lesbart på mobil. Ikke bruk bilder med pasientopplysninger.</p></div>
      </div>
      <div class="ckedit-f"><button class="btn ghost" data-act="hjEditClose">Avbryt</button><button class="btn primary" data-act="hjEditSave" ${ed.busy?'disabled':''}>Lagre hjelp</button></div>
    </div></div>`;
}
async function addHjImage(file){
  const ed = S.hjEdit; if (!file || !ed) return;
  if (ed.bilder.length >= 4){ toast('Maks fire bilder.'); return; }
  ed.busy = true; render();
  try{ const data = await shrinkImage(file); const {id} = await api('POST','/api/bilder',{data}); if (S.hjEdit===ed) ed.bilder = [...ed.bilder, id]; }
  catch(e){ toast(e.message||'Kunne ikke laste opp bildet.'); }
  finally{ ed.busy = false; render(); }
}
async function saveHjelp(){
  const ed = S.hjEdit; if (!ed || ed.busy) return;
  const tekst = ($('#hjTekst')?.value ?? ed.tekst).trim();
  try{ await api('PUT', `/api/hjelp/${ed.rolle}`, {tekst, bilder:ed.bilder}); S.hjEdit = null; await loadHjelpAdmin(); toast('✓ Hjelpen er lagret'); }
  catch(e){ handleWriteErr(e); }
}
async function resetHjelp(rolle){
  const ok = await modal({title:`Tilbakestille hjelpen for ${(ROLE_LABEL[rolle]||rolle).toLowerCase()}?`, text:'Teksten du har skrevet erstattes med standardteksten.', ok:'Tilbakestill', danger:true});
  if (!ok) return;
  try{ await api('DELETE', `/api/hjelp/${rolle}`); await loadHjelpAdmin(); toast('Standardteksten er tilbake'); }
  catch(e){ handleWriteErr(e); }
}
/** Admin → Om appen: hva appen er, hvordan andre kan sette den opp selv (Azure med ett klikk, Docker), og hva de bør gjøre etterpå. Statisk innhold. */
const AZURE_DEPLOY = 'https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2Ffrode81%2Fepjmigrering%2Fmain%2Fazure%2Fazuredeploy.json';
const REPO = 'https://github.com/frode81/epjmigrering';
function omCard(){
  const ext = (href, t) => `<a class="om-lnk" href="${href}" target="_blank" rel="noopener noreferrer">${t} ↗</a>`;
  const opt = (tag, enklest, t, tekst, handling, meta, ikt) => `<div class="card pad om-opt"><span class="om-tag${enklest?' on':''}">${tag}</span><h3>${t}</h3>${ikt?`<span class="om-ikt">${ICN.shield} Settes opp av kommunens IKT</span>`:''}<p>${tekst}</p><div class="om-opt-act">${handling}</div><span class="om-meta">${meta}</span></div>`;
  const item = (ic, t, tekst) => `<li><span class="om-i" aria-hidden="true">${ic}</span><span><b>${t}</b>${tekst}</span></li>`;
  const funksjoner = [
    [IC.upload,'Importer listen','Last opp en Excel-liste med gamle EPJ-ID-er og avdeling. Appen fordeler dem i en kø.'],
    [IC.user,'Én bruker om gangen','Medarbeideren henter neste bruker, gjerne på mobilen. Ingen andre kan ta den samme imens.'],
    [IC.check,'Sjekkliste med instruksjoner','Hvert punkt kan ha egen forklaring med bilder, så alle gjør det likt.'],
    [IC.flag,'Avvik som følges opp','Det som ikke går, markeres som avvik med notat, og koordinator kvitterer ut når det er løst.'],
    [IC.dash,'Live oversikt','Fremdrift per avdeling, oppdatert hos alle samtidig. Kan også vises på storskjerm uten innlogging.'],
    [IC.download,'Rapport og eksport','Tidsbruk og status per avdeling, og alt kan lastes ned som Excel når dere er ferdige.'],
  ];
  const etterpa = [
    [IC.check,'Test at alt virker','Når appen er oppe, er det dere som sjekker at den fungerer hos dere: logg inn, migrer noen testbrukere, og prøv sikkerhetskopi og gjenoppretting.'],
    [IC.user,'Start med en liten pilot','La noen få medarbeidere på en liten avdeling bruke den først. Juster sjekklisten og hjelpeteksten før alle slippes til.'],
    [ICN.key,'Ta vare på nøkkelen','Kopier <code>DATA_KEY</code> til et trygt sted, atskilt fra databasen. Den trengs for å lese notatene etter en gjenoppretting.'],
    [ICN.shield,'Ta en prat med IKT','De kan hjelpe med Microsoft-innlogging, tilgang fra kommunens nett og ROS-vurdering.'],
    [IC2.lock,'Én konto per person','Da vet dere hvem som har gjort hva, og loggen blir riktig.'],
    [IC.trash,'Rydd når dere er ferdige','Last ned rapporten og slett dataene, i Azure ved å slette ressursgruppen. Da stopper også kostnadene.'],
  ];
  return `<div class="om">
    <div class="card pad om-hero">
      <h2>Vil dere bruke appen selv?</h2>
      <p class="om-lead">EPJ-migrering er gratis og åpen kildekode. Selve oppsettet gjøres av kommunens IKT. Vis dem denne siden, så velger dere sammen det som passer.</p>
    </div>
    <div class="om-opts">
      ${opt('Enklest', true, 'Azure med ett klikk', 'IKT logger inn i kommunens Azure, og appen, databasen og sikkerhetskopi lages der. Ingen server å drifte.',
        `<a class="om-az" href="${AZURE_DEPLOY}" target="_blank" rel="noopener noreferrer"><span class="om-az-logo" aria-hidden="true">A</span>Sett opp i Azure</a>`, 'Ca. 300 kr i måneden · ti minutter for IKT', true)}
      ${opt('Egen server', false, 'Docker', 'IKT kjører appen på en server i kommunen, med én datafil og automatisk sikkerhetskopi.', ext(`${REPO}#docker`, 'Veiledning for IKT'), 'Gratis · krever en server', true)}
      ${opt('Les mer', false, 'Veiledningen', 'Alt om oppsett, roller, Microsoft-innlogging, sikkerhet og sikkerhetskopi.', ext(`${REPO}#readme`, 'Åpne på GitHub'), 'Til dere og IKT')}
    </div>
    <div class="card pad">
      <h3 class="om-h">Når den er oppe</h3>
      <p class="om-sub">Seks ting som gjør det trygt og ryddig. Ingen av dem tar lang tid. Mer i ${ext(`${REPO}#f%C3%B8r-dere-g%C3%A5r-live`, '«Før dere går live»')}.</p>
      <ul class="om-list">${etterpa.map(([ic,t,x])=>item(ic,t,x)).join('')}</ul>
    </div>
    <div class="card pad">
      <h3 class="om-h">Hva appen gjør</h3>
      <p class="om-sub">Den gjør den manuelle overgangen fra gammelt til nytt EPJ enklere å fordele, følge opp og kvittere ut. Selve journaldataene flyttes i EPJ-systemene, ikke her.</p>
      <ul class="om-list">${funksjoner.map(([ic,t,x])=>item(ic,t,x)).join('')}</ul>
    </div>
    <div class="om-grid">
      <div class="card pad om-sec"><h3>Hva lagres</h3><dl class="om-facts">
        <div><dt>Lagres</dt><dd>Gammel EPJ-ID, avdeling, status, avkryssing og notater, og en logg over hvem som gjorde hva</dd></div>
        <div><dt>Aldri</dt><dd>Pasientnavn, fødselsnummer eller journalinnhold. Skriv heller ikke slikt i notatene.</dd></div>
        <div><dt>Personvern</dt><dd>EPJ-ID-er er personopplysninger. Avklar bruken med personvernombudet før dere starter.</dd></div>
      </dl></div>
      <div class="card pad om-sec"><h3>Slik er den laget</h3><dl class="om-facts">
        <div><dt>Teknikk</dt><dd>Node.js og Hono, egen nettside uten eksterne skript. Virker på PC og mobil.</dd></div>
        <div><dt>Database</dt><dd>SQLite i Docker, eller PostgreSQL i Azure</dd></div>
        <div><dt>Sikkerhet</dt><dd>Notater kryptert (AES-256-GCM), passord hashet, roller sjekkes på serveren. Testet og skannet automatisk.</dd></div>
        <div><dt>Innlogging</dt><dd>Brukernavn og passord, eller Microsoft (Entra ID)</dd></div>
      </dl></div>
    </div>
    <p class="om-foot">Utviklet av <b>Frode Røste</b> · Åpen kildekode, <b>EUPL-1.2</b> · ${ext(REPO,'GitHub')} · Tredjepartskode: hono og qrcode-generator (MIT), jsQR og SheetJS (Apache-2.0) · Det nye EPJ-systemet er alltid fasit.</p>
  </div>`;
}
function downloadSample(){
  if (typeof XLSX==='undefined'){ toast('Excel-leseren lastet ikke. Last siden på nytt.'); return; }
  const T = v=>({t:'s', v:String(v), z:'@'}); // tekstformat: bevarer ledende nuller i ID-er
  const sample = [['Gammel EPJ-ID','Avdeling'],
    ['100234','Hjemmetjenesten Nord'], ['100235','Hjemmetjenesten Nord'], ['100241','Hjemmetjenesten Nord'],
    ['0100236','Hjemmetjenesten Sør'], ['0100252','Hjemmetjenesten Sør'], ['0100260','Hjemmetjenesten Sør'],
    ['A-20417','Sykehjem – Avdeling 1'], ['A-20418','Sykehjem – Avdeling 1'], ['A-20431','Sykehjem – Avdeling 1'],
    ['A-20502','Sykehjem – Avdeling 2'], ['A-20519','Sykehjem – Avdeling 2'],
    ['300777','Dagtilbud']];
  const ws = XLSX.utils.aoa_to_sheet(sample.map((r,i)=>i===0?r:r.map(T)));
  ws['!cols'] = [{wch:18},{wch:30}];
  const help = XLSX.utils.aoa_to_sheet([
    ['Slik fyller du ut arket'],
    ['• Kolonne A: gammel EPJ-ID (én rad per bruker, unik). Lagres som tekst, så ledende nuller beholdes.'],
    ['• Kolonne B: avdeling. Tomme felt havner under «Uten avdeling».'],
    ['• Første rad er overskrift. Radene på arket «Brukere» er bare eksempler (ID-ene kan ha ledende nuller, bokstaver og bindestrek). Slett dem og legg inn dine egne.'],
    ['• Kolonnenavn kan endres; du velger kolonner når du laster opp. Arket «Brukere» leses først.'],
    ['• Bruk bare ID og avdeling – ikke personnavn eller fødselsnummer.'],
  ]);
  help['!cols'] = [{wch:100}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Brukere');
  XLSX.utils.book_append_sheet(wb, help, 'Veiledning');
  XLSX.writeFile(wb, 'epj-migrering-eksempel.xlsx');
}
function importSummary(m){
  const ok = !m.error, rowsA = Object.entries(m.perAvd).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'nb'));
  const sec = m.ms<1000 ? 'under ett sekund' : `${Math.round(m.ms/100)/10} sekunder`.replace('.',',');
  const sumKpi = (v,l,cls='') => `<div class="imp-k ${cls}"><div class="v num">${fmt(v)}</div><div class="l">${l}</div></div>`;
  const skip = m.finnes+m.skipped, rest = m.total-m.inserted-m.skipped;
  return `<div class="imp-sum ${ok?'ok':'err'}" role="status">
    <div class="imp-sum-h"><span class="imp-ic">${ok?IC.check:ICN.info}</span><div><b>${ok?`${fmt(m.inserted)} ${m.inserted===1?'bruker':'brukere'} importert`:'Importen stoppet underveis'}</b><div class="sub" style="margin:2px 0 0">${m.file?esc(m.file)+' · ':''}${ok?'ferdig på '+sec:esc(m.error)}</div></div></div>
    <div class="imp-ks">${sumKpi(m.inserted,'Importert','good')}${sumKpi(Object.keys(m.perAvd).length,'Avdelinger berørt')}${m.nyeAvd.size?sumKpi(m.nyeAvd.size,'Nye avdelinger'):''}${skip?sumKpi(skip,'Fantes fra før (hoppet over)'):''}${m.dup?sumKpi(m.dup,'Duplikater i fila'):''}${m.tomme?sumKpi(m.tomme,'Tomme rader'):''}${!ok&&rest>0?sumKpi(rest,'Ikke importert','crit'):''}</div>
    ${rowsA.length?`<div class="imp-tbl"><table><thead><tr><th>Avdeling</th><th class="r">Importert</th></tr></thead><tbody>${rowsA.map(([n,v])=>`<tr><td>${esc(n)}${m.nyeAvd.has(n)?' <span class="badge pagar">ny</span>':''}</td><td class="r num">${fmt(v)}</td></tr>`).join('')}</tbody></table></div>`:''}
    <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn primary" data-act="impAgain">${IC.upload} Importer en ny fil</button><button class="btn ghost" data-act="impClose">Lukk</button></div>
  </div>`;
}
function guessCols(headers){
  const H = headers.map(h=>String(h||'').toLowerCase());
  let ci = H.findIndex(h=>/epj/.test(h) && /id|nr/.test(h));
  if (ci<0) ci = H.findIndex(h=>/\bid\b|^id|id$|nummer|\bnr\b|pasient|bruker/.test(h));
  if (ci<0) ci = 0;
  let ca = H.findIndex((h,i)=>i!==ci && /avd|avdeling|enhet|tjenestested|sone|team|tjeneste/.test(h));
  if (ca<0) ca = headers.length>1 ? (ci===0?1:0) : -1;
  return {ci, ca};
}
function loadSheet(){
  const imp = S.imp; const ws = imp.wb.Sheets[imp.sheet];
  const aoa = XLSX.utils.sheet_to_json(ws, {header:1, raw:false, defval:''});
  let hi = aoa.findIndex(r=>r.some(c=>String(c).trim()!==''));
  if (hi<0) hi=0;
  imp.headers = (aoa[hi]||[]).map(String);
  imp.data = aoa.slice(hi+1);
  const g = guessCols(imp.headers); imp.ci=g.ci; imp.ca=g.ca;
  buildPreview();
}
function buildPreview(){
  const imp = S.imp;
  const existing = new Set(rows().map(r=>String(r.epjId).trim().toLowerCase()));
  const seen = new Set(); const nye=[]; const avd=new Map(); let dup=0, tomme=0, finnes=0;
  for (const r of imp.data){
    const id = String(r[imp.ci] ?? '').trim();
    if (!id){ tomme++; continue; }
    const key = id.toLowerCase();
    if (seen.has(key)){ dup++; continue; } seen.add(key);
    if (existing.has(key)){ finnes++; continue; }
    const a = imp.ca>=0 ? (String(r[imp.ca] ?? '').trim() || 'Uten avdeling') : 'Alle';
    nye.push({id, avd:a}); avd.set(a, (avd.get(a)||0)+1);
  }
  imp.preview = {nye, avd, dup, tomme, finnes};
}
async function handleFile(f){
  if (!f) return;
  if (typeof XLSX==='undefined'){ toast('Excel-leseren lastet ikke. Last siden på nytt.'); return; }
  try{
    const buf = await f.arrayBuffer();
    let wb;
    if (/\.(csv|txt)$/i.test(f.name)){
      // CSV: prøv UTF-8 først, ellers Windows-1252 (vanlig fra norsk Excel) – så æøå blir riktig
      let text; try { text = new TextDecoder('utf-8', {fatal:true}).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
      wb = XLSX.read(text.replace(/^﻿/, ''), {type:'string', raw:true});
    } else wb = XLSX.read(buf, {type:'array'});
    S.imp = {stage:'map', wb, sheets:wb.SheetNames, sheet:wb.SheetNames[0], fileName:f.name};
    loadSheet(); render();
  }catch(e){ console.warn(e); toast('Kunne ikke lese fila. Er det en gyldig Excel/CSV?'); }
}
async function runImport(){
  const imp = S.imp; const nye = imp.preview.nye; const pv = imp.preview;
  const CH = 100, t0 = Date.now();
  const sum = {file:imp.fileName||'', total:nye.length, inserted:0, skipped:0, perAvd:{}, nyeAvd:new Set(), finnes:pv.finnes, dup:pv.dup, tomme:pv.tomme, error:null, ms:0};
  S.imp = {stage:'run', total:nye.length, done:0, label:'Importerer'}; render();
  try{
    for (let i=0; i<nye.length; i+=CH){
      const r = await api('POST','/api/import',{rows:nye.slice(i,i+CH).map(x=>({id:x.id, avd:x.avd}))});
      sum.inserted += r.inserted; sum.skipped += r.skipped;
      for (const [k,v] of Object.entries(r.perAvd||{})) sum.perAvd[k] = (sum.perAvd[k]||0)+v;
      (r.nyeAvd||[]).forEach(n=>sum.nyeAvd.add(n));
      S.imp.done = Math.min(nye.length, i+CH); render();
    }
  }catch(e){ sum.error = e.message || 'Importen stoppet underveis.'; if (e.status===401||e.status===403) handleWriteErr(e); }
  sum.ms = Date.now()-t0;
  try{ await loadState(); }catch{}
  S.imp = {stage:'done', sum}; render();
}
function readCkInputs(){
  return [...document.querySelectorAll('#ckList .cib')].map(row=>{
    const el = row.querySelector('[data-ck]'), ann = row.querySelector('[data-annen]'), info = (row.dataset.info||'').trim();
    const it = {id:el.dataset.ck, tekst:el.value.trim()};
    if (ann && ann.checked && !ann.disabled) it.annen = true;
    if (info) it.info = info;
    const bilder = (row.dataset.bilder||'').split(',').filter(Boolean);
    if (bilder.length) it.bilder = bilder;
    return it;
  });
}
/** Skaler ned bildet i nettleseren (maks 1600 px, under 580 kB) og fjern metadata ved å tegne det på nytt. Gir base64 uten prefiks. */
async function shrinkImage(file){
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Velg et bilde i PNG, JPEG eller WebP.');
  if (file.size > 25*1024*1024) throw new Error('Bildet er for stort.');
  const img = await createImageBitmap(file);
  const LIMIT = 580*1024;
  for (const max of [1600, 1280, 1000, 800]){
    const k = Math.min(1, max/Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width*k); cv.height = Math.round(img.height*k);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,cv.width,cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    for (const [type,q] of [['image/png'],['image/webp',.9],['image/jpeg',.88],['image/jpeg',.75]]){
      const blob = await new Promise(r=>cv.toBlob(r, type, q));
      if (blob && blob.type===type && blob.size <= LIMIT){
        const b = new Uint8Array(await blob.arrayBuffer()); let bin = '';
        for (let i=0;i<b.length;i+=0x8000) bin += String.fromCharCode(...b.subarray(i, i+0x8000));
        return btoa(bin);
      }
    }
  }
  throw new Error('Klarte ikke å gjøre bildet lite nok.');
}
async function addCkImage(file){
  const ed = S.ckEdit; if (!file || !ed) return;
  if ((ed.bilder||[]).length >= 4){ toast('Maks fire bilder per punkt.'); return; }
  ed.busy = true; render();
  try{
    const data = await shrinkImage(file);
    const {id} = await api('POST','/api/bilder',{data});
    if (S.ckEdit===ed) ed.bilder = [...(ed.bilder||[]), id];
  }catch(e){ toast(e.message||'Kunne ikke laste opp bildet.'); }
  finally{ ed.busy = false; render(); }
}
/** Dialog for instruksjonen til ett sjekkpunkt: tekst og opptil fire bilder. «Lagre» lagrer hele oppsettet. */
function ckEditDialog(){
  const ed = S.ckEdit, it = checklist()[ed.i]; if (!it) return '';
  const b = ed.bilder||[];
  return `<div class="sheet-bg ckedit-bg" role="dialog" aria-modal="true" aria-labelledby="ckEditH">
    <div class="sheet ckedit">
      <div class="sheet-h"><div><div class="ckpanel-k">Instruksjon · punkt ${ed.i+1}</div><h3 id="ckEditH">${esc(it.tekst||'(uten navn)')}</h3></div><button class="iconbtn" data-act="ckEditClose" aria-label="Lukk">${IC.close}</button></div>
      <div class="sheet-b ckedit-b">
        <div class="field"><label for="ckEditInfo">Hva skal medarbeideren gjøre og sjekke?</label><textarea class="input" id="ckEditInfo" data-in="ckEditInfo" rows="7" maxlength="2000" placeholder="F.eks. hvor i ny EPJ dette gjøres, hva som må stemme, og hva man gjør hvis noe mangler">${esc(ed.info||'')}</textarea></div>
        <div class="field"><label>Bilder <span class="muted" style="font-weight:400">(opptil fire, f.eks. skjermbilder)</span></label>
          <div class="ci-imgs">${b.map(x=>`<span class="ci-img"><img src="/api/bilder/${esc(x)}" alt="Bilde til punkt ${ed.i+1}" loading="lazy"><button class="iconbtn" data-act="ckImgDel" data-b="${esc(x)}" aria-label="Fjern bildet">${IC.close}</button></span>`).join('')}${b.length<4?`<label class="btn sm ghost ci-add">${ed.busy?'<span class="spin"></span> Laster opp …':IC.plus+' Legg til bilde'}<input type="file" class="hidden" accept="image/png,image/jpeg,image/webp" data-chg="ckImg" ${ed.busy?'disabled':''}></label>`:''}</div>
          <p class="note-sm" style="margin:6px 0 0">PNG, JPEG eller WebP. Bildet gjøres mindre før det lastes opp. <b>Tips:</b> beskjær skjermbildet til den delen som gjelder, så blir det lesbart på mobil. Ikke bruk bilder med pasientopplysninger.</p></div>
      </div>
      <div class="ckedit-f"><button class="btn ghost" data-act="ckEditClose">Avbryt</button><button class="btn primary" data-act="ckEditSave" ${ed.busy?'disabled':''}>Lagre instruksjon</button></div>
    </div></div>`;
}
function setCkDraft(list){ S._ckDraft = list; S.config = {...(S.config||{}), sjekkliste:list}; render(); }
async function saveConfig(){
  const list = readCkInputs().filter(x=>x.tekst);
  const tittel = ($('#titleIn')?.value||'').trim();
  try{
    const r = await api('PUT','/api/config',{sjekkliste:list, tittel});
    S._ckDraft=null; S.titleDraft=null; S.config = r.config; render(); toast('✓ Oppsett lagret');
  } catch(e){ handleWriteErr(e); }
}
async function wipe(){
  const v = await modal({title:'Slette alle brukere?', text:`Dette sletter alle ${fmt(rows().length)} brukere og all status permanent. Skriv SLETT for å bekrefte.`, ok:'Slett alt', danger:true, input:'SLETT'});
  if (v !== 'SLETT'){ if (v!=null) toast('Ikke slettet'); return; }
  S.imp = {stage:'run', label:'Sletter…'}; render();
  try{ await api('POST','/api/wipe',{confirm:'SLETT'}); closeCur(); await loadState(); toast('Alle brukere er slettet'); }
  catch(e){ handleWriteErr(e); }
  finally{ S.imp=null; render(); }
}
async function updateUser(id, patch, okMsg){
  try{ await api('PATCH', `/api/users/${id}`, patch); if (okMsg) toast(okMsg); }
  catch(e){ handleWriteErr(e); }
  void loadUsers();
}
async function createUser(form){
  const f = Object.fromEntries(new FormData(form));
  try{
    const r = await api('POST','/api/users', f);
    form.reset(); S.newUserOpen = false;
    await modal({title:'Konto opprettet', text:`Gi denne innloggingen til ${r.user.name}:\n\nBrukernavn: ${r.user.username}\nPassord: ${f.password}\n\nAdresse: ${location.origin}/#migrer`, ok:'OK', cancel:null});
    void loadUsers();
  }catch(e){ handleWriteErr(e); }
}

/* ================= hendelser (delegert – overlever oppdateringer) ================= */
/* Knappene bærer data-sid (skjerm) eller data-uid (konto). */
function screenOf(t){ return S.adminScreens?.find(v=>v.id===+t.dataset.sid); }
function userOf(t){ return S.adminUsers?.find(x=>x.id===+t.dataset.uid); }
function impReset(){ S.imp=null; render(); }
const ACT = {
  next: ()=>nextBruker(),
  next2: ()=>{ closeCur(); void nextBruker(); },
  back: async ()=>{ // reservasjonen beholdes. Feiler lagringen, blir man stående så ikke notatet mistes (feilmeldingen vises allerede).
    const id = S.cur; if (id==null) return;
    await flushDoc(id);
    if (S.cur!==id || Q[id]?.failed) return;
    closeCur(); render(); window.scrollTo({top:0});
  },
  check: t=>toggleCheck(t.dataset.k),
  ckNa: t=>toggleNa(t.dataset.k),
  ckInfo: t=>{ S.infoOpen = S.infoOpen===t.dataset.k ? null : t.dataset.k; render(); },
  ckInfoClose: ()=>{ const k = S.infoOpen; S.infoOpen = null; render(); document.querySelector(`[data-act="ckInfo"][data-k="${CSS.escape(k||'')}"]`)?.focus(); },
  done: ()=>finish('ferdig'),
  delvis: ()=>finish('delvis'),
  avvik: ()=>finish('avvik'),
  more: ()=>{ S.sheet='more'; render(); },
  release: ()=>{ S.sheet=null; void release(); },
  expResume: async ()=>{
    const id = S.cur; if (id==null) return;
    const r = await op(id, 'extend');
    if (r) toast(`Du har ${S.data.get(id)?.epjId||'brukeren'} i 60 nye minutter.`);
    else { const d = S.data.get(id); if (d && st(d)==='pagar' && d.claimBy!==S.me.id) toast(`${name(d.claimBy)} har tatt denne. Hent neste bruker.`); }
  },
  expNext: ()=>nextBruker(S.cur),
  extend: async ()=>{ S.sheet=null; render(); if (S.cur!=null && await op(S.cur, 'extend')) toast('Reservert i 60 nye minutter'); },
  history: ()=>{ S.sheet=null; render(); if (S.cur!=null) void showHistory(S.cur); },
  copy: ()=>{ const d=getCur(); S.sheet=null; render(); if (d) void copyId(String(d.epjId)); },
  noteOpen: ()=>{ S.sheet=null; S.noteOpen=true; render(); focusNote(); },
  avdSheet: ()=>{ S.sheet='avd'; S.avdQ=''; render(); if (matchMedia('(pointer:fine)').matches) setTimeout(()=>$('#avdIn')?.focus(),80); },
  pickAvd: t=>{ S.avdFilter=t.dataset.avd; ls.set('avdFilter',S.avdFilter); S.sheet=null; haptic(); render(); },
  delvisSheet: ()=>{ S.sheet='delvis'; render(); },
  queue: t=>{ S.queue = t.dataset.q==='delvis' ? 'delvis' : 'ny'; ls.set('queue', S.queue); haptic(); render(); },
  search: ()=>{ S.sheet='search'; S.search=''; render(); setTimeout(()=>$('#searchIn')?.focus(),80); },
  open: t=>{ const id=+t.dataset.open; S.sheet=null; render(); void openFromSearch(id); },
  closeSheet: ()=>{ S.sheet=null; render(); },
  noop: ()=>{},
  celeNext: ()=>endCelebration(),
  celeUndo: ()=>undoLast(),
  scrShow: t=>{ const x = screenOf(t); if (x) void showScreenLink(x); },
  scrAdd: async ()=>{
    const navn = await modal({title:'Ny infoskjerm', text:'Gi skjermen et navn så du kjenner den igjen, f.eks. «Resepsjon» eller «Kantina».', ok:'Opprett', input:'Navn på skjermen'});
    if (navn==null) return;
    try{ const r = await api('POST','/api/screens',{name:navn}); await loadScreens(); await showScreenLink(r.screen); }
    catch(e){ toast(e.message||'Kunne ikke opprette skjermen.'); }
  },
  scrRename: async t=>{
    const x = screenOf(t); if (!x) return;
    const navn = await modal({title:'Nytt navn', text:'', ok:'Lagre', input:'Navn på skjermen', value:x.name});
    if (navn==null || navn.trim()===x.name) return;
    try{ await api('PATCH',`/api/screens/${x.id}`,{name:navn}); await loadScreens(); }
    catch(e){ toast(e.message||'Kunne ikke endre navn.'); }
  },
  scrAllow: async t=>{
    const x = screenOf(t); if (!x) return;
    const v = await modal({title:`IP-begrensning for «${x.name}»`, text:'Bare disse IP-adressene eller nettverkene får åpne lenken, selv om noen har den. Skriv adresser adskilt med komma, f.eks. 192.168.2.0/24, 10.0.0.5. La feltet stå tomt for å tillate alle. Bak en omvendt proxy må serveren ha TRUST_PROXY satt, ellers ser den proxyens IP.', ok:'Lagre', input:'f.eks. 192.168.2.0/24', value:(x.allow||[]).join(', ')});
    if (v==null) return;
    try{ await api('PATCH',`/api/screens/${x.id}`,{allow:v}); await loadScreens(); toast(v.trim()?'IP-begrensning lagret.':'IP-begrensning fjernet.'); }
    catch(e){ toast(e.message||'Kunne ikke lagre.'); }
  },
  scrNew: async t=>{
    const x = screenOf(t); if (!x) return;
    if (!(await modal({title:`Ny lenke til «${x.name}»?`, text:'Den gamle lenken slutter å virke med en gang. Skjermen må åpnes på nytt med den nye lenken. Andre skjermer påvirkes ikke.', ok:'Lag ny lenke'}))) return;
    try{ const r = await api('POST',`/api/screens/${x.id}/rotate`,{}); await loadScreens(); await showScreenLink(r.screen); }
    catch(e){ toast(e.message||'Kunne ikke lage ny lenke.'); }
  },
  scrRefresh: async t=>{
    try{ const r = await api('POST', t.dataset.sid?`/api/screens/${t.dataset.sid}/refresh`:'/api/screens/refresh', {}); toast(r.sent?'Ber skjermen laste inn på nytt …':'Skjermen er ikke lenger tilkoblet.'); void loadScreens(); }
    catch(e){ toast(e.message||'Kunne ikke sende.'); }
  },
  scrDel: async t=>{
    const x = screenOf(t); if (!x) return;
    if (!(await modal({title:`Slette «${x.name}»?`, text:'Lenken slutter å virke med en gang, og skjermen slutter å vise data. Andre skjermer påvirkes ikke.', ok:'Slett skjerm', danger:true}))) return;
    try{ await api('DELETE',`/api/screens/${x.id}`); await loadScreens(); toast('Skjermen er slettet.'); }
    catch(e){ toast(e.message||'Kunne ikke slette.'); }
  },
  admTab: t=>{ S.admTab=t.dataset.t; ls.set('admTab',S.admTab); if (S.admTab==='logg') void loadLog(); if (S.admTab==='rapport') void loadRapport(); if (S.admTab==='kunngjoringer') void loadKunngj(); if (S.admTab==='hjelp') void loadHjelpAdmin(); render(); },
  kLukk: t=>{ const k = S.kunngj.find(x=>x.id===+t.dataset.id); if (!k) return; S.kLukket = {...S.kLukket, [k.id]:k.v}; ls.set('kunngjLukket', S.kLukket); render(); },
  kNy: ()=>{ S.kEdit = {tekst:'', niva:'info', aktiv:true, til:null}; render(); setTimeout(()=>$('#kTekst')?.focus(),50); },
  kRed: t=>{ const k = kunngjOf(t); if (!k) return; S.kEdit = {...k}; render(); setTimeout(()=>$('#kTekst')?.focus(),50); },
  kEditClose: ()=>{ S.kEdit = null; render(); },
  avvQ: t=>{ S.avvQ = t.dataset.q; S.avvSide = 1; render(); },
  avvPage: t=>{ S.avvSide += +t.dataset.d; render(); },
  avvOpen: t=>{ const o = S.avvOpen = {id:+t.dataset.id, kom:'', busy:false, logg:undefined}; render(); void loadAvvikLog(o); },
  avvClose: ()=>{ S.avvOpen = null; render(); },
  avvKvitter: ()=>avvikAction('POST'),
  avvAngre: async ()=>{ if (await modal({title:'Angre kvitteringen?', text:'Avviket blir åpent igjen og kommer tilbake på listen over åpne avvik.', ok:'Angre kvittering', cancel:'Avbryt'})) void avvikAction('DELETE'); },
  kEditSave: ()=>saveKunngj(),
  kAktiv: async t=>{ const k = kunngjOf(t); if (!k) return;
    try{ await api('PATCH', `/api/kunngjoringer/${k.id}`, {aktiv:!k.aktiv}); toast(k.aktiv ? 'Kunngjøringen er slått av' : 'Kunngjøringen vises nå'); await loadKunngj(); } catch(e){ handleWriteErr(e); } },
  kSlett: async t=>{ const k = kunngjOf(t); if (!k) return;
    const ok = await modal({title:'Slette kunngjøringen?', text:k.tekst.length>120 ? k.tekst.slice(0,120)+' …' : k.tekst, ok:'Slett', danger:true});
    if (!ok) return;
    try{ await api('DELETE', `/api/kunngjoringer/${k.id}`); toast('Kunngjøringen er slettet'); await loadKunngj(); } catch(e){ handleWriteErr(e); } },
  donePage: t=>{ S.doneSide += +t.dataset.d; render(); },
  bulkMal: ()=>downloadBulkMal(),
  bulkMalCsv: ()=>downloadBulkMalCsv(),
  uBulk: ()=>{ S.bulkOpen=true; S.newUserOpen=false; S.bulk=null; render(); setTimeout(()=>$('#buText')?.focus(),50); },
  uBulkClose: ()=>{ S.bulkOpen=false; S.bulk=null; render(); },
  uDel: async t=>{
    const u = (S.adminUsers||[]).find(x=>x.id===+t.dataset.uid); if (!u) return;
    if (!(await modal({title:`Slette ${u.name}?`, text:`Kontoen «${u.username}» har ikke registrert noe arbeid og slettes helt. Dette kan ikke angres.`, ok:'Slett kontoen', danger:true}))) return;
    await deleteUsers([u]);
  },
  uDelUnused: async ()=>{
    const list = (S.adminUsers||[]).filter(u=>u.ubrukt && u.id!==S.me.id);
    if (!list.length){ toast('Ingen ubrukte kontoer.'); return; }
    if (!(await modal({title:`Slette ${list.length} ${list.length===1?'ubrukt konto':'ubrukte kontoer'}?`, text:`Kontoer som aldri har reservert eller behandlet en bruker:\n${list.slice(0,20).map(u=>u.name).join(', ')}${list.length>20?' …':''}\n\nKontoene slettes helt. Dette kan ikke angres.`, ok:'Slett kontoene', danger:true}))) return;
    await deleteUsers(list);
  },
  uFresh: async ()=>{
    const never = (S.adminUsers||[]).filter(u=>u.active && u.id!==S.me.id && !u.last_login);
    if (!never.length){ toast('Alle aktive kontoer har logget inn. Bruk nøkkelknappen for å gi én person nytt passord.'); return; }
    if (!(await modal({title:`Nye startpassord for ${never.length} ${never.length===1?'konto':'kontoer'}?`, text:`Gjelder kontoer som aldri har logget inn:\n${never.slice(0,15).map(u=>u.name).join(', ')}${never.length>15?' …':''}\n\nTidligere passord slutter å virke. Du får en liste og lapper du kan skrive ut.`, ok:'Lag nye startpassord'}))) return;
    const chunks = []; for (let i=0;i<never.length;i+=25) chunks.push({ids:never.slice(i,i+25).map(u=>u.id)});
    const {created} = await runBulk('/api/users/startpassord', chunks);
    if (created.length) S.startpw = {list:created};
    await loadUsers(); render();
  },
  pwPrint: ()=>{ document.body.classList.add('printing-lapper'); window.print(); setTimeout(()=>document.body.classList.remove('printing-lapper'), 500); },
  pwCsv: ()=>{
    const cell = v=>{ v=String(v??''); if (/^[=+\-@\t\r]/.test(v)) v="'"+v; return /[;"\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; };
    const lines = ['navn;brukernavn;startpassord;rolle;adresse', ...S.startpw.list.map(u=>[u.name,u.username,u.password,ROLE_LABEL[u.role]||u.role,location.origin+'/#migrer'].map(cell).join(';'))];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
    a.download = `startpassord-${new Date().toISOString().slice(0,10)}.csv`; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  },
  pwClose: async ()=>{ if (await modal({title:'Lukke startpassordene?', text:'Passordene kan ikke vises igjen. Har du skrevet ut lappene eller lastet ned lista?', ok:'Ja, lukk'})){ S.startpw=null; render(); } },
  rapRefresh: ()=>{ S.rap=null; render(); void loadRapport(); },
  rapPrint: ()=>{ document.body.classList.add('printing-rapport'); window.print(); setTimeout(()=>document.body.classList.remove('printing-rapport'), 500); },
  freeRow: async t=>{
    const d = S.data.get(+t.dataset.id); if (!d) return;
    const dur = d.claimAt ? ' i '+fmtDur(now()-d.claimAt) : '';
    if (!(await modal({title:'Legge tilbake i køen?', text:`${name(d.claimBy)} har hatt ${d.epjId}${dur}. Reservasjonen fjernes, og brukeren blir ledig for neste medarbeider. ${name(d.claimBy)} får beskjed. Avkrysninger og notat beholdes.`, ok:'Legg tilbake'}))) return;
    try{ const r = await api('POST', `/api/brukere/${d.id}/release`, {}); if (r?.bruker) applyRows([r.bruker]); toast(`${d.epjId} er lagt tilbake i køen.`); }
    catch(e){ handleWriteErr(e); }
  },
  reopenAdm: async t=>{ const d=S.data.get(+t.dataset.reopen); if(!d) return; if (await modal({title:'Legge tilbake for ny sjekk?', text:`${d.epjId} (${ST_LABEL[d.status].toLowerCase()}, behandlet av ${name(d.doneBy)||'ukjent'}) settes tilbake i køen som «Gjenstår». Avkrysninger og notat beholdes.`, ok:'Legg tilbake', cancel:'Avbryt'})){ await reopen(d.id); if (S.avvOpen?.id===d.id && S.data.get(d.id)?.status!=='avvik'){ S.avvOpen = null; render(); } } },
  logPage: t=>{ S.logSide = Math.max(1, S.logSide + +t.dataset.d); void loadLog(); },
  myLogPage: t=>{ S.mySide = Math.max(1, S.mySide + +t.dataset.d); void loadMyLog(); },
  myLogClear: ()=>{ S.myQ=''; S.mySide=1; void loadMyLog(); render(); },
  qrScan: ()=>startScan(),
  theme: t=>{ setTheme(t.dataset.t); render(); },
  themeToggle: ()=>{ setTheme(isDark() ? 'light' : 'dark'); render(); },
  dashMode: t=>{ S.dashMode=t.dataset.m; ls.set('dashMode',S.dashMode); S.dashDay=0; render(); },
  dayStep: t=>{ const d=+t.dataset.d; S.dashDay = d===0 ? 0 : Math.max(0, S.dashDay+d); render(); },
  sort: t=>{ S.sortAvd=t.dataset.sort; ls.set('sortAvd',S.sortAvd); render(); },
  reopen: t=>reopen(+t.dataset.reopen),
  fs: async ()=>{ try{ await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); }catch{ toast('Fullskjerm er ikke tillatt her – trykk F11.'); } },
  impCancel: impReset,
  impGo: ()=>runImport(),
  impAgain: impReset,
  impClose: impReset,
  ckAdd: ()=>{ const l=readCkInputs(); l.push({id:'k'+Date.now().toString(36), tekst:''}); setCkDraft(l); setTimeout(()=>{const ins=document.querySelectorAll('[data-ck]'); ins[ins.length-1]?.focus();},30); },
  ckImgDel: t=>{ if (S.ckEdit){ S.ckEdit.bilder = (S.ckEdit.bilder||[]).filter(b=>b!==t.dataset.b); render(); } },
  ckEdit: t=>{ const i=+t.dataset.i, it=readCkInputs()[i]; if (!it) return; S.ckEdit = {i, info:it.info||'', bilder:[...(it.bilder||[])]}; render(); setTimeout(()=>$('#ckEditInfo')?.focus(),50); },
  ckEditClose: ()=>{ S.ckEdit = null; render(); },
  hjelp: t=>openHjelp(t.dataset.rolle, t.dataset.fra),
  byttRolle: t=>byttRolle(t.dataset.r),
  hjelpClose: ()=>{ S.hjelp = null; render(); },
  hjEdit: t=>{ const h = S.hjelpAdmin?.find(x=>x.rolle===t.dataset.rolle); if (!h) return; S.hjEdit = {rolle:h.rolle, tekst:h.tekst, bilder:[...h.bilder]}; render(); setTimeout(()=>$('#hjTekst')?.focus(),50); },
  hjEditClose: ()=>{ S.hjEdit = null; render(); },
  hjEditSave: ()=>saveHjelp(),
  hjImgDel: t=>{ if (S.hjEdit){ S.hjEdit.bilder = S.hjEdit.bilder.filter(b=>b!==t.dataset.b); render(); } },
  hjReset: t=>resetHjelp(t.dataset.rolle),
  ckEditSave: async ()=>{
    const ed = S.ckEdit; if (!ed) return;
    const info = ($('#ckEditInfo')?.value ?? ed.info).trim();
    const l = readCkInputs(), it = l[ed.i]; if (!it) return;
    if (info) it.info = info; else delete it.info;
    if (ed.bilder?.length) it.bilder = ed.bilder; else delete it.bilder;
    S.ckEdit = null; setCkDraft(l); await saveConfig();
  },
  ckDel: t=>{ const l=readCkInputs(); l.splice(+t.dataset.i,1); setCkDraft(l); },
  ckUp: t=>{ const l=readCkInputs(); const i=+t.dataset.i; if(i>0){[l[i-1],l[i]]=[l[i],l[i-1]];} setCkDraft(l); },
  cfgSave: ()=>saveConfig(),
  wipe: ()=>wipe(),
  logout: ()=>logout(),
  genPw: ()=>{ const el=$('#nuPw'); if (el){ el.value = genPassword(); el.focus(); el.select(); } },
  sampleXlsx: ()=>downloadSample(),
  mlXlsx: ()=>downloadMigreringsliste(),
  goAdmin: t=>{ S.admTab=t.dataset.t; ls.set('admTab',S.admTab); if (location.hash==='#admin') route(); else location.hash='admin'; },
  uNew: ()=>{ S.newUserOpen = true; render(); setTimeout(()=>$('#nuName')?.focus(),30); },
  uNewClose: ()=>{ S.newUserOpen = false; render(); },
  uLink: async t=>{
    const u = userOf(t); if (!u) return;
    try{ const r = await api('POST',`/api/users/${u.id}/login-link`,{}); await showLoginLink(u, r); }
    catch(e){ toast(e.message||'Kunne ikke lage lenke.'); }
  },
  uPw: async t=>{
    const u = userOf(t); if (!u) return;
    const pw = await modal({title:`Nytt passord for ${u.name}`, text:'Personen blir logget ut på alle enheter og må logge inn med det nye passordet.', ok:'Lagre passord', input:'Minst 8 tegn', value:genPassword()});
    if (pw==null) return;
    if (pw.length<8){ toast('Passordet må ha minst 8 tegn.'); return; }
    await updateUser(u.id, {password:pw});
    await modal({title:'Passord endret', text:`Brukernavn: ${u.username}\nNytt passord: ${pw}`, ok:'OK', cancel:null});
  },
  uActive: async t=>{
    const u = userOf(t); if (!u) return;
    if (u.active){
      const ok = await modal({title:`Deaktivere ${u.name}?`, text:'Personen logges ut og kan ikke logge inn igjen. Det de har gjort, beholdes i oversikten. Du kan aktivere kontoen igjen senere.', ok:'Deaktiver', danger:true});
      if (!ok) return;
    }
    void updateUser(u.id, {active:!u.active}, u.active ? 'Kontoen er deaktivert' : 'Kontoen er aktivert');
  }
};
const INP = {
  avvKom: t=>{ if (S.avvOpen) S.avvOpen.kom = t.value; },
  kTekst: t=>{ if (S.kEdit) S.kEdit.tekst = t.value; },
  ckEditInfo: t=>{ if (S.ckEdit) S.ckEdit.info = t.value; },
  hjTekst: t=>{ if (S.hjEdit){ S.hjEdit.tekst = t.value; schedule(); } },
  bulkText: t=>{ S.bulk = {...(S.bulk||{}), text:t.value}; },
  note: t=>noteInput(t.value),
  search: t=>{ S.search=t.value; render(); },
  avdq: t=>{ S.avdQ=t.value; render(); },
  title: t=>{ S.titleDraft = t.value; },
  ck: ()=>{ S._ckDraft = readCkInputs(); S.config = {...S.config, sjekkliste:S._ckDraft}; }
};
const CHG = {
  kNiva: t=>{ if (S.kEdit) S.kEdit.niva = t.value; },
  kAktivIn: t=>{ if (S.kEdit) S.kEdit.aktiv = t.checked; },
  kTil: t=>{ if (S.kEdit) S.kEdit.til = t.value ? new Date(t.value).getTime() : null; },
  file: t=>handleFile(t.files[0]),
  ckImg: t=>{ void addCkImage(t.files[0]); t.value=''; },
  hjImg: t=>{ void addHjImage(t.files[0]); t.value=''; },
  bulkFile: t=>{ void handleBulkFile(t.files[0]); t.value=''; },
  impSheet: t=>{ S.imp.sheet=t.value; loadSheet(); render(); },
  impId: t=>{ S.imp.ci=+t.value; buildPreview(); render(); },
  impAvd: t=>{ S.imp.ca=+t.value; buildPreview(); render(); },
  uRole: t=>updateUser(+t.dataset.uid, {role:t.value}, 'Rollen er endret')
};
const FORM = {
  login: f=>submitAuth('login', f),
  setup: f=>submitAuth('setup', f),
  password: f=>submitPassword(f),
  newUser: f=>createUser(f),
  bulkUsers: f=>submitBulk(f),
  doneFilter: f=>{ const d=new FormData(f); S.doneQ={epj:String(d.get('epj')||''), status:String(d.get('status')||''), user:String(d.get('user')||'')}; S.doneSide=1; render(); },
  logFilter: f=>{ const d=new FormData(f); S.logQ={epj:String(d.get('epj')||''), user:String(d.get('user')||''), alle:d.get('alle')==='on'}; S.logSide=1; S.logRows=undefined; void loadLog(); render(); },
  myLogFilter: f=>{ S.myQ=String(new FormData(f).get('epj')||''); S.mySide=1; S.myLog=undefined; void loadMyLog(); render(); }
};
function haptic(ms=8){ /* ms kan være tall eller mønster */ try{ if (navigator.vibrate) navigator.vibrate(ms); }catch{} }
document.addEventListener('click', e=>{
  const t = e.target.closest('[data-act]'); if (!t || !($('#app').contains(t) || $('#overlay').contains(t) || $('#topUser').contains(t) || $('#banner').contains(t))) return;
  if (t.disabled) return;
  const f = ACT[t.dataset.act]; if (!f) return;
  if (t.dataset.act!=='noop' || e.target===t) e.preventDefault();
  if (t.dataset.act==='noop') { e.stopPropagation(); return; }
  f(t, e);
});
document.addEventListener('submit', e=>{ const f=e.target; if (f.dataset && FORM[f.dataset.form]){ e.preventDefault(); FORM[f.dataset.form](f); } });
document.addEventListener('input', e=>{ const t=e.target; if (t.dataset && INP[t.dataset.in]) INP[t.dataset.in](t); });
document.addEventListener('change', e=>{ const t=e.target; if (t.dataset && CHG[t.dataset.chg]) CHG[t.dataset.chg](t); });
document.addEventListener('keydown', e=>{ if (e.key==='Escape' && (S.hjEdit||S.hjelp) && !document.querySelector('.modal-bg')){ if (S.hjEdit) S.hjEdit=null; else S.hjelp=null; render(); return; } if (e.key==='Escape' && S.avvOpen && !document.querySelector('.modal-bg')){ S.avvOpen=null; render(); return; } if (e.key==='Escape' && S.kEdit && !document.querySelector('.modal-bg')){ S.kEdit=null; render(); return; } if (e.key==='Escape' && S.ckEdit && !document.querySelector('.modal-bg')){ S.ckEdit=null; render(); return; } if (e.key==='Escape' && S.infoOpen && !S.sheet){ S.infoOpen=null; render(); } if (e.key==='Escape' && S.sheet){ S.sheet=null; render(); } if (e.key==='Enter' && (e.target.id==='searchIn'||e.target.id==='avdIn')){ e.target.blur(); } });
document.addEventListener('dragover', e=>{ const d=e.target.closest&&e.target.closest('#drop'); if(d){ e.preventDefault(); d.classList.add('over'); } });
document.addEventListener('dragleave', e=>{ const d=e.target.closest&&e.target.closest('#drop'); if(d) d.classList.remove('over'); });
document.addEventListener('drop', e=>{ const d=e.target.closest&&e.target.closest('#drop'); if(d){ e.preventDefault(); d.classList.remove('over'); void handleFile(e.dataTransfer.files[0]); } });
// lagre ventende endringer før siden lukkes
addEventListener('pagehide', ()=>{ for (const id of Object.keys(Q)) if (Q[id].pending){ try{ void fetch(`/api/brukere/${id}`, {method:'PATCH', keepalive:true, credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify(Q[id].pending)}); }catch{} } });

/* ================= boot ================= */
// hvert 30. sek: oppdater nedtelling og utløpte reservasjoner (bare tekst endres – ingen skriving)
setInterval(()=>{ if (S.me && S.view!=='admin' && !document.hidden) schedule(); }, 30000);
setInterval(()=>{ if (S.me && S.canEdit && S.view==='admin' && !document.hidden){ if (S.admTab==='infoskjerm') void loadScreens(); else void loadUsers(); } }, 15000); // hvem er online?
document.addEventListener('visibilitychange', ()=>{ if (!document.hidden) schedule(); });

/* ---------- FULLSKJERM: innholdet skaleres så det passer skjermen (bredde og høyde) ----------
   I fullskjerm velges den største skalaen (CSS zoom) der siden ikke får scrolling, verken i bredden
   eller høyden. Det måles på det faktiske innholdet (binærsøk), og kjøres på nytt når skjermen
   eller innholdet endres. Utenfor fullskjerm brukes 1. */
const FS_MIN_ZOOM = 0.4, FS_MAX_ZOOM = 3;
let fsRaf = 0;
function fitFullscreen(){
  const root = document.documentElement;
  const on = !!document.fullscreenElement || !!S.screen; // infoskjermer kan ikke scrolles – de tilpasses alltid
  root.classList.toggle('fs', on);
  if (!on){ root.style.zoom = ''; return; }
  const overflows = z=>{
    root.style.zoom = String(z);
    return root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1;
  };
  let lo = FS_MIN_ZOOM, hi = FS_MAX_ZOOM;
  if (!overflows(hi)) lo = hi;
  else for (let i=0;i<9;i++){ const mid = (lo+hi)/2; if (overflows(mid)) hi = mid; else lo = mid; }
  root.style.zoom = String(Math.round(lo*1000)/1000);
}
function fitFullscreenSoon(){ if (fsRaf || !(document.fullscreenElement || S.screen)) return; fsRaf = requestAnimationFrame(()=>{ fsRaf = 0; fitFullscreen(); }); }
document.addEventListener('fullscreenchange', ()=>{ schedule(); fitFullscreen(); });
addEventListener('resize', fitFullscreenSoon);
new MutationObserver(fitFullscreenSoon).observe(document.getElementById('app')||document.body, {childList:true, subtree:true, characterData:true});
fitFullscreen();
void (async function boot(){
  render();
  // Storskjerm uten innlogging: #skjerm=<token>. Hashen beholdes, så siden overlever omlasting.
  const sm = /^#skjerm=([A-Za-z0-9_-]{20,100})$/.exec(location.hash);
  if (sm){
    S.screen = sm[1]; S.authChecked = true; S.dashMode = 'total';
    S.me = {id:0, name:'Skjerm', role:'leser'}; setRole();
    document.body.classList.add('screen');
    for (let i=0;;i++){
      try{ await loadState(); connect(); break; }
      catch(e){
        if (e.status===404){ S.screenErr='Skjermlenken er ugyldig eller slått av. Be koordinatoren om en ny.'; S.configLoaded=true; render(); return; }
        S.stale = true; setLive('warn','Får ikke kontakt'); render();
        await sleep(Math.min(10000, 1000*(i+1)));
      }
    }
    route();
    setInterval(()=>{ if (!S.screenErr) loadState().catch(()=>{}); }, 60000); // sikkerhetsnett hvis live-strømmen stopper
    return;
  }
  // Svar fra Microsoft-innloggingen: ?entra=<feilkode>. Fjernes fra adressefeltet med en gang.
  const ent = new URLSearchParams(location.search).get('entra');
  if (ent){ S.authErr = ENTRA_ERR[ent] || ENTRA_ERR.feil; history.replaceState(null,'',location.pathname+location.hash); }
  // Innlogging via engangslenke/QR: #inn=<token>. Fjern tokenet fra adressefeltet før noe annet skjer.
  const m = /^#inn=([A-Za-z0-9_-]{20,100})$/.exec(location.hash);
  if (m){
    history.replaceState(null,'',location.pathname+location.search);
    try{ const r = await api('POST','/api/login-link',{token:m[1]}); S.authChecked=true; await afterLogin(r.user); return; }
    catch(e){ S.authChecked=true; S.authErr = e.status ? (e.message||'Lenken virker ikke.') : 'Får ikke kontakt med serveren. Last siden på nytt.'; }
  }
  for (let i=0;;i++){
    try{
      const r = await api('GET','/api/me');
      S.authChecked = true; S.setupNeeded = r.setupNeeded; S.login = r.login;
      if (r.user){ await afterLogin(r.user); }
      else { setLive('','Ikke innlogget'); render(); }
      return;
    }catch{
      S.stale = true; setLive('warn','Får ikke kontakt'); render();
      await sleep(Math.min(10000, 1000*(i+1)));
    }
  }
})();

/* ================= bildeviser (instruksjoner og hjelp) =================
 * Trykk på et bilde i en instruksjon eller i hjelpen: bildet åpnes i fullskjerm inne i appen i stedet for i en ny fane.
 * Zoom med to fingre, dobbelttrykk eller musehjul; dra for å flytte når det er zoomet. Sveip til siden for neste/forrige,
 * sveip ned eller Esc for å lukke. Tilbake-knappen på mobilen lukker også visningen. Egen DOM utenfor render(). */
const LB = {el:null, list:[], i:0, s:1, x:0, y:0, pts:new Map(), start:null, hist:false, lastTap:0};
function lbOpen(list, i){
  LB.list = list; LB.i = i;
  if (!LB.el){
    const el = document.createElement('div');
    el.className = 'lb'; el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label','Bilde i fullskjerm');
    el.innerHTML = `<div class="lb-stage"><img class="lb-img" alt="" draggable="false"></div>
      <div class="lb-top"><span class="lb-n num" aria-live="polite"></span><button class="lb-btn" data-lb="close" aria-label="Lukk bildet">${IC.close}</button></div>
      <button class="lb-btn lb-nav lb-prev" data-lb="prev" aria-label="Forrige bilde">${IC2.back}</button><button class="lb-btn lb-nav lb-next" data-lb="next" aria-label="Neste bilde">${IC2.back}</button>
      <div class="lb-hint">Knip for å zoome · sveip for neste</div>`;
    el.addEventListener('click', e=>{ const b = e.target.closest('[data-lb]'); if (!b) return; const a = b.dataset.lb; if (a==='close') lbClose(); else lbGo(a==='next'?1:-1); });
    const st = el.querySelector('.lb-stage');
    st.addEventListener('pointerdown', lbDown); st.addEventListener('pointermove', lbMove);
    st.addEventListener('pointerup', lbUp); st.addEventListener('pointercancel', lbUp);
    st.addEventListener('wheel', e=>{ e.preventDefault(); lbZoom(LB.s * (e.deltaY<0 ? 1.2 : 1/1.2), e.clientX, e.clientY); }, {passive:false});
    document.body.appendChild(el); LB.el = el;
  }
  LB.prevFocus = document.activeElement;
  LB.el.classList.add('on'); document.body.classList.add('lb-open');
  if (!LB.hist){ history.pushState({lb:1}, ''); LB.hist = true; }
  lbShow(); setTimeout(()=>LB.el.querySelector('[data-lb="close"]').focus(), 30);
}
function lbShow(){
  const el = LB.el, src = LB.list[LB.i], n = LB.list.length;
  const img = el.querySelector('.lb-img'); img.src = src.src; img.alt = src.alt || '';
  el.querySelector('.lb-n').textContent = n>1 ? `${LB.i+1} / ${n}` : '';
  el.querySelector('.lb-prev').hidden = el.querySelector('.lb-next').hidden = n<2;
  LB.s = 1; LB.x = 0; LB.y = 0; lbApply();
}
function lbApply(anim){ const img = LB.el.querySelector('.lb-img'); img.style.transition = anim ? 'transform .18s ease' : 'none'; img.style.transform = `translate(${LB.x}px,${LB.y}px) scale(${LB.s})`; LB.el.classList.toggle('zoomed', LB.s>1.01); }
function lbGo(d){ const n = LB.list.length; if (n<2) return; LB.i = (LB.i + d + n) % n; lbShow(); }
function lbClose(fromPop){
  if (!LB.el?.classList.contains('on')) return;
  LB.el.classList.remove('on'); document.body.classList.remove('lb-open'); LB.pts.clear();
  if (LB.hist){ LB.hist = false; if (!fromPop) history.back(); }
  LB.prevFocus?.focus?.();
}
/** Zoom rundt et punkt på skjermen (cx, cy), innenfor 1–5x. */
function lbZoom(s, cx, cy, anim){
  s = Math.min(5, Math.max(1, s));
  const r = LB.el.querySelector('.lb-stage').getBoundingClientRect();
  const ox = cx - (r.left + r.width/2), oy = cy - (r.top + r.height/2);
  LB.x = ox - (ox - LB.x) * s / LB.s; LB.y = oy - (oy - LB.y) * s / LB.s; LB.s = s;
  if (s===1){ LB.x = 0; LB.y = 0; }
  lbApply(anim);
}
function lbDown(e){
  e.currentTarget.setPointerCapture?.(e.pointerId);
  LB.pts.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if (LB.pts.size===1){
    LB.start = {x:e.clientX, y:e.clientY, tx:LB.x, ty:LB.y, t:Date.now()};
    const now = Date.now();
    if (now - LB.lastTap < 300){ lbZoom(LB.s>1.01 ? 1 : 2.5, e.clientX, e.clientY, true); LB.lastTap = 0; LB.start = null; }
    else LB.lastTap = now;
  } else if (LB.pts.size===2){
    const [a,b] = [...LB.pts.values()];
    LB.pinch = {d:Math.hypot(a.x-b.x, a.y-b.y), s:LB.s}; LB.start = null;
  }
}
function lbMove(e){
  if (!LB.pts.has(e.pointerId)) return;
  LB.pts.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if (LB.pts.size===2 && LB.pinch){
    const [a,b] = [...LB.pts.values()];
    lbZoom(LB.pinch.s * Math.hypot(a.x-b.x, a.y-b.y) / LB.pinch.d, (a.x+b.x)/2, (a.y+b.y)/2);
  } else if (LB.pts.size===1 && LB.start){
    const dx = e.clientX - LB.start.x, dy = e.clientY - LB.start.y;
    if (LB.s>1.01){ LB.x = LB.start.tx + dx; LB.y = LB.start.ty + dy; }
    else { LB.x = dx; LB.y = Math.abs(dy) > Math.abs(dx) ? Math.max(0, dy) : 0; } // følger fingeren ved sveip
    lbApply();
  }
}
function lbUp(e){
  LB.pts.delete(e.pointerId);
  if (LB.pts.size<2) LB.pinch = null;
  if (LB.pts.size || !LB.start) { if (!LB.pts.size && LB.s<=1.01){ LB.x=0; LB.y=0; lbApply(true); } return; }
  const dx = e.clientX - LB.start.x, dy = e.clientY - LB.start.y; LB.start = null;
  if (LB.s<=1.01){
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) { lbGo(dx<0 ? 1 : -1); return; }
    if (dy > 90 && dy > Math.abs(dx)) { lbClose(); return; }
    LB.x = 0; LB.y = 0; lbApply(true);
  }
}
addEventListener('popstate', ()=>{ if (LB.hist) lbClose(true); });
document.addEventListener('keydown', e=>{
  if (!LB.el?.classList.contains('on')) return;
  if (e.key==='Escape'){ e.stopImmediatePropagation(); e.preventDefault(); lbClose(); }
  else if (e.key==='ArrowRight'){ e.preventDefault(); lbGo(1); }
  else if (e.key==='ArrowLeft'){ e.preventDefault(); lbGo(-1); }
  else if (e.key==='+' || e.key==='='){ const r = innerWidth/2; lbZoom(LB.s*1.4, r, innerHeight/2, true); }
  else if (e.key==='-'){ lbZoom(LB.s/1.4, innerWidth/2, innerHeight/2, true); }
}, true);
// Bilder i instruksjoner og hjelp åpnes i bildeviseren. Ctrl/Cmd-klikk åpner fortsatt i ny fane.
document.addEventListener('click', e=>{
  const a = e.target.closest?.('.ckimgs a'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation();
  const links = [...a.closest('.ckimgs').querySelectorAll('a')];
  lbOpen(links.map(x=>({src:x.getAttribute('href'), alt:x.querySelector('img')?.alt})), Math.max(0, links.indexOf(a)));
}, true);
