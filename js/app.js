import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  runTransaction,
  serverTimestamp,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const UMA_HORA_MS = 60 * 60 * 1000;
const TRINTA_MINUTOS_MS = 30 * 60 * 1000;
const CACHE_CATALOGO_KEY = "otaku_bafo_catalogo_local_v1";
const TTL_TROCAS_MS = 60 * 1000;
const TTL_BUSCA_JOGADOR_MS = 45 * 1000;

const PRECO_PACOTE_CLASSICO = 130;
const PRECO_PACOTE_PREMIUM = 350;
const LANCE_INCREMENTO_MINIMO = 10;

const EMAILS_SEM_LIMITE = new Set([
  "cristianerlon@gmail.com"
]);

function ehContaSemLimite() {
  const email = (usuarioAtual?.email || perfilAtual?.email || "").trim().toLowerCase();
  return Boolean(email && EMAILS_SEM_LIMITE.has(email));
}

const SLOTS_TIME_DEF = [
  { key: "atacante1", titulo: "Slot 1 • Atacante", classe: "atacante", icone: "⚔️" },
  { key: "atacante2", titulo: "Slot 2 • Atacante", classe: "atacante", icone: "⚔️" },
  { key: "defensor1", titulo: "Slot 3 • Defensor", classe: "defensor", icone: "🛡️" },
  { key: "defensor2", titulo: "Slot 4 • Defensor", classe: "defensor", icone: "🛡️" },
  { key: "suporte1", titulo: "Slot 5 • Suporte", classe: "suporte", icone: "✨" },
  { key: "suporte2", titulo: "Slot 6 • Suporte", classe: "suporte", icone: "✨" }
];

const CLASSES_INFO = {
  atacante: {
    label: "Atacante",
    icone: "⚔️",
    baseMin: 8,
    baseMax: 24,
    descricao: "Alto potencial de picos; ganha bônus quando há dupla da classe no time."
  },
  defensor: {
    label: "Defensor",
    icone: "🛡️",
    baseMin: 11,
    baseMax: 19,
    descricao: "Geração estável e consistente a cada hora com menor variação."
  },
  suporte: {
    label: "Suporte",
    icone: "✨",
    baseMin: 9,
    baseMax: 22,
    descricao: "Aumenta a chance máxima de sorteios altos e fortalece sinergias da equipe."
  }
};

const CATALOGO_RESERVA = [
  {
    id: "ani_40",
    anime: "ONE PIECE",
    personagem: "Luffy Monkey",
    raridade: "protagonista",
    classe: "atacante",
    pesoClassico: 8,
    pesoPremium: 20,
    hue: 45,
    imagem: "./assets/cards/ani_40.png"
  },
  {
    id: "ani_17",
    anime: "Naruto",
    personagem: "Naruto Uzumaki",
    raridade: "protagonista",
    classe: "atacante",
    pesoClassico: 8,
    pesoPremium: 20,
    hue: 28,
    imagem: "./assets/cards/ani_17.png"
  },
  {
    id: "ani_176754",
    anime: "Frieren: Beyond Journey’s End",
    personagem: "Frieren",
    raridade: "protagonista",
    classe: "suporte",
    pesoClassico: 10,
    pesoPremium: 22,
    hue: 200,
    imagem: "./assets/cards/ani_176754.png"
  }
];

const ALIAS_ID_CATALOGO = {
  luffy: "ani_40",
  "monkey d. luffy": "ani_40",
  naruto: "ani_17",
  "naruto uzumaki": "ani_17",
  frieren: "ani_176754"
};

function criarBotaoDiscordHtml(extraStyle = "") {
  return `
    <button
      type="button"
      class="btn w sm btn-discord-convite"
      style="background:#5865F2;color:#ffffff;border-color:#171526;${extraStyle}"
      title="Entrar na comunidade do Discord"
    >
      <svg width="16" height="16" viewBox="0 0 127.14 96.36" fill="currentColor" aria-hidden="true">
        <path d="M107.7,8.07A105.15,105.15,0,0,0,81.47,0a72.06,72.06,0,0,0-3.36,6.83A97.68,97.68,0,0,0,49,6.83,72.37,72.37,0,0,0,45.64,0,105.89,105.89,0,0,0,19.39,8.09C2.79,32.65-1.71,56.6.54,80.21h0A105.73,105.73,0,0,0,32.71,96.36,77.7,77.7,0,0,0,39.6,85.25a68.42,68.42,0,0,1-10.85-5.18c.91-.66,1.8-1.34,2.66-2a75.57,75.57,0,0,0,64.32,0c.87.71,1.76,1.39,2.66,2a68.68,68.68,0,0,1-10.87,5.19,77,77,0,0,0,6.89,11.1A105.25,105.25,0,0,0,126.6,80.22h0C129.24,52.84,122.09,29.11,107.7,8.07ZM42.45,65.69C36.18,65.69,31,60,31,53s5-12.74,11.43-12.74S54,46,53.89,53,48.84,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.25,60,73.25,53s5-12.74,11.44-12.74S96.23,46,96.12,53,91.08,65.69,84.69,65.69Z"/>
      </svg>
      <span>Discord</span>
    </button>
  `;
}

function normalizarUsuarioDiscord(valor = "") {
  return String(valor || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/\s+/g, "");
}

function obterDiscordVinculadoAtual() {
  return String(perfilAtual?.discordUsername || perfilAtual?.discordId || "").trim();
}

async function vincularContaDiscordNoSite() {
  if (!usuarioAtual || !perfilAtual) return;

  const jaVinculado = obterDiscordVinculadoAtual();
  if (jaVinculado) {
    mostrarToast(`Sua conta já está vinculada ao Discord (${jaVinculado}) e não pode ser alterada.`);
    return;
  }

  const input = document.getElementById("input-discord-usuario");
  const bruto = normalizarUsuarioDiscord(input?.value || "");
  if (!bruto || bruto.length < 2 || bruto.length > 37) {
    mostrarToast("Informe um usuário ou ID válido do Discord (ex.: Devran_11).");
    return;
  }

  const lower = bruto.toLowerCase();
  const ehIdNumerico = /^\d{17,20}$/.test(bruto);

  const btn = document.getElementById("btn-confirmar-vinculo-discord");
  if (btn) btn.disabled = true;

  try {
    const snapPorLower = await getDocs(
      query(collection(db, "users"), where("discordUsernameLower", "==", lower))
    );
    const emUsoPorOutro = snapPorLower.docs.some((d) => d.id !== usuarioAtual.uid);
    if (emUsoPorOutro) {
      mostrarToast("Esse usuário do Discord já está vinculado a outra conta do jogo.");
      return;
    }

    if (ehIdNumerico) {
      const snapPorId = await getDocs(
        query(collection(db, "users"), where("discordId", "==", bruto))
      );
      if (snapPorId.docs.some((d) => d.id !== usuarioAtual.uid)) {
        mostrarToast("Esse ID do Discord já está vinculado a outra conta do jogo.");
        return;
      }
    }

    const agora = Date.now();
    const updates = {
      discordUsername: bruto,
      discordUsernameLower: lower,
      discordVinculadoEm: agora
    };
    if (ehIdNumerico) {
      updates.discordId = bruto;
    }

    await runTransaction(db, async (tx) => {
      const userRef = doc(db, "users", usuarioAtual.uid);
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error("Perfil do jogador não encontrado.");
      const dados = snap.data() || {};
      if (dados.discordUsername || dados.discordId) {
        throw new Error("Sua conta já possui um Discord vinculado e não pode ser alterada.");
      }
      tx.update(userRef, updates);
    });

    Object.assign(perfilAtual, updates);
    mostrarToast(`Discord (${bruto}) vinculado com sucesso! Agora você pode usar !buy e !drop no Discord.`);
    render();
  } catch (err) {
    console.error("Erro ao vincular Discord:", err);
    mostrarToast(err?.message || "Não foi possível vincular sua conta do Discord.");
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderPainelVinculoDiscord() {
  const vinculado = obterDiscordVinculadoAtual();
  const qtdClassicos = Math.max(0, Number(perfilAtual?.pacotesClassicos || 0));
  const qtdPremiuns = Math.max(0, Number(perfilAtual?.pacotesPremiuns || 0));

  return `
    <div class="panel" id="painel-vinculo-discord" style="border-color:#5865F2">
      <div class="row" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
        <h2 style="font-size:20px;margin:0">🔗 Vincular Conta do Discord</h2>
        <span class="sp"></span>
        ${
          vinculado
            ? `<span class="tag" style="background:#5865F2;color:#fff">Vinculado: ${vinculado}</span>`
            : `<span class="tag">Vínculo único por conta</span>`
        }
      </div>

      ${
        vinculado
          ? `
            <p class="sub" style="margin-bottom:8px">
              Sua conta do jogo está vinculada permanentemente ao Discord <b>${vinculado}</b>.
              No servidor do Discord, você pode usar <b>!buy classico</b>, <b>!buy premium</b> e <b>!drop</b> para abrir pacotes sincronizados com sua conta.
            </p>
            <div class="row" style="gap:10px;flex-wrap:wrap">
              <span class="readonly-badge">📦 Pacotes Clássicos em estoque: <b>${qtdClassicos}</b></span>
              <span class="readonly-badge">👑 Pacotes Premium em estoque: <b>${qtdPremiuns}</b></span>
            </div>
          `
          : `
            <p class="sub" style="margin-bottom:10px">
              Cole seu usuário ou ID do Discord (ex.: <b>Devran_11</b>) para conectar ao bot do servidor.
              <b>Atenção:</b> a vinculação só pode ser feita <b>uma única vez</b> nesta conta.
            </p>
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <input
                id="input-discord-usuario"
                class="txt"
                type="text"
                maxlength="37"
                placeholder="Ex: Devran_11"
                style="max-width:260px"
              >
              <button
                type="button"
                class="btn"
                id="btn-confirmar-vinculo-discord"
                style="background:#5865F2;color:#ffffff"
              >
                Vincular Discord
              </button>
            </div>
          `
      }
    </div>
  `;
}

function vincularEventosDiscord(container = document) {
  container.querySelectorAll(".btn-discord-convite").forEach((btn) => {
    if (btn.dataset.discordBound === "1") return;
    btn.dataset.discordBound = "1";
    btn.addEventListener("click", () => {
      const painel = document.getElementById("painel-vinculo-discord");
      if (painel) {
        painel.scrollIntoView({ behavior: "smooth", block: "center" });
        const inp = document.getElementById("input-discord-usuario");
        if (inp) inp.focus();
      } else {
        mostrarToast("Entre na sua conta para vincular seu usuário do Discord.");
      }
    });
  });

  const btnConfirmar = container.querySelector("#btn-confirmar-vinculo-discord");
  if (btnConfirmar && btnConfirmar.dataset.bound !== "1") {
    btnConfirmar.dataset.bound = "1";
    btnConfirmar.addEventListener("click", vincularContaDiscordNoSite);
  }

  const inputDiscord = container.querySelector("#input-discord-usuario");
  if (inputDiscord && inputDiscord.dataset.bound !== "1") {
    inputDiscord.dataset.bound = "1";
    inputDiscord.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        vincularContaDiscordNoSite();
      }
    });
  }
}

function normalizarClasse(classe, characterId = "") {
  const c = String(classe || "").toLowerCase().trim();
  if (c === "atacante" || c === "atk" || c === "ataque" || c === "dps") return "atacante";
  if (c === "defensor" || c === "def" || c === "defesa" || c === "tank") return "defensor";
  if (c === "suporte" || c === "sup" || c === "support" || c === "heal") return "suporte";

  const id = String(characterId || "").toLowerCase();
  if (id.includes("luffy") || id.includes("naruto") || id.includes("ichigo") || id.includes("goku")) {
    return "atacante";
  }
  if (id.includes("kobeni") || id.includes("shield") || id.includes("mash")) {
    return "defensor";
  }

  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 3;
  }
  if (hash === 0) return "atacante";
  if (hash === 1) return "defensor";
  return "suporte";
}

function criarTimeSlotsVazio() {
  return {
    atacante1: null,
    atacante2: null,
    defensor1: null,
    defensor2: null,
    suporte1: null,
    suporte2: null
  };
}

function obterTimeSlots(perfil = perfilAtual) {
  const base = criarTimeSlotsVazio();
  const bruto = perfil?.timeSlots;
  if (bruto && typeof bruto === "object") {
    for (const def of SLOTS_TIME_DEF) {
      if (typeof bruto[def.key] === "string" && bruto[def.key].trim()) {
        base[def.key] = bruto[def.key].trim();
      }
    }
    return base;
  }

  if (Array.isArray(perfil?.vitrineIds)) {
    perfil.vitrineIds.slice(0, 6).forEach((id, idx) => {
      if (SLOTS_TIME_DEF[idx] && typeof id === "string" && id.trim()) {
        base[SLOTS_TIME_DEF[idx].key] = id.trim();
      }
    });
  }
  return base;
}

function obterIdsNoTime(perfil = perfilAtual) {
  const slots = obterTimeSlots(perfil);
  return new Set(Object.values(slots).filter(Boolean));
}

function resolverImagemLocalCatalogo(imgUrl = "", charId = "", personagem = "", anime = "") {
  const raw = String(imgUrl || "").trim();
  const idNorm = normalizarBuscaCatalogo(charId);
  const aliasId = ALIAS_ID_CATALOGO[idNorm] || idNorm;
  if (aliasId) {
    const porId = CATALOGO.find((item) => normalizarBuscaCatalogo(item.id) === aliasId);
    if (porId?.imagem) return porId.imagem;
  }
  const nomeNorm = normalizarBuscaCatalogo(personagem);
  const animeNorm = normalizarBuscaCatalogo(anime && anime !== "Anime" ? anime : "");
  if (nomeNorm) {
    const aliasNome = ALIAS_ID_CATALOGO[nomeNorm];
    if (aliasNome) {
      const porAlias = CATALOGO.find((item) => normalizarBuscaCatalogo(item.id) === aliasNome);
      if (porAlias?.imagem) return porAlias.imagem;
    }
    if (animeNorm) {
      const porNomeEAnime = CATALOGO.find(
        (item) =>
          normalizarBuscaCatalogo(item.personagem) === nomeNorm &&
          normalizarBuscaCatalogo(item.anime) === animeNorm
      );
      if (porNomeEAnime?.imagem) return porNomeEAnime.imagem;
    }
    const porNome = CATALOGO.find((item) => normalizarBuscaCatalogo(item.personagem) === nomeNorm);
    if (porNome?.imagem) return porNome.imagem;
  }
  if (raw.startsWith("./assets/")) return raw;
  if (!raw || raw.startsWith("http://") || raw.startsWith("https://")) {
    return "";
  }
  return raw;
}

let catalogoCarregadoNestaSessao = false;

async function carregarCatalogoAmplo(forcarRede = false) {
  if (!forcarRede && catalogoCarregadoNestaSessao && Array.isArray(CATALOGO) && CATALOGO.length > 0) {
    return;
  }

  try {
    const cachedRaw = sessionStorage.getItem(CACHE_CATALOGO_KEY);
    if (!forcarRede && cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        CATALOGO = parsed.map((item) => ({
          ...item,
          classe: normalizarClasse(item.classe, item.id)
        }));
        catalogoCarregadoNestaSessao = true;
        return;
      }
    }
  } catch (_) {}

  try {
    const resp = await fetch("./data/catalogo.json", { cache: "default" });
    if (resp.ok) {
      const dados = await resp.json();
      if (Array.isArray(dados) && dados.length > 0) {
        const validos = dados.filter((item) => item && item.id && item.personagem && item.imagem);
        const mapa = new Map();
        validos.forEach((item) => {
          mapa.set(item.id, {
            ...item,
            imagem: resolverImagemLocalCatalogo(item.imagem, item.id) || item.imagem,
            classe: normalizarClasse(item.classe, item.id)
          });
        });
        CATALOGO = Array.from(mapa.values());
        catalogoCarregadoNestaSessao = true;
        try {
          sessionStorage.setItem(CACHE_CATALOGO_KEY, JSON.stringify(CATALOGO));
        } catch (_) {}
        if (CATALOGO.length > 0) return;
      }
    }
  } catch (err) {
    console.warn("Não foi possível ler ./data/catalogo.json, usando cache/reserva:", err);
  }

  CATALOGO = [...CATALOGO_RESERVA];
  catalogoCarregadoNestaSessao = true;
}

let CATALOGO = [...CATALOGO_RESERVA];
let usuarioAtual = null;
let perfilAtual = null;
let minhasCartas = [];
let jogadorAlvo = null;
let cartasAlvo = [];
let ofertadasIds = new Set();
let solicitadasIds = new Set();
let contrapropostaOrigemId = null;
let trocasRecebidas = [];
let trocasEnviadas = [];
let ultimaAtualizacaoTrocas = 0;
let abaTrocas = "proposta";
let carregandoSessao = false;
let limpezaEstadoSessaoFeita = false;
let slotAtivoSelecao = null;
let filtroClasseSlot = "todas";
let ordenacaoEstrelasSlot = "padrao";
let filtroAnimeColecao = "todos";
let filtroBordaColecao = "todas";
let buscaTextoColecao = "";
let ultimoResultadoColeta = null;
let perfilConsultado = null;
let cartasPerfilConsultado = [];
let filtroAnimePerfil = "todos";
let filtroBordaPerfil = "todas";
let buscaTextoPerfil = "";
let duelosRecebidos = [];
let duelosEnviados = [];
let ultimaAtualizacaoDuelos = 0;
let dueloAtivoEmVisualizacao = null;
let ultimoResultadoDuelo = null;
let duelandoEmAndamento = false;
let leiloesAtivos = [];
let abaLeilao = "mural";
let cartaSelecionadaLeilaoId = "";
let lanceInicialInput = "50";
let duracaoHorasLeilao = "24";
let buscaLeilaoTexto = "";
let filtroBordaLeilao = "todas";
let acaoLeilaoEmAndamento = false;
let unsubPerfilTempoReal = null;
let unsubCartasTempoReal = null;
let unsubDuelosEnviadosTempoReal = null;
let unsubDuelosRecebidosTempoReal = null;
let unsubLeiloesTempoReal = null;
let abrindoPacoteEmAndamento = false;
const duelosConcluidosNotificados = new Set();

function pararListenersTempoReal() {
  for (const fn of [
    unsubPerfilTempoReal,
    unsubCartasTempoReal,
    unsubDuelosEnviadosTempoReal,
    unsubDuelosRecebidosTempoReal,
    unsubLeiloesTempoReal
  ]) {
    if (typeof fn === "function") {
      try {
        fn();
      } catch (_) {}
    }
  }
  unsubPerfilTempoReal = null;
  unsubCartasTempoReal = null;
  unsubDuelosEnviadosTempoReal = null;
  unsubDuelosRecebidosTempoReal = null;
  unsubLeiloesTempoReal = null;
}

function obterCartasTimeParaAnimacaoDuelo(duelo, lado) {
  if (!duelo) return [];
  const souFrom = duelo.fromUserId === usuarioAtual?.uid;
  const ehMeuLado = lado === "meu";

  const cardsSalvos = ehMeuLado
    ? (souFrom ? duelo.fromTeamCards : duelo.toTeamCards)
    : (souFrom ? duelo.toTeamCards : duelo.fromTeamCards);

  if (Array.isArray(cardsSalvos) && cardsSalvos.length > 0) {
    return cardsSalvos.slice(0, 6);
  }

  if (ehMeuLado && perfilAtual) {
    const slots = obterTimeSlots(perfilAtual);
    const doTime = SLOTS_TIME_DEF.map((def) => minhasCartas.find((c) => c.id === slots[def.key])).filter(Boolean);
    if (doTime.length > 0) return doTime.slice(0, 6);
  }

  const detalhes = ehMeuLado
    ? (souFrom ? duelo.fromRollDetails : duelo.toRollDetails)
    : (souFrom ? duelo.toRollDetails : duelo.fromRollDetails);

  if (Array.isArray(detalhes) && detalhes.length > 0) {
    return detalhes.slice(0, 6).map((d, idx) => {
      const cat = localizarCatalogoCard({ personagem: d.personagem });
      return {
        id: `anim-${lado}-${idx}`,
        characterId: cat?.id || "",
        personagem: d.personagem || cat?.personagem || "Carta",
        anime: cat?.anime || "Anime",
        classe: cat?.classe || "atacante",
        borda: Math.min(3, Math.max(1, Number(d.estrelas) || 1)),
        print: 1,
        imagem: cat?.imagem || "",
        hue: cat?.hue || 42
      };
    });
  }

  return [];
}

