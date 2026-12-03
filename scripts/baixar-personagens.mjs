import fs from "node:fs/promises";
import path from "node:path";

const PAGINA_INICIAL_PADRAO = 11; // Usado apenas se não existir arquivo de progresso
const QUANTIDADE_PAGINAS_POR_RODADA = 10; // 10 páginas x 50 = até 500 personagens por execução
const POR_PAGINA = 50;
const PAUSA_ENTRE_PAGINAS_MS = 1200;

const PASTA_SAIDA_IMAGENS = path.resolve("assets/cards");
const ARQUIVO_CATALOGO = path.resolve("data/catalogo.json");
const ARQUIVO_PROGRESSO = path.resolve("data/progresso-anilist.json");

const QUERY_ANILIST = `
  query ($page: Int, $perPage: Int) {
    Page(page: $page, perPage: $perPage) {
      characters(sort: FAVOURITES_DESC) {
        id
        name {
          full
        }
        image {
          large
          medium
        }
        media(sort: POPULARITY_DESC, perPage: 1) {
          nodes {
            title {
              romaji
              english
            }
          }
        }
      }
    }
  }
`;

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extensaoPorUrl(url) {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith(".png")) return ".png";
    if (pathname.endsWith(".webp")) return ".webp";
    if (pathname.endsWith(".jpeg")) return ".jpeg";
    return ".jpg";
  } catch {
    return ".jpg";
  }
}

async function existeArquivo(caminho) {
  try {
    await fs.access(caminho);
    return true;
  } catch {
    return false;
  }
}

