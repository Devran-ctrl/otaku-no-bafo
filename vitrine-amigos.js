import {
  doc,
  getDoc,
  getDocs,
  updateDoc,
  addDoc,
  collection,
  query,
  where,
  limit,
  arrayUnion,
  arrayRemove,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CLASSES_INFO = {
  atacante: { sigla: "ATK", nome: "Atacante", cor: "#ef4444" },
  defensor: { sigla: "DEF", nome: "Defensor", cor: "#3b82f6" },
  suporte: { sigla: "SUP", nome: "Suporte", cor: "#10b981" }
};

function normalizarClasse(classe) {
  const c = String(classe || "").trim().toLowerCase();
  if (c === "defensor" || c === "def") return "defensor";
  if (c === "suporte" || c === "sup") return "suporte";
  return "atacante";
}

function formatarPrint(n) {
  return `#${String(Math.max(1, Number(n) || 1)).padStart(2, "0")}`;
}

function formatarEstrelas(borda) {
  const qtd = Math.min(3, Math.max(1, Number(borda) || 1));
  return "★".repeat(qtd);
}

export class VitrineAmigosManager {
  constructor({ db, containerId, getUsuarioAtual }) {
    this.db = db;
    this.container = document.getElementById(containerId);
    this.getUsuarioAtual = getUsuarioAtual;
    this.estado = {
      aba: "amigos",
      amigoSelecionado: null,
      cartasAmigo: [],
      minhasCartas: [],
      filtroAnime: "todos",
      filtroClasse: "todos",
      filtroEstrelas: "todos",
      ordenacao: "padrao",
      modalTrocaCartaAlvo: null,
      mensagem: ""
    };
  }

  async iniciar() {
    if (!this.container) return;
    await this.carregarMinhasCartas();
    await this.render();
  }

  async carregarMinhasCartas() {
    const atual = this.getUsuarioAtual?.();
    if (!atual?.uid) {
      this.estado.minhasCartas = [];
      return;
    }
    const snap = await getDocs(
      query(collection(this.db, "cards"), where("ownerId", "==", atual.uid))
    );
    this.estado.minhasCartas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async alternarCardFlex(cartaId) {
    const atual = this.getUsuarioAtual?.();
    if (!atual?.uid) return;

    const ref = doc(this.db, "users", atual.uid);
    const snap = await getDoc(ref);
    const atuais = Array.isArray(snap.data()?.vitrineCards) ? [...snap.data().vitrineCards] : [];

    if (atuais.includes(cartaId)) {
      await updateDoc(ref, { vitrineCards: arrayRemove(cartaId) });
      this.estado.mensagem = "Carta removida do seu Card Flex.";
    } else {
      if (atuais.length >= 3) {
        this.estado.mensagem = "Limite de 3 cartas no Card Flex atingido. Remova uma antes.";
        await this.render();
        return;
      }
      await updateDoc(ref, { vitrineCards: arrayUnion(cartaId) });
      this.estado.mensagem = "Carta fixada no seu Card Flex!";
    }

    await this.carregarMinhasCartas();
    await this.render();
  }

  async adicionarAmigo(termoRaw) {
    const atual = this.getUsuarioAtual?.();
    if (!atual?.uid) return;
    const termo = String(termoRaw || "").trim();
    if (!termo) return;

    let alvo = null;
    const porId = await getDocs(
      query(collection(this.db, "users"), where("playerId", "==", termo), limit(1))
    ).catch(() => null);

    if (porId && !porId.empty) {
      alvo = porId.docs[0];
    } else {
      const todos = await getDocs(collection(this.db, "users"));
      alvo = todos.docs.find(
        (d) =>
          d.id !== atual.uid &&
          String(d.data()?.nome || "").trim().toLowerCase() === termo.toLowerCase()
      );
    }

    if (!alvo || alvo.id === atual.uid) {
      this.estado.mensagem = "Jogador não encontrado com esse ID ou nome.";
      await this.render();
      return;
    }

    await updateDoc(doc(this.db, "users", atual.uid), {
      friends: arrayUnion(alvo.id)
    });
    this.estado.mensagem = `${alvo.data()?.nome || "Jogador"} adicionado aos seus amigos!`;
    await this.render();
  }

  async abrirAmigo(amigoId) {
    const snapUser = await getDoc(doc(this.db, "users", amigoId));
    if (!snapUser.exists()) return;
    const snapCards = await getDocs(
      query(collection(this.db, "cards"), where("ownerId", "==", amigoId))
    );

    this.estado.amigoSelecionado = { id: snapUser.id, ...snapUser.data() };
    this.estado.cartasAmigo = snapCards.docs.map((d) => ({ id: d.id, ...d.data() }));
    this.estado.filtroAnime = "todos";
    this.estado.filtroClasse = "todos";
    this.estado.filtroEstrelas = "todos";
    this.estado.ordenacao = "padrao";
    this.estado.aba = "amigo";
    await this.render();
  }

  async curtirVitrine(amigoId) {
    const atual = this.getUsuarioAtual?.();
    if (!atual?.uid || !amigoId) return;

    const ref = doc(this.db, "users", amigoId);
    const snap = await getDoc(ref);
    const likes = Array.isArray(snap.data()?.vitrineLikes) ? snap.data().vitrineLikes : [];

    await updateDoc(ref, {
      vitrineLikes: likes.includes(atual.uid)
        ? arrayRemove(atual.uid)
        : arrayUnion(atual.uid)
    });

    if (this.estado.amigoSelecionado?.id === amigoId) {
      await this.abrirAmigo(amigoId);
    } else {
      await this.render();
    }
  }

  async proporTroca(cartaAmigo, minhaCartaId) {
    const atual = this.getUsuarioAtual?.();
    const amigo = this.estado.amigoSelecionado;
    const minhaCarta = this.estado.minhasCartas.find((c) => c.id === minhaCartaId);
    if (!atual?.uid || !amigo?.id || !cartaAmigo?.id || !minhaCarta) return;

    await addDoc(collection(this.db, "trades"), {
      fromUserId: atual.uid,
      fromUserName: atual.dados?.nome || "Jogador",
      toUserId: amigo.id,
      toUserName: amigo.nome || "Amigo",
      offeredCardId: minhaCarta.id,
      offeredCardSnapshot: {
        personagem: minhaCarta.personagem,
        anime: minhaCarta.anime,
        borda: minhaCarta.borda,
        print: minhaCarta.print,
        classe: minhaCarta.classe
      },
      requestedCardId: cartaAmigo.id,
      requestedCardSnapshot: {
        personagem: cartaAmigo.personagem,
        anime: cartaAmigo.anime,
        borda: cartaAmigo.borda,
        print: cartaAmigo.print,
        classe: cartaAmigo.classe
      },
      status: "pending",
      createdAt: serverTimestamp()
    });

    this.estado.modalTrocaCartaAlvo = null;
    this.estado.mensagem = `Troca proposta para ${amigo.nome || "o amigo"} pela carta ${cartaAmigo.personagem}!`;
    await this.render();
  }

  renderCarta(carta, modo = "normal", destacada = false) {
    const cls = CLASSES_INFO[normalizarClasse(carta.classe)] || CLASSES_INFO.atacante;
    const borda = Math.min(3, Math.max(1, Number(carta.borda) || 1));
    const corBorda = borda === 3 ? "#eab308" : borda === 2 ? "#38bdf8" : "#94a3b8";

    return `
      <div style="border:2px solid ${corBorda};border-radius:12px;padding:10px;background:#171529;color:#fff;display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
          <span style="background:${cls.cor};color:#fff;padding:2px 7px;border-radius:6px;font-weight:700;">${cls.sigla}</span>
          <span style="color:#ffd23f;font-weight:700;">${formatarPrint(carta.print)}</span>
        </div>
        ${
          carta.imagem
            ? `<img src="${carta.imagem}" alt="${carta.personagem}" style="width:100%;height:130px;object-fit:cover;border-radius:8px;background:#0d0c18;" />`
            : `<div style="height:130px;border-radius:8px;background:#24213d;display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:700;">${(carta.personagem || "?")[0]}</div>`
        }
        <div style="font-weight:700;font-size:14px;">${carta.personagem || "Personagem"}</div>
        <div style="font-size:12px;color:#b8b2d8;">${carta.anime || "Anime"}</div>
        <div style="color:${corBorda};font-size:15px;font-weight:700;">${formatarEstrelas(borda)}</div>
        ${
          modo === "flex"
            ? `<button data-flex-id="${carta.id}" style="margin-top:auto;padding:6px 8px;border-radius:8px;border:none;cursor:pointer;font-weight:700;background:${destacada ? "#f59e0b" : "#334155"};color:#fff;">
                ${destacada ? "★ Card Flex (Remover)" : "+ Fixar no Card Flex"}
              </button>`
            : ""
        }
        ${
          modo === "amigo"
            ? carta.inTrade
              ? `<span style="margin-top:auto;font-size:12px;color:#f87171;font-weight:700;">Em troca</span>`
              : `<button data-troca-id="${carta.id}" style="margin-top:auto;padding:6px 8px;border-radius:8px;border:none;cursor:pointer;font-weight:700;background:#10b981;color:#08130e;">
                  ⇄ Propor troca
                </button>`
            : ""
        }
      </div>
    `;
  }

  async render() {
    if (!this.container) return;
    const atual = this.getUsuarioAtual?.();
    if (!atual?.uid) {
      this.container.innerHTML = `<p style="color:#cbd5e1;">Entre na sua conta para acessar Amigos e Card Flex.</p>`;
      return;
    }

    const meuSnap = await getDoc(doc(this.db, "users", atual.uid));
    const meuPerfil = meuSnap.data() || {};
    const amigosIds = Array.isArray(meuPerfil.friends) ? meuPerfil.friends : [];
    const flexIds = Array.isArray(meuPerfil.vitrineCards) ? meuPerfil.vitrineCards : [];
    const minhasFlex = this.estado.minhasCartas.filter((c) => flexIds.includes(c.id));

    let html = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        <button data-aba="amigos" style="padding:8px 14px;border-radius:8px;border:none;cursor:pointer;font-weight:700;background:${this.estado.aba === "amigos" ? "#eab308" : "#272440"};color:${this.estado.aba === "amigos" ? "#111" : "#fff"};">
          👥 Amigos (${amigosIds.length})
        </button>
        <button data-aba="flex" style="padding:8px 14px;border-radius:8px;border:none;cursor:pointer;font-weight:700;background:${this.estado.aba === "flex" ? "#eab308" : "#272440"};color:${this.estado.aba === "flex" ? "#111" : "#fff"};">
          ✦ Card Flex (${flexIds.length}/3)
        </button>
        ${
          this.estado.amigoSelecionado
            ? `<button data-aba="amigo" style="padding:8px 14px;border-radius:8px;border:none;cursor:pointer;font-weight:700;background:${this.estado.aba === "amigo" ? "#38bdf8" : "#272440"};color:${this.estado.aba === "amigo" ? "#08121e" : "#fff"};">
                🎴 ${this.estado.amigoSelecionado.nome || "Amigo"}
              </button>`
            : ""
        }
      </div>
    `;

    if (this.estado.mensagem) {
      html += `<div style="margin-bottom:12px;padding:10px 12px;border-radius:8px;background:#1e293b;color:#fde047;font-size:13px;">${this.estado.mensagem}</div>`;
    }

    if (this.estado.aba === "amigos") {
      html += `
        <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;">
          <input id="campo-amigo" type="text" placeholder="ID do jogador ou nome do amigo" style="flex:1;min-width:220px;padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff;" />
          <button id="btn-add-amigo" style="padding:8px 14px;border-radius:8px;border:none;cursor:pointer;font-weight:700;background:#38bdf8;color:#08121e;">+ Adicionar</button>
        </div>
      `;

      if (!amigosIds.length) {
        html += `<p style="color:#94a3b8;">Nenhum amigo adicionado ainda.</p>`;
      } else {
        html += `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(275px,1fr));gap:12px;">`;
        for (const aid of amigosIds) {
          const aSnap = await getDoc(doc(this.db, "users", aid));
          if (!aSnap.exists()) continue;
          const aDados = aSnap.data() || {};
          const aCardsSnap = await getDocs(
            query(collection(this.db, "cards"), where("ownerId", "==", aid))
          );
          const aCards = aCardsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          const qtd3Estrelas = aCards.filter((c) => Number(c.borda) === 3).length;
          const aFlexIds = Array.isArray(aDados.vitrineCards) ? aDados.vitrineCards : [];
          const aFlexCartas = aCards.filter((c) => aFlexIds.includes(c.id)).slice(0, 3);
          const curtidas = Array.isArray(aDados.vitrineLikes) ? aDados.vitrineLikes.length : 0;

          html += `
            <div style="border:1px solid #334155;border-radius:12px;padding:12px;background:#131122;display:flex;flex-direction:column;gap:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <div>
                  <strong style="font-size:15px;color:#fff;">${aDados.nome || "Jogador"}</strong>
                  <div style="font-size:12px;color:#94a3b8;">${aCards.length} cartas • ${qtd3Estrelas}x 3★ • ♥ ${curtidas}</div>
                </div>
                <span style="background:#eab308;color:#111;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;">CARD FLEX</span>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
                ${
                  aFlexCartas.length
                    ? aFlexCartas
                        .map(
                          (c) => `
                        <div style="background:#1e1b34;border-radius:8px;padding:6px;text-align:center;">
                          <div style="font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.personagem}</div>
                          <div style="font-size:10px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.anime}</div>
                          <div style="font-size:11px;color:#eab308;">${formatarEstrelas(c.borda)} ${formatarPrint(c.print)}</div>
                        </div>`
                        )
                        .join("")
                    : `<div style="grid-column:1/-1;font-size:12px;color:#64748b;">Sem destaque no Card Flex.</div>`
                }
              </div>
              <div style="display:flex;gap:8px;">
                <button data-ver-amigo="${aid}" style="flex:1;padding:7px 10px;border-radius:8px;border:none;cursor:pointer;font-weight:700;background:#6366f1;color:#fff;">Abrir vitrine</button>
                <button data-curtir-amigo="${aid}" style="padding:7px 10px;border-radius:8px;border:1px solid #f43f5e;cursor:pointer;background:transparent;color:#f43f5e;font-weight:700;">♥ ${curtidas}</button>
              </div>
            </div>
          `;
        }
        html += `</div>`;
      }
    }

    if (this.estado.aba === "flex") {
      html += `
        <div style="margin-bottom:14px;padding:12px;border-radius:12px;background:#171529;border:1px solid #eab308;">
          <div style="font-weight:800;color:#fde047;margin-bottom:8px;">✦ CARD FLEX — DESTAQUES DO PERFIL (ATÉ 3 CARTAS)</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(185px,1fr));gap:10px;">
            ${
              minhasFlex.length
                ? minhasFlex.map((c) => this.renderCarta(c, "flex", true)).join("")
                : `<p style="color:#94a3b8;font-size:13px;">Selecione até 3 cartas abaixo para exibir na sua vitrine pública.</p>`
            }
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(185px,1fr));gap:10px;">
          ${this.estado.minhasCartas
            .map((c) => this.renderCarta(c, "flex", flexIds.includes(c.id)))
            .join("")}
        </div>
      `;
    }

    if (this.estado.aba === "amigo" && this.estado.amigoSelecionado) {
      const amigo = this.estado.amigoSelecionado;
      const aFlexIds = Array.isArray(amigo.vitrineCards) ? amigo.vitrineCards : [];
      const aFlexCartas = this.estado.cartasAmigo.filter((c) => aFlexIds.includes(c.id)).slice(0, 3);
      const curtidas = Array.isArray(amigo.vitrineLikes) ? amigo.vitrineLikes.length : 0;
      const animes = [...new Set(this.estado.cartasAmigo.map((c) => c.anime).filter(Boolean))];

      const filtradas = this.estado.cartasAmigo
        .filter((c) => {
          const okAnime = this.estado.filtroAnime === "todos" || c.anime === this.estado.filtroAnime;
          const okClasse =
            this.estado.filtroClasse === "todos" ||
            normalizarClasse(c.classe) === this.estado.filtroClasse;
          const okEstrelas =
            this.estado.filtroEstrelas === "todos" ||
            Number(c.borda) === Number(this.estado.filtroEstrelas);
          return okAnime && okClasse && okEstrelas;
        })
        .sort((a, b) => {
          if (this.estado.ordenacao === "print") {
            return (Number(a.print) || 9999) - (Number(b.print) || 9999);
          }
          if (this.estado.ordenacao === "estrelas") {
            return (Number(b.borda) || 0) - (Number(a.borda) || 0);
          }
          return 0;
        });

      html += `
        <div style="border:1px solid #38bdf8;border-radius:12px;padding:14px;background:#131122;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div>
              <span style="background:#eab308;color:#111;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;margin-right:6px;">CARD FLEX</span>
              <strong style="font-size:17px;color:#fff;">${amigo.nome || "Jogador"}</strong>
              <span style="color:#94a3b8;font-size:13px;margin-left:8px;">${this.estado.cartasAmigo.length} cartas</span>
            </div>
            <button data-curtir-amigo="${amigo.id}" style="padding:6px 12px;border-radius:8px;border:1px solid #f43f5e;background:transparent;color:#f43f5e;font-weight:700;cursor:pointer;">♥ Admirar (${curtidas})</button>
          </div>

          <div style="font-size:12px;font-weight:700;color:#fde047;margin-bottom:8px;">DESTAQUES CARD FLEX</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-bottom:14px;">
            ${
              aFlexCartas.length
                ? aFlexCartas.map((c) => this.renderCarta(c, "amigo")).join("")
                : `<span style="color:#94a3b8;font-size:13px;">Sem cartas fixadas na vitrine.</span>`
            }
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <select id="f-anime" style="padding:6px 10px;border-radius:8px;background:#0f172a;color:#fff;border:1px solid #475569;">
              <option value="todos">Todos os animes</option>
              ${animes.map((a) => `<option value="${a}" ${this.estado.filtroAnime === a ? "selected" : ""}>${a}</option>`).join("")}
            </select>
            <select id="f-classe" style="padding:6px 10px;border-radius:8px;background:#0f172a;color:#fff;border:1px solid #475569;">
              <option value="todos" ${this.estado.filtroClasse === "todos" ? "selected" : ""}>Todas as classes</option>
              <option value="atacante" ${this.estado.filtroClasse === "atacante" ? "selected" : ""}>ATK</option>
              <option value="defensor" ${this.estado.filtroClasse === "defensor" ? "selected" : ""}>DEF</option>
              <option value="suporte" ${this.estado.filtroClasse === "suporte" ? "selected" : ""}>SUP</option>
            </select>
            <select id="f-estrelas" style="padding:6px 10px;border-radius:8px;background:#0f172a;color:#fff;border:1px solid #475569;">
              <option value="todos" ${this.estado.filtroEstrelas === "todos" ? "selected" : ""}>Todas as estrelas</option>
              <option value="3" ${this.estado.filtroEstrelas === "3" ? "selected" : ""}>3★</option>
              <option value="2" ${this.estado.filtroEstrelas === "2" ? "selected" : ""}>2★</option>
              <option value="1" ${this.estado.filtroEstrelas === "1" ? "selected" : ""}>1★</option>
            </select>
            <select id="f-ordem" style="padding:6px 10px;border-radius:8px;background:#0f172a;color:#fff;border:1px solid #475569;">
              <option value="padrao" ${this.estado.ordenacao === "padrao" ? "selected" : ""}>Ordem padrão</option>
              <option value="print" ${this.estado.ordenacao === "print" ? "selected" : ""}>Menor #print</option>
              <option value="estrelas" ${this.estado.ordenacao === "estrelas" ? "selected" : ""}>Mais estrelas</option>
            </select>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;">
            ${filtradas.map((c) => this.renderCarta(c, "amigo")).join("")}
          </div>
        </div>
      `;
    }

    if (this.estado.modalTrocaCartaAlvo) {
      const alvo = this.estado.modalTrocaCartaAlvo;
      const minhasLivres = this.estado.minhasCartas.filter((c) => !c.inTrade);
      html += `
        <div style="position:fixed;inset:0;background:rgba(0,0,0,0.75);display:flex;align-items:center;justify-content:center;padding:16px;z-index:999;">
          <div style="background:#18152b;border:1px solid #10b981;border-radius:14px;padding:18px;max-width:440px;width:100%;color:#fff;">
            <h3 style="margin:0 0 8px;">⇄ Propor troca</h3>
            <p style="margin:0 0 12px;font-size:13px;color:#cbd5e1;">
              Carta desejada: <strong>${alvo.personagem} - ${alvo.anime}</strong> (${formatarEstrelas(alvo.borda)} ${formatarPrint(alvo.print)})
            </p>
            <select id="sel-minha-carta" style="width:100%;padding:8px 10px;border-radius:8px;background:#0f172a;color:#fff;border:1px solid #475569;margin-bottom:14px;">
              ${minhasLivres
                .map((mc) => `<option value="${mc.id}">${mc.personagem} - ${mc.anime} (${formatarEstrelas(mc.borda)} ${formatarPrint(mc.print)})</option>`)
                .join("")}
            </select>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
              <button id="btn-fechar-modal" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:transparent;color:#cbd5e1;cursor:pointer;">Cancelar</button>
              <button id="btn-enviar-troca" ${!minhasLivres.length ? "disabled" : ""} style="padding:8px 14px;border-radius:8px;border:none;background:#10b981;color:#08130e;font-weight:700;cursor:pointer;">Enviar proposta</button>
            </div>
          </div>
        </div>
      `;
    }

    this.container.innerHTML = html;
    this.bindEvents();
  }

  bindEvents() {
    this.container.querySelectorAll("[data-aba]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        this.estado.aba = btn.getAttribute("data-aba");
        this.estado.mensagem = "";
        if (this.estado.aba === "flex") await this.carregarMinhasCartas();
        await this.render();
      });
    });

    this.container.querySelector("#btn-add-amigo")?.addEventListener("click", async () => {
      await this.adicionarAmigo(this.container.querySelector("#campo-amigo")?.value || "");
    });

    this.container.querySelectorAll("[data-ver-amigo]").forEach((btn) => {
      btn.addEventListener("click", () => this.abrirAmigo(btn.getAttribute("data-ver-amigo")));
    });

    this.container.querySelectorAll("[data-curtir-amigo]").forEach((btn) => {
      btn.addEventListener("click", () => this.curtirVitrine(btn.getAttribute("data-curtir-amigo")));
    });

    this.container.querySelectorAll("[data-flex-id]").forEach((btn) => {
      btn.addEventListener("click", () => this.alternarCardFlex(btn.getAttribute("data-flex-id")));
    });

    this.container.querySelector("#f-anime")?.addEventListener("change", async (e) => {
      this.estado.filtroAnime = e.target.value;
      await this.render();
    });

    this.container.querySelector("#f-classe")?.addEventListener("change", async (e) => {
      this.estado.filtroClasse = e.target.value;
      await this.render();
    });

    this.container.querySelector("#f-estrelas")?.addEventListener("change", async (e) => {
      this.estado.filtroEstrelas = e.target.value;
      await this.render();
    });

    this.container.querySelector("#f-ordem")?.addEventListener("change", async (e) => {
      this.estado.ordenacao = e.target.value;
      await this.render();
    });

    this.container.querySelectorAll("[data-troca-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await this.carregarMinhasCartas();
        const alvo = this.estado.cartasAmigo.find((c) => c.id === btn.getAttribute("data-troca-id"));
        if (alvo) {
          this.estado.modalTrocaCartaAlvo = alvo;
          await this.render();
        }
      });
    });

    this.container.querySelector("#btn-fechar-modal")?.addEventListener("click", async () => {
      this.estado.modalTrocaCartaAlvo = null;
      await this.render();
    });

    this.container.querySelector("#btn-enviar-troca")?.addEventListener("click", async () => {
      const sel = this.container.querySelector("#sel-minha-carta");
      if (this.estado.modalTrocaCartaAlvo && sel?.value) {
        await this.proporTroca(this.estado.modalTrocaCartaAlvo, sel.value);
      }
    });
  }
}