function abrirModalAnimacaoDuelo(duelo) {
  const modal = document.getElementById("modal");
  if (!modal || !duelo || !usuarioAtual) return;

  const resultado = montarResultadoDeDueloConcluido(duelo);
  if (!resultado) return;

  const minhasCartasAnim = obterCartasTimeParaAnimacaoDuelo(duelo, "meu");
  const advCartasAnim = obterCartasTimeParaAnimacaoDuelo(duelo, "adv");

  const renderColunaCartas = (lista, lado) => {
    const itens = lista.length > 0 ? lista : Array.from({ length: 6 }, (_, i) => ({
      id: `placeholder-${lado}-${i}`,
      personagem: `Carta ${i + 1}`,
      anime: "Time",
      borda: 1,
      print: 1,
      hue: lado === "meu" ? 200 : 340
    }));
    return itens
      .map(
        (c, idx) => `
          <div class="duel-clash-card ${lado === "meu" ? "left" : "right"}" style="--delay:${(idx % 3) * 0.14}s">
            ${criarCardHtml(c)}
          </div>
        `
      )
      .join("");
  };

  modal.innerHTML = `
    <style>
      @keyframes duelClashLeft {
        0%, 100% { transform: translateX(0) rotate(-3deg) scale(1); }
        45% { transform: translateX(26px) rotate(6deg) scale(1.07); }
        55% { transform: translateX(18px) rotate(2deg) scale(1.04); }
      }
      @keyframes duelClashRight {
        0%, 100% { transform: translateX(0) rotate(3deg) scale(1); }
        45% { transform: translateX(-26px) rotate(-6deg) scale(1.07); }
        55% { transform: translateX(-18px) rotate(-2deg) scale(1.04); }
      }
      @keyframes duelSparkPulse {
        0%, 100% { transform: scale(0.92); filter: drop-shadow(0 0 6px #ffd23f); }
        50% { transform: scale(1.22); filter: drop-shadow(0 0 18px #ff4f8b); }
      }
      .duel-clash-stage {
        background: var(--paper, #fffdf7);
        border: 3px solid #171526;
        border-radius: 18px;
        box-shadow: 0 10px 0 #171526;
        padding: 20px;
        max-width: 860px;
        width: 94vw;
        color: #171526;
        text-align: center;
      }
      .duel-clash-arena {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        align-items: center;
        gap: 14px;
        margin: 16px 0;
      }
      .duel-clash-team {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        justify-items: center;
      }
      .duel-clash-card {
        transform-origin: center;
        width: 92px;
      }
      .duel-clash-card .card {
        width: 92px !important;
        min-height: 132px !important;
        font-size: 10px !important;
      }
      .duel-clash-card .art {
        height: 68px !important;
      }
      .duel-clash-card.left {
        animation: duelClashLeft 0.65s ease-in-out infinite;
        animation-delay: var(--delay, 0s);
      }
      .duel-clash-card.right {
        animation: duelClashRight 0.65s ease-in-out infinite;
        animation-delay: var(--delay, 0s);
      }
      .duel-clash-vs {
        font-weight: 900;
        font-size: 26px;
        color: #ff4f8b;
        animation: duelSparkPulse 0.65s ease-in-out infinite;
        user-select: none;
      }
      @media (max-width: 680px) {
        .duel-clash-arena {
          grid-template-columns: 1fr;
        }
        .duel-clash-card {
          width: 78px;
        }
        .duel-clash-card .card {
          width: 78px !important;
          min-height: 114px !important;
        }
      }
    </style>

    <div class="duel-clash-stage" id="duel-clash-modal-box">
      <div id="duel-fase-colisao">
        <span class="tag" style="background:#ffd23f;color:#171526">⚔️ DUELO EM ANDAMENTO</span>
        <h2 style="margin:10px 0 4px">Disputa de Times!</h2>
        <p class="sub" style="margin-bottom:8px">
          <b>Você (${perfilAtual?.nome || "Jogador"})</b> vs <b>${resultado.adversarioNome}</b>
        </p>

        <div class="duel-clash-arena">
          <div>
            <div style="font-weight:800;font-size:13px;margin-bottom:6px">Seu Time</div>
            <div class="duel-clash-team">${renderColunaCartas(minhasCartasAnim, "meu")}</div>
          </div>
          <div class="duel-clash-vs">⚡VS⚡</div>
          <div>
            <div style="font-weight:800;font-size:13px;margin-bottom:6px">${resultado.adversarioNome}</div>
            <div class="duel-clash-team">${renderColunaCartas(advCartasAnim, "adv")}</div>
          </div>
        </div>

        <p class="sub" style="margin:0;font-weight:700">Calculando rolagem das cartas...</p>
      </div>

      <div id="duel-fase-resultado" style="display:none">
        <span class="tag" style="background:${resultado.venceu ? "#22c55e" : "#ef4444"};color:#fff">
          ${resultado.venceu ? "🏆 VITÓRIA (+100 RYOUS)" : "💥 DERROTA (-50 RYOUS)"}
        </span>
        <h2 style="margin:10px 0 6px">
          ${resultado.venceu ? "Você venceu o duelo!" : "Você perdeu o duelo!"}
        </h2>
        ${
          resultado.desempateInfo
            ? `<p class="sub" style="font-weight:800;margin-bottom:10px">${resultado.desempateInfo}</p>`
            : ""
        }
        <div class="duel-scoreboard" style="text-align:left;margin-bottom:14px">
          <div class="duel-box ${resultado.venceu ? "win" : "lose"}">
            <b>Você (${perfilAtual?.nome || "Jogador"})</b>
            <div class="duel-score">${resultado.meuTotal} Ryous</div>
            <div class="slot-meta">
              ${
                resultado.meusDetalhes
                  .map((d) => `${d.personagem} (${"★".repeat(d.estrelas)}): +${d.ryous}`)
                  .join(" • ") || "Sem cartas"
              }
            </div>
          </div>
          <div class="vs">VS</div>
          <div class="duel-box ${!resultado.venceu ? "win" : "lose"}">
            <b>${resultado.adversarioNome} (ID: ${resultado.adversarioId})</b>
            <div class="duel-score">${resultado.advTotal} Ryous</div>
            <div class="slot-meta">
              ${
                resultado.advDetalhes
                  .map((d) => `${d.personagem} (${"★".repeat(d.estrelas)}): +${d.ryous}`)
                  .join(" • ") || "Sem cartas"
              }
            </div>
          </div>
        </div>

        <div class="row" style="justify-content:center;gap:10px">
          <button type="button" class="btn y" id="btn-fechar-modal-duelo">Continuar</button>
        </div>
      </div>
    </div>
  `;

  modal.classList.add("on", "flash");
  setTimeout(() => modal.classList.remove("flash"), 650);

  const timerRevelar = setTimeout(() => {
    const faseColisao = document.getElementById("duel-fase-colisao");
    const faseResultado = document.getElementById("duel-fase-resultado");
    if (faseColisao) faseColisao.style.display = "none";
    if (faseResultado) faseResultado.style.display = "block";
    mostrarToast(
      resultado.venceu
        ? `Vitória no duelo contra ${resultado.adversarioNome}! +100 Ryous!`
        : `Derrota no duelo contra ${resultado.adversarioNome}! -50 Ryous.`
    );
  }, 2400);

  const fecharModalDuelo = () => {
    clearTimeout(timerRevelar);
    modal.classList.remove("on");
    modal.innerHTML = "";
    modal.onclick = null;
  };

  document.getElementById("btn-fechar-modal-duelo")?.addEventListener("click", fecharModalDuelo);
  modal.onclick = (e) => {
    const box = document.getElementById("duel-clash-modal-box");
    if (box && !box.contains(e.target)) {
      fecharModalDuelo();
    }
  };
}

function iniciarListenersTempoReal(uid) {
  pararListenersTempoReal();
  if (!uid) return;

  for (const d of [...duelosEnviados, ...duelosRecebidos]) {
    if (d.status === "completed") {
      duelosConcluidosNotificados.add(d.id);
    }
  }

  const userRef = doc(db, "users", uid);
  unsubPerfilTempoReal = onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists() || !usuarioAtual || usuarioAtual.uid !== uid) return;
      const dados = snap.data() || {};
      if (!perfilAtual) {
        perfilAtual = { uid, ...dados };
      } else {
        Object.assign(perfilAtual, dados);
      }
      render();
    },
    (err) => {
      console.warn("Erro no listener em tempo real do perfil:", err);
    }
  );

  const qCartas = query(collection(db, "cards"), where("ownerId", "==", uid));
  unsubCartasTempoReal = onSnapshot(
    qCartas,
    (snap) => {
      if (!usuarioAtual || usuarioAtual.uid !== uid) return;
      minhasCartas = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          classe: normalizarClasse(data.classe, data.characterId)
        };
      });
      sincronizarCachePrintsComCartas(minhasCartas);
      render();
    },
    (err) => {
      console.warn("Erro no listener em tempo real das cartas:", err);
    }
  );

  const ordenarDesc = (a, b) => {
    const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number(a.createdAt || 0);
    const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number(b.createdAt || 0);
    return tb - ta;
  };

  let primeiraCargaEnviados = true;
  const qDuelosEnviados = query(collection(db, "duels"), where("fromUserId", "==", uid));
  unsubDuelosEnviadosTempoReal = onSnapshot(
    qDuelosEnviados,
    (snap) => {
      if (!usuarioAtual || usuarioAtual.uid !== uid) return;
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(ordenarDesc);
      duelosEnviados = lista;
      ultimaAtualizacaoDuelos = Date.now();

      for (const d of lista) {
        if (d.status === "completed") {
          if (primeiraCargaEnviados) {
            duelosConcluidosNotificados.add(d.id);
          } else if (!duelosConcluidosNotificados.has(d.id)) {
            duelosConcluidosNotificados.add(d.id);
            dueloAtivoEmVisualizacao = d;
            ultimoResultadoDuelo = montarResultadoDeDueloConcluido(d);
            abrirModalAnimacaoDuelo(d);
          }
        }
      }
      primeiraCargaEnviados = false;
      render();
    },
    (err) => {
      console.warn("Erro no listener em tempo real dos duelos enviados:", err);
    }
  );

  let primeiraCargaRecebidos = true;
  const qDuelosRecebidos = query(collection(db, "duels"), where("toUserId", "==", uid));
  unsubDuelosRecebidosTempoReal = onSnapshot(
    qDuelosRecebidos,
    (snap) => {
      if (!usuarioAtual || usuarioAtual.uid !== uid) return;
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(ordenarDesc);
      duelosRecebidos = lista;
      ultimaAtualizacaoDuelos = Date.now();

      for (const d of lista) {
        if (d.status === "completed") {
          if (primeiraCargaRecebidos) {
            duelosConcluidosNotificados.add(d.id);
          } else if (!duelosConcluidosNotificados.has(d.id)) {
            duelosConcluidosNotificados.add(d.id);
            dueloAtivoEmVisualizacao = d;
            ultimoResultadoDuelo = montarResultadoDeDueloConcluido(d);
            abrirModalAnimacaoDuelo(d);
          }
        }
      }
      primeiraCargaRecebidos = false;
      render();
    },
    (err) => {
      console.warn("Erro no listener em tempo real dos duelos recebidos:", err);
    }
  );

  const qLeiloes = query(collection(db, "auctions"), where("status", "==", "active"));
  unsubLeiloesTempoReal = onSnapshot(
    qLeiloes,
    (snap) => {
      if (!usuarioAtual) return;
      leiloesAtivos = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => Number(a.endsAt || 0) - Number(b.endsAt || 0));
      if (obterRotaAtual() === "leilao") {
        render();
      } else {
        renderNav(obterRotaAtual());
      }
    },
    (err) => {
      console.warn("Erro no listener em tempo real dos leilões:", err);
    }
  );
}

const ultimoPrintCache = new Map();
const fallbackImagemCache = new Map();
const cacheBuscaJogador = new Map();

function mostrarToast(msg) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add("on");
  clearTimeout(mostrarToast._timer);
  mostrarToast._timer = setTimeout(() => {
    toast.classList.remove("on");
  }, 2800);
}

function aplicarPlaceholdersEEnquadramentoAuth() {
  const loginIdentificador = document.getElementById("login-identificador");
  if (loginIdentificador) {
    loginIdentificador.placeholder = "jogador ou jogador@email.com";
  }

  const cadastroNome = document.getElementById("auth-nome");
  if (cadastroNome) {
    cadastroNome.placeholder = "jogador";
  }

  const cadastroEmail = document.getElementById("auth-email");
  if (cadastroEmail) {
    cadastroEmail.placeholder = "jogador@email.com";
  }

  const telaAuth = document.getElementById("tela-auth");
  if (telaAuth) {
    telaAuth.querySelectorAll("input[placeholder]").forEach((inp) => {
      const ph = inp.getAttribute("placeholder") || "";
      if (/cristian|christian|devran/i.test(ph)) {
        inp.setAttribute("placeholder", inp.type === "email" ? "jogador@email.com" : "jogador");
      }
    });
  }
}

function atualizarEnquadramentoVisual() {
  const dpr = window.devicePixelRatio || 1;
  const largura = window.innerWidth || document.documentElement.clientWidth || 0;
  const deveCompactarFundo = largura >= 1024 && dpr <= 1.1;

  let styleEl = document.getElementById("otaku-enquadramento-estilo");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "otaku-enquadramento-estilo";
    document.head.appendChild(styleEl);
  }

  if (deveCompactarFundo) {
    styleEl.textContent = `
      #topo-jogo,
      #app,
      #tela-auth {
        zoom: 1.25;
      }
      #app {
        max-width: 1080px !important;
        padding-top: 18px !important;
        padding-bottom: 24px !important;
      }
      .grid {
        gap: 16px !important;
      }
      .hero {
        padding: 20px 22px !important;
      }
      .panel {
        padding: 18px 20px !important;
      }
    `;
  } else {
    styleEl.textContent = `
      #app {
        max-width: 1140px !important;
      }
    `;
  }
}

window.copiarMeuId = function copiarMeuId() {
  if (!perfilAtual?.playerId) return;
  navigator.clipboard?.writeText(perfilAtual.playerId).catch(() => {});
  mostrarToast(`ID ${perfilAtual.playerId} copiado!`);
};

window.sairConta = async function sairConta() {
  try {
    await signOut(auth);
    window.location.hash = "#inicio";
  } catch (err) {
    console.error("Erro ao sair:", err);
    mostrarToast("Não foi possível sair da conta.");
  }
};

function gerarPlayerId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let codigo = "";
  for (let i = 0; i < 6; i++) {
    codigo += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return codigo;
}

function saudacaoPorHora() {
  const hora = new Date().getHours();
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}

function sortearClasseCarta(itemCatalogo = null) {
  if (itemCatalogo?.classe) {
    return normalizarClasse(itemCatalogo.classe, itemCatalogo.id);
  }
  const classes = ["atacante", "defensor", "suporte"];
  return classes[Math.floor(Math.random() * classes.length)];
}

function sortearBorda(tipoPacote) {
  const r = Math.random();

  if (tipoPacote === "premium") {
    if (r < 0.17) return 3;
    if (r < 0.55) return 2;
    return 1;
  }

  if (tipoPacote === "classico") {
    if (r < 0.07) return 3;
    if (r < 0.30) return 2;
    return 1;
  }

  if (r < 0.03) return 3;
  if (r < 0.18) return 2;
  return 1;
}

function sortearItemPonderado(itens, seletorPeso) {
  const total = itens.reduce((soma, item) => soma + seletorPeso(item), 0);
  if (total <= 0) {
    return itens[Math.floor(Math.random() * itens.length)];
  }
  let r = Math.random() * total;
  for (const item of itens) {
    r -= seletorPeso(item);
    if (r <= 0) return item;
  }
  return itens[itens.length - 1];
}

function sortearCartasPacote(tipoPacote, quantidade) {
  const idsNoPacote = new Set();
  const resultado = [];

  for (let i = 0; i < quantidade; i++) {
    let pool = CATALOGO.filter((item) => !idsNoPacote.has(item.id));
    if (pool.length === 0) pool = [...CATALOGO];

    const ponderados = pool.map((item) => {
      const pesoBase =
        tipoPacote === "premium"
          ? Number(item.pesoPremium) || 10
          : Number(item.pesoClassico) || 10;
      return {
        item,
        peso: Math.max(1, pesoBase)
      };
    });

    const escolhido = sortearItemPonderado(ponderados, (p) => p.peso).item;
    idsNoPacote.add(escolhido.id);

    resultado.push({
      base: escolhido,
      borda: sortearBorda(tipoPacote),
      classe: sortearClasseCarta(escolhido)
    });
  }

  return resultado;
}

function rolarIntervaloComVies(min, max, vies = 1) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (lo === hi) return lo;
  const u = Math.random();
  const curvo =
    vies >= 0
      ? Math.pow(u, 1 / (1 + vies * 0.45))
      : 1 - Math.pow(1 - u, 1 / (1 + Math.abs(vies) * 0.45));
  return Math.round(lo + (hi - lo) * curvo);
}

function calcularBonusDuplaSlot(slots, classeSlot) {
  const defsMesmaClasse = SLOTS_TIME_DEF.filter((d) => d.classe === classeSlot);
  if (defsMesmaClasse.length < 2) return 0;
  const preenchidos = defsMesmaClasse.filter((d) => Boolean(slots[d.key])).length;
  return preenchidos >= 2 ? 4 : 0;
}

function simularRolagemCartaNoSlot(carta, classeSlot, bonusExtra = 0) {
  const nivel = Math.min(3, Math.max(1, Number(carta?.borda) || 1));
  const classeCarta = normalizarClasse(carta?.classe, carta?.characterId);
  const infoSlot = CLASSES_INFO[classeSlot] || CLASSES_INFO.atacante;

  const multEstrela = nivel === 3 ? 1.55 : nivel === 2 ? 1.25 : 1.0;
  const afinidadeClasse = classeCarta === classeSlot ? 1.2 : 0.85;
  const fator = multEstrela * afinidadeClasse;

  const minRol = Math.max(1, Math.round(infoSlot.baseMin * fator + bonusExtra * 0.5));
  const maxRol = Math.max(minRol + 2, Math.round(infoSlot.baseMax * fator + bonusExtra));

  let vies = 0;
  if (classeSlot === "atacante") vies = 0.8;
  else if (classeSlot === "defensor") vies = -0.6;
  else if (classeSlot === "suporte") vies = 1.1;

  const ryous = rolarIntervaloComVies(minRol, maxRol, vies);
  const chanceMaximaPercent = Math.min(
    95,
    Math.round(nivel * 18 + (classeCarta === classeSlot ? 22 : 6) + bonusExtra * 3)
  );

  return {
    ryous,
    minRol,
    maxRol,
    faixa: `${minRol}–${maxRol}`,
    chanceMaximaPercent,
    afinidade: classeCarta === classeSlot ? "Sinergia (120%)" : "Fora da classe (85%)"
  };
}

function estimarPotencialCartaNoSlot(carta, classeSlot, bonusExtra = 0) {
  const sim = simularRolagemCartaNoSlot(carta, classeSlot, bonusExtra);
  return {
    ...sim,
    mediaEstimada: Math.round((sim.minRol + sim.maxRol) / 2)
  };
}

function calcularCiclosCompletosHora() {
  const agora = Date.now();
  const baseTempo = Number(perfilAtual?.ultimaColetaVitrine || perfilAtual?.criadoEm || agora);
  const decorrido = Math.max(0, agora - baseTempo);
  const ciclos = Math.floor(decorrido / UMA_HORA_MS);
  const restanteMs = ciclos > 0 ? 0 : Math.max(0, UMA_HORA_MS - (decorrido % UMA_HORA_MS));
  return { ciclos, restanteMs, decorrido };
}

function estimarFaixaTimePorHora() {
  const slots = obterTimeSlots(perfilAtual);
  let minTotal = 0;
  let maxTotal = 0;
  let escaladas = 0;

  for (const def of SLOTS_TIME_DEF) {
    const cardId = slots[def.key];
    if (!cardId) continue;
    const carta = minhasCartas.find((c) => c.id === cardId);
    if (!carta) continue;
    escaladas++;
    const bonusDupla = calcularBonusDuplaSlot(slots, def.classe);
    const est = estimarPotencialCartaNoSlot(carta, def.classe, bonusDupla);
    minTotal += est.minRol;
    maxTotal += est.maxRol;
  }

  return { minTotal, maxTotal, escaladas };
}

function formatarDuracao(ms) {
  const totalSeg = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSeg / 60);
  const seg = totalSeg % 60;
  return `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

function formatarTempoRestanteLeilao(endsAt) {
  const diff = Math.max(0, Number(endsAt || 0) - Date.now());
  if (diff <= 0) return "Tempo esgotado";
  const totalSeg = Math.floor(diff / 1000);
  const h = Math.floor(totalSeg / 3600);
  const m = Math.floor((totalSeg % 3600) / 60);
  const s = totalSeg % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${String(m).padStart(2, "0")}m:${String(s).padStart(2, "0")}s`;
}

function gerarImagemFallback(personagem, anime, cor = "#ffd23f") {
  const chave = `${personagem}|${anime}|${cor}`;
  if (fallbackImagemCache.has(chave)) {
    return fallbackImagemCache.get(chave);
  }

  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 420;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 300, 420);
  grad.addColorStop(0, "#1e293b");
  grad.addColorStop(1, "#090d16");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 300, 420);

  ctx.beginPath();
  ctx.arc(150, 165, 70, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();

  ctx.strokeStyle = cor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = cor;
  ctx.font = "bold 58px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText((personagem || "?").charAt(0).toUpperCase(), 150, 168);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 19px system-ui, sans-serif";
  ctx.fillText(personagem || "Personagem", 150, 275);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillText(anime || "Anime", 150, 302);

  const dataUrl = canvas.toDataURL("image/png");
  fallbackImagemCache.set(chave, dataUrl);
  return dataUrl;
}

function formatarPrint(printNum) {
  const num = Math.max(1, Number(printNum) || 1);
  return `#${String(num).padStart(2, "0")}`;
}