async function carregarCatalogoExistente() {
  try {
    const raw = await fs.readFile(ARQUIVO_CATALOGO, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Arquivo ainda não existe na primeira execução
  }
  return [];
}

async function carregarProgresso() {
  try {
    const raw = await fs.readFile(ARQUIVO_PROGRESSO, "utf-8");
    const parsed = JSON.parse(raw);
    if (typeof parsed?.ultimaPagina === "number" && parsed.ultimaPagina >= 1) {
      return parsed.ultimaPagina;
    }
  } catch {
    // Ainda não há progresso salvo
  }
  return null;
}

async function salvarProgresso(ultimaPagina) {
  await fs.writeFile(
    ARQUIVO_PROGRESSO,
    JSON.stringify({ ultimaPagina, atualizadoEm: new Date().toISOString() }, null, 2),
    "utf-8"
  );
}

function resolverIntervaloPaginas() {
  const argInicio = Number.parseInt(process.argv[2], 10);
  const argFim = Number.parseInt(process.argv[3], 10);

  if (Number.isFinite(argInicio) && argInicio >= 1) {
    const paginaInicial = argInicio;
    const paginaFinal =
      Number.isFinite(argFim) && argFim >= paginaInicial
        ? argFim
        : paginaInicial + QUANTIDADE_PAGINAS_POR_RODADA - 1;
    return { paginaInicial, paginaFinal, manual: true };
  }

  return { paginaInicial: null, paginaFinal: null, manual: false };
}

async function buscarPaginaPersonagens(page) {
  const resp = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      query: QUERY_ANILIST,
      variables: { page, perPage: POR_PAGINA }
    })
  });

  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} na página ${page}`);
  }

  const json = await resp.json();
  if (json.errors?.length) {
    throw new Error(json.errors[0].message || `Erro GraphQL na página ${page}`);
  }

  return json?.data?.Page?.characters || [];
}

async function baixarImagem(url, destinoAbsoluto) {
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0"
    }
  });

  if (!resp.ok) {
    throw new Error(`Falha ao baixar imagem (${resp.status}): ${url}`);
  }

  const arrayBuffer = await resp.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.byteLength < 1024) {
    throw new Error(`Arquivo de imagem inválido ou vazio: ${url}`);
  }

  await fs.writeFile(destinoAbsoluto, buffer);
}

async function executar() {
  await fs.mkdir(PASTA_SAIDA_IMAGENS, { recursive: true });
  await fs.mkdir(path.dirname(ARQUIVO_CATALOGO), { recursive: true });

  const intervaloManual = resolverIntervaloPaginas();
  const ultimaPaginaSalva = await carregarProgresso();

  const paginaInicial = intervaloManual.manual
    ? intervaloManual.paginaInicial
    : ultimaPaginaSalva !== null
      ? ultimaPaginaSalva + 1
      : PAGINA_INICIAL_PADRAO;

  const paginaFinal = intervaloManual.manual
    ? intervaloManual.paginaFinal
    : paginaInicial + QUANTIDADE_PAGINAS_POR_RODADA - 1;

  const catalogo = await carregarCatalogoExistente();
  const idsVistos = new Set(catalogo.map((item) => item?.id).filter(Boolean));
  const totalInicial = catalogo.length;

  let maiorPaginaProcessada = ultimaPaginaSalva || 0;

  for (let page = paginaInicial; page <= paginaFinal; page++) {
    console.log(`Buscando página ${page}/${paginaFinal} no AniList...`);

    let personagens = [];
    try {
      personagens = await buscarPaginaPersonagens(page);
    } catch (err) {
      console.warn(`Aviso na página ${page}: ${err.message}`);
      await dormir(PAUSA_ENTRE_PAGINAS_MS * 2);
      continue;
    }

    if (!personagens.length) {
      console.log(`Página ${page} retornou vazia (fim dos resultados disponíveis).`);
      break;
    }

    for (const ch of personagens) {
      const nome = ch?.name?.full?.trim();
      const urlImagem = ch?.image?.large || ch?.image?.medium;
      const anime =
        ch?.media?.nodes?.[0]?.title?.english ||
        ch?.media?.nodes?.[0]?.title?.romaji ||
        "Anime";

      if (!ch?.id || !nome || !urlImagem) continue;

      const id = `ani_${ch.id}`;
      if (idsVistos.has(id)) continue;
      idsVistos.add(id);

      const ext = extensaoPorUrl(urlImagem);
      const nomeArquivo = `${id}${ext}`;
      const caminhoAbsoluto = path.join(PASTA_SAIDA_IMAGENS, nomeArquivo);
      const caminhoRelativoWeb = `./assets/cards/${nomeArquivo}`;

      try {
        const jaExiste = await existeArquivo(caminhoAbsoluto);
        if (!jaExiste) {
          await baixarImagem(urlImagem, caminhoAbsoluto);
        }

        const hue = (Number(ch.id) * 37) % 360;

        catalogo.push({
          id,
          anime,
          personagem: nome,
          raridade: "comum",
          pesoClassico: 15,
          pesoPremium: 15,
          cor: `hsl(${hue} 85% 60%)`,
          hue,
          imagem: caminhoRelativoWeb
        });
      } catch (err) {
        console.warn(`Pulando ${nome} (${id}): ${err.message}`);
      }
    }

    maiorPaginaProcessada = Math.max(maiorPaginaProcessada, page);

    if (page < paginaFinal) {
      await dormir(PAUSA_ENTRE_PAGINAS_MS);
    }
  }

  await fs.writeFile(ARQUIVO_CATALOGO, JSON.stringify(catalogo, null, 2), "utf-8");

  if (maiorPaginaProcessada > 0) {
    await salvarProgresso(maiorPaginaProcessada);
  }

  const adicionados = catalogo.length - totalInicial;
  console.log(`\nConcluído! Páginas processadas: ${paginaInicial}..${maiorPaginaProcessada || paginaInicial}`);
  console.log(`+${adicionados} novos personagens adicionados (total: ${catalogo.length}) em ${ARQUIVO_CATALOGO}`);
  console.log(`Próxima execução começará na página ${(maiorPaginaProcessada || paginaFinal) + 1}`);
  console.log(`Imagens salvas em ${PASTA_SAIDA_IMAGENS}`);
}

executar().catch((err) => {
  console.error("Erro fatal:", err);
  process.exit(1);
});