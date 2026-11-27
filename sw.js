// Ponto Suelo — service worker: abre o app sem internet e envia as batidas guardadas.
var VERSAO = 'ponto-v2';
var ARQUIVOS = ['./', 'index.html', 'fila.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];
importScripts('fila.js');

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSAO).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSAO; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Arquivos do app: tenta a versão nova rapidinho; se a internet estiver ruim, abre a guardada.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSAO).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (guardado) {
      var rede = fetch(req).then(function (r) { if (r && r.ok) cache.put(req, r.clone()); return r; });
      if (!guardado) return rede;
      return Promise.race([rede.catch(function () { return guardado; }),
        new Promise(function (ok) { setTimeout(function () { ok(guardado); }, 3000); })]);
    });
  }));
});

// Android: quando o celular pega internet, envia sozinho mesmo com o app fechado
self.addEventListener('sync', function (e) {
  if (e.tag === 'enviar-fila') e.waitUntil(enviarFila(avisarPaginas));
});

function avisarPaginas(ev) {
  return self.clients.matchAll().then(function (cs) {
    cs.forEach(function (c) { c.postMessage({ fila: true, tipo: ev.tipo, r: ev.r }); });
  });
}
