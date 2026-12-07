const VERSAO_CACHE = "otaku-no-bafo-v2";
const CACHE_ESTATICO = `otaku-static-${VERSAO_CACHE}`;
const CACHE_ARTES = "otaku-artes-v1";

const MAX_ARTES_EM_CACHE = 400;
const ARTE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const ARQUIVOS_ESTATICOS = [
  "./",
  "./index.html",
  "./js/app.js",
  "./data/catalogo.json"
];

const HOSTS_IGNORADOS = [
  "firestore.googleapis.com",
  "firebaseio.com",
  "googleapis.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "discord.com",
  "discordapp.com"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_ESTATICO).then((cache) => cache.addAll(ARQUIVOS_ESTATICOS))
  );
  if (!self.registration.active) {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const nomes = await caches.keys();
      await Promise.all(
        nomes
          .filter((nome) => nome.startsWith("otaku-static-") && nome !== CACHE_ESTATICO)
          .map((nome) => caches.delete(nome))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.tipo === "ATIVAR_NOVA_VERSAO") {
    self.skipWaiting();
  }
});

function ehRequisicaoIgnorada(url) {
  if (HOSTS_IGNORADOS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) {
    return true;
  }
  if (url.pathname.endsWith("/sw.js")) {
    return true;
  }
  return false;
}

function ehImagemDeCarta(url) {
  return /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(url.pathname);
}

function ehArquivoDeCodigoOuDados(url) {
  return /\.(js|mjs|json|css|html)$/i.test(url.pathname);
}

async function apararCacheArtes(cache) {
  const chaves = await cache.keys();
  const excedente = chaves.length - MAX_ARTES_EM_CACHE;
  if (excedente <= 0) return;
  await Promise.all(chaves.slice(0, excedente).map((req) => cache.delete(req)));
}

async function buscarArteComCache(event, request, url) {
  const cache = await caches.open(CACHE_ARTES);
  const chave = url.origin + url.pathname;
  const guardada = await cache.match(chave);

  if (guardada) {
    const salvoEm = Number(guardada.headers.get("x-sw-saved-at")) || 0;
    if (Date.now() - salvoEm < ARTE_TTL_MS) {
      return guardada;
    }
  }

  try {
    const resposta = await fetch(request);
    if (resposta && resposta.ok && (resposta.type === "basic" || resposta.type === "cors")) {
      const headers = new Headers(resposta.headers);
      headers.set("x-sw-saved-at", String(Date.now()));
      const blob = await resposta.clone().blob();
      const copia = new Response(blob, {
        status: resposta.status,
        statusText: resposta.statusText,
        headers
      });
      event.waitUntil(cache.put(chave, copia).then(() => apararCacheArtes(cache)));
    }
    return resposta;
  } catch (err) {
    if (guardada) return guardada;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (ehRequisicaoIgnorada(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copia = res.clone();
          caches.open(CACHE_ESTATICO).then((cache) => cache.put("./index.html", copia)).catch(() => {});
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_ESTATICO);
          return (await cache.match("./index.html")) || Response.error();
        })
    );
    return;
  }

  if (ehImagemDeCarta(url)) {
    event.respondWith(buscarArteComCache(event, request, url));
    return;
  }

  if (url.origin === self.location.origin) {
    if (ehArquivoDeCodigoOuDados(url)) {
      event.respondWith(
        (async () => {
          const cache = await caches.open(CACHE_ESTATICO);
          try {
            const resposta = await fetch(request);
            if (resposta && resposta.ok && resposta.type === "basic") {
              cache.put(request, resposta.clone()).catch(() => {});
            }
            return resposta;
          } catch (err) {
            const emCache = await cache.match(request);
            if (emCache) return emCache;
            throw err;
          }
        })()
      );
      return;
    }

    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_ESTATICO);
        const emCache = await cache.match(request);
        if (emCache) return emCache;
        const resposta = await fetch(request);
        if (resposta && resposta.ok && resposta.type === "basic") {
          cache.put(request, resposta.clone()).catch(() => {});
        }
        return resposta;
      })()
    );
  }
});