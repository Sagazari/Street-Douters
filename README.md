# Street Detours

Jogo de corrida urbana com Skyline GT-R R34, drift, moedas, obstáculos, salto duplo e modo No Coin.

## Executar no computador

Instale o [Bun](https://bun.sh), extraia este ZIP e abra um terminal na pasta do projeto:

```sh
bun install
bun run dev --host 0.0.0.0
```

Abra o endereço mostrado no terminal no navegador. O ZIP contém o código-fonte; não é um APK nem um executável.

## Controles

- Virar: setas esquerda/direita ou A/D; botões na tela.
- Drift: Shift ou botão Drift.
- Pular e salto duplo: Espaço, seta para cima ou botão Pular.
- Pausar: P ou Esc.
- No Coin: pegar uma moeda encerra a corrida.

## Testes

```sh
bun run test
```

## Tecnologias

TanStack Start, React, TypeScript, Tailwind CSS e desenho em Canvas 2D.

## Publicar no Render

Crie um serviço **Web Service** conectado ao repositório e use:

- Build Command: `npm install && npm run build`
- Start Command: `npm start`

O projeto gera um servidor Node.js em `.output/server/index.mjs`. O Render fornece a variável `PORT` automaticamente.
