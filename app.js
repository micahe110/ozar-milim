"use strict";
/* ============================================================
   אוצר מלים — personal Strong's-linked lexicon
   ============================================================ */

/* ---------- constants ---------- */
const BOOKS = {
 'בראשית':10,'שמות':20,'ויקרא':30,'במדבר':40,'דברים':50,'יהושע':60,'שופטים':70,'רות':80,
 'שמואל א':90,'שמואל ב':100,'מלכים א':110,'מלכים ב':120,'דברי הימים א':130,'דברי הימים ב':140,
 'עזרא':150,'נחמיה':160,'אסתר':190,'איוב':220,'תהלים':230,'תהילים':230,'משלי':240,'קהלת':250,
 'שיר השירים':260,'ישעיהו':290,'ירמיהו':300,'איכה':310,'יחזקאל':330,'דניאל':340,'הושע':350,
 'יואל':360,'עמוס':370,'עבדיה':380,'יונה':390,'מיכה':400,'נחום':410,'חבקוק':420,'צפניה':430,
 'חגי':440,'זכריה':450,'מלאכי':460,
 'הבשורה על-פי מתי':470,'הבשורה על-פי מרקוס':480,'הבשורה על-פי לוקס':490,'הבשורה על-פי יוחנן':500,
 'מעשי השליחים':510,'אל-הרומיים':520,'הראשונה אל-הקורנתיים':530,'השנית אל-הקורנתיים':540,
 'אל-הגלטיים':550,'אל-האפסיים':560,'אל-הפילפיים':570,'אל-הקולסים':580,
 'הראשונה אל-התסלוניקים':590,'השנית אל-התסלוניקים':600,'הראשונה אל-טימותיוס':610,
 'השנית אל-טימותיוס':620,'אל-טיטוס':630,'אל-פילימון':640,'אגרת אל-העברים':650,'אגרת יעקוב':660,
 'האגרת הראשונה לפטרוס השליח':670,'האגרת השנית לפטרוס השליח':680,'האגרת הראשונה ליוחנן השליח':690,
 'האגרת השנית ליוחנן השליח':700,'האגרת השלישית ליוחנן השליח':710,'אגרת יהודה':720,'חזון יוחנן':730
};
const LS_ENTRIES='ozar_entries_v2', LS_PREFS='ozar_prefs_v1', LS_STAMP='ozar_stamp_v2', LS_GH='ozar_gh_v1';
const DATA_PATH='data/entries.json';
const openKeys=new Set();
const REFS_PAGE=30;

