// CONTADOR DE VISITAS (estatísticas do site, vistas só pela equipe no painel → Estatísticas).
//
// Privacidade (LGPD):
//   - não usa cookies e não guarda nome, e-mail, IP ou qualquer dado que identifique a pessoa;
//   - a localização é só cidade/estado/país aproximados (pelo provedor de internet); o IP é
//     usado na hora para descobrir a cidade e NUNCA é guardado;
//   - quem ativou "Não rastrear" (Do Not Track / Global Privacy Control) no navegador não é contado;
//   - os registros de cada visita são apagados depois de virarem totais do dia (resumos).
//
// Como funciona: quando a pessoa sai da página (fecha, troca de aba ou abre outra página), o
// navegador manda UM registro para o Firestore (coleção "visitas") com: a página, de onde veio,
// quanto tempo ficou, até onde rolou a página, o que clicou (baixar PDF, WhatsApp…), tipo de
// aparelho e cidade aproximada. As regras do Firestore (firestore.rules) só aceitam exatamente
// esses campos, e só a equipe consegue ler.
import { FIREBASE_CHAVE as CHAVE, FIREBASE_PROJETO as PROJETO } from "../lib/firebase-publico";
const BASE = `projects/${PROJETO}/databases/(default)/documents`;

function lerArmazenado(onde: Storage | undefined, chave: string) {
  try {
    return onde?.getItem(chave) ?? null;
  } catch {
    return null;
  }
}
function guardar(onde: Storage | undefined, chave: string, valor: string) {
  try {
    onde?.setItem(chave, valor);
  } catch {
    /* navegador sem armazenamento (aba anônima, etc.): segue sem */
  }
}
const sessao = typeof sessionStorage !== "undefined" ? sessionStorage : undefined;
const local = typeof localStorage !== "undefined" ? localStorage : undefined;

function naoContar() {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; webdriver?: boolean };
  return (
    !CHAVE ||
    !/^https?:$/.test(location.protocol) ||
    ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) ||
    location.pathname.startsWith("/admin") ||
    n.webdriver === true || // robôs automáticos
    n.globalPrivacyControl === true ||
    n.doNotTrack === "1" ||
    lerArmazenado(local, "smi-nao-contar") === "1" // aparelhos da equipe (painel → Estatísticas)
  );
}

const corta = (t: string, n: number) => (t || "").slice(0, n);

function aparelho() {
  const ua = navigator.userAgent;
  const tablet = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const celular = !tablet && /Mobi|iPhone|Android/i.test(ua);
  const sistema = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? "iPhone/iPad"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "Mac"
          : /CrOS/i.test(ua)
            ? "Chromebook"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Outro";
  const navegador = /Edg\//.test(ua)
    ? "Edge"
    : /SamsungBrowser/i.test(ua)
      ? "Samsung Internet"
      : /OPR\/|Opera/i.test(ua)
        ? "Opera"
        : /Firefox|FxiOS/i.test(ua)
          ? "Firefox"
          : /FBAN|FBAV|Instagram/i.test(ua)
            ? "Facebook/Instagram"
            : /Chrome|CriOS/i.test(ua)
              ? "Chrome"
              : /Safari/i.test(ua)
                ? "Safari"
                : "Outro";
  return { dispositivo: tablet ? "Tablet" : celular ? "Celular" : "Computador", sistema, navegador };
}

/** De onde a pessoa veio: link com ?utm_source=..., ou o site anterior (só o nome do site). */
function origem() {
  const p = new URLSearchParams(location.search);
  const utm = p.get("utm_source") || p.get("fonte");
  if (utm) return corta(utm.toLowerCase(), 60);
  if (!document.referrer) return "direto";
  try {
    const host = new URL(document.referrer).hostname.replace(/^www\./, "").replace(/^(m|l|lm)\./, "");
    if (host === location.hostname.replace(/^www\./, "")) return "(interno)";
    return corta(host, 60);
  } catch {
    return "desconhecido";
  }
}

function idAleatorio(n = 16) {
  const letras = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((b) => letras[b % letras.length]).join("");
}

/** Cidade aproximada: uma vez por visita (sessão). O IP não é guardado. */
async function localAproximado(): Promise<{ pais: string; estado: string; cidade: string }> {
  const salvo = lerArmazenado(sessao, "smi-local");
  if (salvo) {
    try {
      return JSON.parse(salvo);
    } catch {
      /* refaz */
    }
  }
  try {
    const r = await fetch("https://get.geojs.io/v1/ip/geo.json", { credentials: "omit" });
    const g = await r.json();
    const lugar = { pais: corta(g.country ?? "", 60), estado: corta(g.region ?? "", 60), cidade: corta(g.city ?? "", 80) };
    guardar(sessao, "smi-local", JSON.stringify(lugar));
    return lugar;
  } catch {
    return { pais: "", estado: "", cidade: "" };
  }
}

