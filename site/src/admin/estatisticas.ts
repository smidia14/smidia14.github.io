// TELA "ESTATÍSTICAS" DO PAINEL (só a equipe vê).
//
// De onde vêm os números: o contador anônimo do site (src/scripts/contador.ts) grava uma
// "visita" por página vista no Firestore. Ao abrir esta tela, o painel:
//   1. junta as visitas dos dias que já acabaram num RESUMO por dia (resumos/AAAA-MM-DD) e
//      apaga as visitas individuais (menos dados guardados = mais privacidade e menos leitura);
//   2. lê os resumos do período escolhido + as visitas de hoje (ao vivo);
//   3. soma tudo e mostra.
// O dia é contado no horário de Brasília.
import * as nuvem from "./nuvem";
import type { Visita } from "./nuvem";
import { linkInterno } from "./sanitizar";

// ---------------------------------------------------------------------------
// Resumo de um dia (ou de um período inteiro, somando os dias)
// ---------------------------------------------------------------------------
type Contagem = Record<string, number>;
interface DadosPagina {
  v: number; // vezes que a página foi vista
  t: number; // soma do tempo (segundos)
  r: number; // soma da rolagem (%)
  e: number; // visitas que COMEÇARAM nesta página
  s: number; // visitas que TERMINARAM nesta página
  x: number; // visitas que entraram e saíram só por esta página (saída rápida)
  n: string; // título
}
export interface Resumo {
  dia: string;
  vis: number; // páginas vistas
  ses: number; // visitas (sessões: a pessoa entrou no site e navegou)
  nov: number; // visitas de quem veio pela primeira vez (neste aparelho)
  ret: number; // visitas de quem já tinha vindo em outro dia
  rej: number; // visitas que viram uma página só
  tempo: number; // soma do tempo nas páginas (segundos; no máximo 30 min por página)
  pag: Record<string, DadosPagina>;
  ori: Contagem; // de onde veio
  pai: Contagem; // país
  est: Contagem; // estado
  cid: Contagem; // cidade
  dis: Contagem; // celular / computador / tablet
  sis: Contagem; // sistema
  nav: Contagem; // navegador
  aco: Contagem; // cliques (baixar PDF, WhatsApp…)
  hs: Contagem; // "diaDaSemana-hora" de quando as visitas começaram
}
const vazio = (dia = ""): Resumo => ({
  dia,
  vis: 0,
  ses: 0,
  nov: 0,
  ret: 0,
  rej: 0,
  tempo: 0,
  pag: {},
  ori: {},
  pai: {},
  est: {},
  cid: {},
  dis: {},
  sis: {},
  nav: {},
  aco: {},
  hs: {},
});

const ZONA = "America/Sao_Paulo";
const partesBR = (d: Date) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const semana = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour), semana };
};
export const diaBR = (d: Date) => partesBR(d).dia;
/** Data (meia-noite de Brasília) de N dias atrás, no formato AAAA-MM-DD. */
function diaMenos(dia: string, n: number) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}
const somar = (c: Contagem, chave: string, n = 1) => {
  const k = chave.trim() || "(não informado)";
  c[k] = (c[k] ?? 0) + n;
};

