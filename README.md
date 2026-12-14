# Imobiliaria

O `index.html` é o arquivo original enviado ao repositório no primeiro commit. A versão hospedada está em https://captacaoimobi.web.app e também em https://imobiliario-e62c6.web.app.

O formulário e o painel usam apenas o armazenamento local do navegador, como no arquivo original. Nenhum cadastro é enviado ao Firebase nem recebido por Rogério por meio do site. Os avisos de demonstração do arquivo original continuam visíveis.

O Firestore que foi configurado posteriormente permanece com os registros existentes preservados, mas suas regras bloqueiam toda leitura e escrita feita pelo site. Não há integração de banco de dados no `index.html`.

Para atualizar a hospedagem usando este arquivo original:

```sh
firebase deploy --only hosting --project imobiliario-e62c6
```

O comando prepara a pasta `dist/` e atualiza os dois endereços. Não publique cadastros privados no GitHub ou na pasta `dist/`.
