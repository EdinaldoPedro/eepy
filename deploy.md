# Publicação

Lido pela skill `/atualizar-producao`. Não colocar senhas, chaves, IP nem conteúdo de `.env`.

- projeto: eepy
- ssh: servidor-eepy
- pasta: /var/www/eepy
- branch: main
- pm2: eepy
- banco: nenhum
- paginas: https://eepy.com.br/ https://eepy.com.br/produtos/ferramentas-ageis https://eepy.com.br/produtos/ferramentas-ageis/conversor-notas https://eepy.com.br/produtos/ferramentas-ageis/gerador-danfe https://eepy.com.br/produtos/ferramentas-ageis/gerador-danfe-nfce https://eepy.com.br/produtos/ferramentas-ageis/simulador-impostos-sn-lp https://eepy.com.br/produtos/ferramentas-ageis/compor-valor-bruto-nfse

## Observações

- Mais de um processo do PM2: separar por espaço. Todos param e voltam juntos.
- O servidor também hospeda outros projetos. Nunca usar `pm2 restart all`.
