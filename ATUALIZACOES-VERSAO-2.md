# Street Detours — atualização HUD, poderes e áudio

## Controles
- Pedais de acelerar e frear com aparência translúcida, blur e resposta ao toque.
- Indicadores dos poderes mostram quantidade disponível e tempo restante enquanto estão ativos.

## Poderes
- Suspensão elevada: 7 segundos; mantém o carro acima dos obstáculos.
- Turbo: 3 segundos; aumenta a velocidade máxima e ignora colisões durante o efeito.
- Óleo: cria uma poça atrás do jogador; ao passar nela, o veículo perde aderência por 2,2 segundos.
- Ímã: atrai moedas por 8 segundos.
- Poças de óleo são sincronizadas nas partidas online usando a coordenada compartilhada da pista.

## Moedas e pickups
- Linhas de moedas aumentadas de 4 para 6 moedas.
- Espaçamento reduzido de 14 m para 10 m e moedas maiores.
- Pickups de poder aparecem com maior frequência.

## Áudio
- O motor sintetizado varia com velocidade, acelerador e marchas virtuais com histerese.
- O assobio do turbo acompanha a carga e fica reservado ao Skyline.
- O arquivo `turbo-flutter.mp3` foi recortado para aproximadamente 1,7 s e só toca ao aliviar o acelerador após aceleração sob carga, com intervalo mínimo de 1,35 s.
- O flutter não dispara ao iniciar/terminar drift nem em toda troca virtual de marcha.

## Verificações
- 90 arquivos TypeScript/TSX analisados: nenhum erro de sintaxe.
- Módulos de física, áudio e controles passaram no type-check isolado.
- Testes isolados confirmaram os temporizadores de 7 s, 3 s e 8 s e o efeito de óleo de 2,2 s.
- O build completo do Vite e o APK não foram executados nesta sessão; a instalação das dependências não concluiu dentro do limite disponível. Testar no aparelho antes de publicar.
