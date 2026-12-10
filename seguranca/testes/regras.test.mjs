// PORTEIRO — ataques às regras do banco (Firestore), rodando no EMULADOR (nunca no banco real).
// Cada teste é um ataque de verdade: se a regra deixar passar, o teste falha e a publicação para.
// Itens da blindagem: A1, A2, A7, A10, A13, A14, A16.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, deleteDoc, updateDoc, getDocs, collection, serverTimestamp, Timestamp } from "firebase/firestore";

const DONO = "smidia1914@gmail.com";
const EQUIPE = "membro.equipe@exemplo.test";
const OUTRO_DA_EQUIPE = "outro.membro@exemplo.test";
const ESTRANHO = "qualquer.pessoa@exemplo.test";

let env;
before(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-porteiro",
    firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"), host, port: Number(port) },
  });
});
after(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "equipe", EQUIPE), { nome: "Membro" });
    await setDoc(doc(db, "equipe", OUTRO_DA_EQUIPE), { nome: "Outro" });
    await setDoc(doc(db, "materiais", "licao"), { titulo: "Lição" });
    await setDoc(doc(db, "visitas", "aaaaaaaaaaaaaaaa-bbbbbbbb"), { pagina: "/", sessao: "aaaaaaaaaaaaaaaa", quando: Timestamp.now() });
    await setDoc(doc(db, "resumos", "2026-12-01"), { vis: 1 });
  });
});

const deslogado = () => env.unauthenticatedContext().firestore();
const logado = (email, extra = {}) => env.authenticatedContext(email, { email, email_verified: true, ...extra }).firestore();

describe("A1/A14 — sem login, nada além de leitura do que já é público", () => {
  test("ler a lista da equipe", () => assertFails(getDoc(doc(deslogado(), "equipe", EQUIPE))));
  test("listar a equipe", () => assertFails(getDocs(collection(deslogado(), "equipe"))));
  test("gravar material", () => assertFails(setDoc(doc(deslogado(), "materiais", "x"), { titulo: "x" })));
  test("apagar material", () => assertFails(deleteDoc(doc(deslogado(), "materiais", "licao"))));
  test("mudar o menu", () => assertFails(setDoc(doc(deslogado(), "site", "menu"), { itens: [] })));
  test("criar página", () => assertFails(setDoc(doc(deslogado(), "paginas", "x"), { html: "<p>x</p>" })));
  test("enviar imagem", () => assertFails(setDoc(doc(deslogado(), "imagens", "x"), { dados: "data:image/png;base64,AA" })));
  test("se incluir na equipe", () => assertFails(setDoc(doc(deslogado(), "equipe", ESTRANHO), { nome: "eu" })));
  test("ler as visitas (estatísticas)", () => assertFails(getDocs(collection(deslogado(), "visitas"))));
  test("ler os resumos (estatísticas)", () => assertFails(getDoc(doc(deslogado(), "resumos", "2026-12-01"))));
  test("apagar visitas", () => assertFails(deleteDoc(doc(deslogado(), "visitas", "aaaaaaaaaaaaaaaa-bbbbbbbb"))));
  test("ler material (público por design, é o que o site mostra)", () => assertSucceeds(getDoc(doc(deslogado(), "materiais", "licao"))));
});

describe("A7 — sem atalho para virar administrador", () => {
  test("e-mail da dona SEM confirmação não grava", () =>
    assertFails(setDoc(doc(logado(DONO, { email_verified: false }), "materiais", "x"), { titulo: "x" })));
  test("pessoa de fora (e-mail confirmado) não grava", () => assertFails(setDoc(doc(logado(ESTRANHO), "materiais", "x"), { titulo: "x" })));
  test("pessoa de fora com 'isAdmin' inventado no token não grava", () =>
    assertFails(setDoc(doc(logado(ESTRANHO, { isAdmin: true, admin: true, role: "admin" }), "materiais", "x"), { titulo: "x" })));
  test("membro da equipe não consegue incluir outra pessoa na equipe", () =>
    assertFails(setDoc(doc(logado(EQUIPE), "equipe", ESTRANHO), { nome: "comparsa" })));
  test("membro da equipe não consegue tirar ninguém da equipe", () => assertFails(deleteDoc(doc(logado(EQUIPE), "equipe", OUTRO_DA_EQUIPE))));
  test("e-mail com letras maiúsculas não engana a regra da dona", () =>
    assertFails(setDoc(doc(logado("Outro.Email@Exemplo.test"), "equipe", ESTRANHO), { nome: "x" })));
  test("membro da equipe grava material (uso normal)", () => assertSucceeds(setDoc(doc(logado(EQUIPE), "materiais", "x"), { titulo: "x" })));
  test("dona inclui pessoa na equipe (uso normal)", () => assertSucceeds(setDoc(doc(logado(DONO), "equipe", ESTRANHO), { nome: "nova" })));
});

