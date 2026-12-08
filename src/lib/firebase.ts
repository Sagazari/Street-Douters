// Contas (Google), perfil na nuvem, amigos e busca. Os módulos do Firebase só carregam
// quando a configuração existe, então o jogo funciona como convidado sem ela.
import type { Equipped } from "../game/cosmetics";
import type { MissionState } from "../game/progress";
import { Capacitor } from "@capacitor/core";
import { firebaseConfig, firebaseConfigured, realtimeConfigured } from "./firebase-config";

/** Dentro do APK (Capacitor) o login Google precisa ser NATIVO: popup/redirect no WebView perdem o estado ("missing initial state"). */
export const isNativeApp = (): boolean => { try { return Capacitor.isNativePlatform(); } catch { return false; } }

/** Tudo que o jogador acumula (vai para a nuvem). */
export type ProfileData = {
  wallet: number; owned: string[]; selected: string; best: number;
  xp: number; trophies: number; inventory: string[]; equipped: Equipped; chests: number[]; missions: MissionState | null;
};
export type CloudUser = ProfileData & { username: string | null; publicId: string };
export type PublicProfile = { uid: string; username: string | null; publicId: string; selected: string; best: number; xp: number; trophies: number; equipped: Equipped };
export type AuthUser = { uid: string; displayName: string | null; email: string | null };

type Mods = {
  app: typeof import("firebase/app");
  auth: typeof import("firebase/auth");
  fs: typeof import("firebase/firestore");
};
let modsPromise: Promise<Mods> | null = null;
async function mods(): Promise<Mods> {
  if (!firebaseConfigured()) throw new Error("Firebase não configurado.");
  modsPromise ??= Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore")]).then(([app, auth, fs]) => ({ app, auth, fs }));
  return modsPromise;
}
export async function services() {
  const m = await mods();
  const fresh = !m.app.getApps().length;
  const app = fresh ? m.app.initializeApp(firebaseConfig) : m.app.getApp();
  // No app Android a sessão fica no armazenamento do WebView (IndexedDB, com localStorage de reserva): continua ao fechar e abrir.
  let auth: import("firebase/auth").Auth;
  if (fresh && isNativeApp()) {
    try { auth = m.auth.initializeAuth(app, { persistence: [m.auth.indexedDBLocalPersistence, m.auth.browserLocalPersistence] }); }
    catch { auth = m.auth.getAuth(app); }
  } else auth = m.auth.getAuth(app);
  return { m, app, auth, db: m.fs.getFirestore(app) };
}
/** Realtime Database (opcional): usado para as posições ao vivo. */
export async function realtime() {
  if (!realtimeConfigured()) return null;
  const { app } = await services();
  const rt = await import("firebase/database");
  return { rt, rdb: rt.getDatabase(app) };
}

export const NAME_RE = /^[A-Za-z0-9_.-]{3,16}$/;
const DEFAULT_EQUIP: Equipped = { skin: null, wheels: null, effect: null };

export async function watchAuth(cb: (u: AuthUser | null) => void): Promise<() => void> {
  const { m, auth } = await services();
  return m.auth.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, displayName: u.displayName, email: u.email } : null));
}

/** Entrar com Google. No APK usa o seletor de contas do Android; na web continua com popup (e redirect de reserva). */
export async function signInGoogle(): Promise<void> {
  if (isNativeApp()) return signInGoogleNative();
  const { m, auth } = await services();
  const provider = new m.auth.GoogleAuthProvider();
  try {
    await m.auth.signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      await m.auth.signInWithRedirect(auth, provider);
      return;
    }
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
    throw e;
  }
}