/** Transforma as visitas de UM dia em resumo. */
export function resumir(dia: string, visitas: Visita[]): Resumo {
  const r = vazio(dia);
  const porSessao = new Map<string, Visita[]>();
  for (const v of visitas) {
    const lista = porSessao.get(v.sessao) ?? [];
    lista.push(v);
    porSessao.set(v.sessao, lista);
  }
  const pagina = (v: Visita) =>
    (r.pag[v.pagina] ??= { v: 0, t: 0, r: 0, e: 0, s: 0, x: 0, n: v.titulo || v.pagina });
  for (const v of visitas) {
    const p = pagina(v);
    const t = Math.min(v.tempo, 1800);
    p.v++;
    p.t += t;
    p.r += v.rolagem;
    if (v.titulo) p.n = v.titulo;
    r.vis++;
    r.tempo += t;
    for (const a of v.acoes) somar(r.aco, a);
  }
  for (const lista of porSessao.values()) {
    lista.sort((a, b) => a.quando.getTime() - b.quando.getTime());
    const primeira = lista.find((v) => v.entrada) ?? lista[0];
    const ultima = lista[lista.length - 1];
    r.ses++;
    if (primeira.retorno) r.ret++;
    else r.nov++;
    pagina(primeira).e++;
    pagina(ultima).s++;
    if (lista.length === 1) {
      r.rej++;
      pagina(primeira).x++;
    }
    const origem = lista.find((v) => v.origem && v.origem !== "(interno)")?.origem ?? primeira.origem;
    somar(r.ori, nomeDaOrigem(origem));
    somar(r.pai, primeira.pais);
    if (primeira.estado) somar(r.est, `${primeira.estado}${primeira.pais && primeira.pais !== "Brazil" ? ` (${primeira.pais})` : ""}`);
    if (primeira.cidade) somar(r.cid, `${primeira.cidade}${primeira.estado ? ` – ${primeira.estado}` : ""}`);
    somar(r.dis, primeira.dispositivo);
    somar(r.sis, primeira.sistema);
    somar(r.nav, primeira.navegador);
    const { semana, hora } = partesBR(primeira.quando);
    somar(r.hs, `${semana}-${hora}`);
  }
  return r;
}

/** Soma vários resumos (dias) num só. */
export function juntar(resumos: Resumo[]): Resumo {
  const total = vazio();
  for (const r of resumos) {
    for (const k of ["vis", "ses", "nov", "ret", "rej", "tempo"] as const) total[k] += r[k] ?? 0;
    for (const k of ["ori", "pai", "est", "cid", "dis", "sis", "nav", "aco", "hs"] as const)
      for (const [chave, n] of Object.entries(r[k] ?? {})) somar(total[k], chave, n);
    for (const [href, p] of Object.entries(r.pag ?? {})) {
      const t = (total.pag[href] ??= { v: 0, t: 0, r: 0, e: 0, s: 0, x: 0, n: p.n });
      t.v += p.v;
      t.t += p.t;
      t.r += p.r;
      t.e += p.e;
      t.s += p.s;
      t.x += p.x;
      t.n = p.n || t.n;
    }
  }
  return total;
}

/** Nomes amigáveis para as origens mais comuns. */
function nomeDaOrigem(o: string) {
  const x = o.toLowerCase();
  if (!x || x === "direto") return "Direto (digitou o endereço, favorito ou app)";
  if (x === "(interno)") return "Direto (digitou o endereço, favorito ou app)";
  if (/whatsapp|wa\.me/.test(x)) return "WhatsApp";
  if (/google\./.test(x) || x === "google") return "Google";
  if (/bing\.|duckduckgo|yahoo|ecosia|brave/.test(x)) return "Outros buscadores";
  if (/facebook|fb\.com|fb$/.test(x)) return "Facebook";
  if (/instagram/.test(x)) return "Instagram";
  if (/youtube|youtu\.be/.test(x)) return "YouTube";
  if (/t\.co$|twitter|x\.com/.test(x)) return "X (Twitter)";
  if (/smidia14\.github\.io|smir14/.test(x)) return "Direto (digitou o endereço, favorito ou app)";
  return o;
}

// ---------------------------------------------------------------------------
// Carregar os dados (Firestore ou demonstração)
// ---------------------------------------------------------------------------
interface Carregado {
  atual: Resumo; // período escolhido
  anterior: Resumo; // período anterior, do mesmo tamanho (para comparar)
  porDia: Resumo[]; // cada dia do período escolhido (para o gráfico)
  inicio: string;
  hoje: string;
}

