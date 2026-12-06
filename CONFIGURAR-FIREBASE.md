# Configurar Firebase (login Google, contas, salas e ranqueada)

1. https://console.firebase.google.com > crie um projeto.
2. **Authentication > Método de login > Google > Ativar.** Em Configurações > Domínios autorizados, adicione o endereço do jogo (ex.: `meujogo.onrender.com`).
3. **Firestore Database > Criar banco de dados** (modo produção). Aba **Regras**: apague tudo, cole o `firestore.rules` e **Publicar**.
4. **Realtime Database > Criar banco de dados** (recomendado: deixa os outros jogadores bem mais fluidos, sem lag). Aba **Regras**: cole o `database.rules.json` e **Publicar**. Copie o endereço do banco (termina em `firebaseio.com`).
5. **Configurações do projeto > Seus apps > Web (</>)**: copie o `firebaseConfig`.
6. Cole em `src/lib/firebase-config.ts` (apiKey, authDomain, projectId, appId...) e coloque o endereço do Realtime Database em `databaseURL`. Ou use variáveis `VITE_FIREBASE_*` e `VITE_FIREBASE_DATABASE_URL` no Render.
7. `bun install` (ou `npm install`) para instalar o pacote `firebase`.

Sem o Realtime Database o jogo usa o Firestore para as posições ao vivo (funciona, mas gasta bem mais a cota grátis e fica menos fluido).

Sons opcionais: veja `public/sounds/LEIA-ME.txt` (troque pelo áudio real do turbo/motor se tiver um que possa usar).

Observação: moedas, XP e itens são gravados pelo app, com limites por salvamento nas regras. Anti-trapaça de verdade exigiria um servidor (Cloud Functions).