function normalizarBuscaCatalogo(texto = "") {
  return String(texto || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizarBuscaColecao(texto = "") {
  return normalizarBuscaCatalogo(texto);
}

function localizarCatalogoCard(carta = {}) {
  const rawId = normalizarBuscaCatalogo(carta.characterId || carta.id || "");
  const idBusca = ALIAS_ID_CATALOGO[rawId] || rawId;
  if (idBusca) {
    const porId = CATALOGO.find((item) => normalizarBuscaCatalogo(item.id) === idBusca);
    if (porId) return porId;
  }
  const nomeBusca = normalizarBuscaCatalogo(carta.personagem || "");
  if (!nomeBusca) return null;
  const aliasNome = ALIAS_ID_CATALOGO[nomeBusca];
  if (aliasNome) {
    const porAlias = CATALOGO.find((item) => normalizarBuscaCatalogo(item.id) === aliasNome);
    if (porAlias) return porAlias;
  }
  const animeBusca = normalizarBuscaCatalogo(carta.anime && carta.anime !== "Anime" ? carta.anime : "");
  if (animeBusca) {
    const porNomeEAnime = CATALOGO.find(
      (item) =>
        normalizarBuscaCatalogo(item.personagem) === nomeBusca &&
        normalizarBuscaCatalogo(item.anime) === animeBusca
    );
    if (porNomeEAnime) return porNomeEAnime;
  }
  return (
    CATALOGO.find((item) => normalizarBuscaCatalogo(item.personagem) === nomeBusca) ||
    CATALOGO.find((item) => normalizarBuscaCatalogo(item.personagem).includes(nomeBusca)) ||
    CATALOGO.find((item) => nomeBusca.includes(normalizarBuscaCatalogo(item.personagem))) ||
    null
  );
}

function obterAnimeResolvido(carta) {
  const catItem = localizarCatalogoCard(carta);
  if (carta?.anime && carta.anime !== "Anime") return String(carta.anime).trim();
  if (catItem?.anime) return String(catItem.anime).trim();
  return "Anime";
}

function obterPersonagemResolvido(carta) {
  const catItem = localizarCatalogoCard(carta);
  return String(carta?.personagem || catItem?.personagem || "Personagem").trim();
}

function serializarCartaParaTroca(carta) {
  const catalogoItem = localizarCatalogoCard(carta);
  return {
    id: carta.id,
    characterId: carta.characterId || catalogoItem?.id || "",
    personagem: carta.personagem || catalogoItem?.personagem || "Personagem",
    anime: carta.anime || catalogoItem?.anime || "Anime",
    raridade: carta.raridade || catalogoItem?.raridade || "comum",
    classe: normalizarClasse(carta.classe, carta.characterId || catalogoItem?.id),
    borda: Math.min(3, Math.max(1, Number(carta.borda) || 1)),
    print: Math.max(1, Number(carta.print) || 1),
    imagem: catalogoItem?.imagem || carta.imagem || "",
    hue: carta.hue || catalogoItem?.hue || 210
  };
}

function reconstruirCartasDeResumo(resumoLista = [], prefixo = "resumo") {
  if (!Array.isArray(resumoLista)) return [];
  return resumoLista.map((texto, idx) => {
    const str = String(texto || "");
    const matchPrint = str.match(/#(\d+)/);
    const printNum = matchPrint ? Number(matchPrint[1]) : 1;
    const nomeLimpo = str.replace(/\s*#\d+\s*$/, "").trim() || "Carta";
    const encontrado = localizarCatalogoCard({ personagem: nomeLimpo });
    return {
      id: `${prefixo}-${idx}-${nomeLimpo}`,
      characterId: encontrado?.id || "",
      personagem: encontrado?.personagem || nomeLimpo,
      anime: encontrado?.anime || "Anime",
      raridade: encontrado?.raridade || "comum",
      classe: encontrado?.classe || "atacante",
      borda: 1,
      print: printNum,
      imagem: encontrado?.imagem || "",
      hue: encontrado?.hue || 210
    };
  });
}

function criarCardHtml(carta, extraClasses = "") {
  const catalogoItem = localizarCatalogoCard(carta);
  const personagemFinal = carta.personagem || catalogoItem?.personagem || "Personagem";
  const animeFinal =
    carta.anime && carta.anime !== "Anime"
      ? carta.anime
      : catalogoItem?.anime || "Anime";
  const nivel = Math.min(3, Math.max(1, Number(carta.borda) || 1));
  const corBorda = nivel === 3 ? "#fde047" : nivel === 2 ? "#38bdf8" : "#94a3b8";
  const hue = carta.hue || catalogoItem?.hue || 210;
  const classeKey = normalizarClasse(carta.classe, carta.characterId || catalogoItem?.id);
  const classeInfo = CLASSES_INFO[classeKey] || CLASSES_INFO.atacante;
  const fallbackSrc = gerarImagemFallback(personagemFinal, animeFinal, corBorda);

  const imagemCatalogoLocal = resolverImagemLocalCatalogo(
    catalogoItem?.imagem,
    catalogoItem?.id || carta.characterId,
    catalogoItem?.personagem || personagemFinal,
    catalogoItem?.anime || animeFinal
  );
  const imagemCartaLocal = resolverImagemLocalCatalogo(
    carta.imagem,
    carta.characterId || catalogoItem?.id,
    personagemFinal,
    animeFinal
  );
  const imagemValida =
    imagemCatalogoLocal ||
    imagemCartaLocal ||
    (catalogoItem?.imagem && !catalogoItem.imagem.includes("anilist.co") && catalogoItem.imagem) ||
    (carta.imagem &&
      !carta.imagem.includes("placehold.co") &&
      !carta.imagem.includes("anilist.co") &&
      carta.imagem) ||
    fallbackSrc;

  const estrelas = "★".repeat(nivel);
  const printLabel = formatarPrint(carta.print);

  return `
    <div class="card r${nivel} ${extraClasses}" style="--h:${hue};--rc:${corBorda}" data-card-id="${carta.id}">
      <div class="card-class-badge" title="Classe: ${classeInfo.label}">${classeInfo.icone}</div>
      <div class="card-print-badge" title="Impressão da carta">${printLabel}</div>
      <div class="art">
        <img
          class="card-art-img"
          src="${imagemValida}"
          alt="${personagemFinal}"
          onerror="if(this.src!==this.dataset.fb){this.src=this.dataset.fb}"
          data-fb="${fallbackSrc}"
        >
      </div>
      <div class="card-footer">
        <div class="nm">${personagemFinal}</div>
        <div class="anime-sub">${animeFinal}</div>
        <div class="st">${estrelas}</div>
      </div>
    </div>
  `;
}

function abrirVisualizacaoCarta(carta) {
  const modal = document.getElementById("modal");
  if (!modal || !carta) return;

  modal.innerHTML = `
    <div id="card-preview-box" style="display:flex;flex-direction:column;align-items:center;gap:14px;max-width:92vw">
      <div style="transform:scale(1.38);transform-origin:center;margin:28px 0">
        ${criarCardHtml(carta, carta.inTrade || carta.inAuction ? "em-troca" : "")}
      </div>
      <span class="sub" style="color:#e2e8f0;font-size:13px;margin:0">Clique fora da carta para fechar</span>
    </div>
  `;

  modal.classList.add("on");
  modal.classList.remove("flash");

  const fecharPreview = () => {
    modal.classList.remove("on");
    modal.innerHTML = "";
    modal.onclick = null;
  };

  modal.onclick = (e) => {
    const previewBox = document.getElementById("card-preview-box");
    if (previewBox && !previewBox.contains(e.target)) {
      fecharPreview();
    }
  };
}

function vincularVisualizacaoCartas(container, listaCartas) {
  if (!container || !Array.isArray(listaCartas) || listaCartas.length === 0) return;
  const mapaCartas = new Map(listaCartas.map((c) => [String(c.id), c]));
  container.querySelectorAll(".card[data-card-id]").forEach((el) => {
    if (el.dataset.previewBound === "1") return;
    el.dataset.previewBound = "1";
    el.style.cursor = "zoom-in";
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const cardId = el.getAttribute("data-card-id");
      const carta = mapaCartas.get(String(cardId));
      if (carta) abrirVisualizacaoCarta(carta);
    });
  });
}

async function garantirPerfilUsuario(user, nomeInformado = "", snapExistente = null) {
  const userRef = doc(db, "users", user.uid);
  const snap = snapExistente || (await getDoc(userRef));

  const nomeFinal =
    nomeInformado ||
    user.displayName ||
    user.email?.split("@")[0] ||
    "Jogador";

  if (!snap.exists()) {
    const playerId = gerarPlayerId();

    const agora = Date.now();
    const novoPerfil = {
      uid: user.uid,
      nome: nomeFinal,
      nomeLower: nomeFinal.toLowerCase(),
      email: user.email || "",
      playerId,
      pontos: 250,
      vitrineIds: [],
      timeSlots: criarTimeSlotsVazio(),
      ultimaColetaVitrine: agora,
      ultimoResgateGratis: 0,
      pacotesClassicos: 0,
      pacotesPremiuns: 0,
      discordUsername: "",
      discordUsernameLower: "",
      discordId: "",
      discordVinculadoEm: 0,
      criadoEm: agora
    };

    await setDoc(userRef, novoPerfil);
    perfilAtual = novoPerfil;
    return novoPerfil;
  }

  const dados = snap.data();
  const updates = {};

  if (!dados.playerId) {
    updates.playerId = gerarPlayerId();
  }
  if (!dados.nomeLower && (dados.nome || nomeFinal)) {
    updates.nomeLower = String(dados.nome || nomeFinal).toLowerCase();
  }
  if (typeof dados.pontos !== "number") {
    updates.pontos = 250;
  }
  if (!Array.isArray(dados.vitrineIds)) {
    updates.vitrineIds = [];
  }
  if (!dados.timeSlots || typeof dados.timeSlots !== "object") {
    updates.timeSlots = obterTimeSlots(dados);
  }
  if (!dados.ultimaColetaVitrine) {
    updates.ultimaColetaVitrine = dados.criadoEm || Date.now();
  }
  if (typeof dados.pacotesClassicos !== "number") {
    updates.pacotesClassicos = 0;
  }
  if (typeof dados.pacotesPremiuns !== "number") {
    updates.pacotesPremiuns = 0;
  }
  if (typeof dados.discordUsername !== "string") {
    updates.discordUsername = "";
  }
  if (typeof dados.discordUsernameLower !== "string") {
    updates.discordUsernameLower = dados.discordUsername ? String(dados.discordUsername).trim().toLowerCase() : "";
  }

  if (Object.keys(updates).length > 0) {
    await updateDoc(userRef, updates);
  }

  perfilAtual = {
    uid: user.uid,
    ...dados,
    ...updates
  };
  return perfilAtual;
}

async function carregarTrocasUsuario(forcar = false) {
  if (!usuarioAtual) {
    trocasRecebidas = [];
    trocasEnviadas = [];
    ultimaAtualizacaoTrocas = 0;
    return;
  }

  const agora = Date.now();
  if (!forcar && ultimaAtualizacaoTrocas > 0 && agora - ultimaAtualizacaoTrocas < TTL_TROCAS_MS) {
    return;
  }

  const [snapRecebidas, snapEnviadas] = await Promise.all([
    getDocs(query(collection(db, "trades"), where("toUserId", "==", usuarioAtual.uid))),
    getDocs(query(collection(db, "trades"), where("fromUserId", "==", usuarioAtual.uid)))
  ]);

  const ordenarPorDataDesc = (a, b) => {
    const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number(a.createdAt || 0);
    const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number(b.createdAt || 0);
    return tb - ta;
  };

  trocasRecebidas = snapRecebidas.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort(ordenarPorDataDesc);

  trocasEnviadas = snapEnviadas.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort(ordenarPorDataDesc);

  ultimaAtualizacaoTrocas = Date.now();
}

async function sincronizarCachePrintsComCartas(cartas = []) {
  for (const c of cartas) {
    const cid = c?.characterId;
    const p = Number(c?.print) || 0;
    if (cid && p > (ultimoPrintCache.get(cid) ?? 0)) {
      ultimoPrintCache.set(cid, p);
    }
  }
}

async function carregarDadosJogo(opcoes = {}) {
  if (!usuarioAtual) return;

  const {
    incluirTrocas = false,
    forcarTrocas = false,
    atualizarAlvo = false
  } = opcoes;

  const [, userSnap, snapCartas] = await Promise.all([
    carregarCatalogoAmplo(),
    getDoc(doc(db, "users", usuarioAtual.uid)),
    getDocs(query(collection(db, "cards"), where("ownerId", "==", usuarioAtual.uid)))
  ]);

  await garantirPerfilUsuario(usuarioAtual, "", userSnap);

  minhasCartas = snapCartas.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      classe: normalizarClasse(data.classe, data.characterId)
    };
  });
  sincronizarCachePrintsComCartas(minhasCartas);

  if (!limpezaEstadoSessaoFeita) {
    limpezaEstadoSessaoFeita = true;
    const idsNoTime = obterIdsNoTime(perfilAtual);
    const slotsAtuais = obterTimeSlots(perfilAtual);
    let slotsAlterados = false;
    for (const def of SLOTS_TIME_DEF) {
      const cid = slotsAtuais[def.key];
      if (cid && !minhasCartas.some((c) => c.id === cid)) {
        slotsAtuais[def.key] = null;
        slotsAlterados = true;
      }
    }
    if (slotsAlterados) {
      perfilAtual.timeSlots = slotsAtuais;
      await updateDoc(doc(db, "users", usuarioAtual.uid), { timeSlots: slotsAtuais }).catch(() => {});
    }

    if (Array.isArray(perfilAtual.vitrineIds)) {
      const vitrineValida = perfilAtual.vitrineIds.filter(
        (id) => minhasCartas.some((c) => c.id === id) && !idsNoTime.has(id)
      );
      if (vitrineValida.length !== perfilAtual.vitrineIds.length) {
        perfilAtual.vitrineIds = vitrineValida;
        await updateDoc(doc(db, "users", usuarioAtual.uid), { vitrineIds: vitrineValida }).catch(() => {});
      }
    }
  }

  if (incluirTrocas || obterRotaAtual() === "trocas") {
    await carregarTrocasUsuario(forcarTrocas);
  }
  await carregarDuelosUsuario(forcarTrocas);

  if (atualizarAlvo && jogadorAlvo?.uid) {
    const qAlvo = query(collection(db, "cards"), where("ownerId", "==", jogadorAlvo.uid));
    const snapAlvo = await getDocs(qAlvo);
    cartasAlvo = snapAlvo.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  render();
}

async function atribuirCartaAoSlot(slotKey, cartaId) {
  if (!usuarioAtual || !perfilAtual) return;
  const def = SLOTS_TIME_DEF.find((s) => s.key === slotKey);
  if (!def) return;

  const slots = { ...obterTimeSlots(perfilAtual) };

  if (!cartaId) {
    slots[slotKey] = null;
  } else {
    const carta = minhasCartas.find((c) => c.id === cartaId);
    if (!carta) {
      mostrarToast("Carta não encontrada na sua coleção.");
      return;
    }
    if (carta.inTrade || carta.inAuction) {
      mostrarToast("Cartas em troca ou leilão não podem ser escaladas no time.");
      return;
    }
    for (const k of Object.keys(slots)) {
      if (slots[k] === cartaId) {
        slots[k] = null;
      }
    }
    slots[slotKey] = cartaId;
  }

  await updateDoc(doc(db, "users", usuarioAtual.uid), { timeSlots: slots });
  perfilAtual.timeSlots = slots;
  slotAtivoSelecao = null;
  mostrarToast(cartaId ? "Carta escalada no time!" : "Slot esvaziado.");
  render();
}

async function criarLeilaoCarta() {
  if (!usuarioAtual || !perfilAtual || acaoLeilaoEmAndamento) return;

  const carta = minhasCartas.find((c) => c.id === cartaSelecionadaLeilaoId);
  if (!carta) {
    mostrarToast("Selecione uma carta disponível da sua coleção.");
    return;
  }

  const slots = obterTimeSlots(perfilAtual);
  if (Object.values(slots).includes(carta.id)) {
    mostrarToast("Remova a carta do seu time antes de colocá-la em leilão.");
    return;
  }
  if (carta.inTrade || carta.inAuction) {
    mostrarToast("Esta carta já está bloqueada em troca ou leilão.");
    return;
  }

  const lanceInicial = Math.floor(Number(lanceInicialInput || 0));
  if (!Number.isFinite(lanceInicial) || lanceInicial < 10) {
    mostrarToast("O lance inicial deve ser de pelo menos 10 Ryous.");
    return;
  }

  const horas = Math.min(168, Math.max(1, Math.floor(Number(duracaoHorasLeilao) || 24)));
  const endsAt = Date.now() + horas * UMA_HORA_MS;

  acaoLeilaoEmAndamento = true;
  render();

  try {
    const leilaoRef = doc(collection(db, "auctions"));
    const cardRef = doc(db, "cards", carta.id);
    const snapshotCarta = serializarCartaParaTroca(carta);

    await runTransaction(db, async (tx) => {
      const cardSnap = await tx.get(cardRef);
      if (!cardSnap.exists()) throw new Error("Carta não encontrada.");
      const cDados = cardSnap.data();
      if (cDados.ownerId !== usuarioAtual.uid) throw new Error("Você não é o dono desta carta.");
      if (cDados.inTrade || cDados.inAuction) {
        throw new Error("Esta carta já está reservada em outra operação.");
      }

      tx.update(cardRef, { inAuction: true, auctionId: leilaoRef.id });
      tx.set(leilaoRef, {
        id: leilaoRef.id,
        cardId: carta.id,
        card: snapshotCarta,
        sellerUserId: usuarioAtual.uid,
        sellerPlayerId: perfilAtual.playerId || "---",
        sellerName: perfilAtual.nome || "Jogador",
        startingBid: lanceInicial,
        currentBid: 0,
        minNextBid: lanceInicial,
        highestBidderId: null,
        highestBidderPlayerId: null,
        highestBidderName: null,
        bidsCount: 0,
        endsAt,
        status: "active",
        createdAt: serverTimestamp()
      });
    });

    cartaSelecionadaLeilaoId = "";
    abaLeilao = "mural";
    mostrarToast(`"${snapshotCarta.personagem}" entrou no mural de leilões!`);
  } catch (err) {
    console.error("Erro ao criar leilão:", err);
    mostrarToast(err?.message || "Não foi possível criar o leilão.");
  } finally {
    acaoLeilaoEmAndamento = false;
    render();
  }
}

async function darLanceLeilao(auctionId, valorLanceBruto) {
  if (!usuarioAtual || !perfilAtual || acaoLeilaoEmAndamento) return;

  const valorLance = Math.floor(Number(valorLanceBruto || 0));
  if (!Number.isFinite(valorLance) || valorLance <= 0) {
    mostrarToast("Informe um valor de lance válido em Ryous.");
    return;
  }

  acaoLeilaoEmAndamento = true;
  render();

  try {
    await runTransaction(db, async (tx) => {
      const leilaoRef = doc(db, "auctions", auctionId);
      const compradorRef = doc(db, "users", usuarioAtual.uid);

      const [leilaoSnap, compradorSnap] = await Promise.all([
        tx.get(leilaoRef),
        tx.get(compradorRef)
      ]);

      if (!leilaoSnap.exists()) throw new Error("Leilão não encontrado.");
      const leilao = leilaoSnap.data();
      if (leilao.status !== "active") throw new Error("Este leilão já foi encerrado.");
      if (Date.now() >= Number(leilao.endsAt || 0)) {
        throw new Error("O tempo deste leilão já terminou.");
      }
      if (leilao.sellerUserId === usuarioAtual.uid) {
        throw new Error("Você não pode dar lance no seu próprio leilão.");
      }
      if (leilao.highestBidderId === usuarioAtual.uid) {
        throw new Error("Você já é o maior licitante deste leilão.");
      }

      const minimoExigido =
        Number(leilao.currentBid || 0) > 0
          ? Number(leilao.currentBid) + LANCE_INCREMENTO_MINIMO
          : Number(leilao.startingBid || 10);

      if (valorLance < minimoExigido) {
        throw new Error(`O lance mínimo atual é de ${minimoExigido} Ryous.`);
      }

      if (!compradorSnap.exists()) throw new Error("Perfil do comprador não encontrado.");
      const saldoComprador = Number(compradorSnap.data()?.pontos ?? 0);
      if (saldoComprador < valorLance && !ehContaSemLimite()) {
        throw new Error("Você não possui Ryous suficientes para este lance.");
      }

      const anteriorBidderId = leilao.highestBidderId || null;
      const anteriorBid = Number(leilao.currentBid || 0);
      let anteriorRef = null;
      let anteriorSnap = null;

      if (anteriorBidderId && anteriorBid > 0 && anteriorBidderId !== usuarioAtual.uid) {
        anteriorRef = doc(db, "users", anteriorBidderId);
        anteriorSnap = await tx.get(anteriorRef);
      }

      if (!ehContaSemLimite() || saldoComprador >= valorLance) {
        tx.update(compradorRef, { pontos: Math.max(0, saldoComprador - valorLance) });
      }

      if (anteriorRef && anteriorSnap?.exists()) {
        const saldoAnterior = Number(anteriorSnap.data()?.pontos ?? 0);
        tx.update(anteriorRef, { pontos: saldoAnterior + anteriorBid });
      }

      tx.update(leilaoRef, {
        currentBid: valorLance,
        minNextBid: valorLance + LANCE_INCREMENTO_MINIMO,
        highestBidderId: usuarioAtual.uid,
        highestBidderPlayerId: perfilAtual.playerId || "---",
        highestBidderName: perfilAtual.nome || "Jogador",
        bidsCount: Number(leilao.bidsCount || 0) + 1,
        updatedAt: serverTimestamp()
      });
    });

    mostrarToast(`Lance de ${valorLance} Ryous registrado!`);
  } catch (err) {
    console.error("Erro ao dar lance:", err);
    mostrarToast(err?.message || "Não foi possível registrar o lance.");
  } finally {
    acaoLeilaoEmAndamento = false;
    render();
  }
}

async function finalizarLeilao(auctionId, forcarEncerramentoVendedor = false) {
  if (!usuarioAtual || !perfilAtual || acaoLeilaoEmAndamento) return;

  acaoLeilaoEmAndamento = true;
  render();

  try {
    let mensagemFinal = "Leilão encerrado.";

    await runTransaction(db, async (tx) => {
      const leilaoRef = doc(db, "auctions", auctionId);
      const leilaoSnap = await tx.get(leilaoRef);
      if (!leilaoSnap.exists()) throw new Error("Leilão não encontrado.");

      const leilao = leilaoSnap.data();
      if (leilao.status !== "active") throw new Error("Este leilão já foi finalizado.");

      const tempoAcabou = Date.now() >= Number(leilao.endsAt || 0);
      const ehVendedor = leilao.sellerUserId === usuarioAtual.uid;

      if (!tempoAcabou && !(forcarEncerramentoVendedor && ehVendedor)) {
        throw new Error("O leilão ainda está dentro do prazo.");
      }

      const cardRef = doc(db, "cards", leilao.cardId);
      const cardSnap = await tx.get(cardRef);
      const vencedorId = leilao.highestBidderId || null;
      const valorFinal = Number(leilao.currentBid || 0);
      const vendedorRef = doc(db, "users", leilao.sellerUserId);
      const vendedorSnap = await tx.get(vendedorRef);

      if (vencedorId && valorFinal > 0) {
        if (cardSnap.exists()) {
          tx.update(cardRef, {
            ownerId: vencedorId,
            inAuction: false,
            inTrade: false,
            auctionId: null
          });
        }
        if (vendedorSnap.exists()) {
          const saldoVendedor = Number(vendedorSnap.data()?.pontos ?? 0);
          tx.update(vendedorRef, { pontos: saldoVendedor + valorFinal });
        }
        tx.update(leilaoRef, {
          status: "sold",
          winnerUserId: vencedorId,
          winnerName: leilao.highestBidderName || "Vencedor",
          finalPrice: valorFinal,
          closedAt: serverTimestamp()
        });
        mensagemFinal = `Carta arrematada por ${leilao.highestBidderName} (${valorFinal} Ryous)!`;
      } else {
        if (cardSnap.exists()) {
          tx.update(cardRef, {
            inAuction: false,
            auctionId: null
          });
        }
        tx.update(leilaoRef, {
          status: "expired",
          closedAt: serverTimestamp()
        });
        mensagemFinal = "Leilão encerrado sem lances; a carta voltou para a coleção.";
      }
    });

    mostrarToast(mensagemFinal);
  } catch (err) {
    console.error("Erro ao finalizar leilão:", err);
    mostrarToast(err?.message || "Não foi possível encerrar o leilão.");
  } finally {
    acaoLeilaoEmAndamento = false;
    render();
  }
}

