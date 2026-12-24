/* Offline shell. Bump VERSION when the app files change. */
const VERSION='ozar-v3';
const SHELL=['./','index.html','app.js','sql-wasm.js','sql-wasm.wasm','manifest.webmanifest','icon-192.png','icon-512.png','data/module.SQLite3.gz'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;   // GitHub API etc. go straight to the network
  if(u.pathname.endsWith('/data/entries.json')){                       // dictionary: network first, cache as fallback
    e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(VERSION).then(c=>c.put('data/entries.json',cp));return r;})
      .catch(()=>caches.match('data/entries.json')));
    return;
  }
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(hit=>hit||fetch(e.request)));
});
