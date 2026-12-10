// SEGURANÇA DO PAINEL: limpeza de tudo que vem do banco antes de aparecer na tela.
// (Testado pelo "porteiro": seguranca/testes/sanitizar.test.mjs.)

// ---------------------------------------------------------------------------
// Texto das páginas (editor do painel)
// ---------------------------------------------------------------------------
// O texto salvo é limpo ANTES de aparecer no editor. Sem isso, alguém que gravasse no banco um
// <img onerror=...> ou <script> faria o código rodar no navegador de quem abrisse a página no
// painel (por exemplo, a dona) e poderia agir em nome dela.
const TAGS_PERMITIDAS = new Set(
  "p br h2 h3 h4 strong b em i u s a ul ol li blockquote img figure figcaption iframe hr table thead tbody tr th td div span".split(" "),
);
const TAGS_APAGAR = new Set(["script", "style", "object", "embed", "form", "input", "button", "textarea", "select", "svg", "math", "template", "link", "meta", "base", "frame", "frameset", "noscript", "title"]);
const ATRIBUTOS_PERMITIDOS = new Set(["href", "src", "alt", "title", "width", "height", "colspan", "rowspan", "allowfullscreen", "data-painel"]);
const LINK_SEGURO = /^(https?:|mailto:|tel:|\/(?!\/)|#)/i;
const IMAGEM_DO_PAINEL = /^painel:[A-Za-z0-9_-]{1,64}$/;
const VIDEO_PERMITIDO = /^https:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//i;

export function htmlSemPerigo(html: string, documento: Document = document): HTMLDivElement {
  // DOMParser monta o texto num documento "morto": nada roda enquanto é analisado
  const doc = new (documento.defaultView ?? window).DOMParser().parseFromString(String(html ?? ""), "text/html");
  const raiz = doc.body;
  for (const el of [...raiz.querySelectorAll("*")].reverse()) {
    const tag = el.tagName.toLowerCase();
    if (!TAGS_PERMITIDAS.has(tag)) {
      if (TAGS_APAGAR.has(tag)) el.remove();
      else el.replaceWith(...el.childNodes); // tag estranha: fica só o texto de dentro
      continue;
    }
    for (const at of [...el.attributes]) {
      const nome = at.name.toLowerCase();
      const valor = at.value.replace(/[\u0000- ]/g, ""); // "java\tscript:" vira "javascript:"
      if (!ATRIBUTOS_PERMITIDOS.has(nome)) el.removeAttribute(at.name);
      else if (nome === "data-painel" && !IMAGEM_DO_PAINEL.test(valor)) el.removeAttribute(at.name);
      else if ((nome === "href" || nome === "src") && !(LINK_SEGURO.test(valor) || (nome === "src" && IMAGEM_DO_PAINEL.test(valor))))
        el.removeAttribute(at.name);
    }
    if (tag === "iframe" && !VIDEO_PERMITIDO.test(el.getAttribute("src") ?? "")) el.remove();
  }
  const div = documento.createElement("div");
  div.append(...[...raiz.childNodes].map((n) => documento.importNode(n, true)));
  return div;
}

// ---------------------------------------------------------------------------
// Endereços gravados pelo público (contador de visitas → Estatísticas)
// ---------------------------------------------------------------------------
/**
 * Só aceita endereço de página do próprio site ("/algo/"). Qualquer outra coisa (por exemplo
 * "javascript:...", "//site-falso.com" ou "https://...") vira null e aparece só como texto.
 */
export function linkInterno(href: unknown): string | null {
  const h = String(href ?? "");
  return /^\/(?!\/)[A-Za-z0-9/._~%-]{0,199}$/.test(h) ? h : null;
}