function renderLeilao(app) {
  const idsNoTime = obterIdsNoTime(perfilAtual);
  const cartasDisponiveisParaLeiloar = minhasCartas.filter(
    (c) => !c.inTrade && !c.inAuction && !idsNoTime.has(c.id)
  );

  const termo = normalizarBuscaCatalogo(buscaLeilaoTexto);
  const leiloesFiltrados = leiloesAtivos.filter((l) => {
    const borda = Math.min(3, Math.max(1, Number(l.card?.borda) || 1));
    if (filtroBordaLeilao !== "todas" && borda !== Number(filtroBordaLeilao)) return false;
    if (termo) {
      const p = normalizarBuscaCatalogo(l.card?.personagem || "");
      const a = normalizarBuscaCatalogo(l.card?.anime || "");
      const v = normalizarBuscaCatalogo(l.sellerName || "");
      if (!p.includes(termo) && !a.includes(termo) && !v.includes(termo)) return false;
    }
    return true;
  });

  const meusLeiloes = leiloesAtivos.filter((l) => l.sellerUserId === usuarioAtual?.uid);
  const meusLancesAtivos = leiloesAtivos.filter((l) => l.highestBidderId === usuarioAtual?.uid);

  app.innerHTML = `
    <h1>Leilão de Cartas</h1>
    <p class="sub">Coloque cartas à venda por Ryous, dê lances no mural e acompanhe o tempo de cada leilão.</p>

    <div class="tabs">
      <button type="button" class="${abaLeilao === "mural" ? "on" : ""}" id="tab-leilao-mural">
        Mural de Leilões (${leiloesAtivos.length})
      </button>
      <button type="button" class="${abaLeilao === "criar" ? "on" : ""}" id="tab-leilao-criar">
        Leiloar Carta (${cartasDisponiveisParaLeiloar.length})
      </button>
      <button type="button" class="${abaLeilao === "meus" ? "on" : ""}" id="tab-leilao-meus">
        Meus Leilões & Lances (${meusLeiloes.length + meusLancesAtivos.length})
      </button>
    </div>

    ${
      abaLeilao === "criar"
        ? `
          <div class="panel">
            <h2 style="font-size:20px;margin-bottom:8px">Colocar Carta em Leilão</h2>
            <p class="sub">Cartas escaladas no time, em troca ou já em leilão não aparecem nesta lista.</p>
            ${
              cartasDisponiveisParaLeiloar.length === 0
                ? `<div class="empty"><p class="sub">Você não tem cartas livres no momento para leiloar.</p></div>`
                : `
                  <div class="row" style="margin-bottom:14px;gap:14px;flex-wrap:wrap">
                    <label class="field" style="flex:1;min-width:220px;margin:0">
                      <span>Escolha a Carta</span>
                      <select id="select-carta-leilao" class="txt" style="width:100%">
                        <option value="">Selecione...</option>
                        ${cartasDisponiveisParaLeiloar
                          .map(
                            (c) => `
                            <option value="${c.id}" ${cartaSelecionadaLeilaoId === c.id ? "selected" : ""}>
                              ${c.personagem} (${formatarPrint(c.print)}) • ${"★".repeat(c.borda || 1)}
                            </option>
                          `
                          )
                          .join("")}
                      </select>
                    </label>

                    <label class="field" style="width:170px;margin:0">
                      <span>Lance Inicial (Ryous)</span>
                      <input id="input-lance-inicial" type="number" min="10" step="5" value="${lanceInicialInput}">
                    </label>

                    <label class="field" style="width:160px;margin:0">
                      <span>Duração (Horas)</span>
                      <select id="select-duracao-leilao" class="txt" style="width:100%">
                        <option value="1" ${duracaoHorasLeilao === "1" ? "selected" : ""}>1 hora</option>
                        <option value="6" ${duracaoHorasLeilao === "6" ? "selected" : ""}>6 horas</option>
                        <option value="12" ${duracaoHorasLeilao === "12" ? "selected" : ""}>12 horas</option>
                        <option value="24" ${duracaoHorasLeilao === "24" ? "selected" : ""}>24 horas</option>
                        <option value="72" ${duracaoHorasLeilao === "72" ? "selected" : ""}>72 horas</option>
                      </select>
                    </label>
                  </div>

                  <button type="button" class="btn y" id="btn-confirmar-leilao" ${acaoLeilaoEmAndamento ? "disabled" : ""}>
                    Publicar no Mural de Leilões
                  </button>
                `
            }
          </div>
        `
        : abaLeilao === "meus"
        ? `
          <div class="panel c">
            <h2 style="font-size:20px;margin-bottom:10px">Meus Leilões Ativos (${meusLeiloes.length})</h2>
            ${
              meusLeiloes.length === 0
                ? `<p class="sub">Você não possui leilões ativos no momento.</p>`
                : `
                  <div class="auction-grid" id="meus-leiloes-grid">
                    ${meusLeiloes
                      .map((l) => {
                        const expirado = Date.now() >= Number(l.endsAt || 0);
                        const valorAtual = Number(l.currentBid || 0) > 0 ? l.currentBid : l.startingBid;
                        return `
                          <div class="auction-card">
                            <div class="auction-top">
                              <div class="mini">${criarCardHtml(l.card || {})}</div>
                              <div class="auction-meta">
                                <span class="tag">${formatarTempoRestanteLeilao(l.endsAt)}</span>
                                <div class="auction-price">✦ ${valorAtual} Ryous</div>
                                <div>${Number(l.currentBid || 0) > 0 ? `Maior lance: <b>${l.highestBidderName}</b>` : "Sem lances ainda"}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              class="btn y"
                              data-finalizar-leilao="${l.id}"
                              data-forcar="${expirado ? "0" : "1"}"
                              ${acaoLeilaoEmAndamento ? "disabled" : ""}
                            >
                              ${expirado ? "Concluir & Receber" : "Encerrar Agora"}
                            </button>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>
                `
            }

            <h2 style="font-size:20px;margin:22px 0 10px">Lances em que Estou Liderando (${meusLancesAtivos.length})</h2>
            ${
              meusLancesAtivos.length === 0
                ? `<p class="sub" style="margin-bottom:0">Você não lidera nenhum leilão no momento.</p>`
                : `
                  <div class="auction-grid" id="meus-lances-grid">
                    ${meusLancesAtivos
                      .map((l) => {
                        const expirado = Date.now() >= Number(l.endsAt || 0);
                        return `
                          <div class="auction-card">
                            <div class="auction-top">
                              <div class="mini">${criarCardHtml(l.card || {})}</div>
                              <div class="auction-meta">
                                <span class="tag">${formatarTempoRestanteLeilao(l.endsAt)}</span>
                                <div class="auction-price">✦ ${l.currentBid} Ryous</div>
                                <div>Vendedor: <b>${l.sellerName}</b></div>
                              </div>
                            </div>
                            ${
                              expirado
                                ? `<button type="button" class="btn y" data-finalizar-leilao="${l.id}" data-forcar="0" ${acaoLeilaoEmAndamento ? "disabled" : ""}>Resgatar Carta</button>`
                                : `<span class="tag">Liderando o leilão</span>`
                            }
                          </div>
                        `;
                      })
                      .join("")}
                  </div>
                `
            }
          </div>
        `
        : `
          <div class="panel" id="mural-leilao-panel">
            <div class="row" style="margin-bottom:14px;gap:10px;flex-wrap:wrap">
              <h2 style="font-size:20px;margin:0">Mural de Cartas em Leilão (${leiloesFiltrados.length})</h2>
              <span class="sp"></span>
              <input
                id="input-busca-leilao"
                class="txt"
                type="text"
                placeholder="Buscar personagem, anime ou vendedor..."
                style="min-width:220px"
                value="${buscaLeilaoTexto.replace(/"/g, "&quot;")}"
              >
              <select id="filtro-borda-leilao" class="txt">
                <option value="todas" ${filtroBordaLeilao === "todas" ? "selected" : ""}>Todas as bordas</option>
                <option value="1" ${filtroBordaLeilao === "1" ? "selected" : ""}>★ 1 Estrela</option>
                <option value="2" ${filtroBordaLeilao === "2" ? "selected" : ""}>★★ 2 Estrelas</option>
                <option value="3" ${filtroBordaLeilao === "3" ? "selected" : ""}>★★★ 3 Estrelas</option>
              </select>
            </div>

            ${
              leiloesFiltrados.length === 0
                ? `<div class="empty"><p class="sub">Nenhuma carta em leilão no mural no momento.</p></div>`
                : `
                  <div class="auction-grid" id="mural-leilao-grid">
                    ${leiloesFiltrados
                      .map((l) => {
                        const temLance = Number(l.currentBid || 0) > 0;
                        const valorExibido = temLance ? Number(l.currentBid) : Number(l.startingBid || 10);
                        const lanceMinimo = temLance
                          ? Number(l.currentBid) + LANCE_INCREMENTO_MINIMO
                          : Number(l.startingBid || 10);
                        const ehMeuLeilao = l.sellerUserId === usuarioAtual?.uid;
                        const souLider = l.highestBidderId === usuarioAtual?.uid;
                        const expirado = Date.now() >= Number(l.endsAt || 0);

                        return `
                          <div class="auction-card">
                            <div class="auction-top">
                              <div class="mini">${criarCardHtml(l.card || {})}</div>
                              <div class="auction-meta">
                                <span class="tag">⏱ ${formatarTempoRestanteLeilao(l.endsAt)}</span>
                                <div>Vendedor: <b>${l.sellerName || "Jogador"}</b> (ID: ${l.sellerPlayerId || "---"})</div>
                                <div class="auction-price">✦ ${valorExibido} Ryous</div>
                                <div>
                                  ${
                                    temLance
                                      ? `Maior lance: <b>${l.highestBidderName || "Jogador"}</b> (${l.bidsCount || 1} lance(s))`
                                      : `Lance inicial: <b>${l.startingBid || 10} Ryous</b>`
                                  }
                                </div>
                              </div>
                            </div>

                            ${
                              expirado
                                ? `<button type="button" class="btn y" data-finalizar-leilao="${l.id}" data-forcar="0" ${acaoLeilaoEmAndamento ? "disabled" : ""}>Finalizar Leilão</button>`
                                : ehMeuLeilao
                                ? `<button type="button" class="btn w" data-finalizar-leilao="${l.id}" data-forcar="1" ${acaoLeilaoEmAndamento ? "disabled" : ""}>Encerrar Meu Leilão</button>`
                                : souLider
                                ? `<span class="tag">Você está com o maior lance</span>`
                                : `
                                  <div class="auction-bid-row">
                                    <input
                                      type="number"
                                      min="${lanceMinimo}"
                                      step="5"
                                      value="${lanceMinimo}"
                                      id="lance-input-${l.id}"
                                      aria-label="Valor do lance em Ryous"
                                    >
                                    <button
                                      type="button"
                                      class="btn"
                                      data-dar-lance="${l.id}"
                                      data-input-id="lance-input-${l.id}"
                                      ${acaoLeilaoEmAndamento ? "disabled" : ""}
                                    >
                                      Dar Lance
                                    </button>
                                  </div>
                                `
                            }
                          </div>
                        `;
                      })
                      .join("")}
                  </div>
                `
            }
          </div>
        `
    }
  `;

  vincularVisualizacaoCartas(
    app,
    leiloesAtivos.map((l) => ({ ...(l.card || {}), id: l.card?.id || l.cardId || l.id }))
  );

  document.getElementById("tab-leilao-mural")?.addEventListener("click", () => {
    abaLeilao = "mural";
    render();
  });
  document.getElementById("tab-leilao-criar")?.addEventListener("click", () => {
    abaLeilao = "criar";
    render();
  });
  document.getElementById("tab-leilao-meus")?.addEventListener("click", () => {
    abaLeilao = "meus";
    render();
  });

  document.getElementById("select-carta-leilao")?.addEventListener("change", (e) => {
    cartaSelecionadaLeilaoId = e.target.value;
  });
  document.getElementById("input-lance-inicial")?.addEventListener("input", (e) => {
    lanceInicialInput = e.target.value;
  });
  document.getElementById("select-duracao-leilao")?.addEventListener("change", (e) => {
    duracaoHorasLeilao = e.target.value;
  });
  document.getElementById("btn-confirmar-leilao")?.addEventListener("click", criarLeilaoCarta);

  document.getElementById("input-busca-leilao")?.addEventListener("input", (e) => {
    buscaLeilaoTexto = e.target.value;
    const pos = e.target.selectionStart;
    renderLeilao(app);
    const el = document.getElementById("input-busca-leilao");
    if (el) {
      el.focus();
      if (typeof pos === "number") el.setSelectionRange(pos, pos);
    }
  });

  document.getElementById("filtro-borda-leilao")?.addEventListener("change", (e) => {
    filtroBordaLeilao = e.target.value;
    renderLeilao(app);
  });

  app.querySelectorAll("[data-dar-lance]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const auctionId = btn.getAttribute("data-dar-lance");
      const inputEl = document.getElementById(btn.getAttribute("data-input-id"));
      darLanceLeilao(auctionId, inputEl?.value);
    });
  });

  app.querySelectorAll("[data-finalizar-leilao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const auctionId = btn.getAttribute("data-finalizar-leilao");
      const forcar = btn.getAttribute("data-forcar") === "1";
      finalizarLeilao(auctionId, forcar);
    });
  });
}

let coletandoTimeEmAndamento = false;
let ultimaColetaConcluidaEm = 0;

async function coletarRyousTime() {
  if (!usuarioAtual || !perfilAtual) return;

  const agoraClique = Date.now();
  if (coletandoTimeEmAndamento || agoraClique - ultimaColetaConcluidaEm < 1500) {
    return;
  }

  coletandoTimeEmAndamento = true;
  const btnColetar = document.getElementById("btn-coletar-time");
  if (btnColetar) {
    btnColetar.disabled = true;
    btnColetar.textContent = "Coletando...";
  }

  try {
    const semLimite = ehContaSemLimite();
    const { ciclos: ciclosLocais } = calcularCiclosCompletosHora();
    const ciclosEfetivosLocais = semLimite ? Math.max(1, ciclosLocais) : ciclosLocais;

    if (ciclosEfetivosLocais <= 0) {
      mostrarToast("Aguarde completar 1 hora para coletar os Ryous do seu time.");
      return;
    }

    const slots = obterTimeSlots(perfilAtual);
    const cartasEscaladas = SLOTS_TIME_DEF.map((def) => {
      const cardId = slots[def.key];
      const carta = cardId ? minhasCartas.find((item) => item.id === cardId) : null;
      return { def, carta };
    }).filter((item) => Boolean(item.carta));

    if (cartasEscaladas.length === 0) {
      mostrarToast("Escale cartas nos 6 slots do seu time para gerar Ryous.");
      return;
    }

    let totalGerado = 0;
    const detalhes = [];
    let ciclosFinais = ciclosEfetivosLocais;
    let novoSaldoFinal = Number(perfilAtual.pontos || 0);
    let agoraColeta = Date.now();

    await runTransaction(db, async (tx) => {
      const userRef = doc(db, "users", usuarioAtual.uid);
      const snap = await tx.get(userRef);
      if (!snap.exists()) {
        throw new Error("Perfil do jogador não encontrado.");
      }

      const dados = snap.data() || {};
      agoraColeta = Date.now();
      const baseTempoServidor = Number(dados.ultimaColetaVitrine || dados.criadoEm || agoraColeta);
      const decorridoServidor = Math.max(0, agoraColeta - baseTempoServidor);
      const ciclosServidor = Math.floor(decorridoServidor / UMA_HORA_MS);
      const ciclosValidos = semLimite ? Math.max(1, ciclosServidor) : ciclosServidor;

      if (ciclosValidos <= 0) {
        throw new Error("Os Ryous deste ciclo já foram coletados. Aguarde completar 1 hora.");
      }

      ciclosFinais = ciclosValidos;
      totalGerado = 0;
      detalhes.length = 0;

      for (let c = 0; c < ciclosValidos; c++) {
        for (const { def, carta } of cartasEscaladas) {
          const bonusDupla = calcularBonusDuplaSlot(slots, def.classe);
          const res = simularRolagemCartaNoSlot(carta, def.classe, bonusDupla);
          totalGerado += res.ryous;

          if (c === ciclosValidos - 1) {
            detalhes.push(
              `${def.titulo}: ${carta.personagem} (${res.ryous} Ryous • faixa ${res.faixa}, chance máx. ${res.chanceMaximaPercent}%)`
            );
          }
        }
      }

      if (totalGerado <= 0) {
        throw new Error("Escale cartas nos 6 slots do seu time para gerar Ryous.");
      }

      novoSaldoFinal = Number(dados.pontos || 0) + totalGerado;
      tx.update(userRef, {
        pontos: novoSaldoFinal,
        ultimaColetaVitrine: agoraColeta
      });
    });

    ultimaColetaConcluidaEm = Date.now();
    perfilAtual.pontos = novoSaldoFinal;
    perfilAtual.ultimaColetaVitrine = agoraColeta;

    const coinsEl = document.getElementById("coins");
    if (coinsEl) {
      coinsEl.textContent = String(novoSaldoFinal);
    }

    ultimoResultadoColeta = {
      totalGerado,
      ciclos: ciclosFinais,
      detalhes
    };

    mostrarToast(`+${totalGerado} Ryous coletados!`);
    render();
  } catch (err) {
    console.error("Erro ao coletar Ryous do time:", err);
    mostrarToast(err?.message || "Não foi possível coletar os Ryous agora.");
    render();
  } finally {
    coletandoTimeEmAndamento = false;
  }
}

function abrirModalRevelacao(cartasCriadas) {
  const modal = document.getElementById("modal");
  if (!modal) return;

  modal.innerHTML = `
    <div style="max-width:780px;width:100%;text-align:center">
      <h2 style="margin-bottom:18px;color:var(--sun)">Cartas Obtidas!</h2>
      <div class="row" style="justify-content:center;gap:14px;margin-bottom:22px" id="reveal-cards">
        ${cartasCriadas
          .map(
            (c) => `
          <div class="fc" onclick="this.classList.toggle('on')">
            <div class="fci">
              <div class="back">★</div>
              ${criarCardHtml(c)}
            </div>
          </div>
        `
          )
          .join("")}
      </div>
      <div class="row" style="justify-content:center">
        <button class="btn y" id="btn-virar-todas">Virar Todas</button>
        <button class="btn w" id="btn-fechar-modal">Fechar</button>
      </div>
    </div>
  `;

  modal.classList.add("on", "flash");
  setTimeout(() => modal.classList.remove("flash"), 700);

  document.getElementById("btn-virar-todas")?.addEventListener("click", () => {
    modal.querySelectorAll(".fc").forEach((el) => el.classList.add("on"));
  });

  document.getElementById("btn-fechar-modal")?.addEventListener("click", () => {
    modal.classList.remove("on");
    modal.innerHTML = "";
  });
}

async function abrirPacoteFirestore(tipoPacote, quantidade, custo, usarEstoqueComprado = false) {
  if (!usuarioAtual || !perfilAtual || abrindoPacoteEmAndamento) return;

  abrindoPacoteEmAndamento = true;
  try {
    const semLimite = ehContaSemLimite();

    const campoEstoque =
      tipoPacote === "classico"
        ? "pacotesClassicos"
        : tipoPacote === "premium"
        ? "pacotesPremiuns"
        : "";
    const estoqueLocal = campoEstoque ? Math.max(0, Number(perfilAtual[campoEstoque] || 0)) : 0;
    const saldoLocal = Math.max(0, Number(perfilAtual.pontos || 0));

    if (!usarEstoqueComprado && custo > 0 && saldoLocal < custo && !semLimite) {
      mostrarToast("Ryous insuficientes para este pacote.");
      return;
    }

    if (!Array.isArray(CATALOGO) || CATALOGO.length === 0) {
      await carregarCatalogoAmplo();
    }

    const baseSorteados = sortearCartasPacote(tipoPacote, quantidade);
    const agoraMs = Date.now();
    let cartasConfirmadas = [];
    let novoSaldoServidor = saldoLocal;
    let novoEstoqueServidor = estoqueLocal;
    let usouEstoqueServidor = false;

    await runTransaction(db, async (tx) => {
      const userRef = doc(db, "users", usuarioAtual.uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error("Perfil do jogador não encontrado.");
      }

      const dadosUser = userSnap.data() || {};
      const saldoServidor = Math.max(0, Number(dadosUser.pontos ?? 0));
      const estoqueServidor = campoEstoque ? Math.max(0, Number(dadosUser[campoEstoque] ?? 0)) : 0;

      if (tipoPacote === "gratis" && !semLimite) {
        const ultimoGratisServidor = Number(dadosUser.ultimoResgateGratis || 0);
        if (agoraMs - ultimoGratisServidor < TRINTA_MINUTOS_MS) {
          throw new Error("O pacote grátis já foi resgatado recentemente. Aguarde o tempo recarregar.");
        }
      }

      usouEstoqueServidor = Boolean(campoEstoque && estoqueServidor > 0 && (usarEstoqueComprado || saldoServidor < custo));

      if (!usouEstoqueServidor && custo > 0 && saldoServidor < custo && !semLimite) {
        throw new Error("Saldo insuficiente! Seus Ryous já foram utilizados (ex.: via Discord).");
      }

      const idsUnicos = [...new Set(baseSorteados.map((s) => s.base.id))];
      const printSnaps = await Promise.all(
        idsUnicos.map((charId) => tx.get(doc(db, "characterPrints", charId)))
      );

      const printAtualPorChar = new Map();
      idsUnicos.forEach((charId, i) => {
        const snap = printSnaps[i];
        const ultimo = snap.exists() ? Number(snap.data()?.ultimoPrint || 0) : 0;
        printAtualPorChar.set(charId, Math.max(ultimo, ultimoPrintCache.get(charId) ?? 0));
      });

      const criadasNaTx = baseSorteados.map(({ base, borda, classe }) => {
        const proximoPrint = (printAtualPorChar.get(base.id) ?? 0) + 1;
        printAtualPorChar.set(base.id, proximoPrint);

        const novaCartaRef = doc(collection(db, "cards"));
        const payload = {
          id: novaCartaRef.id,
          characterId: base.id,
          anime: base.anime,
          personagem: base.personagem,
          raridade: base.raridade || "comum",
          classe: normalizarClasse(classe, base.id),
          imagem: base.imagem,
          hue: base.hue || 42,
          print: proximoPrint,
          borda,
          ownerId: usuarioAtual.uid,
          inTrade: false,
          inAuction: false
        };

        tx.set(novaCartaRef, {
          ...payload,
          createdAt: serverTimestamp()
        });

        return payload;
      });

      for (const [charId, ultimoPrint] of printAtualPorChar.entries()) {
        tx.set(doc(db, "characterPrints", charId), { ultimoPrint }, { merge: true });
      }

      const updates = {};
      if (usouEstoqueServidor && campoEstoque) {
        novoEstoqueServidor = Math.max(0, estoqueServidor - 1);
        updates[campoEstoque] = novoEstoqueServidor;
        novoSaldoServidor = saldoServidor;
      } else if (custo > 0) {
        novoSaldoServidor = semLimite && saldoServidor < custo ? saldoServidor : Math.max(0, saldoServidor - custo);
        updates.pontos = novoSaldoServidor;
      }

      if (tipoPacote === "gratis" && !semLimite) {
        updates.ultimoResgateGratis = agoraMs;
      }

      if (Object.keys(updates).length > 0) {
        tx.update(userRef, updates);
      }

      cartasConfirmadas = criadasNaTx;
    });

    for (const c of cartasConfirmadas) {
      ultimoPrintCache.set(c.characterId, c.print);
    }

    if (usouEstoqueServidor && campoEstoque) {
      perfilAtual[campoEstoque] = novoEstoqueServidor;
    } else if (custo > 0) {
      perfilAtual.pontos = novoSaldoServidor;
    }
    if (tipoPacote === "gratis" && !semLimite) {
      perfilAtual.ultimoResgateGratis = agoraMs;
    }

    const idsExistentes = new Set(minhasCartas.map((c) => c.id));
    const novasParaLocal = cartasConfirmadas.filter((c) => !idsExistentes.has(c.id));
    if (novasParaLocal.length > 0) {
      minhasCartas = [...minhasCartas, ...novasParaLocal];
    }

    render();
    abrirModalRevelacao(cartasConfirmadas);
  } catch (err) {
    console.error("Erro ao abrir pacote:", err);
    mostrarToast(err?.message || "Não foi possível abrir o pacote.");
    render();
  } finally {
    abrindoPacoteEmAndamento = false;
  }
}

async function buscarJogadorPorId(codigoInformado = null, limparSelecao = true) {
  const input = document.getElementById("input-id-alvo");
  const statusEl = document.getElementById("status-busca-jogador");

  const codigo = (codigoInformado ?? input?.value ?? "").trim().toUpperCase();
  if (input) input.value = codigo;

  if (limparSelecao) {
    solicitadasIds.clear();
    contrapropostaOrigemId = null;
  }

  if (!codigo) {
    if (statusEl) statusEl.textContent = "Digite o ID de 6 caracteres do outro jogador.";
    jogadorAlvo = null;
    cartasAlvo = [];
    render();
    return;
  }

  if (perfilAtual && codigo === perfilAtual.playerId) {
    if (statusEl) statusEl.textContent = "Você não pode trocar cartas com o seu próprio ID.";
    jogadorAlvo = null;
    cartasAlvo = [];
    render();
    return;
  }

  const entradaCache = cacheBuscaJogador.get(codigo);
  if (entradaCache && Date.now() - entradaCache.ts < TTL_BUSCA_JOGADOR_MS) {
    jogadorAlvo = entradaCache.jogador;
    cartasAlvo = entradaCache.cartas;
    if (statusEl) {
      statusEl.textContent = jogadorAlvo
        ? `Jogador: ${jogadorAlvo.nome} (ID: ${jogadorAlvo.playerId}) • ${cartasAlvo.length} carta(s)`
        : `Nenhum jogador encontrado com o ID "${codigo}".`;
    }
    render();
    return;
  }

  if (statusEl) statusEl.textContent = "Buscando jogador...";
  const qUser = query(collection(db, "users"), where("playerId", "==", codigo));
  const snapUser = await getDocs(qUser);

  if (snapUser.empty) {
    cacheBuscaJogador.set(codigo, { jogador: null, cartas: [], ts: Date.now() });
    if (statusEl) statusEl.textContent = `Nenhum jogador encontrado com o ID "${codigo}".`;
    jogadorAlvo = null;
    cartasAlvo = [];
    render();
    return;
  }

  jogadorAlvo = snapUser.docs[0].data();
  const qAlvo = query(collection(db, "cards"), where("ownerId", "==", jogadorAlvo.uid));
  const snapAlvo = await getDocs(qAlvo);
  cartasAlvo = snapAlvo.docs.map((d) => ({ id: d.id, ...d.data() }));
  cacheBuscaJogador.set(codigo, { jogador: jogadorAlvo, cartas: cartasAlvo, ts: Date.now() });

  if (statusEl) {
    statusEl.textContent = `Jogador: ${jogadorAlvo.nome} (ID: ${jogadorAlvo.playerId}) • ${cartasAlvo.length} carta(s)`;
  }
  render();
}

async function enviarPropostaTroca() {
  if (!jogadorAlvo || !usuarioAtual || !perfilAtual) {
    mostrarToast("Busque um jogador pelo ID antes de enviar.");
    return;
  }
  if (ofertadasIds.size === 0 || solicitadasIds.size === 0) {
    mostrarToast("Selecione ao menos 1 carta sua e 1 do outro jogador.");
    return;
  }

  const minhasSelecionadas = minhasCartas.filter((c) => ofertadasIds.has(c.id));
  const alvoSelecionadas = cartasAlvo.filter((c) => solicitadasIds.has(c.id));

  if (minhasSelecionadas.some((c) => c.inTrade || c.inAuction) || alvoSelecionadas.some((c) => c.inTrade || c.inAuction)) {
    mostrarToast("Uma ou mais cartas selecionadas já estão em outra troca ou leilão.");
    return;
  }

  try {
    await runTransaction(db, async (tx) => {
      const offeredRefs = minhasSelecionadas.map((c) => doc(db, "cards", c.id));
      const requestedRefs = alvoSelecionadas.map((c) => doc(db, "cards", c.id));

      const offeredSnaps = await Promise.all(offeredRefs.map((ref) => tx.get(ref)));
      const requestedSnaps = await Promise.all(requestedRefs.map((ref) => tx.get(ref)));

      for (const snap of offeredSnaps) {
        if (!snap.exists()) throw new Error("Uma das suas cartas não existe mais.");
        const d = snap.data();
        if (d.ownerId !== usuarioAtual.uid) throw new Error("Você não é o dono de uma carta ofertada.");
        if (d.inTrade || d.inAuction) throw new Error("Uma carta ofertada já está bloqueada em troca ou leilão.");
      }

      for (const snap of requestedSnaps) {
        if (!snap.exists()) throw new Error("Uma carta solicitada não existe mais.");
        const d = snap.data();
        if (d.ownerId !== jogadorAlvo.uid) throw new Error("O outro jogador não possui mais uma carta solicitada.");
        if (d.inTrade || d.inAuction) throw new Error("Uma carta solicitada já está em outra troca ou leilão.");
      }

      for (const ref of offeredRefs) {
        tx.update(ref, { inTrade: true });
      }
      for (const ref of requestedRefs) {
        tx.update(ref, { inTrade: true });
      }

      if (contrapropostaOrigemId) {
        tx.update(doc(db, "trades", contrapropostaOrigemId), { status: "countered" });
      }

      const novaTrocaRef = doc(collection(db, "trades"));
      tx.set(novaTrocaRef, {
        id: novaTrocaRef.id,
        fromUserId: usuarioAtual.uid,
        fromPlayerId: perfilAtual.playerId,
        fromUserName: perfilAtual.nome,
        toUserId: jogadorAlvo.uid,
        toPlayerId: jogadorAlvo.playerId,
        toUserName: jogadorAlvo.nome,
        offeredCardIds: minhasSelecionadas.map((c) => c.id),
        offeredCards: minhasSelecionadas.map((c) => serializarCartaParaTroca(c)),
        offeredSummary: minhasSelecionadas.map((c) => `${c.personagem} ${formatarPrint(c.print)}`),
        requestedCardIds: alvoSelecionadas.map((c) => c.id),
        requestedCards: alvoSelecionadas.map((c) => serializarCartaParaTroca(c)),
        requestedSummary: alvoSelecionadas.map((c) => `${c.personagem} ${formatarPrint(c.print)}`),
        isCounterOffer: Boolean(contrapropostaOrigemId),
        status: "pending",
        createdAt: serverTimestamp()
      });
    });

    const idsBloqueados = new Set([
      ...minhasSelecionadas.map((c) => c.id),
      ...alvoSelecionadas.map((c) => c.id)
    ]);
    minhasCartas = minhasCartas.map((c) => (idsBloqueados.has(c.id) ? { ...c, inTrade: true } : c));
    cartasAlvo = cartasAlvo.map((c) => (idsBloqueados.has(c.id) ? { ...c, inTrade: true } : c));
    if (contrapropostaOrigemId) {
      trocasRecebidas = trocasRecebidas.map((t) =>
        t.id === contrapropostaOrigemId ? { ...t, status: "countered" } : t
      );
    }
    ofertadasIds.clear();
    solicitadasIds.clear();
    cacheBuscaJogador.clear();
    contrapropostaOrigemId = null;
    abaTrocas = "enviadas";
    mostrarToast("Proposta enviada e cartas bloqueadas para troca!");
    await carregarTrocasUsuario(true);
    render();
  } catch (err) {
    console.error("Erro ao enviar proposta de troca:", err);
    mostrarToast(err?.message || "Não foi possível enviar a proposta.");
  }
}

async function liberarCartasDeTroca(tx, trade) {
  const todosIds = [...new Set([...(trade.offeredCardIds || []), ...(trade.requestedCardIds || [])])];
  for (const cardId of todosIds) {
    const ref = doc(db, "cards", cardId);
    const snap = await tx.get(ref);
    if (snap.exists() && snap.data().inTrade) {
      tx.update(ref, { inTrade: false });
    }
  }
}

async function aceitarTroca(tradeId) {
  if (!usuarioAtual || !perfilAtual) return;

  try {
    await runTransaction(db, async (tx) => {
      const tradeRef = doc(db, "trades", tradeId);
      const tradeSnap = await tx.get(tradeRef);
      if (!tradeSnap.exists()) throw new Error("Proposta de troca não encontrada.");

      const trade = tradeSnap.data();
      if (trade.status !== "pending") throw new Error("Esta troca não está mais pendente.");
      if (trade.toUserId !== usuarioAtual.uid) throw new Error("Apenas o destinatário pode aceitar esta troca.");

      const offeredIds = trade.offeredCardIds || [];
      const requestedIds = trade.requestedCardIds || [];
      if (offeredIds.length === 0 || requestedIds.length === 0) {
        throw new Error("Proposta inválida sem cartas suficientes.");
      }

      const offeredRefs = offeredIds.map((id) => doc(db, "cards", id));
      const requestedRefs = requestedIds.map((id) => doc(db, "cards", id));

      const offeredSnaps = await Promise.all(offeredRefs.map((r) => tx.get(r)));
      const requestedSnaps = await Promise.all(requestedRefs.map((r) => tx.get(r)));

      for (const snap of offeredSnaps) {
        if (!snap.exists()) throw new Error("Uma carta ofertada não existe mais.");
        const d = snap.data();
        if (d.ownerId !== trade.fromUserId) {
          throw new Error("O dono das cartas ofertadas mudou; troca cancelada.");
        }
      }

      for (const snap of requestedSnaps) {
        if (!snap.exists()) throw new Error("Uma carta solicitada não existe mais.");
        const d = snap.data();
        if (d.ownerId !== trade.toUserId) {
          throw new Error("Você não possui mais uma das cartas solicitadas.");
        }
      }

      const fromUserRef = doc(db, "users", trade.fromUserId);
      const toUserRef = doc(db, "users", trade.toUserId);
      const [fromUserSnap, toUserSnap] = await Promise.all([tx.get(fromUserRef), tx.get(toUserRef)]);

      for (const ref of offeredRefs) {
        tx.update(ref, {
          ownerId: trade.toUserId,
          inTrade: false
        });
      }
      for (const ref of requestedRefs) {
        tx.update(ref, {
          ownerId: trade.fromUserId,
          inTrade: false
        });
      }

      if (fromUserSnap.exists()) {
        const slotsFrom = obterTimeSlots(fromUserSnap.data());
        const setRecebidas = new Set(requestedIds);
        const setOfertadas = new Set(offeredIds);
        let mudouFrom = false;
        for (const def of SLOTS_TIME_DEF) {
          if (slotsFrom[def.key] && (setOfertadas.has(slotsFrom[def.key]) || setRecebidas.has(slotsFrom[def.key]))) {
            slotsFrom[def.key] = null;
            mudouFrom = true;
          }
        }
        if (mudouFrom) tx.update(fromUserRef, { timeSlots: slotsFrom });
      }

      if (toUserSnap.exists()) {
        const slotsTo = obterTimeSlots(toUserSnap.data());
        const setOfertadas = new Set(offeredIds);
        const setRecebidas = new Set(requestedIds);
        let mudouTo = false;
        for (const def of SLOTS_TIME_DEF) {
          if (slotsTo[def.key] && (setRecebidas.has(slotsTo[def.key]) || setOfertadas.has(slotsTo[def.key]))) {
            slotsTo[def.key] = null;
            mudouTo = true;
          }
        }
        if (mudouTo) tx.update(toUserRef, { timeSlots: slotsTo });
      }

      tx.update(tradeRef, {
        status: "accepted",
        resolvedAt: serverTimestamp()
      });
    });

    cacheBuscaJogador.clear();
    mostrarToast("Troca concluída com sucesso!");
    await carregarDadosJogo({ incluirTrocas: true, forcarTrocas: true });
  } catch (err) {
    console.error("Erro ao aceitar troca:", err);
    mostrarToast(err?.message || "Não foi possível concluir a troca.");
  }
}

async function recusarOuCancelarTroca(tradeId, novoStatus) {
  if (!usuarioAtual) return;

  try {
    await runTransaction(db, async (tx) => {
      const tradeRef = doc(db, "trades", tradeId);
      const tradeSnap = await tx.get(tradeRef);
      if (!tradeSnap.exists()) throw new Error("Troca não encontrada.");

      const trade = tradeSnap.data();
      if (trade.status !== "pending") throw new Error("Esta troca já foi encerrada.");

      if (novoStatus === "rejected" && trade.toUserId !== usuarioAtual.uid) {
        throw new Error("Apenas o destinatário pode recusar a proposta.");
      }
      if (novoStatus === "cancelled" && trade.fromUserId !== usuarioAtual.uid) {
        throw new Error("Apenas quem enviou pode cancelar a proposta.");
      }

      await liberarCartasDeTroca(tx, trade);
      tx.update(tradeRef, {
        status: novoStatus,
        resolvedAt: serverTimestamp()
      });
    });

    const trocaAlvo = [...trocasRecebidas, ...trocasEnviadas].find((t) => t.id === tradeId);
    const idsLiberar = new Set([
      ...(trocaAlvo?.offeredCardIds || []),
      ...(trocaAlvo?.requestedCardIds || [])
    ]);
    if (idsLiberar.size > 0) {
      minhasCartas = minhasCartas.map((c) => (idsLiberar.has(c.id) ? { ...c, inTrade: false } : c));
      cartasAlvo = cartasAlvo.map((c) => (idsLiberar.has(c.id) ? { ...c, inTrade: false } : c));
    }
    trocasRecebidas = trocasRecebidas.map((t) => (t.id === tradeId ? { ...t, status: novoStatus } : t));
    trocasEnviadas = trocasEnviadas.map((t) => (t.id === tradeId ? { ...t, status: novoStatus } : t));
    cacheBuscaJogador.clear();
    mostrarToast(novoStatus === "rejected" ? "Proposta recusada." : "Proposta cancelada.");
    render();
  } catch (err) {
    console.error("Erro ao atualizar troca:", err);
    mostrarToast(err?.message || "Erro ao atualizar proposta.");
  }
}

async function prepararContraproposta(trade) {
  if (!trade) return;
  contrapropostaOrigemId = trade.id;
  ofertadasIds.clear();
  solicitadasIds.clear();
  abaTrocas = "proposta";
  await buscarJogadorPorId(trade.fromPlayerId, false);
  mostrarToast(`Montando contraproposta para ${trade.fromUserName}.`);
}

async function consultarPerfilJogadorPorId(codigoInformado = null) {
  const input = document.getElementById("input-id-perfil");
  const statusEl = document.getElementById("status-busca-perfil");
  const codigo = (codigoInformado ?? input?.value ?? "").trim().toUpperCase();
  if (input) input.value = codigo;

  ultimoResultadoDuelo = null;
  filtroAnimePerfil = "todos";
  filtroBordaPerfil = "todas";
  buscaTextoPerfil = "";

  if (!codigo) {
    if (statusEl) statusEl.textContent = "Digite o código (ID) de 6 caracteres do jogador.";
    perfilConsultado = null;
    cartasPerfilConsultado = [];
    render();
    return;
  }

  if (perfilAtual && codigo === perfilAtual.playerId) {
    perfilConsultado = { ...perfilAtual };
    cartasPerfilConsultado = [...minhasCartas];
    if (statusEl) {
      statusEl.textContent = `Exibindo seu próprio perfil: ${perfilConsultado.nome} (ID: ${perfilConsultado.playerId})`;
    }
    render();
    return;
  }

  const entradaCache = cacheBuscaJogador.get(codigo);
  if (entradaCache && Date.now() - entradaCache.ts < TTL_BUSCA_JOGADOR_MS) {
    perfilConsultado = entradaCache.jogador;
    cartasPerfilConsultado = entradaCache.cartas;
    if (statusEl) {
      statusEl.textContent = perfilConsultado
        ? `Perfil de ${perfilConsultado.nome} (ID: ${perfilConsultado.playerId}) • ${cartasPerfilConsultado.length} carta(s)`
        : `Nenhum jogador encontrado com o código "${codigo}".`;
    }
    render();
    return;
  }

  if (statusEl) statusEl.textContent = "Buscando perfil do jogador...";
  const qUser = query(collection(db, "users"), where("playerId", "==", codigo));
  const snapUser = await getDocs(qUser);

  if (snapUser.empty) {
    cacheBuscaJogador.set(codigo, { jogador: null, cartas: [], ts: Date.now() });
    perfilConsultado = null;
    cartasPerfilConsultado = [];
    if (statusEl) statusEl.textContent = `Nenhum jogador encontrado com o código "${codigo}".`;
    render();
    return;
  }

  const dadosJogador = snapUser.docs[0].data();
  const qCartas = query(collection(db, "cards"), where("ownerId", "==", dadosJogador.uid));
  const snapCartas = await getDocs(qCartas);
  const listaCartas = snapCartas.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      classe: normalizarClasse(data.classe, data.characterId)
    };
  });

  perfilConsultado = dadosJogador;
  cartasPerfilConsultado = listaCartas;
  cacheBuscaJogador.set(codigo, {
    jogador: perfilConsultado,
    cartas: cartasPerfilConsultado,
    ts: Date.now()
  });

  if (statusEl) {
    statusEl.textContent = `Perfil de ${perfilConsultado.nome} (ID: ${perfilConsultado.playerId}) • ${cartasPerfilConsultado.length} carta(s)`;
  }
  render();
}

function rolarTimeParaDuelo(perfilJogador, listaCartasJogador) {
  const slots = obterTimeSlots(perfilJogador);
  let totalRyous = 0;
  let escaladas = 0;
  const detalhes = [];

  for (const def of SLOTS_TIME_DEF) {
    const cardId = slots[def.key];
    if (!cardId) continue;
    const carta = listaCartasJogador.find((c) => c.id === cardId);
    if (!carta) continue;

    escaladas++;
    const bonusDupla = calcularBonusDuplaSlot(slots, def.classe);
    const res = simularRolagemCartaNoSlot(carta, def.classe, bonusDupla);
    totalRyous += res.ryous;
    detalhes.push({
      slotTitulo: def.titulo,
      personagem: obterPersonagemResolvido(carta),
      estrelas: Math.min(3, Math.max(1, Number(carta.borda) || 1)),
      ryous: res.ryous,
      faixa: res.faixa,
      afinidade: res.afinidade
    });
  }

  return { totalRyous, escaladas, detalhes };
}

async function carregarDuelosUsuario(forcar = false) {
  if (!usuarioAtual) {
    duelosRecebidos = [];
    duelosEnviados = [];
    ultimaAtualizacaoDuelos = 0;
    return;
  }

  const agora = Date.now();
  if (!forcar && ultimaAtualizacaoDuelos > 0 && agora - ultimaAtualizacaoDuelos < TTL_TROCAS_MS) {
    return;
  }

  const [snapRecebidos, snapEnviados] = await Promise.all([
    getDocs(query(collection(db, "duels"), where("toUserId", "==", usuarioAtual.uid))),
    getDocs(query(collection(db, "duels"), where("fromUserId", "==", usuarioAtual.uid)))
  ]);

  const ordenarDesc = (a, b) => {
    const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number(a.createdAt || 0);
    const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number(b.createdAt || 0);
    return tb - ta;
  };

  duelosRecebidos = snapRecebidos.docs.map((d) => ({ id: d.id, ...d.data() })).sort(ordenarDesc);
  duelosEnviados = snapEnviados.docs.map((d) => ({ id: d.id, ...d.data() })).sort(ordenarDesc);
  ultimaAtualizacaoDuelos = Date.now();
}

async function abrirSolicitacaoDueloNoPerfil(duelo) {
  if (!duelo || !usuarioAtual) return;
  dueloAtivoEmVisualizacao = duelo;
  ultimoResultadoDuelo = duelo.status === "completed" ? montarResultadoDeDueloConcluido(duelo) : null;
  window.location.hash = "#jogadores";
  const ehDesafiante = duelo.fromUserId === usuarioAtual.uid;
  const codigoAlvo = ehDesafiante ? duelo.toPlayerId : duelo.fromPlayerId;
  await consultarPerfilJogadorPorId(codigoAlvo);
}

function montarResultadoDeDueloConcluido(duelo) {
  if (!duelo || duelo.status !== "completed" || !usuarioAtual) return null;
  const souFrom = duelo.fromUserId === usuarioAtual.uid;
  const meuTotal = souFrom ? Number(duelo.fromScore || 0) : Number(duelo.toScore || 0);
  const advTotal = souFrom ? Number(duelo.toScore || 0) : Number(duelo.fromScore || 0);
  const meusDetalhes = souFrom ? duelo.fromRollDetails || [] : duelo.toRollDetails || [];
  const advDetalhes = souFrom ? duelo.toRollDetails || [] : duelo.fromRollDetails || [];
  const venceu = duelo.winnerUserId === usuarioAtual.uid;
  const adversarioNome = souFrom ? duelo.toUserName : duelo.fromUserName;
  const adversarioId = souFrom ? duelo.toPlayerId : duelo.fromPlayerId;

  return {
    dueloId: duelo.id,
    venceu,
    variacaoMeuSaldo: venceu ? 100 : -50,
    adversarioNome,
    adversarioId,
    meuTotal,
    advTotal,
    meusDetalhes,
    advDetalhes,
    desempateInfo: duelo.desempateInfo || ""
  };
}

async function enviarSolicitacaoDuelo() {
  if (!usuarioAtual || !perfilAtual) return;
  if (!perfilConsultado) {
    mostrarToast("Busque primeiro o perfil de um adversário pelo código.");
    return;
  }
  if (perfilConsultado.uid === usuarioAtual.uid || perfilConsultado.playerId === perfilAtual.playerId) {
    mostrarToast("Você não pode desafiar a si mesmo.");
    return;
  }
  if (duelandoEmAndamento) return;

  const meuTime = rolarTimeParaDuelo(perfilAtual, minhasCartas);
  if (meuTime.escaladas === 0) {
    mostrarToast("Escale pelo menos 1 carta no seu time antes de desafiar!");
    return;
  }

  const timeAdversario = rolarTimeParaDuelo(perfilConsultado, cartasPerfilConsultado);
  if (timeAdversario.escaladas === 0) {
    mostrarToast(`${perfilConsultado.nome} ainda não possui cartas escaladas no time.`);
    return;
  }

  duelandoEmAndamento = true;
  try {
    const novoRef = doc(collection(db, "duels"));
    const slotsMeuTime = obterTimeSlots(perfilAtual);
    const minhasCartasTime = SLOTS_TIME_DEF
      .map((def) => minhasCartas.find((c) => c.id === slotsMeuTime[def.key]))
      .filter(Boolean)
      .map((c) => serializarCartaParaTroca(c));

    const slotsAdvTime = obterTimeSlots(perfilConsultado);
    const advCartasTime = SLOTS_TIME_DEF
      .map((def) => cartasPerfilConsultado.find((c) => c.id === slotsAdvTime[def.key]))
      .filter(Boolean)
      .map((c) => serializarCartaParaTroca(c));

    const payload = {
      id: novoRef.id,
      fromUserId: usuarioAtual.uid,
      fromPlayerId: perfilAtual.playerId,
      fromUserName: perfilAtual.nome,
      fromTeamCards: minhasCartasTime,
      toUserId: perfilConsultado.uid,
      toPlayerId: perfilConsultado.playerId,
      toUserName: perfilConsultado.nome,
      toTeamCards: advCartasTime,
      status: "pending",
      createdAt: serverTimestamp()
    };
    await setDoc(novoRef, payload);

    const registroLocal = { ...payload, createdAt: Date.now() };
    duelosEnviados = [registroLocal, ...duelosEnviados];
    dueloAtivoEmVisualizacao = registroLocal;
    ultimoResultadoDuelo = null;
    mostrarToast(`Solicitação de duelo enviada para ${perfilConsultado.nome}!`);
    render();
  } catch (err) {
    console.error("Erro ao enviar solicitação de duelo:", err);
    mostrarToast(err?.message || "Não foi possível enviar a solicitação de duelo.");
  } finally {
    duelandoEmAndamento = false;
  }
}

async function responderSolicitacaoDuelo(dueloId, aceitar) {
  if (!usuarioAtual || !perfilAtual || duelandoEmAndamento) return;

  const dueloLocal = [...duelosRecebidos, ...duelosEnviados].find((d) => d.id === dueloId);
  if (!dueloLocal) {
    mostrarToast("Solicitação de duelo não encontrada.");
    return;
  }

  if (!aceitar) {
    duelandoEmAndamento = true;
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, "duels", dueloId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("Solicitação não encontrada.");
        const d = snap.data();
        if (d.status !== "pending") throw new Error("Esta solicitação já foi respondida.");
        if (d.toUserId !== usuarioAtual.uid) throw new Error("Apenas o jogador desafiado pode recusar.");
        tx.update(ref, { status: "rejected", resolvedAt: serverTimestamp() });
      });

      duelosRecebidos = duelosRecebidos.map((d) => (d.id === dueloId ? { ...d, status: "rejected" } : d));
      if (dueloAtivoEmVisualizacao?.id === dueloId) {
        dueloAtivoEmVisualizacao = { ...dueloAtivoEmVisualizacao, status: "rejected" };
      }
      mostrarToast("Solicitação de duelo recusada.");
      render();
    } catch (err) {
      console.error("Erro ao recusar duelo:", err);
      mostrarToast(err?.message || "Não foi possível recusar o duelo.");
    } finally {
      duelandoEmAndamento = false;
    }
    return;
  }

  duelandoEmAndamento = true;
  try {
    const ehQuemRecebeu = dueloLocal.toUserId === usuarioAtual.uid;
    const outroUid = ehQuemRecebeu ? dueloLocal.fromUserId : dueloLocal.toUserId;
    const outroNome = ehQuemRecebeu ? dueloLocal.fromUserName : dueloLocal.toUserName;

    let perfilOutro =
      perfilConsultado && perfilConsultado.uid === outroUid ? perfilConsultado : null;
    let cartasOutro =
      perfilConsultado && perfilConsultado.uid === outroUid ? cartasPerfilConsultado : [];

    if (!perfilOutro) {
      const snapOutro = await getDoc(doc(db, "users", outroUid));
      if (!snapOutro.exists()) throw new Error("Perfil do adversário não encontrado.");
      perfilOutro = snapOutro.data();
      const snapCartasOutro = await getDocs(query(collection(db, "cards"), where("ownerId", "==", outroUid)));
      cartasOutro = snapCartasOutro.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        classe: normalizarClasse(d.data().classe, d.data().characterId)
      }));
    }

    const meuTime = rolarTimeParaDuelo(perfilAtual, minhasCartas);
    const timeOutro = rolarTimeParaDuelo(perfilOutro, cartasOutro);

    if (meuTime.escaladas === 0) {
      throw new Error("Escale pelo menos 1 carta no seu time antes de aceitar o duelo.");
    }
    if (timeOutro.escaladas === 0) {
      throw new Error(`${outroNome} não possui cartas escaladas no time.`);
    }

    let desempateInfo = "";
    let euVenci = meuTime.totalRyous > timeOutro.totalRyous;
    const dadoEu = Math.floor(Math.random() * 6) + 1;
    let dadoOutro = Math.floor(Math.random() * 6) + 1;

    if (meuTime.totalRyous === timeOutro.totalRyous) {
      if (dadoEu === dadoOutro) {
        dadoOutro = dadoEu === 6 ? 5 : dadoEu + 1;
      }
      euVenci = dadoEu > dadoOutro;
      desempateInfo = `Empate na rolagem dos times (${meuTime.totalRyous} Ryous)! Dado de sorteio: Você (${dadoEu}) vs ${outroNome} (${dadoOutro}).`;
    } else {
      desempateInfo = `Dado de apoio: Você (${dadoEu}) vs ${outroNome} (${dadoOutro}) • Maior soma pelas probabilidades dos slots decide o vencedor.`;
    }

    const variacaoEu = euVenci ? 100 : -50;
    const variacaoOutro = euVenci ? -50 : 100;

    let novoMeuSaldo = Math.max(0, (perfilAtual.pontos || 0) + variacaoEu);
    let novoOutroSaldo = Math.max(0, (perfilOutro.pontos || 0) + variacaoOutro);

    const fromTotal = ehQuemRecebeu ? timeOutro.totalRyous : meuTime.totalRyous;
    const toTotal = ehQuemRecebeu ? meuTime.totalRyous : timeOutro.totalRyous;
    const winnerUserId = euVenci ? usuarioAtual.uid : outroUid;

    await runTransaction(db, async (tx) => {
      const dueloRef = doc(db, "duels", dueloId);
      const meuRef = doc(db, "users", usuarioAtual.uid);
      const outroRef = doc(db, "users", outroUid);

      const [dueloSnap, meuSnap, outroSnap] = await Promise.all([
        tx.get(dueloRef),
        tx.get(meuRef),
        tx.get(outroRef)
      ]);

      if (!dueloSnap.exists()) throw new Error("Duelo não encontrado.");
      const dAtual = dueloSnap.data();
      if (dAtual.status !== "pending") throw new Error("Este duelo já foi encerrado.");

      const dadosMeu = meuSnap.data() || {};
      const saldoAtualMeu = Number(dadosMeu.pontos ?? perfilAtual.pontos ?? 0);
      novoMeuSaldo = Math.max(0, saldoAtualMeu + variacaoEu);
      tx.update(meuRef, { pontos: novoMeuSaldo });

      if (outroSnap.exists()) {
        const dadosOutro = outroSnap.data() || {};
        const saldoAtualOutro = Number(dadosOutro.pontos ?? perfilOutro.pontos ?? 0);
        const saldoFinalOutro = Math.max(0, saldoAtualOutro + variacaoOutro);
        tx.update(outroRef, { pontos: saldoFinalOutro });
        if (perfilConsultado && perfilConsultado.uid === outroUid) {
          novoOutroSaldo = saldoFinalOutro;
        }
      }

      const slotsMeu = obterTimeSlots(perfilAtual);
      const cardsMeu = SLOTS_TIME_DEF
        .map((def) => minhasCartas.find((c) => c.id === slotsMeu[def.key]))
        .filter(Boolean)
        .map((c) => serializarCartaParaTroca(c));

      const slotsOutro = obterTimeSlots(perfilOutro);
      const cardsOutro = SLOTS_TIME_DEF
        .map((def) => cartasOutro.find((c) => c.id === slotsOutro[def.key]))
        .filter(Boolean)
        .map((c) => serializarCartaParaTroca(c));

      tx.update(dueloRef, {
        status: "completed",
        winnerUserId,
        fromScore: fromTotal,
        toScore: toTotal,
        fromTeamCards: ehQuemRecebeu ? cardsOutro : cardsMeu,
        toTeamCards: ehQuemRecebeu ? cardsMeu : cardsOutro,
        fromRollDetails: ehQuemRecebeu ? timeOutro.detalhes : meuTime.detalhes,
        toRollDetails: ehQuemRecebeu ? meuTime.detalhes : timeOutro.detalhes,
        desempateInfo,
        resolvedAt: serverTimestamp()
      });
    });

    perfilAtual.pontos = novoMeuSaldo;
    if (perfilConsultado && perfilConsultado.uid === outroUid) {
      perfilConsultado.pontos = novoOutroSaldo;
    }

    const slotsMeuFinal = obterTimeSlots(perfilAtual);
    const cardsMeuFinal = SLOTS_TIME_DEF
      .map((def) => minhasCartas.find((c) => c.id === slotsMeuFinal[def.key]))
      .filter(Boolean)
      .map((c) => serializarCartaParaTroca(c));

    const slotsOutroFinal = obterTimeSlots(perfilOutro);
    const cardsOutroFinal = SLOTS_TIME_DEF
      .map((def) => cartasOutro.find((c) => c.id === slotsOutroFinal[def.key]))
      .filter(Boolean)
      .map((c) => serializarCartaParaTroca(c));

    const dueloConcluido = {
      ...dueloLocal,
      status: "completed",
      winnerUserId,
      fromScore: fromTotal,
      toScore: toTotal,
      fromTeamCards: ehQuemRecebeu ? cardsOutroFinal : cardsMeuFinal,
      toTeamCards: ehQuemRecebeu ? cardsMeuFinal : cardsOutroFinal,
      fromRollDetails: ehQuemRecebeu ? timeOutro.detalhes : meuTime.detalhes,
      toRollDetails: ehQuemRecebeu ? meuTime.detalhes : timeOutro.detalhes,
      desempateInfo
    };

    duelosConcluidosNotificados.add(dueloId);
    dueloAtivoEmVisualizacao = dueloConcluido;
    ultimoResultadoDuelo = montarResultadoDeDueloConcluido(dueloConcluido);

    duelosRecebidos = duelosRecebidos.map((d) => (d.id === dueloId ? dueloConcluido : d));
    duelosEnviados = duelosEnviados.map((d) => (d.id === dueloId ? dueloConcluido : d));

    render();
    abrirModalAnimacaoDuelo(dueloConcluido);
  } catch (err) {
    console.error("Erro ao aceitar/executar duelo:", err);
    mostrarToast(err?.message || "Não foi possível concluir o duelo.");
  } finally {
    duelandoEmAndamento = false;
  }
}

function renderBlocoSolicitacoesDuelo() {
  const pendentesRecebidos = duelosRecebidos.filter((d) => d.status === "pending");
  const pendentesEnviados = duelosEnviados.filter((d) => d.status === "pending");
  const concluidosRecentes = [...duelosRecebidos, ...duelosEnviados]
    .filter((d) => d.status === "completed")
    .slice(0, 4);

  if (pendentesRecebidos.length === 0 && pendentesEnviados.length === 0 && concluidosRecentes.length === 0) {
    return "";
  }

  return `
    <div class="panel s" id="bloco-solicitacoes-duelo">
      <div class="row" style="margin-bottom:10px">
        <h2 style="font-size:20px;margin:0">⚔️ Solicitações & Histórico de Duelos</h2>
        <span class="sp"></span>
        ${pendentesRecebidos.length > 0 ? `<span class="tag">${pendentesRecebidos.length} pendente(s)</span>` : ""}
      </div>

      ${
        pendentesRecebidos.length > 0
          ? `
            <div class="lista-jogadores">
              ${pendentesRecebidos
                .map(
                  (d) => `
                  <div class="jogador-item">
                    <div>
                      <b>${d.fromUserName}</b> <span class="tag">ID: ${d.fromPlayerId}</span> desafiou você para um duelo de times!
                      <div class="slot-meta" style="text-align:left;margin-top:3px">
                        Clique em <b>Ver Perfil & Avaliar</b> para inspecionar o time do desafiante antes de aceitar.
                      </div>
                    </div>
                    <div class="row" style="gap:8px">
                      <button type="button" class="btn w sm" data-abrir-duelo="${d.id}">👁️ Ver Perfil & Avaliar</button>
                      <button type="button" class="btn y sm" data-aceitar-duelo="${d.id}" ${duelandoEmAndamento ? "disabled" : ""}>Aceitar Duelo</button>
                      <button type="button" class="btn sm" data-recusar-duelo="${d.id}" ${duelandoEmAndamento ? "disabled" : ""}>Recusar</button>
                    </div>
                  </div>
                `
                )
                .join("")}
            </div>
          `
          : `<p class="sub" style="margin-bottom:8px">Nenhuma solicitação de duelo pendente para você no momento.</p>`
      }

      ${
        pendentesEnviados.length > 0
          ? `
            <div style="margin-top:12px">
              <div class="slot-meta" style="text-align:left;margin-bottom:6px">Aguardando resposta do adversário:</div>
              <div class="lista-jogadores">
                ${pendentesEnviados
                  .map(
                    (d) => `
                    <div class="jogador-item">
                      <div>
                        Desafio enviado para <b>${d.toUserName}</b> <span class="tag">ID: ${d.toPlayerId}</span>
                      </div>
                      <button type="button" class="btn w sm" data-abrir-duelo="${d.id}">Ver Perfil</button>
                    </div>
                  `
                  )
                  .join("")}
              </div>
            </div>
          `
          : ""
      }

      ${
        concluidosRecentes.length > 0
          ? `
            <div style="margin-top:14px">
              <div class="slot-meta" style="text-align:left;margin-bottom:6px">Duelos concluídos recentes:</div>
              <div class="lista-jogadores">
                ${concluidosRecentes
                  .map((d) => {
                    const euVenci = d.winnerUserId === usuarioAtual?.uid;
                    const souFrom = d.fromUserId === usuarioAtual?.uid;
                    const advNome = souFrom ? d.toUserName : d.fromUserName;
                    const advId = souFrom ? d.toPlayerId : d.fromPlayerId;
                    const meuPts = souFrom ? d.fromScore : d.toScore;
                    const advPts = souFrom ? d.toScore : d.fromScore;
                    return `
                      <div class="jogador-item">
                        <div>
                          <b>${euVenci ? "🏆 Vitória (+100 Ryous)" : "💥 Derrota (-50 Ryous)"}</b> vs <b>${advNome}</b> (ID: ${advId}) • Placar: <b>${meuPts}</b> x <b>${advPts}</b>
                        </div>
                        <button type="button" class="btn w sm" data-abrir-duelo="${d.id}">Ver Detalhes</button>
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          `
          : ""
      }
    </div>
  `;
}

function vincularEventosSolicitacoesDuelo(container) {
  if (!container) return;
  const todosDuelos = [...duelosRecebidos, ...duelosEnviados];
  container.querySelectorAll("[data-abrir-duelo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-abrir-duelo");
      const duelo = todosDuelos.find((d) => d.id === id);
      if (duelo) abrirSolicitacaoDueloNoPerfil(duelo);
    });
  });

  container.querySelectorAll("[data-aceitar-duelo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      responderSolicitacaoDuelo(btn.getAttribute("data-aceitar-duelo"), true);
    });
  });

  container.querySelectorAll("[data-recusar-duelo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      responderSolicitacaoDuelo(btn.getAttribute("data-recusar-duelo"), false);
    });
  });
}