async function carregar(dias: number, demo: boolean): Promise<Carregado> {
  const hoje = diaBR(new Date());
  const inicio = diaMenos(hoje, dias - 1);
  const inicioAnterior = diaMenos(hoje, dias * 2 - 1);
  let resumos: Resumo[];
  let deHoje: Resumo;
  if (demo) {
    resumos = demonstracao(hoje, dias * 2);
    deHoje = resumos.find((r) => r.dia === hoje) ?? vazio(hoje);
    resumos = resumos.filter((r) => r.dia !== hoje);
  } else {
    // 1. fecha os dias que já acabaram (visitas → resumos)
    const pendentes = await nuvem.lerVisitas();
    const porDia = new Map<string, Visita[]>();
    for (const v of pendentes) {
      const d = diaBR(v.quando);
      porDia.set(d, [...(porDia.get(d) ?? []), v]);
    }
    for (const [d, lista] of porDia) {
      if (d >= hoje) continue;
      await nuvem.fecharDia(
        d,
        resumir(d, lista),
        lista.map((v) => v.id),
      );
    }
    // 2. resumos do período (e do anterior) + hoje ao vivo
    resumos = (await nuvem.lerResumos(inicioAnterior)) as unknown as Resumo[];
    deHoje = resumir(hoje, porDia.get(hoje) ?? []);
  }
  const doPeriodo = [...resumos.filter((r) => r.dia >= inicio && r.dia < hoje), deHoje];
  const anteriores = resumos.filter((r) => r.dia >= inicioAnterior && r.dia < inicio);
  const porDia: Resumo[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const d = diaMenos(hoje, i);
    porDia.push(doPeriodo.find((r) => r.dia === d) ?? vazio(d));
  }
  return { atual: juntar(doPeriodo), anterior: juntar(anteriores), porDia, inicio, hoje };
}

/** Números de mentira para o modo demonstração (o painel aberto com ?demo). */
function demonstracao(hoje: string, dias: number): Resumo[] {
  let semente = 7;
  const sorte = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const paginas = [
    ["/", "Página inicial"],
    ["/departamentos/escola-sabatina/", "Escola Sabatina"],
    ["/biblioteca/2027-1-licao-escola-sabatina-os-milagres-de-jesus/", "Lições 1º semestre 2027"],
    ["/transmissoes-ao-vivo/", "Transmissões ao Vivo"],
    ["/contatos/", "Contatos"],
    ["/doutrinas/", "Doutrinas"],
    ["/centenario/", "Centenário da SMI"],
    ["/download/semana-de-oracao/", "Semana de Oração"],
  ];
  const lugares = [
    ["Brazil", "Sao Paulo", "São Paulo"],
    ["Brazil", "Bahia", "Salvador"],
    ["Brazil", "Minas Gerais", "Belo Horizonte"],
    ["Brazil", "Parana", "Curitiba"],
    ["Portugal", "Lisbon", "Lisboa"],
  ];
  const lista: Resumo[] = [];
  for (let i = 0; i < dias; i++) {
    const dia = diaMenos(hoje, i);
    const visitas: Visita[] = [];
    const n = Math.round(15 + sorte() * 25 + (new Date(`${dia}T12:00:00Z`).getUTCDay() === 6 ? 25 : 0));
    for (let s = 0; s < n; s++) {
      const [pais, estado, cidade] = lugares[Math.floor(sorte() ** 2 * lugares.length)];
      const celular = sorte() < 0.72;
      const qtd = 1 + Math.floor(sorte() ** 2 * 4);
      const hora = Math.floor(8 + sorte() * 14);
      for (let k = 0; k < qtd; k++) {
        const [pagina, titulo] = paginas[Math.floor(sorte() ** 1.6 * paginas.length)];
        visitas.push({
          id: `${i}-${s}-${k}`,
          quando: new Date(`${dia}T${String(hora + 3).padStart(2, "0")}:${String(k * 3).padStart(2, "0")}:00Z`),
          ...(k === 0 && sorte() < 0.5 ? { pagina: "/", titulo: "Página inicial" } : { pagina, titulo }),
          origem: ["direto", "whatsapp", "google.com", "facebook.com", "instagram.com"][Math.floor(sorte() ** 1.5 * 5)],
          sessao: `${i}-${s}`,
          entrada: k === 0,
          retorno: sorte() < 0.35,
          dispositivo: celular ? "Celular" : sorte() < 0.9 ? "Computador" : "Tablet",
          sistema: celular ? (sorte() < 0.8 ? "Android" : "iPhone/iPad") : "Windows",
          navegador: "Chrome",
          idioma: "pt-BR",
          pais,
          estado,
          cidade,
          tempo: Math.round(10 + sorte() * 240),
          rolagem: Math.round(20 + sorte() * 80),
          acoes: pagina.startsWith("/biblioteca/") && sorte() < 0.5 ? [`baixar-pdf:${pagina}`] : sorte() < 0.08 ? ["whatsapp"] : [],
        });
      }
    }
    lista.push(resumir(dia, visitas));
  }
  return lista;
}

