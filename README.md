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
- O cartão da Visão geral e o menu Captações recebidas mostram os cadastros feitos por visitantes que ainda estão na etapa Aguardando atendimento. O cartão fica amarelo com pendências e neutro sem elas.
- A lista é atualizada em tempo real por uma escuta privada do Firestore, encerrada ao sair do painel. Em caso de falha, a lista mantém os dados disponíveis e oferece Atualizar.
- Abrir a ficha não remove a pendência. Iniciar atendimento muda a etapa para Em atendimento, registra o histórico e retira o cadastro da fila sem publicar o imóvel. Na ficha, escolher Nova captação (ou outra etapa) e salvar também sai da fila, mantendo o cadastro na carteira. A confirmação é persistida no registro administrativo e não reaparece ao recarregar. Cadastros manuais entram diretamente em Nova captação.
- Novos cadastros manuais usam origem administrativa autenticada. Os antigos usam a origem histórica disponível; se não houver distinção no registro antigo, ele pode aparecer como recebido e pode ser tratado pela fila.
- Testes: `npm run test:rules` e `npm run test:site` (emuladores, sem alterar a produção).

## Fotos em lote
- No cadastro manual de imóvel, na ficha, nas oportunidades e na fachada, selecione várias fotos numa única janela de arquivos ou biblioteca do celular. Não há limite fixo de quantidade de fotos; o armazenamento, o tamanho de cada arquivo e as cotas técnicas do Firebase continuam aplicáveis.
- Arquivos válidos são adicionados mesmo quando outros são rejeitados. A tela informa o resultado e permite nova seleção. HEIC depende da decodificação do navegador; se não abrir, exporte como JPG ou PNG.
- Fotos de imóveis sem publicação autorizada permanecem privadas. Materiais de empreendimentos também aceitam múltiplos arquivos em uma operação. A fachada prepara cada foto separadamente e publica a lista ordenada por referência, sem transportar todas as imagens num único lote de gravação.

## Sobre mim e vídeos
- O botão "Sobre mim" no cabeçalho e no rodapé abre o perfil de Rogério, com foto oficial, apresentação e credenciais.
- No painel, "Sobre mim e vídeos" permite editar a apresentação, cadastrar o Instagram e adicionar, ordenar, editar ou remover até 20 vídeos.
- Use links HTTPS de YouTube, Vimeo, Reels/posts do Instagram ou arquivos MP4 hospedados online. Os Reels abrem no Instagram; outros formatos compatíveis reproduzem na página sob demanda. Arquivos grandes não são enviados ao Firestore.
- O perfil público fica em `config/aboutProfile`. Visitantes podem ler; somente o administrador autenticado pode alterar. O Instagram fica oculto enquanto não houver um perfil válido cadastrado.


## MARCUS — assistente de captação experimental
- Inicialmente só disponível no painel do administrador. Em Assistente IA, selecione “Ativar assistente” ou desligue a opção sem republicar o site. “Liberar para clientes” é opcional e vem desligado. Formulário manual e cadastro por voz existentes permanecem disponíveis.
- Modo guiado: extração de campos por regras locais e perguntas sobre os dados ausentes. “Ativar IA local” baixa opcionalmente um modelo de linguagem Qwen de pesos abertos (aprox. 500–800 MB); usa WebGPU quando disponível ou WASM. Pode demorar ou não funcionar em alguns dispositivos, especialmente celulares. Não é ChatGPT nem usa API paga. A biblioteca e pesos são baixados de CDN/repositório público; nenhuma inferência de IA passa pelo servidor.
- Leitura de texto em fotos JPG/PNG/WebP via OCR Tesseract; PDFs via PDF.js (até 80 páginas e 250 mil caracteres por documento, com OCR quando necessário e indicação de páginas ilegíveis); áudios compatíveis de até 2 min via Whisper local. Limite de 3 arquivos, 220 MiB somados por mensagem e 6 MiB por imagem ou áudio. PDFs acima de 40 MiB exigem confirmação e podem exceder a memória de celulares. A leitura de áudio e imagem também exige baixar modelos/bibliotecas. Arquivos permanecem no dispositivo durante análise; não são enviados à API nem automaticamente anexados à ficha. Não envie documentos ou dados pessoais sem autorização.
- A conversa ocupa a área principal do MARCUS; o botão Ficha abre o painel de informações quando necessário (lado a lado no desktop, painel inteiro no celular). A engrenagem reúne ativação, IA local, nova conversa e formulário manual. A autorização de leitura permanece na linha compacta junto ao campo de mensagem. A ficha é organizada por imóvel, características, valores e contato, com indicador de campos essenciais. Anexos são analisados separadamente: dados em conflito exigem confirmação; tabelas com múltiplas unidades não preenchem automaticamente preço, unidade ou disponibilidade de uma captação. Os campos sugeridos devem ser revisados manualmente. Não publica automaticamente nem marca consentimento de contato/divulgação. Em caso de falha do modelo ou da biblioteca, é possível continuar com o modo guiado ou formulário atual.
- O administrador pode recuperar um rascunho privado dos campos identificados (`marcusDrafts/{uid}`). Visitantes não criam rascunhos no banco. As preferências são salvas em `config/marcusLocal`. Os limites do Firebase existente continuam aplicáveis; não exige funções, Vertex, chave de API de IA ou alteração de faturamento.
- Testes: `node --test scripts/test-marcus.cjs` valida extração e perguntas locais; `node scripts/test-marcus-ui.cjs` valida quatro tamanhos de tela, consentimento, manuseio de falha, extração a partir de texto simulado de PDF, rascunho e transferência para a ficha; o teste de navegador com emulador valida também o formulário completo. A leitura real de arquivos/modelo é experimental e deve ser verificada em dispositivos com materiais fictícios antes de liberar a clientes.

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

