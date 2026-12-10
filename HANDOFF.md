# HANDOFF — Blindagem do site (seção A do BLINDAGEM-APPS.md)

Branch: `blindagem`. Nada publicado. Nenhuma chave trocada.

## Bloco 1 (10/12/2026): levantamento, só leitura

**O que o site expõe:**
- Formulários: nenhum. O pedido de oração é feito por e-mail ou WhatsApp, e a página de contato está desativada.
- Doações e PIX: não há nada no site, só um link externo para o vaka.me. Também não há área de membros.
- Painel `/admin`: Firebase Auth, com as regras do Firestore como barreira no servidor.
- Uploads:
  - imagens do painel, gravadas no Firestore em data URL e salvas pelo GitHub (`baixar_painel.py`);
  - PDFs do Drive, conferidos por `processar_pdfs.py`.
- Gravação pública: o contador de visitas (`visitas`), cujas regras **ainda não foram publicadas**.
- Não há CMS de terceiros nem plugins.

**Achados (nota de 0 a 10):**
1. **8.** O contador aceita qualquer texto em `pagina`, e o painel monta um link com esse valor (`site/src/admin/estatisticas.ts:436`). Um `javascript:` vira XSS no painel da equipe. Hoje não dá para explorar porque as regras não foram publicadas. **Não publicar as regras antes da correção.**
2. **5.** O contador não tem limite de envios. Um robô consegue esgotar a cota grátis de gravações do Firebase (20 mil por dia, a mesma usada pelo painel).
3. **4.** `/admin` pode ser colocado dentro de outro site (clickjacking), porque o GitHub Pages não manda `frame-ancestors` nem `X-Frame-Options`.
4. **3.** `/admin` não tem CSP.
5. **3.** Upload de imagem: `baixar_painel.py:140` confia no tipo declarado e não confere os bytes do arquivo.
6. **3.** Senha mínima de 6 caracteres e nenhuma política de senha no Firebase Auth.
7. **3.** O `npm audit` aponta 11 problemas: 1 crítico (websocket-driver) e 4 altos (grpc e firebase). A maioria só afeta servidor ou ferramentas, não o site publicado.
8. **2.** O token do rclone (acesso total ao Drive da smidia1914) fica no PC, legível por qualquer programa ou agente.

**Próximo passo:** esperar o OK do usuário.
