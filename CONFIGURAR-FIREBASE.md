# Configurar login Google e contas (Firebase)

1. Acesse https://console.firebase.google.com e crie um projeto.
2. **Authentication > Método de login > Google > Ativar.**
3. **Authentication > Configurações > Domínios autorizados:** adicione o domínio onde o jogo está hospedado.
4. **Firestore Database > Criar banco de dados** (modo produção).
5. **Firestore > Regras:** apague tudo, cole o conteúdo do arquivo `firestore.rules` deste projeto e clique em **Publicar**.
6. **Configurações do projeto > Seus apps > Web (</>)**: registre o app e copie o bloco `firebaseConfig`.
7. Cole os valores em `src/lib/firebase-config.ts` (ou use as variáveis `VITE_FIREBASE_*`).
8. Rode `bun install` (ou `npm install`) para instalar o pacote `firebase` e publique de novo.

Sons opcionais: veja `public/sounds/LEIA-ME.txt`.

Observação: moedas e carros são guardados pelo próprio app. Para impedir trapaça de verdade seria preciso um servidor (Cloud Functions).

## Online (salas, encontrar players e ranqueada)
- Republique o `firestore.rules` (ele ganhou regras para `rooms` e `queue`).
- Posições ao vivo usam o Firestore (3 envios por segundo por jogador). No plano grátis (20 mil escritas/dia) isso dá algumas partidas por dia; para muitos jogadores o ideal é migrar essa parte para o Realtime Database.
- Todos precisam estar logados com nome de usuário escolhido.