function renderBlocoTimeSomenteLeitura(perfilAlvo, listaCartasAlvo) {
  const slots = obterTimeSlots(perfilAlvo);
  const grupos = [
    { classe: "defensor", titulo: "🛡️ Defensor (2 slots)" },
    { classe: "atacante", titulo: "⚔️ Atacante (2 slots)" },
    { classe: "suporte", titulo: "✨ Suporte (2 slots)" }
  ];

  return `
    <div class="team-grid">
      ${grupos
        .map((grp) => {
          const defs = SLOTS_TIME_DEF.filter((d) => d.classe === grp.classe);
          const bonusDupla = calcularBonusDuplaSlot(slots, grp.classe);
          return `
            <div class="team-group">
              <h3>${grp.titulo}</h3>
              <div class="team-slots">
                ${defs
                  .map((def) => {
                    const cardId = slots[def.key];
                    const carta = cardId ? listaCartasAlvo.find((c) => c.id === cardId) : null;

                    if (!carta) {
                      return `
                        <div class="slot-box">
                          <div class="slot-empty" style="cursor:default">Vazio</div>
                          <div class="slot-meta">${def.titulo}</div>
                        </div>
                      `;
                    }

                    const est = estimarPotencialCartaNoSlot(carta, def.classe, bonusDupla);
                    return `
                      <div class="slot-box">
                        <div class="mini">${criarCardHtml(carta)}</div>
                        <div class="slot-meta">${est.afinidade} • Máx. ${est.chanceMaximaPercent}%</div>
                        <div class="slot-meta">${est.minRol}–${est.maxRol} Ryous/h</div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderPerfilEDuelo(app) {
  const ocupadoMeuTime = obterIdsNoTime(perfilAtual).size;
  const slotsAlvo = perfilConsultado ? obterTimeSlots(perfilConsultado) : null;
  const ocupadosAlvo = perfilConsultado ? obterIdsNoTime(perfilConsultado).size : 0;
  const ehMeuProprioPerfil =
    perfilConsultado &&
    (perfilConsultado.uid === usuarioAtual?.uid || perfilConsultado.playerId === perfilAtual?.playerId);

  const dueloPendenteComConsultado = perfilConsultado
    ? duelosRecebidos.find(
        (d) =>
          d.status === "pending" &&
          (d.fromUserId === perfilConsultado.uid || d.fromPlayerId === perfilConsultado.playerId)
      )
    : null;

  const dueloEnviadoPendenteParaConsultado = perfilConsultado
    ? duelosEnviados.find(
        (d) =>
          d.status === "pending" &&
          (d.toUserId === perfilConsultado.uid || d.toPlayerId === perfilConsultado.playerId)
      )
    : null;

  const animesDisponiveis = perfilConsultado
    ? Array.from(new Set(cartasPerfilConsultado.map((c) => obterAnimeResolvido(c)).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "pt-BR", { sensitivity: "base" })
      )
    : [];

  if (filtroAnimePerfil !== "todos" && !animesDisponiveis.includes(filtroAnimePerfil)) {
    filtroAnimePerfil = "todos";
  }

  const termoBusca = normalizarBuscaColecao(buscaTextoPerfil);
  const cartasFiltradas = perfilConsultado
    ? cartasPerfilConsultado.filter((c) => {
        const animeCarta = obterAnimeResolvido(c);
        const personagemCarta = obterPersonagemResolvido(c);
        const bordaNum = Math.min(3, Math.max(1, Number(c.borda) || 1));
        if (filtroAnimePerfil !== "todos" && animeCarta !== filtroAnimePerfil) return false;
        if (filtroBordaPerfil !== "todas" && bordaNum !== Number(filtroBordaPerfil)) return false;
        if (termoBusca) {
          const matchP = normalizarBuscaColecao(personagemCarta).includes(termoBusca);
          const matchA = normalizarBuscaColecao(animeCarta).includes(termoBusca);
          if (!matchP && !matchA) return false;
        }
        return true;
      })
    : [];

  app.innerHTML = `
    <h1>Perfil & Duelo por Código</h1>
    <p class="sub">Busque um jogador pelo código (ID) para avaliar o time e a coleção dele, enviar solicitações de duelo ou aceitar desafios recebidos.</p>

    <div class="panel">
      <div class="row" style="margin-bottom:10px">
        <input
          id="input-id-perfil"
          class="txt"
          type="text"
          maxlength="6"
          placeholder="Ex: A7K9M2"
          style="max-width:220px;text-transform:uppercase"
          value="${perfilConsultado?.playerId || ""}"
        >
        <button type="button" class="btn y" id="btn-buscar-perfil-id">Ver Perfil</button>
        ${
          perfilConsultado && !ehMeuProprioPerfil && dueloPendenteComConsultado
            ? `
              <button type="button" class="btn y" id="btn-aceitar-duelo-perfil" ${duelandoEmAndamento ? "disabled" : ""}>✅ Aceitar Duelo</button>
              <button type="button" class="btn" id="btn-recusar-duelo-perfil" ${duelandoEmAndamento ? "disabled" : ""}>❌ Recusar</button>
            `
            : perfilConsultado && !ehMeuProprioPerfil && !dueloEnviadoPendenteParaConsultado
            ? `<button type="button" class="btn" id="btn-desafiar-duelo" ${duelandoEmAndamento ? "disabled" : ""}>⚔️ Desafiar para Duelo</button>`
            : ""
        }
      </div>
      <p id="status-busca-perfil" class="sub" style="margin-bottom:0">
        ${
          perfilConsultado
            ? `Perfil de <b>${perfilConsultado.nome}</b> (ID: <b>${perfilConsultado.playerId}</b>) • ${cartasPerfilConsultado.length} carta(s) na coleção${
                dueloEnviadoPendenteParaConsultado ? " • <b>Solicitação de duelo enviada (aguardando resposta)</b>" : ""
              }${dueloPendenteComConsultado ? " • <b>Este jogador desafiou você! Avalie o time abaixo e aceite ou recuse.</b>" : ""}`
            : "Informe o código de 6 caracteres de outro jogador para inspecionar o perfil ou duelar."
        }
      </p>
    </div>

    ${renderBlocoSolicitacoesDuelo()}

    ${
      ultimoResultadoDuelo
        ? `
          <div class="panel ${ultimoResultadoDuelo.venceu ? "c" : ""}">
            <div class="row" style="margin-bottom:8px">
              <h2>${ultimoResultadoDuelo.venceu ? "🏆 Vitória no Duelo! (+100 Ryous)" : "💥 Derrota no Duelo! (-50 Ryous)"}</h2>
              <span class="sp"></span>
              <span class="duel-dice">🎲 Rolagem de Probabilidades</span>
            </div>
            ${ultimoResultadoDuelo.desempateInfo ? `<p class="sub" style="font-weight:800">${ultimoResultadoDuelo.desempateInfo}</p>` : ""}

            <div class="duel-scoreboard">
              <div class="duel-box ${ultimoResultadoDuelo.venceu ? "win" : "lose"}">
                <b>Você (${perfilAtual?.nome || "Jogador"})</b>
                <div class="duel-score">${ultimoResultadoDuelo.meuTotal} Ryous</div>
                <div class="slot-meta">${ultimoResultadoDuelo.meusDetalhes.map((d) => `${d.personagem} (${"★".repeat(d.estrelas)} • ${d.afinidade}): +${d.ryous}`).join(" • ") || "Sem cartas"}</div>
              </div>
              <div class="vs">VS</div>
              <div class="duel-box ${!ultimoResultadoDuelo.venceu ? "win" : "lose"}">
                <b>${ultimoResultadoDuelo.adversarioNome} (ID: ${ultimoResultadoDuelo.adversarioId})</b>
                <div class="duel-score">${ultimoResultadoDuelo.advTotal} Ryous</div>
                <div class="slot-meta">${ultimoResultadoDuelo.advDetalhes.map((d) => `${d.personagem} (${"★".repeat(d.estrelas)} • ${d.afinidade}): +${d.ryous}`).join(" • ") || "Sem cartas"}</div>
              </div>
            </div>
          </div>
        `
        : ""
    }

    ${
      perfilConsultado
        ? `
          <div class="panel c" id="perfil-consultado-time">
            <div class="row" style="margin-bottom:8px">
              <div>
                <h2>Time de ${perfilConsultado.nome} <span class="tag">ID: ${perfilConsultado.playerId}</span></h2>
                <p class="sub" style="margin-bottom:0">
                  Time montado: <b>${ocupadosAlvo}/6</b> • Seu time atual: <b>${ocupadoMeuTime}/6</b> •
                  Regras do duelo: vencedor ganha <b>+100 Ryous</b> e perdedor perde <b>-50 Ryous</b>.
                </p>
              </div>
              <span class="sp"></span>
              ${
                !ehMeuProprioPerfil && dueloPendenteComConsultado
                  ? `
                    <button type="button" class="btn y" id="btn-aceitar-duelo-perfil-2" ${duelandoEmAndamento ? "disabled" : ""}>✅ Aceitar Duelo</button>
                    <button type="button" class="btn" id="btn-recusar-duelo-perfil-2" ${duelandoEmAndamento ? "disabled" : ""}>❌ Recusar</button>
                  `
                  : !ehMeuProprioPerfil && !dueloEnviadoPendenteParaConsultado
                  ? `<button type="button" class="btn y" id="btn-desafiar-duelo-2" ${duelandoEmAndamento ? "disabled" : ""}>⚔️ Desafiar para Duelo</button>`
                  : ehMeuProprioPerfil
                  ? `<span class="readonly-badge">Seu Perfil</span>`
                  : `<span class="readonly-badge">Solicitação Enviada</span>`
              }
            </div>

            ${renderBlocoTimeSomenteLeitura(perfilConsultado, cartasPerfilConsultado)}
          </div>

          <div class="panel" id="perfil-consultado-colecao">
            <div class="row" style="margin-bottom:12px">
              <h2 style="font-size:20px;margin:0">
                Coleção de ${perfilConsultado.nome} (${cartasFiltradas.length}/${cartasPerfilConsultado.length})
              </h2>
              <span class="sp"></span>
              <span class="readonly-badge">👁️ Apenas visualização</span>
            </div>

            <div class="row" style="margin-bottom:14px">
              <input
                id="input-busca-perfil-colecao"
                class="txt"
                type="text"
                placeholder="Buscar personagem ou anime..."
                style="min-width:220px;flex:1;max-width:300px"
                value="${buscaTextoPerfil.replace(/"/g, "&quot;")}"
              >

              <label style="font-size:13px;font-weight:800;display:flex;align-items:center;gap:6px">
                Anime:
                <select id="filtro-anime-perfil" class="txt">
                  <option value="todos" ${filtroAnimePerfil === "todos" ? "selected" : ""}>Todos os animes</option>
                  ${animesDisponiveis
                    .map(
                      (animeNome) =>
                        `<option value="${animeNome.replace(/"/g, "&quot;")}" ${
                          filtroAnimePerfil === animeNome ? "selected" : ""
                        }>${animeNome}</option>`
                    )
                    .join("")}
                </select>
              </label>

              <label style="font-size:13px;font-weight:800;display:flex;align-items:center;gap:6px">
                Borda:
                <select id="filtro-borda-perfil" class="txt">
                  <option value="todas" ${filtroBordaPerfil === "todas" ? "selected" : ""}>Todas as bordas</option>
                  <option value="1" ${filtroBordaPerfil === "1" ? "selected" : ""}>★ 1 Estrela</option>
                  <option value="2" ${filtroBordaPerfil === "2" ? "selected" : ""}>★★ 2 Estrelas</option>
                  <option value="3" ${filtroBordaPerfil === "3" ? "selected" : ""}>★★★ 3 Estrelas</option>
                </select>
              </label>
            </div>

            ${
              cartasPerfilConsultado.length === 0
                ? `<div class="empty"><p class="sub">Este jogador ainda não possui cartas na coleção.</p></div>`
                : cartasFiltradas.length === 0
                ? `<div class="empty"><p class="sub">Nenhuma carta encontrada com esses filtros.</p></div>`
                : `
                  <div class="cards" id="perfil-consultado-grid">
                    ${cartasFiltradas
                      .map((c) => {
                        const noTimeAlvo = slotsAlvo && Object.values(slotsAlvo).includes(c.id);
                        return `
                          <div style="position:relative">
                            ${criarCardHtml(c, c.inTrade ? "em-troca" : "")}
                            ${noTimeAlvo ? `<span class="qd">NO TIME</span>` : ""}
                          </div>
                        `;
                      })
                      .join("")}
                  </div>
                `
            }
          </div>
        `
        : ""
    }
  `;

  vincularEventosSolicitacoesDuelo(app);

  if (perfilConsultado) {
    vincularVisualizacaoCartas(document.getElementById("perfil-consultado-time"), cartasPerfilConsultado);
    vincularVisualizacaoCartas(document.getElementById("perfil-consultado-grid"), cartasFiltradas);
  }

  document.getElementById("btn-buscar-perfil-id")?.addEventListener("click", () => consultarPerfilJogadorPorId());
  document.getElementById("input-id-perfil")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      consultarPerfilJogadorPorId();
    }
  });

  document.getElementById("btn-desafiar-duelo")?.addEventListener("click", enviarSolicitacaoDuelo);
  document.getElementById("btn-desafiar-duelo-2")?.addEventListener("click", enviarSolicitacaoDuelo);

  if (dueloPendenteComConsultado) {
    document
      .getElementById("btn-aceitar-duelo-perfil")
      ?.addEventListener("click", () => responderSolicitacaoDuelo(dueloPendenteComConsultado.id, true));
    document
      .getElementById("btn-aceitar-duelo-perfil-2")
      ?.addEventListener("click", () => responderSolicitacaoDuelo(dueloPendenteComConsultado.id, true));
    document
      .getElementById("btn-recusar-duelo-perfil")
      ?.addEventListener("click", () => responderSolicitacaoDuelo(dueloPendenteComConsultado.id, false));
    document
      .getElementById("btn-recusar-duelo-perfil-2")
      ?.addEventListener("click", () => responderSolicitacaoDuelo(dueloPendenteComConsultado.id, false));
  }

  const inputBuscaPerfil = document.getElementById("input-busca-perfil-colecao");
  inputBuscaPerfil?.addEventListener("input", (e) => {
    buscaTextoPerfil = e.target.value;
    const cursorPos = e.target.selectionStart;
    renderPerfilEDuelo(app);
    const novoInput = document.getElementById("input-busca-perfil-colecao");
    if (novoInput) {
      novoInput.focus();
      if (typeof cursorPos === "number") {
        novoInput.setSelectionRange(cursorPos, cursorPos);
      }
    }
  });

  document.getElementById("filtro-anime-perfil")?.addEventListener("change", (e) => {
    filtroAnimePerfil = e.target.value;
    renderPerfilEDuelo(app);
  });

  document.getElementById("filtro-borda-perfil")?.addEventListener("change", (e) => {
    filtroBordaPerfil = e.target.value;
    renderPerfilEDuelo(app);
  });
}

function renderBlocoTime(slots) {
  const grupos = [
    { classe: "defensor", titulo: "🛡️ Defensor (2 slots)" },
    { classe: "atacante", titulo: "⚔️ Atacante (2 slots)" },
    { classe: "suporte", titulo: "✨ Suporte (2 slots)" }
  ];

  return `
    <div class="team-grid">
      ${grupos
        .map((grp) => {
          const defs = SLOTS_TIME_DEF.filter((d) => d.classe === grp.classe);
          const bonusDupla = calcularBonusDuplaSlot(slots, grp.classe);
          return `
            <div class="team-group">
              <h3>${grp.titulo}</h3>
              <div class="team-slots">
                ${defs
                  .map((def) => {
                    const cardId = slots[def.key];
                    const carta = cardId ? minhasCartas.find((c) => c.id === cardId) : null;
                    const ativo = slotAtivoSelecao === def.key;

                    if (!carta) {
                      return `
                        <div class="slot-box">
                          <button type="button" class="slot-empty" data-escolher-slot="${def.key}" style="${ativo ? "outline:3px solid var(--pink)" : ""}">
                            ${ativo ? "Selecione abaixo" : `+ ${def.titulo}`}
                          </button>
                          <div class="slot-meta">Vazio • Ideal: ${CLASSES_INFO[def.classe].label}</div>
                        </div>
                      `;
                    }

                    const est = estimarPotencialCartaNoSlot(carta, def.classe, bonusDupla);
                    return `
                      <div class="slot-box">
                        <div class="mini">${criarCardHtml(carta)}</div>
                        <div class="slot-meta">
                          ${est.afinidade} • Máx. ${est.chanceMaximaPercent}%
                        </div>
                        <div class="slot-meta">${est.minRol}–${est.maxRol} Ryous/h</div>
                        <div class="row" style="gap:6px">
                          <button type="button" class="btn w" style="padding:3px 8px;font-size:11px" data-escolher-slot="${def.key}">Trocar</button>
                          <button type="button" class="btn" style="padding:3px 8px;font-size:11px" data-remover-slot="${def.key}">Remover</button>
                        </div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderSeletorCartaParaSlot(slots) {
  if (!slotAtivoSelecao) return "";
  const defAlvo = SLOTS_TIME_DEF.find((d) => d.key === slotAtivoSelecao);
  if (!defAlvo) return "";

  const idsEmUso = new Set(Object.values(slots).filter(Boolean));
  let disponiveis = minhasCartas.filter(
    (c) => !c.inTrade && !c.inAuction && (!idsEmUso.has(c.id) || slots[defAlvo.key] === c.id)
  );

  if (filtroClasseSlot !== "todas") {
    disponiveis = disponiveis.filter((c) => normalizarClasse(c.classe, c.characterId) === filtroClasseSlot);
  }

  if (ordenacaoEstrelasSlot === "menor-maior") {
    disponiveis = [...disponiveis].sort((a, b) => (Number(a.borda) || 1) - (Number(b.borda) || 1));
  } else if (ordenacaoEstrelasSlot === "maior-menor") {
    disponiveis = [...disponiveis].sort((a, b) => (Number(b.borda) || 1) - (Number(a.borda) || 1));
  }

  const bonusDupla = calcularBonusDuplaSlot(slots, defAlvo.classe);

  return `
    <div class="panel s" style="margin-top:16px">
      <div class="row" style="margin-bottom:10px">
        <h3 style="font-size:16px">Escalar em ${defAlvo.titulo} (${CLASSES_INFO[defAlvo.classe].icone} ${CLASSES_INFO[defAlvo.classe].label})</h3>
        <span class="sp"></span>
        <button type="button" class="btn w" id="btn-cancelar-slot">Cancelar</button>
      </div>

      <div class="row" style="margin-bottom:14px">
        <label style="font-size:13px;font-weight:800">
          Classe:
          <select id="filtro-classe-slot" class="txt">
            <option value="todas" ${filtroClasseSlot === "todas" ? "selected" : ""}>Todas</option>
            <option value="defensor" ${filtroClasseSlot === "defensor" ? "selected" : ""}>🛡️ Defensor</option>
            <option value="atacante" ${filtroClasseSlot === "atacante" ? "selected" : ""}>⚔️ Atacante</option>
            <option value="suporte" ${filtroClasseSlot === "suporte" ? "selected" : ""}>✨ Suporte</option>
          </select>
        </label>

        <label style="font-size:13px;font-weight:800">
          Estrelas:
          <select id="ordenacao-estrelas-slot" class="txt">
            <option value="padrao" ${ordenacaoEstrelasSlot === "padrao" ? "selected" : ""}>Padrão</option>
            <option value="menor-maior" ${ordenacaoEstrelasSlot === "menor-maior" ? "selected" : ""}>★ Menor → ★★★ Maior</option>
            <option value="maior-menor" ${ordenacaoEstrelasSlot === "maior-menor" ? "selected" : ""}>★★★ Maior → ★ Menor</option>
          </select>
        </label>
      </div>

      ${
        disponiveis.length === 0
          ? `<p class="sub">Nenhuma carta encontrada com esse filtro no seu inventário.</p>`
          : `
            <div class="cards" id="seletor-slot-grid">
              ${disponiveis
                .map((c) => {
                  const est = estimarPotencialCartaNoSlot(c, defAlvo.classe, bonusDupla);
                  const classeCarta = normalizarClasse(c.classe, c.characterId);
                  return `
                    <div class="slot-box">
                      <div class="mini">${criarCardHtml(c)}</div>
                      <div class="slot-meta">${CLASSES_INFO[classeCarta].icone} ${CLASSES_INFO[classeCarta].label}</div>
                      <div class="slot-meta">
                        ${est.afinidade} (${est.chanceMaximaPercent}% máx.)
                      </div>
                      <button type="button" class="btn y" style="padding:5px 10px;font-size:12px" data-confirmar-carta="${c.id}">Escalar</button>
                    </div>
                  `;
                })
                .join("")}
            </div>
          `
      }
    </div>
  `;
}

function obterRotaAtual() {
  const hash = (window.location.hash || "#inicio").replace(/^#/, "");
  return ["inicio", "pacotes", "colecao", "trocas", "leilao", "jogadores"].includes(hash) ? hash : "inicio";
}

function renderNav(rota) {
  const nav = document.getElementById("nav");
  if (!nav) return;

  const pendentesRecebidas = trocasRecebidas.filter((t) => t.status === "pending").length;
  const pendentesDuelos = duelosRecebidos.filter((d) => d.status === "pending").length;

  const itens = [
    { id: "inicio", label: "Início" },
    { id: "pacotes", label: "Pacotes" },
    { id: "colecao", label: "Coleção", badge: minhasCartas.length },
    { id: "trocas", label: "Trocas", badge: pendentesRecebidas > 0 ? pendentesRecebidas : null },
    { id: "leilao", label: "Leilão", badge: leiloesAtivos.length > 0 ? leiloesAtivos.length : null },
    { id: "jogadores", label: "Perfil & Duelo", badge: pendentesDuelos > 0 ? pendentesDuelos : null }
  ];

  nav.innerHTML = itens
    .map(
      (item) => `
      <a href="#${item.id}" class="${rota === item.id ? "on" : ""}">
        ${item.label}${typeof item.badge === "number" ? `<b>${item.badge}</b>` : ""}
      </a>
    `
    )
    .join("");
}

function atualizarStatusTempoNaTela() {
  if (!usuarioAtual || !perfilAtual) return;
  const rota = obterRotaAtual();
  const semLimite = ehContaSemLimite();

  if (rota === "inicio") {
    const { ciclos, restanteMs } = calcularCiclosCompletosHora();
    const podeColetar = semLimite || ciclos > 0;
    const statusCicloEl = document.getElementById("status-ciclo-time");
    if (statusCicloEl) {
      statusCicloEl.innerHTML = podeColetar
        ? `<b>${semLimite ? Math.max(1, ciclos) : ciclos} ciclo(s) pronto(s)</b>`
        : `Próximo ciclo em <b>${formatarDuracao(restanteMs)}</b>`;
    }
    const btnColetar = document.getElementById("btn-coletar-time");
    if (btnColetar) {
      const bloqueado = coletandoTimeEmAndamento || Date.now() - ultimaColetaConcluidaEm < 1500 || !podeColetar;
      btnColetar.disabled = bloqueado;
      btnColetar.textContent = coletandoTimeEmAndamento
        ? "Coletando..."
        : `Coletar Ryous ${semLimite ? "(Ilimitado)" : ciclos > 0 ? `(${ciclos}h)` : ""}`.trim();
    }
  } else if (rota === "pacotes") {
    const ultimoGratis = perfilAtual?.ultimoResgateGratis || 0;
    const decorridoGratis = Date.now() - ultimoGratis;
    const gratisPronto = semLimite || decorridoGratis >= TRINTA_MINUTOS_MS;
    const restanteGratis = Math.max(0, TRINTA_MINUTOS_MS - decorridoGratis);
    const statusGratisEl = document.getElementById("status-gratis-pacote");
    if (statusGratisEl) {
      statusGratisEl.textContent = gratisPronto
        ? "Disponível agora!"
        : `Próximo em ${formatarDuracao(restanteGratis)}`;
    }
    const btnGratis = document.getElementById("btn-pacote-gratis");
    if (btnGratis) {
      btnGratis.disabled = !gratisPronto;
      btnGratis.textContent = gratisPronto ? "Resgatar Grátis" : formatarDuracao(restanteGratis);
    }
  }
}

function renderInicio(app) {
  const slots = obterTimeSlots(perfilAtual);
  const ocupados = obterIdsNoTime(perfilAtual).size;
  const { ciclos, restanteMs } = calcularCiclosCompletosHora();
  const faixaHora = estimarFaixaTimePorHora();
  const semLimite = ehContaSemLimite();
  const podeColetar = semLimite || ciclos > 0;
  const destaque = minhasCartas[0];

  app.innerHTML = `
    <div class="grid">
      ${renderBlocoSolicitacoesDuelo()}
      <div class="panel hero">
        <div>
          <span class="tag">ID: ${perfilAtual?.playerId || "---"}</span>
          <h2 style="margin-top:10px">${saudacaoPorHora()}, ${perfilAtual?.nome || "Jogador"}!</h2>
          <p class="sub">Monte seu time de 6 cartas, encaixe Defensores, Atacantes e Suportes nos slots certos e colete Ryous a cada 1 hora.</p>
          <div class="row">
            <a class="btn" href="#pacotes" style="text-decoration:none">Abrir Pacotes</a>
            <a class="btn y" href="#trocas" style="text-decoration:none">Trocar Cartas</a>
            <a class="btn w" href="#leilao" style="text-decoration:none">Leilão</a>
            <a class="btn w" href="#jogadores" style="text-decoration:none">Perfil & Duelo</a>
            ${criarBotaoDiscordHtml()}
          </div>
        </div>
        <div class="fx" id="hero-destaque-box">
          <div class="sfx">BAFO!</div>
          <div class="tilt">
            ${destaque ? criarCardHtml(destaque) : `<div class="slot-empty" style="width:185px;color:var(--ink);background:var(--paper)">Sem cartas ainda</div>`}
          </div>
        </div>
      </div>

      ${renderPainelVinculoDiscord()}

      <div class="panel c" id="bloco-time-container">
        <div class="row">
          <div>
            <h2>Seu Time (${ocupados}/6)</h2>
            <p class="sub" style="margin-bottom:4px">
              Estimativa por hora: <b>${faixaHora.minTotal}–${faixaHora.maxTotal} Ryous/h</b> •
              <span id="status-ciclo-time">${podeColetar ? `<b>${semLimite ? Math.max(1, ciclos) : ciclos} ciclo(s) pronto(s)</b>` : `Próximo ciclo em <b>${formatarDuracao(restanteMs)}</b>`}</span>
            </p>
          </div>
          <span class="sp"></span>
          <button type="button" class="btn y" id="btn-coletar-time" ${!coletandoTimeEmAndamento && podeColetar ? "" : "disabled"}>
            ${coletandoTimeEmAndamento ? "Coletando..." : `Coletar Ryous ${semLimite ? "(Ilimitado)" : ciclos > 0 ? `(${ciclos}h)` : ""}`}
          </button>
        </div>

        ${renderBlocoTime(slots)}
        ${renderSeletorCartaParaSlot(slots)}

        ${
          ultimoResultadoColeta
            ? `
              <div class="roll-log">
                <b>Última coleta: +${ultimoResultadoColeta.totalGerado} Ryous</b> (${ultimoResultadoColeta.ciclos} ciclo(s))
                <div style="margin-top:4px">${ultimoResultadoColeta.detalhes.join(" • ")}</div>
              </div>
            `
            : ""
        }
      </div>
    </div>
  `;

  vincularEventosDiscord(app);
  vincularEventosSolicitacoesDuelo(app);
  vincularVisualizacaoCartas(document.getElementById("hero-destaque-box"), minhasCartas);
  vincularVisualizacaoCartas(document.getElementById("bloco-time-container"), minhasCartas);
  document.getElementById("btn-coletar-time")?.addEventListener("click", coletarRyousTime);
  document.getElementById("btn-cancelar-slot")?.addEventListener("click", () => {
    slotAtivoSelecao = null;
    render();
  });

  document.getElementById("filtro-classe-slot")?.addEventListener("change", (e) => {
    filtroClasseSlot = e.target.value;
    render();
  });

  document.getElementById("ordenacao-estrelas-slot")?.addEventListener("change", (e) => {
    ordenacaoEstrelasSlot = e.target.value;
    render();
  });

  app.querySelectorAll("[data-escolher-slot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      slotAtivoSelecao = btn.getAttribute("data-escolher-slot");
      render();
    });
  });

  app.querySelectorAll("[data-remover-slot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      atribuirCartaAoSlot(btn.getAttribute("data-remover-slot"), null);
    });
  });

  app.querySelectorAll("[data-confirmar-carta]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (slotAtivoSelecao) {
        atribuirCartaAoSlot(slotAtivoSelecao, btn.getAttribute("data-confirmar-carta"));
      }
    });
  });
}

