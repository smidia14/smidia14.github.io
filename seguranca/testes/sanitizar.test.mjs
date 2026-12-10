// PORTEIRO — ataques de XSS contra a limpeza do painel (A10).
// Usa a função de verdade (site/src/admin/sanitizar.ts) num navegador simulado (jsdom).
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { htmlSemPerigo, linkInterno } from "../../site/src/admin/sanitizar.ts";

const { window } = new JSDOM("<!doctype html><body></body>");
const limpar = (html) => htmlSemPerigo(html, window.document).innerHTML;

const ATAQUES = [
  "<script>alert(1)</script>",
  '"><img src=x onerror=alert(1)>',
  "<img src=x onerror=alert(1)>",
  '<a href="javascript:alert(1)">clique</a>',
  '<a href="java\tscript:alert(1)">clique</a>',
  '<a href=" javascript:alert(1)">clique</a>',
  '<a href="JaVaScRiPt:alert(1)">clique</a>',
  '<a href="data:text/html,<script>alert(1)</script>">x</a>',
  '<svg onload=alert(1)><circle/></svg>',
  '<iframe src="https://site-falso.com"></iframe>',
  '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  '<p style="background:url(javascript:alert(1))" onclick="alert(1)">x</p>',
  "<form action=https://site-falso.com><input name=senha></form>",
  '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
  "</div><script>alert(1)</script>",
  '<object data="javascript:alert(1)"></object>',
  '<base href="https://site-falso.com/">',
  '<meta http-equiv="refresh" content="0;url=https://site-falso.com">',
  '<img src="x" data-painel="javascript:alert(1)">',
];

for (const ataque of ATAQUES) {
  test(`limpa: ${ataque.slice(0, 60)}`, () => {
    const saida = limpar(ataque).toLowerCase();
    assert.doesNotMatch(saida, /<script|<svg|<math|<object|<form|<base|<meta|<style/, "sobrou tag perigosa");
    assert.doesNotMatch(saida, /\son[a-z]+\s*=/, "sobrou atributo de evento (onerror, onclick...)");
    assert.doesNotMatch(saida, /javascript:|data:text|srcdoc|site-falso/, "sobrou endereço perigoso");
  });
}

test("mantém o conteúdo normal (link, vídeo do YouTube, imagem do painel)", () => {
  const html =
    '<h2>Título</h2><p>Texto <a href="https://smir14.com.br/">link</a></p><iframe src="https://www.youtube.com/embed/abc"></iframe><img src="painel:abc_1" data-painel="painel:abc_1">';
  const saida = limpar(html);
  assert.match(saida, /<h2>Título<\/h2>/);
  assert.match(saida, /href="https:\/\/smir14.com.br\/"/);
  assert.match(saida, /youtube.com\/embed\/abc/);
  assert.match(saida, /src="painel:abc_1"/);
});

test("linkInterno: só páginas do próprio site viram link (Estatísticas)", () => {
  for (const ruim of ["javascript:alert(1)", "//site-falso.com", "https://site-falso.com", " /x", "/\"><script>", "", null, undefined, 42])
    assert.equal(linkInterno(ruim), null, String(ruim));
  for (const bom of ["/", "/biblioteca/licao-2027/", "/s%C3%A3o-paulo/"]) assert.equal(linkInterno(bom), bom);
});