/** Android: o plugin abre a conta do Google do aparelho, devolve o ID token e o SDK web faz o login com ele (skipNativeAuth). */
async function signInGoogleNative(): Promise<void> {
  const { m, auth } = await services();
  // APK antigo (gerado antes do módulo do Google) não traz o plugin nativo: avisamos em português em vez do erro cru do Capacitor.
  let pluginReady = true;
  try { pluginReady = Capacitor.isPluginAvailable("FirebaseAuthentication"); } catch { /* segue e deixa o plugin responder */ }
  if (!pluginReady) throw new Error("Este APK é antigo e não tem o módulo do Google. Gere o APK de novo em Actions > Gerar APK e instale por cima.");
  const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication");
  let idToken: string | null | undefined, accessToken: string | null | undefined;
  try {
    const res = await FirebaseAuthentication.signInWithGoogle();
    idToken = res.credential?.idToken; accessToken = res.credential?.accessToken;
  } catch (e) {
    const msg = String((e as { message?: string }).message ?? e);
    if (/not implemented on android/i.test(msg)) throw new Error("Este APK é antigo e não tem o módulo do Google. Gere o APK de novo em Actions > Gerar APK e instale por cima.");
    if (/cancel|dismiss|closed|12501|16/i.test(msg)) return; // o jogador fechou o seletor de contas
    throw new Error(/10|DEVELOPER_ERROR|sha|nonce|no credential/i.test(msg)
      ? "O Google recusou este app. Confira o SHA-1 e o google-services.json (veja ANDROID-LOGIN.md)." : msg);
  }
  if (!idToken) throw new Error("O Google não devolveu o token de acesso. Tente de novo.");
  await m.auth.signInWithCredential(auth, m.auth.GoogleAuthProvider.credential(idToken, accessToken ?? undefined));
}

