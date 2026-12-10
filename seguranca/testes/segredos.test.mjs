// PORTEIRO — segredos no projeto e no histórico do Git (A3, A12, A17, A19, A22).
// Se algum dia um segredo entrar no Git, apagar o arquivo NÃO resolve: é preciso trocar a chave.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const RAIZ = new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const git = (...args) => execFileSync("git", args, { cwd: RAIZ, encoding: "utf8", maxBuffer: 1 << 30 });

// Padrões de chaves secretas conhecidas (a chave pública do Firebase "AIza..." é pública por design)
const SEGREDOS = [
  /sk-(proj-)?[A-Za-z0-9_-]{20,}/, // OpenAI e parecidos
  /sk_live_[A-Za-z0-9]{10,}/, // Stripe
  /gh[pousr]_[A-Za-z0-9]{30,}/, // GitHub
  /github_pat_[A-Za-z0-9_]{30,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /"private_key"\s*:\s*"-----BEGIN/, // conta de serviço do Google
  /"client_secret"\s*:\s*"[A-Za-z0-9_-]{10,}"/,
  /"refresh_token"\s*:\s*"[A-Za-z0-9._\/-]{20,}"/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/, // Slack
  /AKIA[0-9A-Z]{16}/, // AWS
  /service_role[^\n]{0,20}eyJ[A-Za-z0-9_-]{20,}/, // Supabase
];

test("nenhum segredo nos arquivos do projeto", () => {
  const arquivos = git("ls-files").split("\n").filter((f) => f && !/\.(pdf|webp|jpg|jpeg|png|gif|ico|woff2?|ttf|otf|xlsx?)$/i.test(f));
  const achados = [];
  for (const f of arquivos) {
    let texto;
    try {
      texto = readFileSync(`${RAIZ}${f}`, "utf8");
    } catch {
      continue;
    }
    for (const p of SEGREDOS) if (p.test(texto)) achados.push(`${f}: ${texto.match(p)[0].slice(0, 12)}…`);
  }
  assert.deepEqual(achados, []);
});

test("nenhum segredo em TODO o histórico do Git", () => {
  const historico = git("log", "--all", "-p", "--no-color", "--", ".", ":(exclude)*.pdf", ":(exclude)*.webp", ":(exclude)*.jpg", ":(exclude)*.png");
  const achados = SEGREDOS.filter((p) => p.test(historico)).map((p) => `${p}: ${historico.match(p)[0].slice(0, 12)}…`);
  assert.deepEqual(achados, [], "SEGREDO NO HISTÓRICO: troque a chave imediatamente (apagar o arquivo não basta)");
});

test("nenhum .env, credencial ou chave privada foi para o Git (nem no histórico)", () => {
  const nomes = git("log", "--all", "--format=", "--name-only").split("\n");
  const ruins = [...new Set(nomes.filter((f) => /(^|\/)\.env(\.|$)|credentials.*\.json$|service[-_]?account.*\.json$|\.pem$|\.p12$|\.key$|id_rsa/i.test(f)))];
  assert.deepEqual(ruins, []);
});

test(".gitignore protege .env e dados pessoais", () => {
  const gi = readFileSync(`${RAIZ}.gitignore`, "utf8");
  assert.match(gi, /^\.env$/m);
  assert.match(gi, /^\.env\.\*$/m);
  assert.match(gi, /catalogo-igrejas\/\*\.xlsx/, "a planilha com telefones não pode ir para o Git");
});
