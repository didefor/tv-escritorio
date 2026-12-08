# TV Escritório

Aplicativo para Windows que mostra conteúdo na TV do escritório: vídeos, imagens, YouTube, sites, cotações (TradingView), notícias (RSS), previsão do tempo, calendário, avisos e letreiros, em zonas de tamanho livre.

## Instalar no notebook da TV

1. Abra a página **Releases** deste repositório e baixe o `TV-Escritorio-Instalador-…exe` da versão mais recente.
2. Execute. Se o Windows avisar, clique em **Mais informações** e depois em **Executar assim mesmo** (o instalador não tem assinatura digital).
3. O app abre em tela cheia e passa a abrir junto com o Windows. Na primeira vez a configuração abre sozinha.

## Uso

- Mexa o mouse na TV para ver os botões: **Configurar**, **Sair da tela cheia**, **Minimizar** e **Fechar**.
- Atalho para a configuração: **Ctrl+Shift+C**.

## Atualizações

Cada envio para o `main` compila e publica uma versão nova (`2.1.N`) pelo GitHub Actions.
O app instalado procura atualização 1 minuto depois de abrir e depois uma vez por dia, e baixa em segundo plano. Quando há uma versão pronta, aparece um sininho na barra da TV e na configuração; o botão "Atualizar agora" instala na hora. Se ninguém clicar, ela é instalada na próxima vez que o app fechar (por exemplo, ao desligar o computador). O botão "Buscar atualização", na configuração, verifica na hora.

## Desenvolvimento

```
npm ci
npm start          # abre o app (use "npm start -- --janela" para não abrir em tela cheia)
npm run dist       # gera o instalador em dist/
```
