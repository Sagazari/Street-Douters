// Contas (Google) + perfil na nuvem (Firestore) + Sistema de Amizades.
import { firebaseConfig, firebaseConfigured } from "./firebase-config";

export type CloudUser = {
  username: string | null;
  publicId: string;
  wallet: number;
  trophies: number;
  exp: number;
  owned: string[];
  selected: string;
  ownedSkins: string[];
  selectedSkin: string;
  ownedWheels: string[];
  selectedWheel: string;
  ownedEffects: string[];
  selectedEffect: string;
  friends: string[];
  best: number;
  rating?: number;
};

export type PublicProfile = {
  uid: string;
  username: string | null;
  publicId: string;
  selected: string;
  selectedSkin?: string;
  selectedWheel?: string;
  selectedEffect?: string;
  best: number;
  rating: number;
  trophies: number;
  exp: number;
};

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
  const app = m.app.getApps().length ? m.app.getApp() : m.app.initializeApp(firebaseConfig);
  return { m, auth: m.auth.getAuth(app), db: m.fs.getFirestore(app) };
}

export const NAME_RE = /^[A-Za-z0-9_.-]{3,16}$/;

export async function watchAuth(cb: (u: AuthUser | null) => void): Promise<() => void> {
  const { m, auth } = await services();
  return m.auth.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, displayName: u.displayName, email: u.email } : null));
}

export async function signInGoogle(): Promise<void> {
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

export async function signOutGoogle(): Promise<void> {
  const { m, auth } = await services();
  await m.auth.signOut(auth);
}

export async function ensureProfile(uid: string, local: Partial<CloudUser>): Promise<CloudUser> {
  const { m, db } = await services();
  const { doc, runTransaction, serverTimestamp } = m.fs;
  let result = null as CloudUser | null;
  await runTransaction(db, async (tx) => {
    const uref = doc(db, "users", uid);
    const snap = await tx.get(uref);
    if (snap.exists()) {
      const d = snap.data() as Partial<CloudUser>;
      result = {
        username: d.username ?? null,
        publicId: d.publicId ?? "00000000",
        wallet: d.wallet ?? 0,
        trophies: d.trophies ?? 0,
        exp: d.exp ?? 0,
        owned: d.owned ?? ["skyline"],
        selected: d.selected ?? "skyline",
        ownedSkins: d.ownedSkins ?? ["default"],
        selectedSkin: d.selectedSkin ?? "default",
        ownedWheels: d.ownedWheels ?? ["stock"],
        selectedWheel: d.selectedWheel ?? "stock",
        ownedEffects: d.ownedEffects ?? ["none"],
        selectedEffect: d.selectedEffect ?? "none",
        friends: d.friends ?? [],
        best: d.best ?? 0,
        rating: d.rating ?? 1000,
      };
      return;
    }
    const candidates = Array.from({ length: 6 }, () => String(Math.floor(1e7 + Math.random() * 9e7)));
    let id = "";
    for (const cand of candidates) {
      const taken = await tx.get(doc(db, "publicIds", cand));
      if (!taken.exists()) { id = cand; break; }
    }
    if (!id) throw new Error("Não deu para gerar seu ID agora. Tente de novo.");
    const data: CloudUser = {
      username: null,
      publicId: id,
      wallet: local.wallet ?? 0,
      trophies: local.trophies ?? 0,
      exp: local.exp ?? 0,
      owned: local.owned ?? ["skyline"],
      selected: local.selected ?? "skyline",
      ownedSkins: local.ownedSkins ?? ["default"],
      selectedSkin: local.selectedSkin ?? "default",
      ownedWheels: local.ownedWheels ?? ["stock"],
      selectedWheel: local.selectedWheel ?? "stock",
      ownedEffects: local.ownedEffects ?? ["none"],
      selectedEffect: local.selectedEffect ?? "none",
      friends: [],
      best: local.best ?? 0,
      rating: local.rating ?? 1000,
    };
    tx.set(doc(db, "publicIds", id), { uid });
    tx.set(uref, { ...data, createdAt: serverTimestamp() });
    tx.set(doc(db, "publicProfiles", uid), {
      username: null, publicId: id, selected: data.selected,
      selectedSkin: data.selectedSkin, selectedWheel: data.selectedWheel, selectedEffect: data.selectedEffect,
      best: data.best, rating: data.rating, trophies: data.trophies, exp: data.exp,
    });
    result = data;
  });
  if (!result) throw new Error("Falha ao carregar o perfil.");
  return result;
}

export async function saveProgress(uid: string, p: Partial<CloudUser>): Promise<void> {
  const { m, db } = await services();
  const { doc, setDoc } = m.fs;
  await setDoc(doc(db, "users", uid), p, { merge: true });
  await setDoc(doc(db, "publicProfiles", uid), {
    selected: p.selected,
    selectedSkin: p.selectedSkin,
    selectedWheel: p.selectedWheel,
    selectedEffect: p.selectedEffect,
    best: p.best,
    rating: p.rating,
    trophies: p.trophies,
    exp: p.exp,
  }, { merge: true });
}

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
    if (u.wallet < price) throw new Error(`Faltam ${price - u.wallet} moedas.`);
    const wallet = u.wallet - price;
    tx.update(uref, { username: name, wallet });
    tx.set(doc(db, "publicProfiles", uid), { username: name }, { merge: true });
    out = { username: name, wallet };
  });
  return out;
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
  if (!prof.exists()) return null;
  const d = prof.data() as Partial<Omit<PublicProfile, "uid">>;
  return {
    uid,
    username: d.username ?? null,
    publicId: d.publicId ?? clean,
    selected: d.selected ?? "skyline",
    selectedSkin: d.selectedSkin ?? "default",
    selectedWheel: d.selectedWheel ?? "stock",
    selectedEffect: d.selectedEffect ?? "none",
    best: d.best ?? 0,
    rating: d.rating ?? 1000,
    trophies: d.trophies ?? 0,
    exp: d.exp ?? 0,
  };
}

export async function getPublicProfileByUid(uid: string): Promise<PublicProfile | null> {
  const { m, db } = await services();
  const snap = await m.fs.getDoc(m.fs.doc(db, "publicProfiles", uid));
  if (!snap.exists()) return null;
  const d = snap.data() as Partial<Omit<PublicProfile, "uid">>;
  return {
    uid,
    username: d.username ?? null,
    publicId: d.publicId ?? "",
    selected: d.selected ?? "skyline",
    selectedSkin: d.selectedSkin ?? "default",
    selectedWheel: d.selectedWheel ?? "stock",
    selectedEffect: d.selectedEffect ?? "none",
    best: d.best ?? 0,
    rating: d.rating ?? 1000,
    trophies: d.trophies ?? 0,
    exp: d.exp ?? 0,
  };
}

export async function addFriendByUid(myUid: string, friendUid: string): Promise<void> {
  if (myUid === friendUid) throw new Error("Você não pode adicionar a si mesmo.");
  const { m, db } = await services();
  await m.fs.updateDoc(m.fs.doc(db, "users", myUid), {
    friends: m.fs.arrayUnion(friendUid),
  });
}

export { firebaseConfigured };
