# Login Google no APK (Street Detours)

## Por que dava "missing initial state"
O botão abria o login do Firebase por **popup/redirect**. Dentro do APK isso sai do app para o Chrome e, na volta, o WebView não tem mais o estado guardado do login (`sessionStorage`). O Firebase então falha com *missing initial state*. Mensagem nenhuma resolve isso: o fluxo em si não funciona em WebView.

## O que mudou
- No APK o botão usa o **seletor de contas nativo do Android** (`@capacitor-firebase/authentication`). Ele devolve o token do Google e o Firebase do site cria a sessão **com o mesmo usuário da versão web** (contas e dados existentes continuam).
- Na **web** nada mudou (popup, com redirect de reserva).
- A sessão fica no armazenamento do app (IndexedDB) e continua ao fechar e abrir.
- O APK usa uma **chave de assinatura fixa** (`android-app/signing/debug.keystore`). Antes, cada build gerava uma chave nova e o SHA-1 mudava, o que quebra o login nativo.
- O build **falha com mensagem clara** se o `google-services.json` não tiver o pacote ou o SHA-1 certos.

## Configurar uma única vez
1. **Firebase Console > Authentication > Método de login**: ative **Google**.
2. **Configurações do projeto > Seus apps > Adicionar app > Android**:
   - Nome do pacote: `com.streetdetours.game`
   - Adicione os dois certificados de `android-app/SHA-FINGERPRINTS.txt` (**SHA-1** e **SHA-256**).
3. Baixe o **google-services.json** e cole o conteúdo inteiro no segredo do GitHub `GOOGLE_SERVICES_JSON` (Settings > Secrets and variables > Actions).
4. Em **Variables**, crie `SITE_URL` com o endereço https do jogo (ou informe ao rodar o workflow).
5. **Actions > Gerar APK > Run workflow** e baixe `street-detours-apk`.

> Se você adicionar o SHA depois de baixar o google-services.json, baixe o arquivo de novo e atualize o segredo.

## Roteiro de teste no aparelho
1. Instale o APK: abre **em tela cheia**, **sempre na horizontal**, sem barras do Android.
2. Abertura: música toca, "toque para começar", carregamento com barra e porcentagem. Na 1ª vez aparece o aviso de primeira inicialização; nas próximas é bem mais rápido.
3. Menu > Conta > **Entrar com Google**: abre a lista de contas do Android (não o Chrome) e volta logado.
4. Feche o app por completo e abra de novo: continua logado.
5. Gire o aparelho: não entra em vertical.

## Aviso sobre a chave
A chave fixa é de **debug** e está no repositório de propósito (para o SHA-1 ser estável). Serve para instalar o APK direto. Para publicar na Play Store, crie uma chave de release própria, guarde-a em segredo e registre o SHA dela no Firebase.

## Erro "FirebaseAuthentication plugin is not implemented on android"
Significa que o APK instalado **não tem o módulo nativo do Google** (APK gerado antes dele existir, ou build que não registrou o plugin).
- O workflow executa `npm ls` para confirmar a instalação, configura o Google Services no Gradle, sincroniza o Capacitor e registra o plugin nativo depois do `cap sync`.
- O verificador localiza a implementação do plugin tanto em arquivos Java quanto Kotlin (o pacote pode distribuir a classe Kotlin), valida o registro e a dependência Gradle e **falha o build** se algo estiver ausente.
- No fim, o workflow abre o APK pronto e confere que `capacitor.plugins.json` e a classe do plugin estão lá dentro.
- Para corrigir no seu aparelho: **Actions > Gerar APK > Run workflow**, baixe o novo `street-detours-apk` e instale **por cima** do antigo (mesma chave, então o login e os dados continuam).
- Se mesmo assim o APK for antigo, o jogo agora mostra uma mensagem clara em vez do erro cru.