## Financeiro comercial privado
- No painel: **Financeiro**. Captação informada, VGV integral conhecido, propostas reais, vendas contratadas, pré-captações indicativas, comissão possível e contratada, repasses da imobiliária e captadores, valores recebidos e a receber.
- Taxas padrão iniciais: 5% do imóvel, metade para a imobiliária e metade para os corretores. Projeções sem cálculo individual pressupõem captação própria (sem captador/despesas) e só se aplicam a captações ativas com valor integral conhecido e sem cálculo específico ou comissão antiga. É possível editar ou desativar a projeção. No negócio, escolha captação própria, captação de terceiros (40% da parcela dos corretores para o captador e 60% para o vendedor, equivalentes a 20% e 30% da comissão total). Qualquer percentual continua editável, sem alterar cálculos salvos previamente.
- Fórmula: comissão bruta = preço base × taxa (ou valor fixo); minha parte bruta = comissão bruta × participação; captador = minha parte bruta × percentual do captador; minha líquida = minha parte bruta − captador − despesas informadas. A meta mensal de R$ 20 mil usa recebimentos efetivamente lançados, por data.
- Não some orçamentos de compradores ao estoque. Valor captado informado pode ser ágio; VGV só é apurado se a situação financeira permitir (quitado ou ágio/financiamento com saldo informado). Não se considera um cadastro "Concluído" como venda sem contrato financeiro expresso. Registre a mesma venda apenas uma vez no cadastro principal. Uma operação financeira por cadastro.
- A comissão antiga permanece separada por não possuir regra de divisão. Histórico de recebimentos admite até 100 entradas por negócio. Cancelamento preserva o registro, e não se apaga um histórico com pagamentos. Repasses e despesas são informados pelo usuário, não cálculo tributário.
- Firestore: `commercialFinance/{leadId}` e `commercialFinanceSettings/default` são privados e restritos ao administrador autenticado. Revisão impede sobrescrita por outro dispositivo; registros financeiros permanecem quando uma captação é removida. O painel não usa APIs pagas nem publica dados financeiros na vitrine. O uso do Firebase existente continua sujeito às suas cotas.
- Testes de cálculo: `node --test scripts/test-finance.mjs`. Regras e navegador no CI existente. Não publicar antes de validar.



