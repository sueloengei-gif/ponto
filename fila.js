// Ponto Suelo — fila de batidas feitas sem internet.
// Usado pela página e pelo service worker (que envia em segundo plano no Android).
var API_PONTO = 'https://script.google.com/macros/s/AKfycbwvnwfOdP58hELvMqu00oei99onusOpFrM1VhnuWvdjDEVI9oG_1maJ-in5f-Rf19lv9Q/exec';

function dbAbrir() {
  return new Promise(function (ok, falha) {
    var r = indexedDB.open('ponto-suelo', 1);
    r.onupgradeneeded = function () { r.result.createObjectStore('fila', { keyPath: 'id' }); };
    r.onsuccess = function () { ok(r.result); };
    r.onerror = function () { falha(r.error); };
  });
}
function dbFazer(modo, fn) {
  return dbAbrir().then(function (db) {
    return new Promise(function (ok, falha) {
      var tx = db.transaction('fila', modo), st = tx.objectStore('fila'), res;
      var req = fn(st);
      if (req) req.onsuccess = function () { res = req.result; };
      tx.oncomplete = function () { db.close(); ok(res); };
      tx.onerror = function () { db.close(); falha(tx.error); };
    });
  });
}
function filaTodos() { return dbFazer('readonly', function (st) { return st.getAll(); }).then(function (l) { return (l || []).sort(function (a, b) { return a.p.quandoCel - b.p.quandoCel; }); }); }
function filaGuardar(item) { return dbFazer('readwrite', function (st) { return st.put(item); }); }
function filaApagar(id) { return dbFazer('readwrite', function (st) { return st.delete(id); }); }

// Chama a planilha. Erro de rede => e.rede = true (a batida fica guardada e tenta de novo depois).
function apiPonto(acao, corpo, ms) {
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var t = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 30000) : null;
  var b = Object.assign({ acao: acao }, corpo || {});
  return fetch(API_PONTO, { method: 'POST', body: JSON.stringify(b), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { return r.json(); }, function () { var e = new Error('Sem internet.'); e.rede = true; throw e; })
    .then(function (r) {
      if (t) clearTimeout(t);
      if (!r.ok) { var e = new Error(r.erro || 'Erro no servidor.'); e.servidor = true; throw e; }
      return r.dados;
    }, function (e) { if (t) clearTimeout(t); if (!e.rede && !e.servidor) { e = new Error('Sem internet.'); e.rede = true; } throw e; });
}

// Envia tudo que está guardado. avisar(evento) é chamado a cada batida enviada ou recusada.
var enviandoFila = false;
function enviarFila(avisar) {
  if (enviandoFila) return Promise.resolve();
  enviandoFila = true;
  avisar = avisar || function () {};
  return filaTodos().then(function (lista) {
    var i = 0;
    function proxima() {
      if (i >= lista.length) return;
      var item = lista[i++];
      var p = Object.assign({}, item.p, { offline: true, agoraCel: Date.now() });
      return apiPonto('registrar', { p: p }, 60000).then(function (r) {
        return filaApagar(item.id).then(function () { avisar({ tipo: 'enviada', item: item, r: r }); return proxima(); });
      }, function (e) {
        if (e.rede) return; // sem sinal: para e tenta mais tarde
        item.erro = e.message;
        return filaGuardar(item).then(function () { avisar({ tipo: 'recusada', item: item, erro: e.message }); return proxima(); });
      });
    }
    return proxima();
  }).then(function () { enviandoFila = false; }, function () { enviandoFila = false; });
}
