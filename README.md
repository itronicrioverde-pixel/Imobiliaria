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

## MARCUS — assistente de captação experimental
- Inicialmente só disponível no painel do administrador. Em Assistente IA, selecione “Ativar assistente” ou desligue a opção sem republicar o site. “Liberar para clientes” é opcional e vem desligado. Formulário manual e cadastro por voz existentes permanecem disponíveis.
- Modo guiado: extração de campos por regras locais e perguntas sobre os dados ausentes. “Ativar IA local” baixa opcionalmente um modelo de linguagem Qwen de pesos abertos (aprox. 500–800 MB); usa WebGPU quando disponível ou WASM. Pode demorar ou não funcionar em alguns dispositivos, especialmente celulares. Não é ChatGPT nem usa API paga. A biblioteca e pesos são baixados de CDN/repositório público; nenhuma inferência de IA passa pelo servidor.
- Leitura de texto em fotos JPG/PNG/WebP via OCR Tesseract; PDFs via PDF.js (até 5 páginas, OCR se escaneado); áudios compatíveis de até 2 min via Whisper local. Limite de 3 arquivos e 6 MB no total por mensagem. A leitura de áudio e imagem também exige baixar modelos/bibliotecas. Arquivos permanecem no dispositivo durante análise; não são enviados à API nem automaticamente anexados à ficha. Não envie documentos ou dados pessoais sem autorização.
- Os campos sugeridos devem ser revisados manualmente; não publica automaticamente e não marca consentimento de contato/divulgação. Em caso de falha do modelo ou da biblioteca, é possível continuar com o modo guiado ou formulário atual.
- O administrador pode recuperar um rascunho privado dos campos identificados (`marcusDrafts/{uid}`). Visitantes não criam rascunhos no banco. As preferências são salvas em `config/marcusLocal`. Os limites do Firebase existente continuam aplicáveis; não exige funções, Vertex, chave de API de IA ou alteração de faturamento.
- Testes: `node --test scripts/test-marcus.cjs` valida extração e perguntas locais; teste de navegador no CI valida configuração, consentimento, transferência e rascunho sem download de modelo. A leitura real de arquivos/modelo é experimental e deve ser verificada em dispositivos com materiais fictícios antes de liberar a clientes.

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
