# ApêHouse | Rogério

Site imobiliário preparado para o projeto Firebase `imobiliario-e62c6` no plano gratuito.

Endereço para compartilhar: https://captacaoimobi.web.app. O endereço anterior, https://imobiliario-e62c6.web.app, continua ativo. Os dois usam o mesmo projeto e recebem a mesma versão do site.

## O que está conectado

- O formulário envia nome, telefone e informações do imóvel ao Cloud Firestore, na coleção privada `incomingLeads`.
- Cada novo cadastro recebe um protocolo curto `CAP-XXXX-XXXX-XXXX`, salvo no campo `protocol`. O identificador técnico completo permanece como ID do documento.
- As regras aceitam apenas novos cadastros válidos. Visitantes não podem consultar, alterar nem excluir cadastros.
- Os cadastros podem ser vistos por Rogério no Console do Firebase, em **Firestore Database > Dados > incomingLeads**.
- O acesso ao painel administrativo local foi desativado na versão pública. A vitrine existente continua no site, sem publicar automaticamente os novos cadastros.
- O envio de arquivos está indisponível. O Firebase Storage para novos projetos exige plano com faturamento; não foi ativado.
- O link do site não exige login: qualquer pessoa com o link poderá abri-lo ou repassá-lo. O site solicita que buscadores não o indexem, mas isso não impede o acesso pelo link.

## Publicação e testes

Com Node.js e Firebase CLI instalados:

```sh
npm ci
npm run build
npm run test:rules
firebase deploy --only hosting,firestore:rules --project imobiliario-e62c6
```

O arquivo `index.html` da raiz é a versão pública. `npm run build` copia essa versão para `dist/`, sem alterar o visual. Não coloque documentos pessoais, arquivos privados ou cadastros em `dist/` ou no GitHub.
