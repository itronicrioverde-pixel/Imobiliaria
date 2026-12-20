# ApêHouse | Rogério Cabral — site imobiliário

Site: https://captacaoimobi.web.app (também em https://imobiliario-e62c6.web.app).
Projeto Firebase: `imobiliario-e62c6` (plano gratuito).

## Como funciona
- **Visitantes** navegam, enviam cadastros (comprar / vender / investir) e veem a vitrine. Não precisam de login.
- **Cadastros** vão para o Cloud Firestore, na pasta privada `incomingLeads`. Só o admin logado lê.
- **Painel do corretor**: rodapé > "Área do corretor" (ou `/#gestao`). Usuário `admin` + senha
  (a conta é `admin@captacaoimobi.web.app` no Firebase Authentication).
- **Vitrine pública** (`publicListings`): só tipo, bairro, cidade, preço, características, fotos e vídeos.
  As regras do banco **recusam** nome, telefone, endereço e qualquer campo fora dessa lista.
- **Fotos** ficam como documentos na pasta `photos` (o plano gratuito não tem Storage). Visitante só lê as públicas.
- Oportunidades (`offers`), materiais dos empreendimentos (`materials`) e capa/visibilidade (`config/site`) também ficam no banco.

## Captações recebidas
- O cartão da Visão geral e o menu Captações recebidas mostram os cadastros feitos por visitantes que ainda estão na etapa Nova captação. O cartão fica amarelo com pendências e neutro sem elas.
- A lista é atualizada em tempo real por uma escuta privada do Firestore, encerrada ao sair do painel. Em caso de falha, a lista mantém os dados disponíveis e oferece Atualizar.
- Abrir a ficha não remove a pendência. Iniciar atendimento muda a etapa para Em atendimento, registra o histórico e retira o cadastro da fila sem publicar o imóvel. Também é possível alterar a etapa na ficha.
- Novos cadastros manuais usam origem administrativa autenticada. Os antigos usam a origem histórica disponível; se não houver distinção no registro antigo, ele pode aparecer como recebido e pode ser tratado pela fila.
- Testes: `npm run test:rules` e `npm run test:site` (emuladores, sem alterar a produção).

## Fotos em lote
- No cadastro manual de imóvel, na ficha, nas oportunidades e na fachada, selecione várias fotos numa única janela de arquivos ou biblioteca do celular. Não há limite fixo de quantidade de fotos; o armazenamento, o tamanho de cada arquivo e as cotas técnicas do Firebase continuam aplicáveis.
- Arquivos válidos são adicionados mesmo quando outros são rejeitados. A tela informa o resultado e permite nova seleção. HEIC depende da decodificação do navegador; se não abrir, exporte como JPG ou PNG.
- Fotos de imóveis sem publicação autorizada permanecem privadas. Materiais de empreendimentos também aceitam múltiplos arquivos em uma operação. A fachada prepara cada foto separadamente e publica a lista ordenada por referência, sem transportar todas as imagens num único lote de gravação.

## MARCUS — assistente de captação
- No painel, use "Assistente IA"; no site, o cliente encontra a opção adicional no fluxo Quero vender e no rodapé. Digitação, voz e fluxos atuais permanecem.
- O assistente lê textos, fotos JPG/PNG/WebP, PDFs e áudios compatíveis. Limite de 3 arquivos, 6 MB por mensagem. Não envie dados/arquivos pessoais sem autorização. O aplicativo mantém arquivos apenas em memória para análise; não os anexa automaticamente ao cadastro.
- A proposta de campos é validada no servidor, transferida ao formulário existente e confirmada pelo usuário. Nunca marca autorização de contato/divulgação; não publica imóveis automaticamente.
- O administrador pode recuperar um rascunho privado de campos identificados (`marcusDrafts/{uid}`). Visitantes não criam rascunhos no banco; o cadastro final continua usando o fluxo atual. Rascunhos são apagados ao concluir ou descartar; se a gravação falhar, o usuário recebe aviso.
- Os testes locais de regra de extração são independentes da API: `node --test scripts/test-marcus.cjs`. Teste de navegador no CI simula retorno callable; não equivale a uma validação com Gemini real.

### Ativação separada da IA
O site atual pode ser publicado sem ativar a IA; a nova opção informa indisponibilidade de forma segura e oferece o formulário manual. Não habilite faturamento sem aprovação.
1. No projeto Firebase, confirmar plano Blaze, API Vertex AI habilitada e conta de serviço da função com somente permissões de invocação ao modelo/projeto necessárias (roles/aiplatform.user) e acesso aos registros de quota do Firestore. Configurar limites e alertas de orçamento e testar em ambiente isolado.
2. Em `functions/.env.<PROJECT_ID>` definir `MARCUS_ENABLED=true`, `MARCUS_VERTEX_MODEL=gemini-3.8-flash` (confirmar disponibilidade na conta e suporte multimodal), `MARCUS_DAILY_MAX=80` e inicialmente `MARCUS_PUBLIC_ENABLED=false`. Não há chave do modelo no frontend. O endpoint usa identidade de serviço e a região global do Vertex; confirmar requisitos de tratamento de dados.
3. Instalar dependências em `functions` com npm e realizar teste da função com credenciais do emulador/ambiente de homologação. Publicar somente a função, após aprovação: `npx firebase deploy --only functions:marcus` no projeto correto. O workflow existente publica somente hosting/regras, não esta função.
4. Para clientes: registrar o app web em Firebase App Check com reCAPTCHA Enterprise, configurar domínios autorizados e salvar apenas a chave pública de site em `config/marcus.publicAppCheckSiteKey` (via admin). Confirmar que o callable aceita somente App Check válido para visitantes, validar limite/abuso e só então configurar `MARCUS_PUBLIC_ENABLED=true` e redeploy da função. Admin autenticado utiliza o login já existente. Não desativar proteções.
5. Testar mensagem + anexos permitidos em celular e computador com dados fictícios, inclusive falha de IA, retomada, validação, autorizações e salvamento real. Em caso de incidente, configurar `MARCUS_ENABLED=false` e republicar a função; o site/formulários continuam independentes.

## Estrutura
- `index.html` — página; `css/site.css` — visual; `img/` — imagens.
- `js/site.js` — site e painel; `js/capa.js` — carrossel da fachada; `js/db.js` — banco e login.
- `firestore.rules` — regras de segurança do banco.
- `scripts/test-rules.mjs` e `scripts/test-site.mjs` — testes automáticos.

## Publicação
Cada `push` na `main` roda os testes no GitHub Actions e, se passarem, publica no Firebase
(site + regras do banco). O login no Google Cloud é sem chave (Workload Identity Federation, pool `github`).

Manual (com Node.js e Firebase CLI): `npm ci && npm run build && npm run deploy`.

## Backup
- Código anterior: branch `backup-antes-do-banco-2026-12-14`.
- Cadastros: painel > "Dados e exportação" > "Baixar backup JSON".
- Versões publicadas: Firebase Console > Hosting > histórico de versões (dá para voltar uma versão).