## Showrooms Terracittà Arbo e Brezza Interlagos (materiais autorizados)
- Terracittà: ficha baseada em https://terracittaarbo.com.br/ consultado em 20/12/2026. O site informa registro em andamento; não trate como oferta ou venda autorizada sem confirmar sua conclusão. Imagens originais (33 referências, incluindo implantação) e dois filmes ficam disponíveis para importação no administrativo, seção Materiais, após confirmação de direitos. Revise cada vídeo integralmente e não importe material com marcas de imobiliárias terceiras. Nenhum logo de parceiros comerciais é copiado. 
- Brezza: book de 23 páginas fornecido pelo corretor (datado 23/11/2026). 15 imagens originais extraídas das páginas 2–20, ajustadas apenas para carregamento web sem reconstruir a arquitetura. Não incluímos o anúncio com marca de outra imobiliária, as páginas de créditos, nem copiamos anúncios de concorrentes. Planta e imagens são ilustrativas. As informações de status da obra vêm do book e precisam de confirmação atual; o requerimento de licença no Diário Oficial de 12/08/2026 não comprova emissão. Brezza aparece na vitrine por padrão com o book; a ocultação explícita no administrativo continua sendo respeitada.
- No menu Materiais, escolha o empreendimento, informe fonte, data/hora de referência (Rio Verde), e importe CSV separado por ponto e vírgula. Cabeçalho de lote: Quadra;Lote;Status;Área;Preço;Condições. Para apartamentos: Pavimento;Unidade;Status;Área;Preço;Condições. Os dados são públicos somente quando autorizados; não inclua comprador ou informação privada. Status válidos: Disponível, Em negociação, Vendido, A confirmar. Valores/m²/condições opcionais, nunca inventados. Confirme e publique a tabela; para remover, use botão correspondente. 
- Cada tabela autorizada é armazenada em config/site, mapa projectInventory por empreendimento, preservando outras configurações; exportação pode ser feita copiando o CSV exibido no editor. Sem um feed oficial conectado, **não é estoque ao vivo**: após duas horas da referência, o showroom oculta preço/condições e marca as unidades a confirmar. Atualização de tabela manual até a incorporadora disponibilizar fonte autorizada. Não há contratação de API ou serviço novo.
- Teste: node --test scripts/test-launch-catalog.mjs, além do fluxo Playwright em scripts/test-site.mjs (usa apenas tabelas fictícias no emulador).

## Duo Haus — tabela e caderno fornecidos
- Tabela gerada 05/12/2026: 143 linhas distintas, 61 no plano 30/70 e 82 no plano 35/65; preço histórico não representa disponibilidade atual. Pavimentos e unidades são selecionáveis; cinza significa a confirmar até importação oficial com data recente. Caderno de plantas (9 páginas ilustrativas) e 10 imagens do book compõem o showroom. A central Casa 7 oferece referências de 31 imagens e o site oficial 3 vídeos para revisão/importação em Materiais, sem publicidade de imobiliárias terceiras.
- Quando o showroom estiver aberto, uma leitura pequena da configuração do próprio site pode atualizar a tabela a cada duas horas. Isso não consulta diretamente o estoque da incorporadora.

- Brezza: informações complementares de anúncios fornecidas em 20/12/2026 (valores entre R$ 390.990 e R$ 395.990, parcelas a partir de R$ 1.847, saldo em até 70 meses após entrega e previsão setembro/2029) aparecem somente como referências de conferência no painel administrativo. Nenhuma marca, anúncio ou link de outras imobiliárias foi publicado; não são condições comerciais vigentes.

## Mapa de cores
- Duo Haus: verdes indicam unidades liberadas na tabela de 05/12/2026 até que uma tabela mais recente seja cadastrada. A planta permite listar os finais por pavimento; unidades ausentes da tabela ficam cinza e sua numeração comercial é a confirmar. Nunca inferir venda ou reserva a partir de ausência da tabela. Vermelho vendido; laranja reservado ou em negociação, apenas segundo dados confirmados. Editor administrativo por pavimento/unidade atualiza o CSV de rascunho, depois o corretor confirma fonte e data para publicação. As cores permanecem como última referência quando vencem duas horas, com aviso de atualização pendente e preço sob consulta.

- Confirmações individuais preservam a data anterior de cada unidade e não renovam a validade do estoque inteiro. Os finais sem confirmação individual mantêm a referência histórica da tabela de 05/12/2026, quando presente.

### Acervo multimídia publicado (20/12/2026)
- Duo Haus: 31 perspectivas da central Casa 7 adicionadas ao book/caderno existente (50 imagens e plantas) e três filmes oficiais completos.
- Terracittà Arbo: 33 imagens da página oficial (incluindo a implantação ilustrativa), dois clipes oficiais.
- Brezza: 15 imagens do book fornecido e um vídeo ilustrativo criado a partir do próprio book, sem representar filmagem real.
- Imagens WebP em até 1920 px. Filmes locais MP4 H.264, com áudio original quando presente, carregamento somente sob demanda, links para a fonte como alternativa.
- Todas as mídias públicas ficam em img/ e não dependem de importação do administrativo nem de serviços pagos. As referências podem ser guardadas opcionalmente no banco. Não modificam dados financeiros nem estoque.