describe("A2 — IDOR: trocar o ID não mostra dado de outra pessoa", () => {
  test("membro lê a ficha de OUTRO membro", () => assertFails(getDoc(doc(logado(EQUIPE), "equipe", OUTRO_DA_EQUIPE))));
  test("membro lista a equipe inteira", () => assertFails(getDocs(collection(logado(EQUIPE), "equipe"))));
  test("pessoa de fora lê a própria ficha inexistente (só a dela)", () => assertSucceeds(getDoc(doc(logado(ESTRANHO), "equipe", ESTRANHO))));
});

describe("A13 — o banco só aceita o formato certo", () => {
  test("parte do site que não existe", () => assertFails(setDoc(doc(logado(EQUIPE), "site", "segredo"), { x: 1 })));
  test("página com texto gigante (> 900 KB)", () =>
    assertFails(setDoc(doc(logado(EQUIPE), "paginas", "x"), { html: "a".repeat(900_001) })));
  test("imagem gigante (> 1 MB)", () => assertFails(setDoc(doc(logado(EQUIPE), "imagens", "x"), { dados: "a".repeat(1_000_001) })));
  test("coleção inventada", () => assertFails(setDoc(doc(logado(EQUIPE), "config", "x"), { x: 1 })));
});

// contador de visitas: o único lugar onde o público grava
const visita = (extra = {}) => ({
  pagina: "/biblioteca/licao/",
  titulo: "Lição",
  origem: "whatsapp",
  sessao: "abcdefghijklmnop",
  entrada: true,
  retorno: false,
  dispositivo: "Celular",
  sistema: "Android",
  navegador: "Chrome",
  idioma: "pt-BR",
  pais: "Brazil",
  estado: "Bahia",
  cidade: "Salvador",
  tempo: 42,
  rolagem: 80,
  acoes: ["whatsapp"],
  quando: serverTimestamp(),
  ...extra,
});
const ID = "abcdefghijklmnop-12345678";
const gravarVisita = (dados, id = ID) => setDoc(doc(deslogado(), "visitas", id), dados);

describe("A10/A16 — contador de visitas (gravação pública)", () => {
  test("visita normal é aceita", () => assertSucceeds(gravarVisita(visita())));
  for (const [nome, pagina] of [
    ["javascript: no endereço (XSS no painel)", "javascript:alert(document.cookie)"],
    ["endereço de outro site //", "//site-falso.com/"],
    ["endereço https://", "https://site-falso.com/"],
    ["HTML no endereço", '/"><img src=x onerror=alert(1)>'],
    ["endereço vazio", ""],
  ])
    test(nome, () => assertFails(gravarVisita(visita({ pagina }))));
  test("campo a mais (tentar guardar outra coisa)", () => assertFails(gravarVisita(visita({ email: "x@y.com" }))));
  test("data inventada (não é a hora do servidor)", () => assertFails(gravarVisita(visita({ quando: Timestamp.fromDate(new Date("2020-01-01")) }))));
  test("tempo absurdo", () => assertFails(gravarVisita(visita({ tempo: 999999 }))));
  test("rolagem acima de 100%", () => assertFails(gravarVisita(visita({ rolagem: 101 }))));
  test("aparelho com código", () => assertFails(gravarVisita(visita({ dispositivo: "<script>alert(1)</script>" }))));
  test("origem com código", () => assertFails(gravarVisita(visita({ origem: "<img src=x onerror=alert(1)>" }))));
  test("lista de cliques enorme", () => assertFails(gravarVisita(visita({ acoes: Array(31).fill("x") }))));
  test("ID que não é da própria sessão", () => assertFails(gravarVisita(visita(), "zzzzzzzzzzzzzzzz-12345678")));
  test("ID fora do formato", () => assertFails(gravarVisita(visita(), "abcdefghijklmnop-x")));
  test("ID tentando sair da pasta (../equipe) é recusado pelo próprio banco", () =>
    assert.rejects(gravarVisita(visita(), "../equipe/x")));
  test("mudar uma visita já gravada", () => assertFails(updateDoc(doc(deslogado(), "visitas", "aaaaaaaaaaaaaaaa-bbbbbbbb"), { pagina: "/x/" })));
  test("equipe lê as visitas (uso normal)", () => assertSucceeds(getDocs(collection(logado(EQUIPE), "visitas"))));
  test("pessoa de fora (logada) não lê as visitas", () => assertFails(getDocs(collection(logado(ESTRANHO), "visitas"))));
});
