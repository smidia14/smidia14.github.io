# HANDOFF — Blindagem do site (seção A do BLINDAGEM-APPS.md)

Branch `blindagem` **juntada ao `main` e publicada em 10/12/2026** (publicação 48471867998: porteiro verde → publicado). Nenhuma chave foi trocada e nenhum segredo vazado foi encontrado.

## Como rodar o porteiro

- **GitHub:** workflow **Porteiro (ataques de segurança)** (`.github/workflows/porteiro.yml`).
  - Roda em todo push fora do `main`.
  - No `main`, roda dentro do **Publicar o site** (`publicar.yml`: job `porteiro`, e `processar` só roda com `needs: porteiro`). Se um ataque passar, **nada é publicado**.
- **No PC** (os testes do banco precisam de Java, rodam no GitHub):
  ```bash
  cd seguranca && npm ci
  node --test testes/sanitizar.test.mjs testes/site.test.mjs testes/segredos.test.mjs
  python -m unittest seguranca/testes/arquivos_test.py
  ```

## Resultado final (10/12/2026)

**Rodadas de prova no GitHub Actions:**
- **48471137683:** todos os passos verdes.
- **48471342989:** branch descartável `prova-porteiro`, com a regra da equipe enfraquecida de propósito. O porteiro **falhou** como devia (4 ataques passaram). A branch foi apagada.

| Item | Status | Prova | Nota |
|---|---|---|---|
| A1 admin protegido no servidor | passou | `regras.test.mjs`: 12 ataques sem login negados (equipe, materiais, menu, páginas, imagens, visitas e resumos) | 0 |
| A2 IDOR | passou | membro lê a ficha de outro → negado; listar a equipe → negado | 0 |
| A3 segredo no front | passou | `site.test.mjs`: nenhum padrão de segredo no site montado, só a chave pública do Firebase | 0 |
| A4, A5, A6 preço, pagamento, cupom | não se aplica | não há venda nem pagamento; a doação é um link externo (vaka.me) | – |
| A7 admin sem atalho | passou | dona sem e-mail confirmado, `isAdmin` inventado no token e membro tentando incluir ou tirar pessoas → todos negados | 0 |
| A8 login | corrigido em parte | senha nova com no mínimo 10 caracteres (`app.ts:409`); o Firebase Auth já limita tentativas. **Falta:** ligar a política de senha no console | 3 |
| A9 IA | não se aplica | o site não tem IA | – |
| A10 XSS | corrigido e passou | regra recusa `pagina` fora de `/…`; o painel só monta link interno (`sanitizar.ts`, `linkInterno`); a capa aceita só `/` ou `https` (`biblioteca.ts`). Ataques: 21 no limpador do painel, página e material envenenados montados no site, 5 variações no contador | era 8 |
| A11 upload | corrigido e passou | imagem conferida pela assinatura dos bytes (`baixar_painel.py`, `tipo_real_da_imagem`); PDF com JavaScript, Launch ou anexo → bloqueado (`arquivos_test.py`) | era 3 |
| A12 .env | passou | `segredos.test.mjs`: nenhum `.env`, chave ou credencial no Git nem no histórico | 0 |
| A13 banco direto | passou | coleção inventada, parte do site que não existe, texto maior que 900 KB e imagem maior que 1 MB → negados | 0 |
| A14 rotas sem login | passou | igual ao A1; `/.env`, `/.git/config`, `/api` e `/debug` no ar → 404 | 0 |
| A15 gasto com API | não se aplica | Firebase no plano Spark, sem cartão | – |
| A16 limite de envios e robô | corrigido em parte | o contador aceita só formato exato (ID amarrado à sessão, hora do servidor, campos fechados), no máximo 200 páginas por sessão no navegador, e o painel lê no máximo 8.000 registros. **Falta:** App Check (reCAPTCHA) ou projeto separado, que dependem do usuário | 4 |
| A17 chave em logs | passou | a única chave é a pública; os workflows não imprimem segredo | 0 |
| A18 permissão mínima | passou em parte | Actions com `permissions` mínimas; o porteiro só tem `contents: read`. **Falta:** o token do rclone no PC tem acesso total ao Drive | 2 |
| A19 scanner | corrigido e passou | firebase 11 → 13 e astro 7.3 → 7.4; `npm audit --omit=dev --audit-level=high` = 0 (sobram 6 moderados em ferramentas de build) | era 3 |
| A20 debug e vazamentos | passou | sem `.map`, `.env`, `.ts` ou `package.json` no site; sem rotas de teste | 0 |
| A21 cofre de segredos | não se aplica | o código não tem segredo; o token do GitHub Actions é temporário e gerenciado pelo GitHub | – |
| A22 .env local | não se aplica | não existe `.env` | – |
| A23 ataque simulado | passou | o porteiro (52 ataques) roda a cada publicação; a prova de regressão foi a rodada 48471342989 | – |
| Extra: clickjacking no `/admin` | corrigido e passou | trava anti-moldura e CSP no painel (`admin/index.astro`); testado abrindo o painel dentro de um iframe: ele saiu da moldura | era 4 |

**Feito em 10/12/2026, depois do OK:**
1. A branch foi juntada ao `main` e publicada. No ar, `/admin` tem a trava anti-moldura e a CSP.
2. O `firestore.rules` novo foi publicado no console. Antes estava no ar a 1ª versão das estatísticas, a que tinha o furo; nenhuma visita havia sido gravada ainda. Depois da troca, uma visita de teste foi gravada no formato novo.
3. A política de senha do Firebase Auth ficou com mínimo de 10, no modo "notificar", para não trancar quem já tem senha antiga. O painel exige 10 em senha nova.

**Pendências que dependem do usuário:**
1. ~~Robô no contador~~: **decidido em 10/12/2026: ficar como está.** As regras fechadas e o porteiro cobrem os ataques sérios. O risco que sobra é um ataque deliberado esgotar a cota grátis diária, e aí o painel não salva até o dia seguinte (o site continua no ar). Se houver sinal de abuso (Firebase → Firestore → Uso), criar um projeto separado para as estatísticas.
2. Opcional: reduzir o token do rclone para `drive.file`.
