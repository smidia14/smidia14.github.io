// PORTEIRO — ataques ao site montado (A3, A10, A11, A20) e conferência do que vai para o ar.
// 1) Coloca dados "envenenados" como se viessem do painel (página com <script>, material com
//    título <img onerror>, link "javascript:"), monta o site numa pasta temporária e confere que
//    tudo virou texto inofensivo. Os arquivos de ataque são apagados no fim (mesmo se falhar).
// 2) Confere o site inteiro: sem segredos, sem mapas de código-fonte, sem rotas de teste, com a
//    trava de conteúdo (CSP) em todas as páginas e com o painel protegido contra moldura.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { JSDOM } from "jsdom";

const SITE = new URL("../../site/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const PAGINA_ATAQUE = join(SITE, "src/data/paginas/porteiro-ataque.json");
const MATERIAL_ATAQUE = join(SITE, "src/data/biblioteca/porteiro-ataque.json");
const XSS = '"><img src=x onerror=alert(1)><script>alert(1)</script>';
let DIST;

before(() => {
  const processados = JSON.parse(readFileSync(join(SITE, "src/data/pdfs-processados.json"), "utf8")).pdfs;
  const idVerificado = Object.keys(processados).find((k) => processados[k].paginas);
  writeFileSync(
    PAGINA_ATAQUE,
    JSON.stringify({
      rota: "porteiro-ataque",
      titulo: `Ataque ${XSS}`,
      descricao: XSS,
      html: [
        "<p>texto normal</p>",
        "<script>alert('script')</script>",
        '<img src=x onerror="alert(1)">',
        '<a href="javascript:alert(1)">link js</a>',
        '<a href="java\tscript:alert(1)">link js 2</a>',
        '<iframe src="https://site-falso.com/"></iframe>',
        '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
        '<svg onload="alert(1)"></svg>',
        '<p onclick="alert(1)" style="x:expression(alert(1))">clique</p>',
        '<form action="https://site-falso.com"><input name="senha"></form>',
      ].join(""),
    }),
  );
  writeFileSync(
    MATERIAL_ATAQUE,
    JSON.stringify({
      titulo: `Material ${XSS}`,
      secao: "/departamentos/escola-sabatina/",
      ano: "2099",
      semestre: "",
      publico: "adulto",
      origem: "Conferência Geral",
      linkDrive: `https://drive.google.com/file/d/${idVerificado}/view`,
      capaModo: "imagem",
      capaImagem: "javascript:alert(1)",
      linkOficial: "javascript:alert(1)",
      observacao: XSS,
      esconder: false,
    }),
  );
  DIST = mkdtempSync(join(tmpdir(), "porteiro-dist-"));
  execSync(`npx astro build --outDir "${DIST}"`, { cwd: SITE, stdio: "inherit" });
});
after(() => {
  rmSync(PAGINA_ATAQUE, { force: true });
  rmSync(MATERIAL_ATAQUE, { force: true });
  if (process.env.PORTEIRO_MANTER) console.log(`pasta mantida para conferência: ${DIST}`);
  else if (DIST) rmSync(DIST, { recursive: true, force: true });
});

function arquivos(pasta) {
  return readdirSync(pasta).flatMap((n) => {
    const c = join(pasta, n);
    return statSync(c).isDirectory() ? arquivos(c) : [c];
  });
}
const ler = (rel) => readFileSync(join(DIST, rel), "utf8");
// Lê o HTML como um navegador (jsdom) e procura o que de fato EXECUTARIA código.
// (Texto de ataque dentro de aspas ou escapado é inofensivo e não conta.)
const VIDEO_OU_GOOGLE = /^https:\/\/(www\.youtube(-nocookie)?\.com|drive\.google\.com|docs\.google\.com|www\.google\.com)\//;
const perigoso = (html) => {
  const doc = new JSDOM(html).window.document;
  const achados = new Set();
  for (const s of doc.querySelectorAll("script")) {
    const tipo = (s.getAttribute("type") || "").toLowerCase();
    if (tipo === "application/json" || tipo === "application/ld+json") continue; // dados, não roda
    if (/alert\s*\(/.test(s.textContent)) achados.add("<script> com alert");
    const src = s.getAttribute("src");
    if (src && !src.startsWith("/")) achados.add(`<script> de outro site: ${src}`);
  }
  for (const el of doc.querySelectorAll("*")) {
    for (const at of el.attributes) {
      const nome = at.name.toLowerCase();
      const valor = at.value.replace(/[\u0000-\u0020]/g, "").toLowerCase();
      if (nome.startsWith("on")) achados.add(`atributo ${nome} em <${el.tagName.toLowerCase()}>`);
      if (["href", "src", "action", "formaction", "data", "poster", "xlink:href"].includes(nome) && /^(javascript|vbscript|data:text\/html)/.test(valor))
        achados.add(`${nome}="${at.value.slice(0, 30)}" em <${el.tagName.toLowerCase()}>`);
      if (nome === "srcdoc") achados.add("iframe com srcdoc");
    }
  }
  for (const f of doc.querySelectorAll("iframe[src]"))
    if (!VIDEO_OU_GOOGLE.test(f.getAttribute("src"))) achados.add(`quadro de outro site: ${f.getAttribute("src")}`);
  for (const f of doc.querySelectorAll("form[action]"))
    if (!f.getAttribute("action").startsWith("/")) achados.add(`formulário para outro site: ${f.getAttribute("action")}`);
  for (const tag of ["object", "embed", "base", "svg script"]) if (doc.querySelector(tag)) achados.add(`<${tag}>`);
  return [...achados];
};

describe("A10 — XSS vindo do painel não chega ao site", () => {
  test("página com <script>, onerror, javascript:, iframe falso e formulário", () => {
    const html = ler("porteiro-ataque/index.html");
    assert.match(html, /texto normal/, "a página de ataque não foi montada");
    assert.deepEqual(perigoso(html), []);
  });
  test("material com título, observação e links envenenados", () => {
    const html = ler("biblioteca/porteiro-ataque/index.html");
    assert.match(html, /Material/, "o material de ataque não foi montado");
    assert.deepEqual(perigoso(html), []);
    assert.match(html, /&lt;script&gt;|&lt;img/, "o título deveria aparecer como texto");
  });
  test("nenhuma página do site tem código perigoso", () => {
    const ruins = arquivos(DIST)
      .filter((f) => f.endsWith(".html"))
      .map((f) => [relative(DIST, f), perigoso(readFileSync(f, "utf8"))])
      .filter(([, a]) => a.length);
    assert.deepEqual(ruins.map(([f, a]) => `${f}: ${a.join(", ")}`), []);
  });
});

describe("A3/A20 — o que vai para o ar não expõe nada", () => {
  test("sem chave secreta em nenhum arquivo publicado", () => {
    const SEGREDOS =
      /(sk-[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]+|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|service_role|-----BEGIN [A-Z ]*PRIVATE KEY|"private_key"|client_secret|"refresh_token"\s*:\s*"[A-Za-z0-9._-]{20,}"|xox[baprs]-[A-Za-z0-9-]+)/;
    const achados = arquivos(DIST)
      .filter((f) => /\.(html|js|json|txt|xml|css|map)$/.test(f))
      .map((f) => [relative(DIST, f), readFileSync(f, "utf8").match(SEGREDOS)?.[0]])
      .filter(([, achado]) => achado)
      .map(([f, achado]) => `${f}: ${achado}`);
    assert.deepEqual(achados, []);
  });
  test("a única chave do Google no site é a pública do Firebase", () => {
    const chaves = new Set(
      arquivos(DIST)
        .filter((f) => /\.(html|js)$/.test(f))
        .flatMap((f) => readFileSync(f, "utf8").match(/AIza[0-9A-Za-z_-]{35}/g) ?? []),
    );
    assert.ok(chaves.size <= 1, `mais de uma chave do Google: ${[...chaves].join(", ")}`);
  });
  test("sem mapas de código-fonte (.map), .env, .git, regras ou package.json", () => {
    const proibidos = arquivos(DIST)
      .map((f) => relative(DIST, f).replaceAll("\\", "/"))
      .filter((f) => /\.map$|(^|\/)\.env|(^|\/)\.git\/|firestore\.rules$|package(-lock)?\.json$|\.(ts|py|mjs)$/.test(f));
    assert.deepEqual(proibidos, []);
  });
  test("sem rotas de teste ou depuração", () => {
    for (const rota of ["debug", "test", "teste", "api", "_debug", "phpinfo.php", "admin/debug"])
      assert.ok(!existsSync(join(DIST, rota)), `existe /${rota}`);
  });
});

describe("Travas do navegador (CSP e moldura)", () => {
  test("toda página (menos os redirecionamentos) tem a trava de conteúdo (CSP)", () => {
    const sem = arquivos(DIST)
      .filter((f) => f.endsWith(".html"))
      .filter((f) => {
        const h = readFileSync(f, "utf8");
        return !/http-equiv="refresh"/.test(h) && !/http-equiv="Content-Security-Policy"/i.test(h);
      })
      .map((f) => relative(DIST, f));
    assert.deepEqual(sem, []);
  });
  test("CSP do site: só código do próprio site, sem plugins e sem <base> trocado", () => {
    const csp = ler("index.html").match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1] ?? "";
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /base-uri 'self'/);
    assert.doesNotMatch(csp, /script-src[^;]*(\*|https?:)/, "script-src não pode aceitar outros sites");
  });
  test("painel: não abre dentro de outro site (clickjacking) e tem CSP", () => {
    const html = ler("admin/index.html");
    assert.match(html, /id="anti-moldura"/);
    assert.match(html, /window\.self === window\.top/);
    assert.match(html, /http-equiv="Content-Security-Policy"/);
    assert.match(html, /noindex/);
  });
});