## Preenchimento inteligente na ficha de venda
- Em **Quero vender → Preencher formulário**, use **Colar informações**. Cole uma mensagem, texto ou contrato, ou selecione até 3 PDFs/fotos (JPG, PNG, WebP; 40 MB no total e 6 MB por imagem). Clique em **Interpretar texto ou documento**. Confira as sugestões e marque os dados que quer transferir; valores manuais diferentes ficam desmarcados inicialmente. **Completar automaticamente os campos** retorna à mesma ficha com os dados selecionados, sem gravar nem publicar.
- A interpretação usa o extrator local já existente do MARCUS, PDF.js para PDF e OCR Tesseract para imagens/PDF escaneado. Os arquivos são lidos localmente, não são enviados ao Firestore nem anexados ao cadastro. A primeira leitura de arquivo pode exigir download de bibliotecas/modelos públicos; não requer API paga. Documentos longos ou ilegíveis podem gerar resultados parciais; confira os avisos e o original. Não inclua dados pessoais desnecessários.
- Campos ausentes ou divergentes ficam para validação. Tabelas com múltiplas unidades são descartadas; preço histórico de contrato não vira automaticamente valor pedido. Cessão, matrícula, condições antigas e dados de contato exigem conferência. Publicação e consentimentos continuam independentes do assistente.
- Validação local: `node --test scripts/test-marcus.cjs`. Testes de interface (com leitura de arquivo simulada) e integração no formulário real: `npm run test:marcus-ui` e `npm run test:site`. Antes da publicação, testar OCR/PDF reais em ambiente de homologação com materiais fictícios. Reversão: não mesclar a branch de revisão; se publicada após autorização, usar a versão anterior do Firebase Hosting.

- Na seção Valores e negociação, **Calcular valor por m²** usa a metragem do imóvel ou a área construída selecionada. Informe o valor unitário, confira o total calculado e clique em **Confirmar e usar valor** para preencher o valor de venda de um imóvel quitado. Exemplo: 360 m² × R$ 900,00 = R$ 324.000,00. É possível editar manualmente o valor final; se área ou preço unitário mudar após aplicar, confirme o novo total ou escolha manter o valor. Em ágio/financiamento, informe explicitamente se o cálculo é o valor pedido sem saldo ou o valor integral; no segundo caso, o saldo informado é deduzido antes de preencher o valor pedido. O valor final já usa os campos e regras atuais; o cálculo é auxiliar e não armazena o documento nem cria novos campos no banco.

- CEP na captação e na ficha administrativa: digite os oito dígitos para preencher cidade, bairro e logradouro a partir da referência postal conhecida ou ViaCEP. CEP geral pode retornar só cidade; todos os dados ficam editáveis. Quadra, lote, número e condomínio não são presumidos. Se a consulta falhar, o cadastro manual continua acessível.

### Fichas públicas completas
- A ficha exibe os campos preenchidos e autorizados do imóvel: localização, ambientes, áreas, mobília, conservação, ocupação, situação documental (apenas o estado, sem documentos), valores de venda/ágio, condomínio, IPTU, permuta, condições de aquisição autorizadas e diferenciais revisados. Não presume dados ausentes nem valor de venda.
- Em Imóveis / proprietários ou Todas as captações, use “Atualizar fichas publicadas” para sincronizar ocupação, situação documental e índice de correção autorizado dos imóveis já publicados, sem tocar em rascunhos, galeria ou autorizações. Novas edições já fazem essa atualização.
- Na ficha administrativa, “Copiar diferenciais da captação para revisar” facilita a revisão da descrição pública. Não copie observações internas, documentos, contatos nem CPF. A checagem de textos públicos bloqueia padrões comuns de CPF/telefone/e-mail e o nome cadastrado; ainda exige revisão humana de texto livre, fotos e vídeos.
- As autorizações específicas de endereço exato, unidade e condições de saldo permanecem intactas; não são presumidas nem alteradas em massa. A situação documental é um estado declarado, não uma validação jurídica.

- A mesma calculadora por m² fica na edição administrativa da ficha, em Valores e negociação, ao lado do valor pedido; usa a metragem ou área construída já cadastrada e ainda permite edição manual.

- Para financiado, parcelado ou cessão, a calculadora também permite usar o valor: escolha se o resultado representa o valor pedido/ágio sem saldo, ou o valor integral com saldo a deduzir. A dedução exige saldo declarado e uma diferença positiva. Nunca presume saldo ausente.