// ---------------------------------------------------------------------------
// Tela
// ---------------------------------------------------------------------------
export interface Contexto {
  moldura: (html: string, voltar?: { href: string; texto: string }) => string;
  e: (t: unknown) => string;
  demo: boolean;
  /** Abas ativas do menu e materiais da biblioteca: para achar páginas que ninguém visita. */
  paginasDoSite: { href: string; titulo: string }[];
}

let periodo = 30;
let cache: { chave: string; dados: Carregado } | null = null;

export function telaEstatisticas(ctx: Contexto) {
  const opcoes = [7, 30, 90, 365]
    .map((n) => `<option value="${n}"${n === periodo ? " selected" : ""}>${n === 365 ? "Último ano" : `Últimos ${n} dias`}</option>`)
    .join("");
  return ctx.moldura(
    `
    <div class="est-topo">
      <div>
        <h1 class="painel-titulo">Estatísticas do site</h1>
        <p class="painel-sub">Quantas pessoas visitam, de onde vêm, o que mais leem e onde desistem. Anônimo: sem nomes, sem cookies.</p>
      </div>
      <div class="est-controles">
        <select data-est="periodo" aria-label="Período">${opcoes}</select>
        <button type="button" class="botao botao-claro" data-est="atualizar">Atualizar</button>
      </div>
    </div>
    <div data-est="conteudo"><p class="painel-carregando">Calculando as estatísticas…</p></div>
    <section class="est-bloco est-aparelho">
      <label class="campo-check">
        <input type="checkbox" data-est="nao-contar" ${naoContarEste() ? "checked" : ""} />
        <span><strong>Não contar as minhas visitas neste aparelho.</strong> Assim os acessos da equipe (testes, conferências) não misturam com os do público. Marque em cada celular ou computador que a equipe usa.</span>
      </label>
    </section>`,
    { href: "#/", texto: "Início" },
  );
}

function naoContarEste() {
  try {
    return localStorage.getItem("smi-nao-contar") === "1";
  } catch {
    return false;
  }
}

export async function montarEstatisticas(raiz: HTMLElement, ctx: Contexto) {
  const caixa = raiz.querySelector<HTMLElement>('[data-est="conteudo"]');
  if (!caixa) return;
  // a equipe, ao abrir o painel pela 1ª vez num aparelho, já fica fora da contagem
  try {
    if (localStorage.getItem("smi-nao-contar") === null) {
      localStorage.setItem("smi-nao-contar", "1");
      raiz.querySelector<HTMLInputElement>('[data-est="nao-contar"]')!.checked = true;
    }
  } catch {
    /* sem armazenamento */
  }
  raiz.querySelector<HTMLInputElement>('[data-est="nao-contar"]')?.addEventListener("change", (ev) => {
    try {
      localStorage.setItem("smi-nao-contar", (ev.target as HTMLInputElement).checked ? "1" : "0");
    } catch {
      /* sem armazenamento */
    }
  });
  raiz.querySelector<HTMLSelectElement>('[data-est="periodo"]')?.addEventListener("change", (ev) => {
    periodo = Number((ev.target as HTMLSelectElement).value);
    void mostrar(caixa, ctx, false);
  });
  raiz.querySelector('[data-est="atualizar"]')?.addEventListener("click", () => void mostrar(caixa, ctx, true));
  await mostrar(caixa, ctx, false);
}

