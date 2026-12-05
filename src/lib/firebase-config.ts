// Cole aqui a configuração do seu app web do Firebase
// (Console do Firebase > Configurações do projeto > Seus apps > App da Web > "Config").
// Esses valores NÃO são senha: podem ficar no código. Se preferir, use variáveis VITE_FIREBASE_*.
const env = import.meta.env;
export const firebaseConfig = {
  apiKey: (env["VITE_FIREBASE_API_KEY"] as string | undefined) ?? "",
  authDomain: (env["VITE_FIREBASE_AUTH_DOMAIN"] as string | undefined) ?? "",
  projectId: (env["VITE_FIREBASE_PROJECT_ID"] as string | undefined) ?? "",
  storageBucket: (env["VITE_FIREBASE_STORAGE_BUCKET"] as string | undefined) ?? "",
  messagingSenderId: (env["VITE_FIREBASE_MESSAGING_SENDER_ID"] as string | undefined) ?? "",
  appId: (env["VITE_FIREBASE_APP_ID"] as string | undefined) ?? "",
};
export const firebaseConfigured = () => Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
