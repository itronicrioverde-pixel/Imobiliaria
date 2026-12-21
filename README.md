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
- Taxas padrão iniciais: 5% do imóvel, metade para a imobiliária e metade para os corretores. Projeções sem cálculo individual pressupõem captação própria (sem captador/despesas) e só se aplicam a captações ativas com valor integral conhecido e sem cálculo específico ou comissão antiga. É possível editar ou desativar a projeção. No negócio, escolha captação própria, captação de terceiros (40% da parcela dos corretores para o captador e 60% para o vendedor) ou divisão inversa (60% captador/40% vendedor). Qualquer percentual continua editável, sem alterar cálculos salvos previamente.
- Fórmula: comissão bruta = preço base × taxa (ou valor fixo); minha parte bruta = comissão bruta × participação; captador = minha parte bruta × percentual do captador; minha líquida = minha parte bruta − captador − despesas informadas. A meta mensal de R$ 20 mil usa recebimentos efetivamente lançados, por data.
- Não some orçamentos de compradores ao estoque. Valor captado informado pode ser ágio; VGV só é apurado se a situação financeira permitir (quitado ou ágio/financiamento com saldo informado). Não se considera um cadastro "Concluído" como venda sem contrato financeiro expresso. Registre a mesma venda apenas uma vez no cadastro principal. Uma operação financeira por cadastro.
- A comissão antiga permanece separada por não possuir regra de divisão. Histórico de recebimentos admite até 100 entradas por negócio. Cancelamento preserva o registro, e não se apaga um histórico com pagamentos. Repasses e despesas são informados pelo usuário, não cálculo tributário.
- Firestore: `commercialFinance/{leadId}` e `commercialFinanceSettings/default` são privados e restritos ao administrador autenticado. Revisão impede sobrescrita por outro dispositivo; registros financeiros permanecem quando uma captação é removida. O painel não usa APIs pagas nem publica dados financeiros na vitrine. O uso do Firebase existente continua sujeito às suas cotas.
- Testes de cálculo: `node --test scripts/test-finance.mjs`. Regras e navegador no CI existente. Não publicar antes de validar.