function renderPacotes(app) {
  const semLimite = ehContaSemLimite();
  const ultimoGratis = perfilAtual?.ultimoResgateGratis || 0;
  const decorridoGratis = Date.now() - ultimoGratis;
  const gratisPronto = semLimite || decorridoGratis >= TRINTA_MINUTOS_MS;
  const restanteGratis = Math.max(0, TRINTA_MINUTOS_MS - decorridoGratis);
  const saldo = perfilAtual?.pontos || 0;
  const estoqueClassico = Math.max(0, Number(perfilAtual?.pacotesClassicos || 0));
  const estoquePremium = Math.max(0, Number(perfilAtual?.pacotesPremiuns || 0));

  app.innerHTML = `
    <h1>Pacotes</h1>
    <p class="sub">Cada pacote entrega 3 cartas com classe (🛡️, ⚔️, ✨), impressão única e borda de 1 a 3 estrelas.</p>
    <div class="grid g2">
      <div class="panel">
        <div class="pack">
          <div class="pk" style="--a:#19d3e6;--b:#2563eb">★</div>
          <h3>Pacote Grátis</h3>
          <p class="sub">3 cartas • 1★ (82%) • 2★ (15%) • 3★ (3%)<br><span id="status-gratis-pacote">${gratisPronto ? "Disponível agora!" : `Próximo em ${formatarDuracao(restanteGratis)}`}</span></p>
          <button type="button" class="btn y" id="btn-pacote-gratis" ${gratisPronto ? "" : "disabled"}>
            ${gratisPronto ? "Resgatar Grátis" : formatarDuracao(restanteGratis)}
          </button>
        </div>
      </div>

      <div class="panel c">
        <div class="pack">
          <div class="pk" style="--a:#ff4f8b;--b:#8b5cf6">✦</div>
          <h3>Pacote Clássico</h3>
          <p class="sub">3 cartas • 1★ (70%) • 2★ (23%) • 3★ (7%)<br>Custo: <b>${PRECO_PACOTE_CLASSICO} Ryous</b>${estoqueClassico > 0 ? ` • Em estoque: <b>${estoqueClassico}</b>` : ""}</p>
          <button type="button" class="btn" id="btn-pacote-classico" ${estoqueClassico > 0 || semLimite || saldo >= PRECO_PACOTE_CLASSICO ? "" : "disabled"}>
            ${estoqueClassico > 0 ? `Abrir do Estoque (${estoqueClassico})` : `Comprar (${PRECO_PACOTE_CLASSICO} Ryous)`}
          </button>
        </div>
      </div>

      <div class="panel s">
        <div class="pack">
          <div class="pk" style="--a:#ffd23f;--b:#f97316">♛</div>
          <h3>Pacote Premium</h3>
          <p class="sub">3 cartas • 1★ (45%) • 2★ (38%) • 3★ (17%)<br>Custo: <b>${PRECO_PACOTE_PREMIUM} Ryous</b>${estoquePremium > 0 ? ` • Em estoque: <b>${estoquePremium}</b>` : ""}</p>
          <button type="button" class="btn y" id="btn-pacote-premium" ${estoquePremium > 0 || semLimite || saldo >= PRECO_PACOTE_PREMIUM ? "" : "disabled"}>
            ${estoquePremium > 0 ? `Abrir do Estoque (${estoquePremium})` : `Comprar (${PRECO_PACOTE_PREMIUM} Ryous)`}
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("btn-pacote-gratis")?.addEventListener("click", () => {
    abrirPacoteFirestore("gratis", 3, 0, false);
  });
  document.getElementById("btn-pacote-classico")?.addEventListener("click", () => {
    abrirPacoteFirestore("classico", 3, PRECO_PACOTE_CLASSICO, estoqueClassico > 0);
  });
  document.getElementById("btn-pacote-premium")?.addEventListener("click", () => {
    abrirPacoteFirestore("premium", 3, PRECO_PACOTE_PREMIUM, estoquePremium > 0);
  });
}

function renderColecao(app) {
  const idsNoTime = obterIdsNoTime(perfilAtual);

  const animesDisponiveis = Array.from(
    new Set(minhasCartas.map((c) => obterAnimeResolvido(c)).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));

  if (filtroAnimeColecao !== "todos" && !animesDisponiveis.includes(filtroAnimeColecao)) {
    filtroAnimeColecao = "todos";
  }

  const termoBusca = normalizarBuscaColecao(buscaTextoColecao);

  const cartasFiltradas = minhasCartas.filter((c) => {
    const animeCarta = obterAnimeResolvido(c);
    const personagemCarta = obterPersonagemResolvido(c);
    const bordaNum = Math.min(3, Math.max(1, Number(c.borda) || 1));

    if (filtroAnimeColecao !== "todos" && animeCarta !== filtroAnimeColecao) {
      return false;
    }

    if (filtroBordaColecao !== "todas" && bordaNum !== Number(filtroBordaColecao)) {
      return false;
    }

    if (termoBusca) {
      const matchPersonagem = normalizarBuscaColecao(personagemCarta).includes(termoBusca);
      const matchAnime = normalizarBuscaColecao(animeCarta).includes(termoBusca);
      if (!matchPersonagem && !matchAnime) {
        return false;
      }
    }

    return true;
  });

  const temFiltroAtivo =
    filtroAnimeColecao !== "todos" || filtroBordaColecao !== "todas" || Boolean(buscaTextoColecao.trim());

  app.innerHTML = `
    <h1>Minha Coleção</h1>
    <p class="sub">Total de cartas: <b>${minhasCartas.length}</b></p>

    <div class="panel" style="margin-bottom:24px">
      <div class="row" style="margin-bottom:14px;flex-wrap:wrap;gap:10px">
        <h2 style="font-size:20px;margin:0">
          Suas Cartas (${temFiltroAtivo ? `${cartasFiltradas.length}/${minhasCartas.length}` : minhasCartas.length})
        </h2>
        <span class="sp"></span>
        ${
          temFiltroAtivo
            ? `<button type="button" class="btn w" id="btn-limpar-filtros-colecao" style="padding:6px 12px;font-size:12px">Limpar Filtros</button>`
            : ""
        }
      </div>

      <div class="row" style="margin-bottom:16px;flex-wrap:wrap;gap:10px">
        <input
          id="input-busca-colecao"
          class="txt"
          type="text"
          placeholder="Buscar personagem ou anime..."
          style="min-width:220px;flex:1;max-width:320px"
          value="${buscaTextoColecao.replace(/"/g, "&quot;")}"
        >

        <label style="font-size:13px;font-weight:800;display:flex;align-items:center;gap:6px">
          Anime:
          <select id="filtro-anime-colecao" class="txt">
            <option value="todos" ${filtroAnimeColecao === "todos" ? "selected" : ""}>Todos os animes</option>
            ${animesDisponiveis
              .map(
                (animeNome) =>
                  `<option value="${animeNome.replace(/"/g, "&quot;")}" ${
                    filtroAnimeColecao === animeNome ? "selected" : ""
                  }>${animeNome}</option>`
              )
              .join("")}
          </select>
        </label>

        <label style="font-size:13px;font-weight:800;display:flex;align-items:center;gap:6px">
          Borda:
          <select id="filtro-borda-colecao" class="txt">
            <option value="todas" ${filtroBordaColecao === "todas" ? "selected" : ""}>Todas as bordas</option>
            <option value="1" ${filtroBordaColecao === "1" ? "selected" : ""}>★ Borda 1 (Prata / 1★)</option>
            <option value="2" ${filtroBordaColecao === "2" ? "selected" : ""}>★★ Borda 2 (Azul / 2★)</option>
            <option value="3" ${filtroBordaColecao === "3" ? "selected" : ""}>★★★ Borda 3 (Ouro / 3★)</option>
          </select>
        </label>
      </div>

      ${
        minhasCartas.length === 0
          ? `<div class="empty"><p class="sub">Você ainda não possui cartas. Vá até <b>Pacotes</b> para abrir o seu primeiro!</p></div>`
          : cartasFiltradas.length === 0
          ? `<div class="empty"><p class="sub">Nenhuma carta encontrada com os filtros atuais.</p></div>`
          : `
            <div class="cards" id="colecao-cartas-grid">
              ${cartasFiltradas
                .map(
                  (c) => `
                  <div style="position:relative">
                    ${criarCardHtml(c, c.inTrade || c.inAuction ? "em-troca" : "")}
                    ${idsNoTime.has(c.id) ? `<span class="qd">NO TIME</span>` : ""}
                    ${c.inTrade ? `<span class="qd" style="top:auto;bottom:8px">EM TROCA</span>` : ""}
                    ${!c.inTrade && c.inAuction ? `<span class="qd" style="top:auto;bottom:8px">EM LEILÃO</span>` : ""}
                  </div>
                `
                )
                .join("")}
            </div>
          `
      }
    </div>
  `;

  vincularVisualizacaoCartas(document.getElementById("colecao-cartas-grid"), cartasFiltradas);

  const inputBusca = document.getElementById("input-busca-colecao");
  inputBusca?.addEventListener("input", (e) => {
    buscaTextoColecao = e.target.value;
    const cursorPos = e.target.selectionStart;
    renderColecao(app);
    const novoInput = document.getElementById("input-busca-colecao");
    if (novoInput) {
      novoInput.focus();
      if (typeof cursorPos === "number") {
        novoInput.setSelectionRange(cursorPos, cursorPos);
      }
    }
  });

  document.getElementById("filtro-anime-colecao")?.addEventListener("change", (e) => {
    filtroAnimeColecao = e.target.value;
    renderColecao(app);
  });

  document.getElementById("filtro-borda-colecao")?.addEventListener("change", (e) => {
    filtroBordaColecao = e.target.value;
    renderColecao(app);
  });

  document.getElementById("btn-limpar-filtros-colecao")?.addEventListener("click", () => {
    filtroAnimeColecao = "todos";
    filtroBordaColecao = "todas";
    buscaTextoColecao = "";
    renderColecao(app);
  });
}

function traduzirStatusTroca(status) {
  if (status === "pending") return "Pendente";
  if (status === "accepted") return "Aceita";
  if (status === "rejected") return "Recusada";
  if (status === "cancelled") return "Cancelada";
  if (status === "countered") return "Contraproposta enviada";
  return status || "Desconhecido";
}

function obterCartasVisuaisDaTroca(trade, lado) {
  if (lado === "offered") {
    if (Array.isArray(trade.offeredCards) && trade.offeredCards.length > 0) {
      return trade.offeredCards;
    }
    return reconstruirCartasDeResumo(trade.offeredSummary, `of-${trade.id}`);
  }

  if (Array.isArray(trade.requestedCards) && trade.requestedCards.length > 0) {
    return trade.requestedCards;
  }
  return reconstruirCartasDeResumo(trade.requestedSummary, `req-${trade.id}`);
}

function renderListaTrocas(lista, tipo) {
  if (!lista || lista.length === 0) {
    return `<p class="sub">Nenhuma proposta ${tipo === "recebidas" ? "recebida" : "enviada"} até o momento.</p>`;
  }

  return lista
    .map((t) => {
      const isPending = t.status === "pending";
      const cartasOferecidas = obterCartasVisuaisDaTroca(t, "offered");
      const cartasSolicitadas = obterCartasVisuaisDaTroca(t, "requested");

      let botoes = "";
      if (isPending && tipo === "recebidas") {
        botoes = `
          <div class="row" style="gap:8px;margin-top:14px">
            <button type="button" class="btn y" data-aceitar-troca="${t.id}">Aceitar Troca</button>
            <button type="button" class="btn" data-recusar-troca="${t.id}">Recusar</button>
            <button type="button" class="btn w" data-contraproposta-troca="${t.id}">Contrapropor</button>
          </div>
        `;
      } else if (isPending && tipo === "enviadas") {
        botoes = `
          <div class="row" style="gap:8px;margin-top:14px">
            <button type="button" class="btn" data-cancelar-troca="${t.id}">Cancelar Proposta</button>
          </div>
        `;
      }

      return `
        <div class="panel s" style="margin-bottom:14px" data-trade-card="${t.id}">
          <div class="row" style="margin-bottom:10px">
            <b>${tipo === "recebidas" ? `De: ${t.fromUserName} (ID: ${t.fromPlayerId})` : `Para: ${t.toUserName} (ID: ${t.toPlayerId})`}</b>
            <span class="sp"></span>
            <span class="tag">${traduzirStatusTroca(t.status)}</span>
          </div>

          <div class="swap" style="margin-top:6px">
            <div class="side">
              <h3>Oferece (${t.fromUserName}) • ${cartasOferecidas.length} carta(s)</h3>
              <div class="cards">
                ${cartasOferecidas.map((c) => `<div class="mini">${criarCardHtml(c)}</div>`).join("")}
              </div>
            </div>
            <div class="vs">⇄</div>
            <div class="side">
              <h3>Solicita (${t.toUserName}) • ${cartasSolicitadas.length} carta(s)</h3>
              <div class="cards">
                ${cartasSolicitadas.map((c) => `<div class="mini">${criarCardHtml(c)}</div>`).join("")}
              </div>
            </div>
          </div>

          ${botoes}
        </div>
      `;
    })
    .join("");
}

function renderTrocas(app) {
  const pendentesRecebidas = trocasRecebidas.filter((t) => t.status === "pending").length;

  app.innerHTML = `
    <h1>Trocas por ID</h1>
    <p class="sub">Busque um jogador pelo ID de 6 caracteres, envie propostas ou responda às trocas recebidas.</p>
    <div class="tabs">
      <button type="button" class="${abaTrocas === "proposta" ? "on" : ""}" id="tab-proposta">Nova Proposta</button>
      <button type="button" class="${abaTrocas === "recebidas" ? "on" : ""}" id="tab-recebidas">
        Recebidas ${pendentesRecebidas > 0 ? `(${pendentesRecebidas})` : ""}
      </button>
      <button type="button" class="${abaTrocas === "enviadas" ? "on" : ""}" id="tab-enviadas">
        Enviadas (${trocasEnviadas.length})
      </button>
    </div>

    ${
      abaTrocas === "recebidas"
        ? `<div class="panel" id="trocas-recebidas-panel">${renderListaTrocas(trocasRecebidas, "recebidas")}</div>`
        : abaTrocas === "enviadas"
        ? `<div class="panel" id="trocas-enviadas-panel">${renderListaTrocas(trocasEnviadas, "enviadas")}</div>`
        : `
          <div class="panel">
            ${
              contrapropostaOrigemId
                ? `<p class="sub" style="color:var(--pink);font-weight:800;margin-bottom:10px">Modo contraproposta ativo — ao enviar, a proposta anterior será marcada como contraproposta.</p>`
                : ""
            }
            <div class="row" style="margin-bottom:12px">
              <input id="input-id-alvo" class="txt" type="text" maxlength="6" placeholder="Ex: A7K9M2" style="max-width:220px" value="${jogadorAlvo?.playerId || ""}">
              <button type="button" class="btn y" id="btn-buscar-id">Buscar Jogador</button>
            </div>
            <p id="status-busca-jogador" class="sub" style="margin-bottom:12px">
              ${jogadorAlvo ? `Jogador: ${jogadorAlvo.nome} (ID: ${jogadorAlvo.playerId}) • ${cartasAlvo.length} carta(s)` : "Digite o ID de 6 caracteres do outro jogador."}
            </p>

            <div class="swap">
              <div class="side">
                <h3>Suas Cartas (${ofertadasIds.size} selecionada(s))</h3>
                <div class="cards">
                  ${minhasCartas
                    .map((c) => {
                      const bloqueada = Boolean(c.inTrade || c.inAuction);
                      const sel = ofertadasIds.has(c.id);
                      return `
                        <div style="position:relative">
                          ${criarCardHtml(c, `${sel ? "sel" : ""} ${bloqueada ? "em-troca" : ""}`.trim())}
                          ${c.inTrade ? `<span class="qd">EM TROCA</span>` : ""}
                          ${!c.inTrade && c.inAuction ? `<span class="qd">EM LEILÃO</span>` : ""}
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              </div>
              <div class="vs">⇄</div>
              <div class="side">
                <h3>Cartas de ${jogadorAlvo?.nome || "Alvo"} (${solicitadasIds.size} selecionada(s))</h3>
                <div class="cards">
                  ${cartasAlvo
                    .map((c) => {
                      const bloqueada = Boolean(c.inTrade || c.inAuction);
                      const sel = solicitadasIds.has(c.id);
                      return `
                        <div style="position:relative">
                          ${criarCardHtml(c, `${sel ? "sel" : ""} ${bloqueada ? "em-troca" : ""}`.trim())}
                          ${c.inTrade ? `<span class="qd">EM TROCA</span>` : ""}
                          ${!c.inTrade && c.inAuction ? `<span class="qd">EM LEILÃO</span>` : ""}
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              </div>
            </div>

            <button type="button" class="btn" id="btn-enviar-troca">Enviar Proposta de Troca</button>
          </div>
        `
    }
  `;

  const todasTrocas = [...trocasRecebidas, ...trocasEnviadas];
  todasTrocas.forEach((t) => {
    const cardEl = app.querySelector(`[data-trade-card="${t.id}"]`);
    if (!cardEl) return;
    const cartasDaTroca = [
      ...obterCartasVisuaisDaTroca(t, "offered"),
      ...obterCartasVisuaisDaTroca(t, "requested")
    ];
    vincularVisualizacaoCartas(cardEl, cartasDaTroca);
  });

  document.getElementById("tab-proposta")?.addEventListener("click", () => {
    abaTrocas = "proposta";
    render();
  });
  document.getElementById("tab-recebidas")?.addEventListener("click", async () => {
    abaTrocas = "recebidas";
    await carregarTrocasUsuario(false);
    render();
  });
  document.getElementById("tab-enviadas")?.addEventListener("click", async () => {
    abaTrocas = "enviadas";
    await carregarTrocasUsuario(false);
    render();
  });

  document.getElementById("btn-buscar-id")?.addEventListener("click", () => buscarJogadorPorId());
  document.getElementById("btn-enviar-troca")?.addEventListener("click", enviarPropostaTroca);

  const sideEsquerda = app.querySelector(".side:first-of-type");
  const sideDireita = app.querySelector(".side:last-of-type");

  sideEsquerda?.querySelectorAll(".card").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.getAttribute("data-card-id");
      if (!id) return;
      const carta = minhasCartas.find((c) => c.id === id);
      if (carta?.inTrade || carta?.inAuction) {
        mostrarToast("Essa carta já está em uma troca ou leilão.");
        return;
      }
      if (ofertadasIds.has(id)) {
        ofertadasIds.delete(id);
        el.classList.remove("sel");
      } else {
        ofertadasIds.add(id);
        el.classList.add("sel");
      }
      const tituloEsq = sideEsquerda.querySelector("h3");
      if (tituloEsq) tituloEsq.textContent = `Suas Cartas (${ofertadasIds.size} selecionada(s))`;
    });
  });

  sideDireita?.querySelectorAll(".card").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.getAttribute("data-card-id");
      if (!id) return;
      const carta = cartasAlvo.find((c) => c.id === id);
      if (carta?.inTrade || carta?.inAuction) {
        mostrarToast("Essa carta já está em uma troca ou leilão.");
        return;
      }
      if (solicitadasIds.has(id)) {
        solicitadasIds.delete(id);
        el.classList.remove("sel");
      } else {
        solicitadasIds.add(id);
        el.classList.add("sel");
      }
      const tituloDir = sideDireita.querySelector("h3");
      if (tituloDir) {
        tituloDir.textContent = `Cartas de ${jogadorAlvo?.nome || "Alvo"} (${solicitadasIds.size} selecionada(s))`;
      }
    });
  });

  app.querySelectorAll("[data-aceitar-troca]").forEach((btn) => {
    btn.addEventListener("click", () => aceitarTroca(btn.getAttribute("data-aceitar-troca")));
  });

  app.querySelectorAll("[data-recusar-troca]").forEach((btn) => {
    btn.addEventListener("click", () => recusarOuCancelarTroca(btn.getAttribute("data-recusar-troca"), "rejected"));
  });

  app.querySelectorAll("[data-cancelar-troca]").forEach((btn) => {
    btn.addEventListener("click", () => recusarOuCancelarTroca(btn.getAttribute("data-cancelar-troca"), "cancelled"));
  });

  app.querySelectorAll("[data-contraproposta-troca]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-contraproposta-troca");
      const trade = trocasRecebidas.find((t) => t.id === id);
      prepararContraproposta(trade);
    });
  });
}

function render() {
  atualizarEnquadramentoVisual();
  aplicarPlaceholdersEEnquadramentoAuth();

  const topo = document.getElementById("topo-jogo");
  const telaAuth = document.getElementById("tela-auth");
  const app = document.getElementById("app");
  const coinsEl = document.getElementById("coins");
  const idBtn = document.getElementById("btn-meu-id");

  if (!usuarioAtual || !perfilAtual) {
    topo?.classList.add("oculto");
    app?.classList.add("oculto");
    telaAuth?.classList.remove("oculto");
    vincularEventosDiscord(telaAuth || document);
    return;
  }

  telaAuth?.classList.add("oculto");
  topo?.classList.remove("oculto");
  app?.classList.remove("oculto");

  if (coinsEl) coinsEl.textContent = String(perfilAtual.pontos ?? 0);
  if (idBtn) idBtn.textContent = `ID: ${perfilAtual.playerId || "---"}`;

  const rota = obterRotaAtual();
  renderNav(rota);

  if (!app) return;
  if (rota === "pacotes") renderPacotes(app);
  else if (rota === "colecao") renderColecao(app);
  else if (rota === "trocas") renderTrocas(app);
  else if (rota === "leilao") renderLeilao(app);
  else if (rota === "jogadores") renderPerfilEDuelo(app);
  else renderInicio(app);
}

function alternarTelaAuth(tela) {
  const viewLogin = document.getElementById("auth-view-login");
  const viewCadastro = document.getElementById("auth-view-cadastro");
  const erroEl = document.getElementById("auth-erro");
  if (erroEl) erroEl.textContent = "";

  if (tela === "cadastro") {
    viewLogin?.classList.add("oculto");
    viewCadastro?.classList.remove("oculto");
  } else {
    viewCadastro?.classList.add("oculto");
    viewLogin?.classList.remove("oculto");
  }

  aplicarPlaceholdersEEnquadramentoAuth();
}

async function resolverEmailParaLogin(identificador) {
  const limpo = identificador.trim();
  if (limpo.includes("@")) {
    return limpo;
  }

  const alvoLower = limpo.toLowerCase();
  const qLower = query(collection(db, "users"), where("nomeLower", "==", alvoLower));
  const snapLower = await getDocs(qLower);
  if (!snapLower.empty) {
    const emailEncontrado = snapLower.docs[0].data()?.email;
    if (emailEncontrado) return emailEncontrado;
  }

  const qExato = query(collection(db, "users"), where("nome", "==", limpo));
  const snapExato = await getDocs(qExato);
  if (!snapExato.empty) {
    const emailEncontrado = snapExato.docs[0].data()?.email;
    if (emailEncontrado) return emailEncontrado;
  }

  return null;
}

document.getElementById("btn-ir-cadastro")?.addEventListener("click", () => {
  alternarTelaAuth("cadastro");
});

document.getElementById("btn-ir-login")?.addEventListener("click", () => {
  alternarTelaAuth("login");
});

document.getElementById("btn-login")?.addEventListener("click", async (e) => {
  e.preventDefault();
  const identificador = (document.getElementById("login-identificador")?.value || "").trim();
  const senha = document.getElementById("login-senha")?.value || "";
  const erroEl = document.getElementById("auth-erro");
  const btn = e.currentTarget;

  if (erroEl) erroEl.textContent = "";

  if (!identificador || !senha) {
    if (erroEl) erroEl.textContent = "Informe seu nome de jogador ou e-mail e a sua senha.";
    return;
  }

  btn.disabled = true;
  const textoOriginal = btn.textContent;
  btn.textContent = "Entrando...";

  try {
    const emailParaLogin = await resolverEmailParaLogin(identificador);
    if (!emailParaLogin) {
      if (erroEl) {
        erroEl.textContent = "Nome de jogador não encontrado. Tente entrar com o e-mail ou cadastre-se.";
      }
      return;
    }
    await signInWithEmailAndPassword(auth, emailParaLogin, senha);
  } catch (err) {
    console.error("Erro login:", err);
    if (erroEl) {
      erroEl.textContent =
        err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" || err.code === "auth/user-not-found"
          ? "Login ou senha inválidos. Verifique seus dados ou cadastre uma nova conta."
          : `Falha ao entrar (${err.code || err.message})`;
    }
  } finally {
    btn.disabled = false;
    btn.textContent = textoOriginal;
  }
});

document.getElementById("btn-cadastrar")?.addEventListener("click", async (e) => {
  e.preventDefault();
  const nome = (document.getElementById("auth-nome")?.value || "").trim();
  const email = (document.getElementById("auth-email")?.value || "").trim();
  const senha = document.getElementById("auth-senha")?.value || "";
  const erroEl = document.getElementById("auth-erro");
  const btn = e.currentTarget;

  if (erroEl) erroEl.textContent = "";

  if (!nome) {
    if (erroEl) erroEl.textContent = "Digite seu nome de jogador para cadastrar.";
    return;
  }

  if (!email || senha.length < 6) {
    if (erroEl) erroEl.textContent = "Informe um e-mail válido e senha com pelo menos 6 caracteres.";
    return;
  }

  btn.disabled = true;
  const textoOriginal = btn.textContent;
  btn.textContent = "Cadastrando...";

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, senha);
    await garantirPerfilUsuario(cred.user, nome);
  } catch (err) {
    console.error("Erro cadastro:", err);
    if (erroEl) {
      erroEl.textContent =
        err.code === "auth/email-already-in-use"
          ? "Este e-mail já está cadastrado. Vá para a tela de Entrar e use seu login e senha."
          : `Erro ao cadastrar (${err.code || err.message})`;
    }
  } finally {
    btn.disabled = false;
    btn.textContent = textoOriginal;
  }
});

window.addEventListener("resize", atualizarEnquadramentoVisual);

window.addEventListener("hashchange", async () => {
  if (!usuarioAtual || !perfilAtual) return;
  const rotaAtual = obterRotaAtual();
  if (rotaAtual === "trocas") {
    await carregarTrocasUsuario(false);
  } else if (rotaAtual === "jogadores" || rotaAtual === "inicio") {
    await carregarDuelosUsuario(false);
  }
  render();
});

setInterval(() => {
  atualizarStatusTempoNaTela();
}, 1000);

atualizarEnquadramentoVisual();
aplicarPlaceholdersEEnquadramentoAuth();

onAuthStateChanged(auth, async (user) => {
  if (carregandoSessao) return;
  carregandoSessao = true;
  try {
    usuarioAtual = user || null;
    if (!usuarioAtual) {
      pararListenersTempoReal();
      perfilAtual = null;
      minhasCartas = [];
      jogadorAlvo = null;
      cartasAlvo = [];
      trocasRecebidas = [];
      trocasEnviadas = [];
      ultimaAtualizacaoTrocas = 0;
      ofertadasIds.clear();
      solicitadasIds.clear();
      contrapropostaOrigemId = null;
      slotAtivoSelecao = null;
      limpezaEstadoSessaoFeita = false;
      perfilConsultado = null;
      cartasPerfilConsultado = [];
      duelosRecebidos = [];
      duelosEnviados = [];
      ultimaAtualizacaoDuelos = 0;
      dueloAtivoEmVisualizacao = null;
      ultimoResultadoDuelo = null;
      leiloesAtivos = [];
      render();
      return;
    }
    await carregarDadosJogo();
    iniciarListenersTempoReal(usuarioAtual.uid);
  } finally {
    carregandoSessao = false;
  }
});

function registrarServiceWorkerJogo() {
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register("./sw.js");

      if (registration.waiting) {
        mostrarToast("Nova versão do jogo pronta! Atualizando em instantes...");
        registration.waiting.postMessage({ tipo: "ATIVAR_NOVA_VERSAO" });
      }

      registration.addEventListener("updatefound", () => {
        const novaWorker = registration.installing;
        if (!novaWorker) return;

        novaWorker.addEventListener("statechange", () => {
          if (novaWorker.state === "installed" && navigator.serviceWorker.controller) {
            mostrarToast("Nova versão do app disponível!");
            novaWorker.postMessage({ tipo: "ATIVAR_NOVA_VERSAO" });
          }
        });
      });

      let recarregouPorSw = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (recarregouPorSw) return;
        recarregouPorSw = true;
        window.location.reload();
      });
    } catch (err) {
      console.warn("Falha ao registrar Service Worker:", err);
    }
  });
}

registrarServiceWorkerJogo();