/* ---------- tiny helpers ---------- */
const $=s=>document.querySelector(s);
const strip = s => s.normalize('NFKD').replace(/[\u0591-\u05C7\u200e\u200f\u05BE־׀׃†\s,.:;"'״׳()\[\]\-]/g,'');
const stripPoints = s => s.normalize('NFKD').replace(/[\u0591-\u05C7\u200e\u200f]/g,'');
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const keyOf = e => `${e.b}:${e.c}:${e.v}:${e.i}`;
function toast(msg,ms=3200){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('show'),ms);}
function hebNum(n){ // gematria without geresh clutter
  const ones=['','א','ב','ג','ד','ה','ו','ז','ח','ט'],tens=['','י','כ','ל','מ','נ','ס','ע','פ','צ'],hunds=['','ק','ר','ש','ת'];
  if(n<=0||n>=500) return String(n);
  let s='',h=Math.floor(n/100),t=Math.floor((n%100)/10),o=n%10;
  s+=hunds[h];
  if(t===1&&o===5)return s+'טו'; if(t===1&&o===6)return s+'טז';
  return s+tens[t]+ones[o];
}

/* ---------- state ---------- */
let entries=[];            // {b,c,v,i,w,s,m,u,d,added}
let db=null;               // sql.js database
let SQLmod=null;
let bookNames={};          // book_number -> long_name
let refCache={};           // strong -> [{b,c,v,tokens}]
let prefs={fsWord:34,fsText:18,sort:'bible'};

/* ---------- IndexedDB (module bytes + entries mirror) ---------- */
function idb(){return new Promise((res,rej)=>{
  const r=indexedDB.open('ozar_milim',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('kv');};
  r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
});}
async function idbGet(k){try{const d=await idb();return new Promise(res=>{const t=d.transaction('kv').objectStore('kv').get(k);t.onsuccess=()=>res(t.result);t.onerror=()=>res(null);});}catch(e){return null;}}
async function idbSet(k,v){try{const d=await idb();return new Promise(res=>{const t=d.transaction('kv','readwrite').objectStore('kv').put(v,k);t.onsuccess=()=>res(true);t.onerror=()=>res(false);});}catch(e){return false;}}
async function idbDel(k){try{const d=await idb();return new Promise(res=>{const t=d.transaction('kv','readwrite').objectStore('kv').delete(k);t.onsuccess=()=>res(true);t.onerror=()=>res(false);});}catch(e){return false;}}

/* ---------- persistence ---------- */
let localStamp=0;
function cleanEntries(){return entries.map(e=>{const c={...e};delete c._pick;return c;});}
function saveLocal(){
  const json=JSON.stringify(cleanEntries());
  try{localStorage.setItem(LS_ENTRIES,json);localStorage.setItem(LS_STAMP,String(localStamp));}catch(e){}
  idbSet('entries_v2',json);idbSet('stamp',localStamp);
}
/* every real change: stamp it, keep it locally and send it to GitHub */
function saveEntries(){
  localStamp=Date.now();
  saveLocal();
  schedulePush();
}
function storageWorks(){try{localStorage.setItem('__t','1');localStorage.removeItem('__t');return true;}catch(e){return false;}}
async function loadLocal(){
  let json=null,stamp=0;
  try{json=localStorage.getItem(LS_ENTRIES);stamp=+(localStorage.getItem(LS_STAMP)||0);}catch(e){}
  if(!json){json=await idbGet('entries_v2');stamp=+(await idbGet('stamp')||0);}
  if(json){try{entries=JSON.parse(json);localStamp=stamp;}catch(e){entries=[];localStamp=0;}}
}
async function initStorage(){
  try{if(navigator.storage&&navigator.storage.persist)await navigator.storage.persist();}catch(e){}
}

/* ============================================================
   GITHUB SYNC  (entries.json in the repo = the master copy)
   ============================================================ */
function ghCfg(){
  let c={};try{c=JSON.parse(localStorage.getItem(LS_GH)||'{}');}catch(e){}
  if(!c.owner||!c.repo){ // guess from  https://OWNER.github.io/REPO/
    const mm=location.hostname.match(/^([^.]+)\.github\.io$/i);
    if(mm){c.owner=c.owner||mm[1];c.repo=c.repo||(location.pathname.split('/')[1]||'');}
  }
  c.branch=c.branch||'main';
  c.token=(c.token||'').replace(/[^\x21-\x7E]/g,'');   // strip spaces / hidden RTL marks picked up when copying
  return c;
}
function ghErr(e){
  const c=e.status;
  if(c===401)return 'הטוקן נדחה (401): לא תקין, פג תוקף או הועתק חלקית — צרו טוקן חדש והדביקו אותו במלואו (מתחיל ב־github_pat_)';
  if(c===404)return 'המאגר לא נמצא או שלטוקן אין גישה אליו (404) — ב־Repository access בחרו את '+ghCfg().repo;
  if(c===403)return 'אין הרשאה (403) — ודאו ש־Contents הוא Read and write';
  return 'אין גישה לגיטהב ('+(c||'רשת')+')';
}
function ghReady(){const c=ghCfg();return !!(c.owner&&c.repo&&c.token);}
function ghStatus(html,warn){const el=$('#stGh');if(el)el.innerHTML=warn?`<span class="warn">${html}</span>`:html;}
const b64u={
  enc:s=>{const by=new TextEncoder().encode(s);let o='';for(let i=0;i<by.length;i+=32768)o+=String.fromCharCode.apply(null,by.subarray(i,i+32768));return btoa(o);},
  dec:b=>{const bin=atob(b.replace(/\s/g,'')),by=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)by[i]=bin.charCodeAt(i);return new TextDecoder().decode(by);}
};
async function ghApi(method,body){
  const c=ghCfg();
  const url=`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${DATA_PATH}`+(method==='GET'?`?ref=${encodeURIComponent(c.branch)}&t=${Date.now()}`:'');
  const r=await fetch(url,{method,headers:{'Authorization':'Bearer '+c.token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},body:body?JSON.stringify(body):undefined,cache:'no-store'});
  if(!r.ok){const t=await r.text();const err=new Error(r.status+' '+t.slice(0,160));err.status=r.status;throw err;}
  return r.json();
}
/* newest copy in GitHub: via API when a token is set (instant), else via the published site */
async function fetchRemote(){
  if(ghReady()){
    const j=await ghApi('GET');
    const data=JSON.parse(b64u.dec(j.content));
    return {data,sha:j.sha};
  }
  const r=await fetch(DATA_PATH+'?t='+Date.now(),{cache:'no-store'});
  if(!r.ok)throw new Error('http '+r.status);
  return {data:await r.json(),sha:null};
}
let remoteSha=null,pushTimer=null,pushing=false,pushAgain=false;
async function pushNow(){
  if(!ghReady())return;
  if(pushing){pushAgain=true;return;}
  pushing=true;
  try{
    ghStatus('שולח לגיטהב…');
    const body=()=>({message:'עדכון מילון '+new Date().toISOString().slice(0,16).replace('T',' '),
      content:b64u.enc(JSON.stringify({version:2,stamp:localStamp,entries:cleanEntries()})),branch:ghCfg().branch,...(remoteSha?{sha:remoteSha}:{})});
    let res;
    try{res=await ghApi('PUT',body());}
    catch(e){
      if(e.status===409||e.status===422){const cur=await ghApi('GET');remoteSha=cur.sha;res=await ghApi('PUT',body());}
      else throw e;
    }
    remoteSha=res.content.sha;
    ghStatus('גיטהב: <b>מעודכן ✓</b> '+new Date().toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'}));
  }catch(e){
    console.error(e);
    ghStatus(ghErr(e)+' — השינויים שמורים במכשיר ויישלחו בהזדמנות הבאה',true);
    try{localStorage.setItem('ozar_dirty','1');}catch(_){}
    pushing=false;return;
  }
  try{localStorage.removeItem('ozar_dirty');}catch(_){}
  pushing=false;
  if(pushAgain){pushAgain=false;pushNow();}
}
function schedulePush(){
  try{localStorage.setItem('ozar_dirty','1');}catch(_){}
  if(!ghReady()){ghStatus('גיטהב: לא מוגדר — השינויים שמורים רק במכשיר',true);return;}
  clearTimeout(pushTimer);pushTimer=setTimeout(pushNow,1500);
}
/* on start / on demand: take the newer of local vs GitHub */
async function syncNow(quiet){
  let remote;
  try{ghStatus('בודק עדכונים בגיטהב…');remote=await fetchRemote();}
  catch(e){
    console.error(e);
    ghStatus(navigator.onLine?(ghErr(e)+' — עובד מהמכשיר'):'לא מחובר — עובד מהמכשיר',true);
    return false;
  }
  remoteSha=remote.sha;
  const rs=+remote.data.stamp||0, re=Array.isArray(remote.data.entries)?remote.data.entries:[];
  if(!entries.length||rs>localStamp){
    entries=re.map((e,ix)=>({added:ix,...e}));localStamp=rs;saveLocal();
    ghStatus('גיטהב: <b>נטען ✓</b>');
    if(db)reconcileEntries();
    render();
    if(!quiet)toast(`נטענו ${entries.length} ערכים מגיטהב`);
    return true;
  }
  if(localStamp>rs){ if(ghReady()){await pushNow();} else ghStatus('גיטהב: לא מוגדר — יש שינויים מקומיים שלא נשלחו',true); return true;}
  ghStatus(ghReady()?'גיטהב: <b>מעודכן ✓</b>':'גיטהב: <b>נקרא ✓</b> (לשליחת שינויים הגדירו טוקן)');
  return true;
}
function savePrefs(){try{localStorage.setItem(LS_PREFS,JSON.stringify(prefs));}catch(e){}}
function loadPrefs(){try{const p=JSON.parse(localStorage.getItem(LS_PREFS)||'{}');Object.assign(prefs,p);}catch(e){}}

/* ============================================================
   MODULE (sql.js)
   ============================================================ */
let moduleBytes=null;
async function initModule(bytes){
  moduleBytes=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(!SQLmod){
    SQLmod=await initSqlJs({locateFile:f=>f});
  }
  db=new SQLmod.Database(moduleBytes);
  // sanity + book names
  const r=db.exec('SELECT book_number,long_name FROM books');
  bookNames={};
  if(r.length) for(const [num,name] of r[0].values) bookNames[num]=name.replace(/[\u200e\u200f]/g,'');
  $('#stModule').textContent='נטען ✓';
  refCache={};
}
function getVerseTokens(b,c,v){
  if(!db) return null;
  const r=db.exec('SELECT text FROM verses WHERE book_number=? AND chapter=? AND verse=?',[b,c,v]);
  if(!r.length) return null;
  return parseVerseTokens(r[0].values[0][0]);
}
/* verse text -> tokens [{t, segs:[{text,strong,morph}], sep}] */
function parseVerseTokens(text){
  const marked=text
    .replace(/<S>(\d+)<\/S>/g,'\x01$1\x02')
    .replace(/<m>([^<]*)<\/m>/g,'\x03$1\x04')
    .replace(/<n>[\s\S]*?<\/n>/g,'')
    .replace(/<[^>]*>/g,'');
  const tokens=[]; let cur={t:'',segs:[],sep:''},seg=null,prevSeg=null,afterMaqaf=false;
  const re=/\x01(\d+)\x02|\x03([^\x04]*)\x04|([\u05BE־])|(\s+)|([^\x01\x03\s\u05BE־]+)/g; let m;
  const push=sep=>{
    if(cur.t||cur.segs.length){cur.sep=sep;tokens.push(cur);prevSeg=cur.segs.length?cur.segs[cur.segs.length-1]:null;}
    cur={t:'',segs:[],sep:''};seg=null;
  };
  /* a tag normally follows its word. In the NT part it may also follow the maqaf
     ("בֶּן־<S>1121</S>") - then it belongs to the word before the maqaf.
     A word may carry several strongs ("טֹוב<S>2895</S><S>2896</S>") - keep all of them. */
  while((m=re.exec(marked))!==null){
    if(m[5]!==undefined){seg={text:m[5],strong:null,strongs:[],morph:null};cur.segs.push(seg);cur.t+=m[5];afterMaqaf=false;}
    else if(m[1]!==undefined){
      const tgt=seg||(afterMaqaf?prevSeg:null);
      if(tgt){const n=parseInt(m[1]);tgt.strongs.push(n);tgt.strong=n;}
    }
    else if(m[2]!==undefined){const tgt=seg||(afterMaqaf?prevSeg:null);if(tgt)tgt.morph=m[2];}
    else if(m[3]){push('־');afterMaqaf=true;}
    else if(m[4]){push(' ');afterMaqaf=false;}
  }
  push('');
  return tokens;
}
/* the main segment of a token = last one carrying a real (<9000) strong */
function segReal(s){return (s.strongs||[]).filter(x=>x<9000);}
function pickSeg(tok){
  const real=tok.segs.filter(s=>segReal(s).length);
  if(real.length)return real[real.length-1];
  const any=tok.segs.filter(s=>(s.strongs||[]).length);
  return any.length?any[any.length-1]:null;
}
/* {s: primary strong, ss: all strongs of the word, m: morphology} */
function strongInfo(tok){
  const seg=pickSeg(tok);
  if(!seg)return {s:null,ss:[],m:null};
  let ss=segReal(seg); if(!ss.length)ss=seg.strongs.slice();
  ss=[...new Set(ss)];
  return {s:ss[ss.length-1],ss,m:seg.morph};
}
function tokensHTML(tokens,hlFn){
  let out='';
  tokens.forEach((tk,ix)=>{
    const h=hlFn&&hlFn(tk,ix);
    out+=(h?'<mark>'+esc(tk.t)+'</mark>':esc(tk.t))+esc(tk.sep);
  });
  return out;
}
function findRefs(strong){
  if(refCache[strong])return refCache[strong];
  if(!db)return null;
  const r=db.exec("SELECT book_number,chapter,verse,text FROM verses WHERE text LIKE ?",['%\x01'.replace('\x01','<S>'+strong+'</S>')+'%']);
  const out=[];
  if(r.length)for(const [b,c,v,text] of r[0].values) out.push({b,c,v,text});
  refCache[strong]=out;
  return out;
}


/* re-derive word/strong/morph of every entry from the module (fixes entries saved
   by older versions: strong lost after a maqaf, only one of several strongs, etc.) */
function reconcileEntries(){
  if(!db||!entries.length)return 0;
  let changed=0;
  for(const e of entries){
    if(!e.w||e.u==null||e.u<0)continue;
    const tokens=getVerseTokens(e.b,e.c,e.v); if(!tokens)continue;
    const want=strip(e.w);
    let ix=e.u;
    if(!tokens[ix]||strip(tokens[ix].t)!==want){
      let best=-1;
      tokens.forEach((tk,k)=>{if(strip(tk.t)===want&&(best<0||Math.abs(k-e.u)<Math.abs(best-e.u)))best=k;});
      if(best<0)continue; ix=best;
    }
    const info=strongInfo(tokens[ix]);
    if(info.s===null)continue;
    const before=JSON.stringify([e.u,e.s,e.ss,e.m]);
    e.u=ix; e.s=info.s; e.ss=info.ss; e.m=info.m;
    if(JSON.stringify([e.u,e.s,e.ss,e.m])!==before)changed++;
  }
  if(changed){saveEntries();}
  return changed;
}


/* ============================================================
   AUTO-RESOLVE: which word of the verse does a remark describe?
   Signals: rarity of the word's strong in the whole module, strongs of the
   words quoted in the remark (any verse), strongs of verses cited in it.
   Tested on 149 known entries: margin>=3 -> 98% right, top-3 contains the answer 95%.
   ============================================================ */
const AUTO_OK_MARGIN=3;
const BOOK_ALIAS=Object.assign({},BOOKS,{'ישעיה':290,'ירמיה':300,'עובדיה':380,'תהילים':230,'תהלים':230,'שמואל':90,'מלכים':110,'דברי הימים':130});
const HEB_VAL={'א':1,'ב':2,'ג':3,'ד':4,'ה':5,'ו':6,'ז':7,'ח':8,'ט':9,'י':10,'כ':20,'ל':30,'מ':40,'נ':50,'ס':60,'ע':70,'פ':80,'צ':90,'ק':100,'ר':200,'ש':300,'ת':400};
function parseNum(s){
  s=(s||'').replace(/[\u0591-\u05C7"״׳'\u05f3\u05f4]/g,'');
  if(/^\d+$/.test(s))return parseInt(s);
  if(/^[א-ת]+$/.test(s)){let n=0;for(const ch of s)n+=HEB_VAL[ch]||0;return n;}
  return null;
}
let AUTO=null; // {freq:Map, form:Map<string,Map<strong,count>>}
function buildAutoIndex(){
  if(AUTO||!db)return AUTO;
  const freq=new Map(), form=new Map();
  const add=(k,st)=>{if(!k)return;let m=form.get(k);if(!m){m=new Map();form.set(k,m);}m.set(st,(m.get(st)||0)+1);};
  const stmt=db.prepare('SELECT text FROM verses');
  while(stmt.step()){
    const toks=parseVerseTokens(stmt.get()[0]);
    for(const tk of toks){
      const real=tk.segs.filter(s=>segReal(s).length);
      if(!real.length)continue;
      const all=new Set();tk.segs.forEach(s=>segReal(s).forEach(x=>all.add(x)));
      all.forEach(x=>freq.set(x,(freq.get(x)||0)+1));
      const last=real[real.length-1], ms=segReal(last).slice(-1)[0];
      add(letters(tk.t),ms); add(letters(last.text),ms);
    }
  }
  stmt.free();
  AUTO={freq,form};
  return AUTO;
}
function citedVerses(d){
  const names=Object.keys(BOOK_ALIAS).sort((a,b)=>b.length-a.length).join('|');
  const re=new RegExp('\\(\\s*('+names+')\\s+([א-ת"״׳\'\\u05f3\\u05f4]+|\\d+)\\s*[,،:]?\\s*([א-ת"״׳\'\\u05f3\\u05f4]+|\\d+)','g');
  const out=[];let m;
  while((m=re.exec(d))!==null){const b=BOOK_ALIAS[m[1]],c=parseNum(m[2]),v=parseNum(m[3]);if(b&&c&&v)out.push([b,c,v]);}
  return out;
}
/* ranked candidates [{ix,score}] and margin between the first two */
function autoRank(b,c,v,text){
  const A=buildAutoIndex(); if(!A)return null;
  const tokens=getVerseTokens(b,c,v); if(!tokens)return null;
  const plain=text.replace(/<[^>]*>/g,' ');
  /* strongs of words appearing in the remark text (outside the reference in brackets) */
  const defS=new Set();
  for(const w0 of plain.replace(/\([^)]*\)/g,'').split(/[\s,;:.\-—=\/\[\]"״]+/)){
    const w=letters(w0); if(w.length<2)continue;
    const cands=new Set([w]);
    if(PREFL.has(w[0])&&w.length>2)cands.add(w.slice(1));
    if(w.length>3&&PREFL.has(w[0])&&PREFL.has(w[1]))cands.add(w.slice(2));
    for(const cd of cands){const m=A.form.get(cd);if(m)for(const st of m.keys())if((A.freq.get(st)||0)<1200)defS.add(st);}
  }
  const citeSets=citedVerses(plain).filter(x=>!(x[0]===b&&x[1]===c&&x[2]===v)).map(([cb,cc,cv])=>{
    const t=getVerseTokens(cb,cc,cv);const set=new Set();
    if(t)for(const tk of t)for(const sg of tk.segs)for(const n of (sg.strongs||[]))if(n<9000)set.add(n);
    return set;
  }).filter(s=>s.size);
  const ranked=[];
  tokens.forEach((tk,ix)=>{
    const info=strongInfo(tk); const s=info.s; if(s===null||s>=9000)return;
    let sc=Math.max(0,8-Math.log((A.freq.get(s)||0)+1));
    for(const cs of citeSets)if(cs.has(s))sc+=4;
    if(defS.has(s))sc+=3;
    ranked.push({ix,score:sc});
  });
  ranked.sort((a,b)=>b.score-a.score);
  return {ranked,margin:ranked.length?ranked[0].score-(ranked[1]?ranked[1].score:0):0};
}
const PREFL=new Set('ובכלהמש');
/* fill word/strong of an unresolved entry; auto='ok' when confident, 'guess' otherwise */
function autoResolveEntry(e){
  if(e.w||!db)return false;
  const r=autoRank(e.b,e.c,e.v,e.d||''); if(!r||!r.ranked.length)return false;
  const tokens=getVerseTokens(e.b,e.c,e.v), ix=r.ranked[0].ix, info=strongInfo(tokens[ix]);
  e.u=ix;e.w=tokens[ix].t;e.s=info.s;e.ss=info.ss;e.m=info.m;
  e.auto=r.margin>=AUTO_OK_MARGIN?'ok':'guess';
  return true;
}
function autoResolveAll(){
  if(!db)return 0;
  let n=0;
  for(const e of entries){ if(!e.w&&autoResolveEntry(e))n++; }
  if(n){saveEntries();}
  return n;
}

/* ============================================================
   COMMENTARIES IMPORT (MyBible "Export into commentaries module")
   ============================================================ */
/* Hebrew letter stream only — ignores tags, points, punctuation, spaces */
function letters(s){
  return (s||'').replace(/<[^>]*>/g,'').normalize('NFKD').replace(/[^\u05D0-\u05EA]/g,'');
}
/* difflib-style similarity: 2*LCS/(la+lb) */
function lcsRatio(a,b){
  const la=a.length,lb=b.length;
  if(!la&&!lb)return 1; if(!la||!lb)return 0;
  if(Math.min(la,lb)/Math.max(la,lb)<0.4)return 0;
  let prev=new Int32Array(lb+1),cur=new Int32Array(lb+1);
  for(let i=1;i<=la;i++){
    for(let j=1;j<=lb;j++){
      cur[j]=a[i-1]===b[j-1]?prev[j-1]+1:Math.max(prev[j],cur[j-1]);
    }
    [prev,cur]=[cur,prev];
  }
  return 2*prev[lb]/(la+lb);
}
const EXPL_STRONG=/(?:מספר\s*)?סטרונג\s*:?\s*(\d{1,5})/;
/* create a new entry from commentary text; auto-resolve word via explicit strong */
function newEntryFromText(b,c,v,i,text){
  const e={b,c,v,i,w:'',s:null,m:null,u:-1,d:text.trim()};
  const sm=text.match(EXPL_STRONG);
  if(sm){
    const st=parseInt(sm[1]);
    e.s=st;
    const tokens=getVerseTokens(b,c,v);
    if(tokens){
      for(let ix=0;ix<tokens.length;ix++){
        const info=strongInfo(tokens[ix]);
        if(info.ss.includes(st)){e.u=ix;e.w=tokens[ix].t;e.m=info.m;e.ss=info.ss;break;}
      }
    }
  }
  if(!e.w&&db)autoResolveEntry(e);
  return e;
}
/* Sync dictionary against commentaries rows [{b,c,v,text}].
   Returns {added,updated,removed,unresolved}. */
function syncCommentaries(rows){
  const stats={added:0,updated:0,removed:0,unresolved:0,guess:0};
  const byVerse={};
  for(const e of entries){(byVerse[`${e.b}:${e.c}:${e.v}`]=byVerse[`${e.b}:${e.c}:${e.v}`]||[]).push(e);}
  const t0=Date.now(); let seq=0;
  const removeKeys=new Set();
  for(const row of rows){
    const vkey=`${row.b}:${row.c}:${row.v}`;
    const segs=row.text.split('<p/>');
    const segL=segs.map(letters);
    const ents=(byVerse[vkey]||[]).slice().sort((a,b)=>a.i-b.i);
    /* best contiguous segment run per entry */
    const cands=[];
    for(const e of ents){
      const target=letters(e.d);
      let best=null;
      for(let st=0;st<segs.length;st++){
        let accL='';
        for(let en=st;en<segs.length;en++){
          accL+=segL[en];
          if(accL.length>target.length*2.2)break;
          if(accL.length<target.length*0.45)continue;
          const r=lcsRatio(accL,target);
          if(!best||r>best.r)best={r,st,en:en+1};
        }
      }
      if(best&&best.r>=0.7)cands.push({e,...best});
    }
    /* greedy non-overlapping assignment */
    cands.sort((a,b)=>b.r-a.r);
    const used=new Array(segs.length).fill(false);
    const matched=new Set();
    for(const c of cands){
      if(matched.has(c.e))continue;
      let free=true;
      for(let k=c.st;k<c.en;k++)if(used[k]){free=false;break;}
      if(!free)continue;
      for(let k=c.st;k<c.en;k++)used[k]=true;
      matched.add(c.e);
      const newD=segs.slice(c.st,c.en).join('<p/>').trim();
      if(newD!==e_d(c.e)){c.e.d=newD;stats.updated++;}
    }
    /* entries present on this verse but absent from the export -> removed by the user */
    for(const e of ents){if(!matched.has(e)){removeKeys.add(keyOf(e));stats.removed++;}}
    /* leftover contiguous segment groups -> new remarks */
    let maxI=ents.reduce((m,e)=>Math.max(m,e.i||0),0);
    let g=null;
    const groups=[];
    for(let k=0;k<segs.length;k++){
      if(!used[k]){if(g===null)g=[k,k+1];else g[1]=k+1;}
      else if(g){groups.push(g);g=null;}
    }
    if(g)groups.push(g);
    for(const [st,en] of groups){
      const text=segs.slice(st,en).join('<p/>').trim();
      if(!letters(text))continue;
      const ne=newEntryFromText(row.b,row.c,row.v,++maxI,text);
      ne.added=t0+(seq++);
      entries.push(ne);
      (byVerse[vkey]=byVerse[vkey]||[]).push(ne);
      stats.added++;
      if(!ne.w)stats.unresolved++; else if(ne.auto==='guess')stats.guess++;
    }
  }
  if(removeKeys.size)entries=entries.filter(e=>!removeKeys.has(keyOf(e)));
  return stats;
}
function e_d(e){return (e.d||'').trim();}
/* read a commentaries SQLite file -> rows */
function readCommentariesDb(bytes){
  const cdb=new SQLmod.Database(new Uint8Array(bytes));
  try{
    const r=cdb.exec('SELECT book_number,chapter_number_from,verse_number_from,text FROM commentaries');
    const rows=[];
    if(r.length)for(const [b,c,v,text] of r[0].values)rows.push({b,c,v,text:text||''});
    return rows;
  }finally{cdb.close();}
}

/* ============================================================
   RENDERING
   ============================================================ */
function refLabel(e){
  const name=bookNames[e.b]||Object.keys(BOOKS).find(k=>BOOKS[k]===e.b)||('ספר '+e.b);
  return `${name} ${hebNum(e.c)}, ${hebNum(e.v)}`;
}
/* definition text -> safe HTML: keeps paragraph breaks (<p/>) and <br>, strips links */
function renderDef(d){
  return (d||'').split('<p/>').map(par=>{
    const clean=par.replace(/<a\b[^>]*>/g,'').replace(/<\/a>/g,'').replace(/<(?!br\s*\/?\s*>)[^>]*>/g,'');
    return '<p>'+esc(clean).replace(/&lt;br\s*\/?\s*&gt;/g,'<br>')+'</p>';
  }).join('');
}
function entryStrongs(e){return (e.ss&&e.ss.length)?e.ss:(e.s?[e.s]:[]);}
function entryHTML(e){
  const allS=entryStrongs(e);
  const strongTag=allS.length?`<span class="tag" title="מספר סטרונג">סטרונג ${allS.join(' · ')}</span>`:'';
  const autoTag=e.auto==='guess'?`<span class="tag guess" title="המילה נבחרה אוטומטית בהערכה">מוצע — לא בטוח <button class="confirm" title="אישור המילה">✓ אישור</button></span>`:(e.auto==='ok'?`<span class="tag autoo" title="המילה זוהתה אוטומטית">זוהה אוטומטית</span>`:'');
  const morphTag=e.m?`<span class="tag morph" title="ניתוח דקדוקי">${esc(e.m)}</span>`:'';
  const picking=!e.w||e._pick;
  let verseHTML='';
  if(db){
    const tokens=getVerseTokens(e.b,e.c,e.v);
    if(tokens){
      if(picking){
        let btns='';
        let sug=new Set();
        try{const rk=autoRank(e.b,e.c,e.v,e.d||'');if(rk)rk.ranked.slice(0,3).forEach(x=>sug.add(x.ix));}catch(_){}
        tokens.forEach((tk,ix)=>{btns+=`<button class="pickw${ix===e.u?' cur':''}${sug.has(ix)?' sug':''}" data-ix="${ix}">${esc(tk.t)}</button>${esc(tk.sep)}`;});
        verseHTML=`<div class="picknote">הקישו על המילה שההערה מתייחסת אליה (מודגשות — ההצעות הכי סבירות):</div><div class="verse picking">${btns}</div>`;
      } else {
        verseHTML=`<div class="verse">${tokensHTML(tokens,(tk,ix)=>ix===e.u)}</div>`;
      }
    }
  }
  const word=e.w?esc(e.w):'<span style="color:var(--muted);font-size:.6em">(יש לבחור מילה)</span>';
  const repick=(e.w&&db&&!e._pick)?`<button class="repick" title="שינוי המילה שההערה מתייחסת אליה">✎</button>`:'';
  const refsBlock=(allS.length&&!picking)?allS.map(sn=>`
    <details class="refs" data-strong="${sn}">
      <summary>כל המופעים במקרא (סטרונג ${sn})</summary>
      <div class="refs-body"><span class="spin">שולף מהמודול…</span></div>
    </details>`).join('')
    :((db&&!picking)?'<div class="refs-note" style="margin-top:10px">למילה זו אין מספר סטרונג במודול — אין אפשרות לשלוף מופעים.</div>':'');
  const closed=!picking&&!openKeys.has(keyOf(e));
  return `<article class="entry${picking?' needs-pick':''}${closed?' closed':''}" data-key="${keyOf(e)}">
    <button class="del" title="מחיקת ערך" aria-label="מחיקת ערך">✕</button>
    <div class="lemma-row"><span class="lemma">${word}</span>${repick}${strongTag}${morphTag}${autoTag}</div>
    <div class="ref">${esc(refLabel(e))} &nbsp;·&nbsp; הערה ${e.i}</div>
    ${verseHTML}
    <div class="def">${renderDef(e.d)}</div>
    ${refsBlock}
  </article>`;
}
function currentList(){
  const q=($('#search').value||'').trim();
  let list=entries.slice();
  if(q){
    const nq=strip(q);
    list=list.filter(e=>strip(e.w||'').includes(nq)||stripPoints(e.d).includes(stripPoints(q))||entryStrongs(e).map(String).includes(q));
  }
  if(prefs.sort==='alpha') list.sort((a,b)=>strip(a.w||'').localeCompare(strip(b.w||''),'he'));
  else if(prefs.sort==='recent') list.sort((a,b)=>(b.added||0)-(a.added||0));
  else list.sort((a,b)=>a.b-b.b||a.c-b.c||a.v-b.v||a.i-b.i);
  return list;
}
function render(){
  const list=currentList();
  const el=$('#list');
  if(!list.length){
    el.innerHTML=`<div class="setup"><h2>${entries.length?'לא נמצאו תוצאות':'המילון ריק'}</h2>${entries.length?'נסו חיפוש אחר.':'ייבאו את מודול ההערות (SQLite) כדי להתחיל.'}</div>`;
  } else if(prefs.sort==='bible'){
    let html='',lastBook=null,counts={};
    list.forEach(e=>counts[e.b]=(counts[e.b]||0)+1);
    for(const e of list){
      if(e.b!==lastBook){
        if(lastBook!==null)html+='</section>';
        html+=`<section><div class="book-head"><h2>${esc(bookNames[e.b]||refLabel(e).split(' ')[0])}</h2><span class="cnt">${counts[e.b]}</span></div>`;
        lastBook=e.b;
      }
      html+=entryHTML(e);
    }
    if(lastBook!==null)html+='</section>';
    el.innerHTML=html;
  } else {
    el.innerHTML=list.map(entryHTML).join('');
  }
  $('#stCount').textContent=entries.length;
  const nStrong=new Set(entries.flatMap(entryStrongs)).size;
  $('#statTop').textContent=`${entries.length} ערכים · ${nStrong} שורשי סטרונג`;
  $('#setupCard').classList.toggle('hidden',!!db&&entries.length>0);
}

/* ---------- lazy refs unfold ---------- */
document.addEventListener('toggle',ev=>{
  const d=ev.target;
  if(!d.matches||!d.matches('details.refs')||!d.open||d.dataset.loaded)return;
  d.dataset.loaded='1';
  const strong=parseInt(d.dataset.strong);
  const body=d.querySelector('.refs-body');
  if(!db){body.innerHTML='<div class="refs-note">יש לטעון קודם את מודול התנ״ך.</div>';d.dataset.loaded='';return;}
  setTimeout(()=>{
    const refs=findRefs(strong);
    if(!refs||!refs.length){body.innerHTML='<div class="refs-note">לא נמצאו מופעים.</div>';return;}
    body.innerHTML=`<div class="refs-note">נמצאו ${refs.length} מופעים</div><div class="refs-lines"></div>`;
    renderRefPage(d,refs,0);
  },30);
},true);
function renderRefPage(d,refs,from){
  const cont=d.querySelector('.refs-lines');
  const slice=refs.slice(from,from+REFS_PAGE);
  const strong=parseInt(d.dataset.strong);
  let html='';
  for(const r of slice){
    const tokens=parseVerseTokens(r.text);
    html+=`<div class="refline"><span class="rref">${esc(bookNames[r.b]||r.b)} ${hebNum(r.c)}, ${hebNum(r.v)}</span>${tokensHTML(tokens,tk=>tk.segs.some(s=>(s.strongs||[]).includes(strong)))}</div>`;
  }
  cont.insertAdjacentHTML('beforeend',html);
  const old=d.querySelector('.refs-more'); if(old)old.remove();
  if(from+REFS_PAGE<refs.length){
    const btn=document.createElement('button');
    btn.className='btn ghost refs-more';
    btn.textContent=`הצגת עוד (${refs.length-from-REFS_PAGE} נותרו)`;
    btn.onclick=()=>renderRefPage(d,refs,from+REFS_PAGE);
    d.querySelector('.refs-body').appendChild(btn);
  }
}

/* ---------- delete / word-pick ---------- */
$('#list').addEventListener('click',ev=>{
  const art=ev.target.closest('article.entry'); if(!art)return;
  const e=entries.find(x=>keyOf(x)===art.dataset.key); if(!e)return;
  const pw=ev.target.closest('.pickw');
  if(pw){
    const ix=parseInt(pw.dataset.ix);
    const tokens=getVerseTokens(e.b,e.c,e.v);
    if(tokens&&tokens[ix]){
      e.u=ix; e.w=tokens[ix].t;
      const info=strongInfo(tokens[ix]);
      e.s=info.s; e.ss=info.ss; e.m=info.m;
      delete e._pick; delete e.auto;
      saveEntries();render();
      toast('המילה נקבעה: '+stripPoints(e.w));
    }
    return;
  }
  if(ev.target.closest('.confirm')){delete e.auto;saveEntries();render();toast('המילה אושרה');return;}
  if(ev.target.closest('.repick')){e._pick=true;render();return;}
  const btn=ev.target.closest('.del');
  if(!btn){
    if(ev.target.closest('.lemma-row')||art.classList.contains('closed')){
      const k=keyOf(e);
      openKeys.has(k)?openKeys.delete(k):openKeys.add(k);
      render();
    }
    return;
  }
  if(!confirm(`למחוק את הערך «${stripPoints(e.w||refLabel(e))}»?`))return;
  entries=entries.filter(x=>keyOf(x)!==keyOf(e));
  saveEntries();render();
  toast('הערך נמחק');
});

/* ============================================================
   FILE HANDLERS
   ============================================================ */
$('#btnModule').onclick=()=>$('#fileModule').click();
$('#fileModule').addEventListener('change',async ev=>{
  const f=ev.target.files[0]; if(!f)return;
  $('#stMsg').textContent='טוען מודול…';
  try{
    const bytes=await f.arrayBuffer();
    await initModule(bytes);
    const ok=await idbSet('module',bytes);
    $('#stMsg').textContent=ok?'':'(המודול לא נשמר בדפדפן — יש לטעון בכל פתיחה)';
    const fx=reconcileEntries();
    toast('המודול נטען בהצלחה'+(fx?` · עודכנו ${fx} ערכים לפי המודול`:''));
    render();
  }catch(err){
    console.error(err);
    $('#stMsg').innerHTML='<span class="warn">שגיאה בטעינת המודול — ודאו שזה קובץ SQLite3 של MyBible</span>';
  }
  ev.target.value='';
});

$('#btnNotes').onclick=()=>$('#fileNotes').click();
$('#fileNotes').addEventListener('change',async ev=>{
  const f=ev.target.files[0]; if(!f)return;
  if(!db){toast('יש לטעון קודם את מודול התנ״ך — הוא דרוש לזיהוי המילים ומספרי הסטרונג',4500);ev.target.value='';return;}
  $('#stMsg').textContent='קורא את קובץ ההערות…';
  try{
    const bytes=await f.arrayBuffer();
    const rows=readCommentariesDb(bytes);
    if(!rows.length){$('#stMsg').innerHTML='<span class="warn">לא נמצאו הערות בקובץ — האם זה מודול פרשנות שיוצא מ־MyBible?</span>';ev.target.value='';return;}
    const st=syncCommentaries(rows);
    saveEntries();render();
    $('#stMsg').textContent='';
    const parts=[];
    if(st.added)parts.push(`נוספו ${st.added} ערכים`);
    if(st.updated)parts.push(`עודכנו ${st.updated}`);
    if(st.removed)parts.push(`הוסרו ${st.removed}`);
    if(st.guess)parts.push(`${st.guess} זוהו בהערכה — לאישור`);
    if(st.unresolved)parts.push(`${st.unresolved} ממתינים לבחירת מילה`);
    toast(parts.length?parts.join(' · '):'המילון כבר מעודכן — אין שינויים',5500);
  }catch(err){
    console.error(err);
    $('#stMsg').innerHTML='<span class="warn">שגיאה בקריאת הקובץ — ודאו שזה מודול פרשנות (SQLite3) מ־MyBible</span>';
  }
  ev.target.value='';
});

/* ---------- backup ---------- */
$('#btnExport').onclick=()=>{
  const blob=new Blob([JSON.stringify(entries,null,1)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='ozar-milim-backup.json';
  a.click();URL.revokeObjectURL(a.href);
};
$('#btnImport').onclick=()=>$('#fileImport').click();
$('#fileImport').addEventListener('change',async ev=>{
  const f=ev.target.files[0]; if(!f)return;
  try{
    const data=JSON.parse(await f.text());
    if(!Array.isArray(data))throw 0;
    const existing=new Set(entries.map(keyOf));
    let added=0;
    for(const e of data){
      if(e&&typeof e.b==='number'&&!existing.has(keyOf(e))){entries.push(e);existing.add(keyOf(e));added++;}
    }
    saveEntries();render();
    toast(`שוחזרו ${added} ערכים מהגיבוי`);
  }catch(err){toast('קובץ גיבוי לא תקין');}
  ev.target.value='';
});
$('#btnForgetModule').onclick=async()=>{
  if(!confirm('למחוק את המודול השמור מהמכשיר? (המילון עצמו לא יימחק)'))return;
  await idbDel('module');
  toast('המודול נמחק מהמכשיר — ייטען מחדש מהאתר בפתיחה הבאה');
};

/* ---------- toolbar ---------- */
$('#search').addEventListener('input',()=>render());
$('#sortSel').addEventListener('change',ev=>{prefs.sort=ev.target.value;savePrefs();render();});
$('#fsWord').addEventListener('input',ev=>{prefs.fsWord=+ev.target.value;applyFonts();savePrefs();});
$('#fsText').addEventListener('input',ev=>{prefs.fsText=+ev.target.value;applyFonts();savePrefs();});
function applyFonts(){
  document.documentElement.style.setProperty('--fs-word',prefs.fsWord+'px');
  document.documentElement.style.setProperty('--fs-text',prefs.fsText+'px');
}

/* ============================================================
   BOOT
   ============================================================ */

/* ============================================================
   MODULE FROM THE REPO (data/module.SQLite3.gz)
   ============================================================ */
async function gunzipBytes(bytes){
  const st=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(st).arrayBuffer());
}
async function loadModuleAuto(){
  const saved=await idbGet('module');
  if(saved){await initModule(saved);return true;}
  const r=await fetch('data/module.SQLite3.gz');
  if(!r.ok)return false;
  const bytes=await gunzipBytes(new Uint8Array(await r.arrayBuffer()));
  await initModule(bytes);
  await idbSet('module',bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  return true;
}

/* ---------- github settings dialog ---------- */
function openGhDialog(){
  const c=ghCfg();
  $('#ghOwner').value=c.owner||'';$('#ghRepo').value=c.repo||'';$('#ghBranch').value=c.branch||'main';$('#ghToken').value=c.token||'';
  $('#ghDlg').showModal();
}
$('#btnGh').onclick=openGhDialog;
$('#ghShow').onclick=()=>{const i=$('#ghToken');i.type=i.type==='password'?'text':'password';$('#ghShow').textContent=i.type==='password'?'הצג טוקן':'הסתר טוקן';};
$('#ghCancel').onclick=()=>$('#ghDlg').close();
$('#ghSave').onclick=async()=>{
  const c={owner:$('#ghOwner').value.trim(),repo:$('#ghRepo').value.trim(),branch:$('#ghBranch').value.trim()||'main',token:$('#ghToken').value.replace(/[^\x21-\x7E]/g,'')};
  if(c.token&&!/^(github_pat_|ghp_|gho_|ghu_|ghs_)/.test(c.token))toast('שימו לב: הטוקן אמור להתחיל ב־github_pat_ — ייתכן שהודבק משהו אחר',6000);
  try{localStorage.setItem(LS_GH,JSON.stringify(c));}catch(e){}
  $('#ghDlg').close();
  remoteSha=null;
  await syncNow();
};
$('#btnSync').onclick=()=>syncNow();
$('#btnUpdateApp').onclick=async()=>{
  try{const rg=await navigator.serviceWorker.getRegistration();if(rg)await rg.update();}catch(e){}
  const ks=await caches.keys();await Promise.all(ks.map(k=>caches.delete(k)));
  location.reload();
};
addEventListener('online',()=>{try{if(localStorage.getItem('ozar_dirty'))pushNow();else syncNow(true);}catch(e){}});

(async function boot(){
  loadPrefs();
  $('#fsWord').value=prefs.fsWord; $('#fsText').value=prefs.fsText;
  $('#sortSel').value=prefs.sort;
  applyFonts();
  initStorage();
  await loadLocal();
  render();
  $('#stMsg').textContent='טוען מודול…';
  try{await loadModuleAuto();}catch(e){console.error(e);}
  $('#stMsg').textContent='';
  if(!db)$('#setupCard').classList.remove('hidden');
  render();
  await syncNow(true);
  if(db&&entries.length){
    reconcileEntries();
    if(entries.some(e=>!e.w)){
      $('#stMsg').textContent='מזהה מילים להערות חדשות…';
      await new Promise(r=>setTimeout(r,50));
      const n=autoResolveAll();
      $('#stMsg').textContent='';
      if(n)toast(`זוהו אוטומטית ${n} מילים — המסומנות «לא בטוח» מחכות לאישור`,6000);
    }
  }
  render();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(console.error);
})();
