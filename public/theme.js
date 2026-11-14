/* Lys/mørk modus. Lastes synkront i <head> så riktig tema settes før første maling.
   Valg: 'system' (følger enheten, standard), 'light' eller 'dark'. Lagres per nettleser i localStorage. */
(function(){
  const KEY = 'epjmig:theme';
  const dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function stored(){
    try{ const v = JSON.parse(localStorage.getItem(KEY)); return (v==='light'||v==='dark') ? v : 'system'; }
    catch{ return 'system'; }
  }
  function applyTheme(v){
    const root = document.documentElement;
    if (v==='light' || v==='dark') root.dataset.theme = v; else delete root.dataset.theme;
    const isDark = v==='dark' || (v!=='light' && !!(dark && dark.matches));
    const meta = document.getElementById('themeMeta');
    if (meta) meta.content = isDark ? '#0d0d0d' : '#f4f4f1';
  }
  window.themePref = stored;
  window.setTheme = function(v){
    try{ localStorage.setItem(KEY, JSON.stringify(v)); }catch{}
    applyTheme(v);
  };
  applyTheme(stored());
  if (dark && dark.addEventListener) dark.addEventListener('change', ()=>applyTheme(stored()));
})();