async function mostrar(caixa: HTMLElement, ctx: Contexto, forcar: boolean) {
  const chave = `${periodo}-${diaBR(new Date())}`;
  caixa.innerHTML = `<p class="painel-carregando">Calculando as estatísticas…</p>`;
  try {
    if (forcar || cache?.chave !== chave) cache = { chave, dados: await carregar(periodo, ctx.demo) };
    caixa.innerHTML = desenhar(cache.dados, ctx);
  } catch (erro) {
    caixa.innerHTML = `<div class="est-bloco"><p><strong>Não foi possível carregar as estatísticas.</strong></p>
      <p class="ajuda">${ctx.e(nuvem.mensagemDeErro(erro))} Se acabou de ativar as estatísticas, confira se as regras novas do Firestore foram publicadas.</p></div>`;
  }
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
const num = (n: number) => Math.round(n).toLocaleString("pt-BR");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
function duracao(seg: number) {
  seg = Math.round(seg);
  if (seg < 60) return `${seg} s`;
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}
const ordenar = (c: Contagem) => Object.entries(c).sort((a, b) => b[1] - a[1]);

function variacao(agora: number, antes: number, inverter = false) {
  if (!antes) return "";
  const v = Math.round(((agora - antes) / antes) * 100);
  if (!v) return `<span class="est-var">= ao período anterior</span>`;
  const bom = inverter ? v < 0 : v > 0;
  return `<span class="est-var ${bom ? "est-var-boa" : "est-var-ruim"}">${v > 0 ? "▲" : "▼"} ${Math.abs(v)}% vs. período anterior</span>`;
}

function desenhar(d: Carregado, ctx: Contexto) {
  const { e } = ctx;
  const a = d.atual;
  const b = d.anterior;
  if (!a.vis) {
    return `<div class="est-bloco est-vazio">
      <p><strong>Ainda não há visitas registradas neste período.</strong></p>
      <p class="ajuda">O contador começa a funcionar quando o site é publicado com ele. As primeiras visitas aparecem aqui em poucos minutos. Visitas de aparelhos marcados com “Não contar as minhas visitas” não entram.</p>
    </div>`;
  }
  const tempoMedio = a.vis ? a.tempo / a.vis : 0;
  const tempoMedioAntes = b.vis ? b.tempo / b.vis : 0;
  const paginasPorVisita = a.ses ? a.vis / a.ses : 0;
  const rejeicao = pct(a.rej, a.ses);

  const cartao = (rotulo: string, valor: string, extra: string, dica: string) => `
    <div class="est-cartao" title="${e(dica)}">
      <span class="est-rotulo">${rotulo}</span>
      <span class="est-valor">${valor}</span>
      ${extra}
    </div>`;

  // gráfico de visitas por dia
  const maior = Math.max(1, ...d.porDia.map((r) => r.ses));
  const largura = 100 / d.porDia.length;
  const barras = d.porDia
    .map((r, i) => {
      const alt = (r.ses / maior) * 100;
      const data = new Date(`${r.dia}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
      return `<rect x="${i * largura + largura * 0.12}" y="${100 - alt}" width="${largura * 0.76}" height="${alt}" rx="0.6"><title>${data}: ${r.ses} visitas, ${r.vis} páginas vistas</title></rect>`;
    })
    .join("");
  const rotulosEixo = [0, Math.floor(d.porDia.length / 2), d.porDia.length - 1]
    .map((i) => new Date(`${d.porDia[i].dia}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" }))
    .map((t) => `<span>${t}</span>`)
    .join("");

  // SEGURANÇA: o endereço vem do contador público; só vira link se for página do próprio site
  const linkPagina = (href: string, texto: string) => {
    const seguro = linkInterno(href);
    return seguro ? `<a href="${e(seguro)}" target="_blank" rel="noopener">${e(texto)}</a>` : `<span>${e(texto)}</span>`;
  };

  // páginas
  const paginas = Object.entries(a.pag).sort((x, y) => y[1].v - x[1].v);
  const maiorPagina = paginas[0]?.[1].v ?? 1;
  const linhaPagina = ([href, p]: [string, DadosPagina]) => `
    <tr>
      <td class="est-nome"><span class="est-barra" style="width:${(p.v / maiorPagina) * 100}%"></span>
        ${linkPagina(href, p.n || href)}<small>${e(href)}</small></td>
      <td>${num(p.v)}</td>
      <td>${duracao(p.v ? p.t / p.v : 0)}</td>
      <td>${pct(p.r, p.v * 100)}%</td>
      <td>${p.e ? `${pct(p.x, p.e)}%` : "–"}</td>
    </tr>`;

  // páginas onde entram e de onde vão embora logo
  const entradas = paginas.filter(([, p]) => p.e).sort((x, y) => y[1].e - x[1].e).slice(0, 8);
  const fugas = paginas
    .filter(([, p]) => p.e >= Math.max(3, a.ses * 0.02))
    .map(([h, p]) => [h, p, p.x / p.e] as const)
    .sort((x, y) => y[2] - x[2])
    .slice(0, 8);

  // páginas do site sem nenhuma visita
  const vistas = new Set(Object.keys(a.pag));
  const semVisita = ctx.paginasDoSite.filter((p) => !vistas.has(p.href));

  // horários: mapa de calor dia da semana × hora
  const semanas = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const maiorHs = Math.max(1, ...Object.values(a.hs));
  const calor = semanas
    .map(
      (nome, s) =>
        `<div class="est-calor-linha"><span>${nome}</span>${Array.from({ length: 24 }, (_, h) => {
          const n = a.hs[`${s}-${h}`] ?? 0;
          return `<i style="--forca:${(n / maiorHs).toFixed(2)}" title="${nome} ${h}h: ${n} visitas"></i>`;
        }).join("")}</div>`,
    )
    .join("");
  const pico = ordenar(a.hs)[0];
  const [diaPico, horaPico] = pico ? pico[0].split("-").map(Number) : [0, 0];

  // ações
  const downloads: Contagem = {};
  const outras: Contagem = {};
  for (const [acao, n] of Object.entries(a.aco)) {
    const [tipo, alvo] = acao.split(/:(.*)/s);
    if (tipo === "baixar-pdf" || tipo === "abrir-pdf") {
      const titulo = a.pag[alvo ?? ""]?.n ?? alvo ?? "";
      somar(downloads, `${tipo === "baixar-pdf" ? "Baixou" : "Abriu"}: ${titulo}`, n);
    } else somar(outras, tipo === "link-externo" ? `Link externo: ${alvo}` : (NOMES_ACOES[tipo] ?? tipo), n);
  }

  // destaques (frases automáticas)
  const destaques: string[] = [];
  const celular = pct(a.dis["Celular"] ?? 0, a.ses);
  if (paginas[0]) destaques.push(`A página mais vista é <strong>${e(paginas[0][1].n)}</strong> (${num(paginas[0][1].v)} vezes).`);
  const origemTop = ordenar(a.ori)[0];
  if (origemTop) destaques.push(`A maioria chega por <strong>${e(origemTop[0])}</strong> (${pct(origemTop[1], a.ses)}% das visitas).`);
  if (celular >= 50) destaques.push(`<strong>${celular}% acessam pelo celular</strong>: sempre confira as mudanças no celular.`);
  if (pico) destaques.push(`O horário de mais movimento é <strong>${SEMANA_COMPLETA[diaPico]}, por volta das ${horaPico}h</strong>.`);
  if (fugas[0] && fugas[0][2] >= 0.6)
    destaques.push(`Em <strong>${e(fugas[0][1].n)}</strong>, ${Math.round(fugas[0][2] * 100)}% vão embora sem abrir outra página: vale melhorar o texto ou colocar links para outras páginas.`);
  if (semVisita.length) destaques.push(`<strong>${semVisita.length} páginas</strong> não tiveram nenhuma visita no período (lista no fim).`);

  const lista = (c: Contagem, total: number, limite = 10, formatar = (k: string) => e(k)) => {
    const itens = ordenar(c).slice(0, limite);
    if (!itens.length) return `<p class="ajuda">Nada registrado no período.</p>`;
    const maiorItem = itens[0][1];
    return `<ul class="est-lista">${itens
      .map(
        ([k, n]) => `<li><span class="est-barra" style="width:${(n / maiorItem) * 100}%"></span>
          <span class="est-item">${formatar(k)}</span><span class="est-num">${num(n)}${total ? ` <small>${pct(n, total)}%</small>` : ""}</span></li>`,
      )
      .join("")}</ul>`;
  };

  return `
    <div class="est-cartoes">
      ${cartao("Visitas", num(a.ses), variacao(a.ses, b.ses), "Cada vez que alguém entra no site e navega (mesmo vendo várias páginas) conta 1 visita.")}
      ${cartao("Páginas vistas", num(a.vis), variacao(a.vis, b.vis), "Total de páginas abertas.")}
      ${cartao("Tempo médio por página", duracao(tempoMedio), variacao(tempoMedio, tempoMedioAntes), "Quanto tempo, em média, a página ficou aberta e visível.")}
      ${cartao("Páginas por visita", paginasPorVisita.toLocaleString("pt-BR", { maximumFractionDigits: 1 }), "", "Quantas páginas a pessoa abre, em média, em cada visita.")}
      ${cartao("Saíram na 1ª página", `${rejeicao}%`, variacao(rejeicao, pct(b.rej, b.ses), true), "Visitas que abriram uma página só e foram embora. Quanto menor, melhor.")}
      ${cartao("Voltaram ao site", `${pct(a.ret, a.ses)}%`, "", "Visitas de quem já tinha vindo em outro dia (no mesmo aparelho).")}
    </div>

    ${destaques.length ? `<section class="est-bloco est-destaques"><h2>Destaques</h2><ul>${destaques.map((t) => `<li>${t}</li>`).join("")}</ul></section>` : ""}

    <section class="est-bloco">
      <h2>Visitas por dia</h2>
      <svg class="est-grafico" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Visitas por dia">${barras}</svg>
      <div class="est-eixo">${rotulosEixo}</div>
    </section>

    <section class="est-bloco">
      <h2>Páginas mais vistas</h2>
      <p class="ajuda"><strong>Leram até</strong>: em média, até onde rolaram a página. <strong>Saíram logo</strong>: das visitas que começaram nessa página, quantas foram embora sem abrir outra.</p>
      <div class="est-tabela-rolagem"><table class="est-tabela">
        <thead><tr><th>Página</th><th>Vistas</th><th>Tempo médio</th><th>Leram até</th><th>Saíram logo</th></tr></thead>
        <tbody>${paginas.slice(0, 25).map(linhaPagina).join("")}</tbody>
      </table></div>
    </section>

    <div class="est-duas">
      <section class="est-bloco">
        <h2>Por onde entram</h2>
        <p class="ajuda">A primeira página que as pessoas abrem.</p>
        ${lista(Object.fromEntries(entradas.map(([, p]) => [p.n, p.e])), a.ses)}
      </section>
      <section class="est-bloco">
        <h2>Onde mais desistem</h2>
        <p class="ajuda">Entraram por esta página e foram embora sem ver outra.</p>
        ${fugas.length ? lista(Object.fromEntries(fugas.map(([, p, taxa]) => [`${p.n} (${Math.round(taxa * 100)}%)`, p.x])), 0) : `<p class="ajuda">Ainda poucas visitas para comparar.</p>`}
      </section>
    </div>

    <div class="est-duas">
      <section class="est-bloco">
        <h2>De onde vêm</h2>
        ${lista(a.ori, a.ses)}
        <p class="ajuda">Dica: ao divulgar um link, acrescente <code>?fonte=nome</code> no final (ex.: <code>smir14.com.br/?fonte=grupo-jovens</code>) para saber quantas pessoas vieram dele.</p>
      </section>
      <section class="est-bloco">
        <h2>O que mais clicam</h2>
        ${Object.keys(downloads).length ? lista(downloads, 0, 10) : ""}
        ${lista(outras, 0, 10)}
      </section>
    </div>

    <div class="est-duas">
      <section class="est-bloco">
        <h2>Cidades</h2>
        ${lista(a.cid, a.ses, 12)}
      </section>
      <section class="est-bloco">
        <h2>Estados e países</h2>
        ${lista(a.est, a.ses, 8)}
        ${lista(a.pai, a.ses, 6, (k) => e(PAISES[k] ?? k))}
        <p class="ajuda">Localização aproximada, pela internet da pessoa (pode indicar a cidade da operadora).</p>
      </section>
    </div>

    <section class="est-bloco">
      <h2>Dias e horários de mais movimento</h2>
      <div class="est-calor">${calor}<div class="est-calor-linha est-calor-horas"><span></span>${Array.from({ length: 24 }, (_, h) => `<b>${h % 3 === 0 ? h : ""}</b>`).join("")}</div></div>
      <p class="ajuda">Quanto mais escuro, mais visitas começaram naquele dia e hora (horário de Brasília). Bom para escolher quando publicar e divulgar.</p>
    </section>

    <div class="est-tres">
      <section class="est-bloco"><h2>Aparelho</h2>${lista(a.dis, a.ses)}</section>
      <section class="est-bloco"><h2>Sistema</h2>${lista(a.sis, a.ses)}</section>
      <section class="est-bloco"><h2>Navegador</h2>${lista(a.nav, a.ses)}</section>
    </div>

    <section class="est-bloco">
      <h2>Páginas sem nenhuma visita no período (${semVisita.length})</h2>
      ${
        semVisita.length
          ? `<p class="ajuda">Abas do menu e materiais que ninguém abriu. Pode ser que estejam escondidas no menu, com nome pouco claro ou que não interessem mais.</p>
             <ul class="est-sem-visita">${semVisita.map((p) => `<li>${linkPagina(p.href, p.titulo)}</li>`).join("")}</ul>`
          : `<p class="ajuda">Todas as abas do menu e materiais tiveram visitas. 🎉</p>`
      }
    </section>`;
}

const SEMANA_COMPLETA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const NOMES_ACOES: Record<string, string> = {
  whatsapp: "Abriu o WhatsApp",
  youtube: "Abriu o YouTube",
  instagram: "Abriu o Instagram",
  facebook: "Abriu o Facebook",
  mapa: "Abriu o mapa",
  telefone: "Tocou no telefone",
  "e-mail": "Clicou no e-mail",
};
const PAISES: Record<string, string> = {
  Brazil: "Brasil",
  Portugal: "Portugal",
  "United States": "Estados Unidos",
  Germany: "Alemanha",
  Angola: "Angola",
  Mozambique: "Moçambique",
  Paraguay: "Paraguai",
  Argentina: "Argentina",
  Japan: "Japão",
  "United Kingdom": "Reino Unido",
  Spain: "Espanha",
  Italy: "Itália",
  France: "França",
  Bolivia: "Bolívia",
  Peru: "Peru",
  Chile: "Chile",
  Uruguay: "Uruguai",
};