/** O que a pessoa clicou: só o tipo de ação (nada do que ela escreveu). */
function acaoDoLink(a: HTMLAnchorElement): string | null {
  const href = a.getAttribute("href") || "";
  if (href.startsWith("tel:")) return "telefone";
  if (href.startsWith("mailto:")) return "e-mail";
  let u: URL;
  try {
    u = new URL(href, location.href);
  } catch {
    return null;
  }
  if (u.hostname === location.hostname) return null; // ir para outra página do site já aparece como visita
  if (/drive\.google\.com|drive\.usercontent\.google\.com/.test(u.hostname)) {
    const baixar = u.searchParams.get("export") === "download" || /\/uc$/.test(u.pathname);
    return `${baixar ? "baixar-pdf" : "abrir-pdf"}:${location.pathname}`;
  }
  if (/wa\.me|whatsapp\.com/.test(u.hostname)) return "whatsapp";
  if (/youtube\.com|youtu\.be/.test(u.hostname)) return "youtube";
  if (/instagram\.com/.test(u.hostname)) return "instagram";
  if (/facebook\.com/.test(u.hostname)) return "facebook";
  if (/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/.test(u.hostname + u.pathname)) return "mapa";
  return `link-externo:${u.hostname.replace(/^www\./, "")}`;
}

function iniciar() {
  if (naoContar()) return;

  let idSessao = lerArmazenado(sessao, "smi-sessao");
  const entrada = !idSessao;
  if (!idSessao) {
    idSessao = idAleatorio();
    guardar(sessao, "smi-sessao", idSessao);
  }
  // voltou ao site em outro dia? (guarda só a data da última visita neste aparelho, sem identificação)
  const hoje = new Date().toISOString().slice(0, 10);
  const ultima = lerArmazenado(local, "smi-ultima-visita");
  const retorno = entrada ? !!ultima && ultima !== hoje : lerArmazenado(sessao, "smi-retorno") === "1";
  if (entrada) guardar(sessao, "smi-retorno", retorno ? "1" : "0");
  guardar(local, "smi-ultima-visita", hoje);

  const de = origem();
  const disp = aparelho();
  // a cidade chega em segundo plano; o envio usa o que já tiver chegado (não pode esperar ao fechar)
  let lugar = { pais: "", estado: "", cidade: "" };
  void localAproximado().then((l) => (lugar = l));

  // tempo com a página VISÍVEL (não conta aba esquecida no fundo)
  let tempoMs = 0;
  let desde = document.visibilityState === "visible" ? performance.now() : 0;
  let rolagem = 0;
  const acoes: string[] = [];

  const medirRolagem = () => {
    const alto = document.documentElement.scrollHeight - innerHeight;
    const pct = alto <= 0 ? 100 : Math.round((scrollY / alto) * 100);
    if (pct > rolagem) rolagem = Math.min(100, Math.max(0, pct));
  };
  medirRolagem();
  addEventListener("scroll", medirRolagem, { passive: true });

  document.addEventListener(
    "click",
    (ev) => {
      const a = (ev.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const acao = a && acaoDoLink(a);
      if (acao && acoes.length < 30) acoes.push(corta(acao, 150));
    },
    { capture: true },
  );

  let enviado = false;
  const enviar = () => {
    if (enviado) return;
    enviado = true;
    // limite por visita: no máximo 200 páginas contadas por sessão (freia uso abusivo do contador)
    const enviados = Number(lerArmazenado(sessao, "smi-enviados") ?? "0");
    if (enviados >= 200) return;
    guardar(sessao, "smi-enviados", String(enviados + 1));
    if (desde) tempoMs += performance.now() - desde;
    desde = 0;
    const { pais, estado, cidade } = lugar;
    const s = (v: string) => ({ stringValue: v });
    const campos = {
      // só os caracteres que as regras aceitam (endereço de página do próprio site)
      pagina: s(corta(location.pathname.replace(/[^A-Za-z0-9/._~%-]/g, "-").replace(/^\/+/, "/"), 200)),
      titulo: s(corta(document.title.replace(/ · Sociedade Missionária Internacional$/, ""), 200)),
      origem: s(corta(de.toLowerCase().replace(/[^a-z0-9().:_ -]/g, ""), 60)),
      sessao: s(idSessao!),
      entrada: { booleanValue: entrada },
      retorno: { booleanValue: retorno },
      dispositivo: s(disp.dispositivo),
      sistema: s(disp.sistema),
      navegador: s(disp.navegador),
      idioma: s(corta((navigator.language || "").replace(/[^A-Za-z-]/g, ""), 10)),
      pais: s(pais),
      estado: s(estado),
      cidade: s(cidade),
      tempo: { integerValue: String(Math.min(86400, Math.round(tempoMs / 1000))) },
      rolagem: { integerValue: String(rolagem) },
      acoes: { arrayValue: { values: acoes.map(s) } },
    };
    const corpo = JSON.stringify({
      writes: [
        {
          update: { name: `${BASE}/visitas/${idSessao}-${idAleatorio(8)}`, fields: campos },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: "quando", setToServerValue: "REQUEST_TIME" }],
        },
      ],
    });
    // "keepalive": o envio termina mesmo se a pessoa já fechou a página
    fetch(`https://firestore.googleapis.com/v1/${BASE}:commit?key=${CHAVE}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: corpo,
      keepalive: true,
      credentials: "omit",
    }).catch(() => {
      /* sem internet: essa visita não é contada */
    });
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (desde) tempoMs += performance.now() - desde;
      desde = 0;
      enviar();
    } else {
      desde = performance.now();
    }
  });
  addEventListener("pagehide", () => enviar());
}

iniciar();