export async function signOutGoogle(): Promise<void> {
  const { m, auth } = await services();
  await m.auth.signOut(auth);
  if (isNativeApp()) { try { const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication"); await FirebaseAuthentication.signOut(); } catch { /* já estava fora */ } }
}

/** Preenche campos que contas antigas ainda não têm. */
function normalize(d: Partial<CloudUser>): CloudUser {
  return {
    username: d.username ?? null, publicId: d.publicId ?? "", wallet: d.wallet ?? 0, owned: d.owned ?? ["skyline"], selected: d.selected ?? "skyline", best: d.best ?? 0,
    xp: d.xp ?? 0, trophies: d.trophies ?? 0, inventory: d.inventory ?? [], equipped: { ...DEFAULT_EQUIP, ...(d.equipped ?? {}) }, chests: d.chests ?? [], missions: d.missions ?? null,
  };
}
const publicPart = (p: ProfileData) => ({ selected: p.selected, best: p.best, xp: p.xp, trophies: p.trophies, equipped: p.equipped });

/** Lê o perfil da nuvem; na primeira vez cria (com ID único) usando o progresso local. */
export async function ensureProfile(uid: string, local: ProfileData): Promise<CloudUser> {
  const { m, db } = await services();
  const { doc, runTransaction, serverTimestamp } = m.fs;
  let result = null as CloudUser | null;
  await runTransaction(db, async (tx) => {
    const uref = doc(db, "users", uid);
    const snap = await tx.get(uref);
    if (snap.exists()) { result = normalize(snap.data() as Partial<CloudUser>); return; }
    const candidates = Array.from({ length: 6 }, () => String(Math.floor(1e7 + Math.random() * 9e7)));
    let id = "";
    for (const cand of candidates) {
      const taken = await tx.get(doc(db, "publicIds", cand));
      if (!taken.exists()) { id = cand; break; }
    }
    if (!id) throw new Error("Não deu para gerar seu ID agora. Tente de novo.");
    const data: CloudUser = { ...normalize({ ...local }), username: null, publicId: id };
    tx.set(doc(db, "publicIds", id), { uid });
    tx.set(uref, { ...data, createdAt: serverTimestamp() });
    tx.set(doc(db, "publicProfiles", uid), { username: null, publicId: id, ...publicPart(local) });
    result = data;
  });
  if (!result) throw new Error("Falha ao carregar o perfil.");
  return result;
}

export async function saveProfile(uid: string, p: ProfileData): Promise<void> {
  const { m, db } = await services();
  const { doc, setDoc } = m.fs;
  await setDoc(doc(db, "users", uid), p, { merge: true });
  await setDoc(doc(db, "publicProfiles", uid), publicPart(p), { merge: true });
}

/** A primeira escolha de nome é grátis; as próximas custam `cost` moedas. */
export async function setUsername(uid: string, name: string, cost: number): Promise<{ username: string; wallet: number }> {
  if (!NAME_RE.test(name)) throw new Error("Use de 3 a 16 caracteres: letras, números, _ . ou -");
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  let out = { username: name, wallet: 0 } as { username: string; wallet: number };
  await runTransaction(db, async (tx) => {
    const uref = doc(db, "users", uid);
    const snap = await tx.get(uref);
    if (!snap.exists()) throw new Error("Perfil não encontrado.");
    const u = snap.data() as CloudUser;
    const price = u.username === null ? 0 : cost;
    if (u.username === name) throw new Error("Esse já é o seu nome.");
    if (u.wallet < price) throw new Error(`Faltam ${price - u.wallet} moedas (trocar o nome custa ${cost}).`);
    const wallet = u.wallet - price;
    tx.update(uref, { username: name, wallet });
    tx.set(doc(db, "publicProfiles", uid), { username: name }, { merge: true });
    out = { username: name, wallet };
  });
  return out;
}

const asPublic = (uid: string, d: Partial<PublicProfile>, fallbackId = ""): PublicProfile => ({
  uid, username: d.username ?? null, publicId: d.publicId ?? fallbackId, selected: d.selected ?? "skyline", best: d.best ?? 0,
  xp: d.xp ?? 0, trophies: d.trophies ?? 0, equipped: { ...DEFAULT_EQUIP, ...(d.equipped ?? {}) },
});

export async function getPublicProfile(uid: string): Promise<PublicProfile | null> {
  const { m, db } = await services();
  const snap = await m.fs.getDoc(m.fs.doc(db, "publicProfiles", uid));
  return snap.exists() ? asPublic(uid, snap.data() as Partial<PublicProfile>) : null;
}

export async function findByPublicId(id: string): Promise<PublicProfile | null> {
  const clean = id.replace(/\D/g, "");
  if (clean.length < 4) throw new Error("Digite o ID numérico do jogador.");
  const { m, db } = await services();
  const { doc, getDoc } = m.fs;
  const ref = await getDoc(doc(db, "publicIds", clean));
  if (!ref.exists()) return null;
  const uid = (ref.data() as { uid: string }).uid;
  const prof = await getDoc(doc(db, "publicProfiles", uid));
  return prof.exists() ? asPublic(uid, prof.data() as Partial<PublicProfile>, clean) : null;
}

// ---------------- Amigos ----------------
// Cada jogador só escreve as próprias "arestas" (eu → você). Quando as duas existem, vocês são amigos.
export async function addFriend(me: string, other: string): Promise<void> {
  if (me === other) throw new Error("Você não pode adicionar a si mesmo.");
  const { m, db } = await services();
  const ref = m.fs.doc(db, "friendEdges", `${me}_${other}`);
  if ((await m.fs.getDoc(ref).catch(() => null))?.exists()) return; // já adicionado: não é erro
  await m.fs.setDoc(ref, { from: me, to: other, t: Date.now() });
}
export async function removeFriend(me: string, other: string): Promise<void> {
  const { m, db } = await services();
  await m.fs.deleteDoc(m.fs.doc(db, "friendEdges", `${me}_${other}`));
}
/** `outgoing` = quem eu adicionei; `incoming` = quem me adicionou. */
export async function watchFriendEdges(me: string, cb: (outgoing: string[], incoming: string[]) => void): Promise<() => void> {
  const { m, db } = await services();
  const { collection, query, where, onSnapshot } = m.fs;
  let out: string[] = [], inc: string[] = [];
  const offA = onSnapshot(query(collection(db, "friendEdges"), where("from", "==", me)), (snap) => { out = snap.docs.map((d) => (d.data() as { to: string }).to); cb(out, inc); });
  const offB = onSnapshot(query(collection(db, "friendEdges"), where("to", "==", me)), (snap) => { inc = snap.docs.map((d) => (d.data() as { from: string }).from); cb(out, inc); });
  return () => { offA(); offB(); };
}

export { firebaseConfigured, realtimeConfigured };
