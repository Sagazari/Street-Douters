// Salas, partida rápida e ranqueada (por classe) em cima do Firestore. Posições ao vivo usam o
// Realtime Database quando configurado (mais fluido); senão, o Firestore.
import { realtime, services } from "./firebase";
import { MAX_PLAYERS, RANKED_SETTINGS, newCode, normalizeCode, type Live, type Room, type RoomPlayer, type RoomSettings } from "../game/match";
import { matchGroup } from "../game/progress";

const fail = (m: string): never => { throw new Error(m); };
const asRoom = (d: unknown): Room => d as Room;

/** Cria uma sala BP-xxxxxx e entra nela como dono. */
export async function createRoom(uid: string, me: RoomPlayer, settings: RoomSettings, ranked = false): Promise<string> {
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  for (let i = 0; i < 6; i++) {
    const code = newCode(ranked ? "RK" : "BP");
    let ok = false;
    await runTransaction(db, async (tx) => {
      const ref = doc(db, "rooms", code);
      if ((await tx.get(ref)).exists()) return;
      const room: Room = { code, hostUid: uid, status: "lobby", ranked, seed: 0, settings, players: { [uid]: me }, winner: null, startedAt: null, round: 0 };
      tx.set(ref, room);
      ok = true;
    });
    if (ok) return code;
  }
  return fail("Não consegui criar a sala agora. Tente de novo.");
}

/** Entra numa sala pelo código (BP-565798 ou só os números). */
export async function joinRoom(uid: string, me: RoomPlayer, input: string): Promise<string> {
  const code = normalizeCode(input) ?? fail("Código inválido. Exemplo: BP-565798");
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "rooms", code);
    const snap = await tx.get(ref);
    if (!snap.exists()) return fail("Sala não encontrada.");
    const room = asRoom(snap.data());
    if (room.players[uid]) { tx.update(ref, { [`players.${uid}`]: me }); return; }
    if (room.status === "playing") return fail("Essa partida já começou. Espere ela terminar.");
    if (Object.keys(room.players).length >= (room.ranked ? 2 : MAX_PLAYERS)) return fail("Sala cheia.");
    tx.update(ref, { [`players.${uid}`]: me });
  });
  return code;
}

/** Sai da sala; se era o último, apaga; se era o dono, passa para outro jogador. */
export async function leaveRoom(uid: string, code: string): Promise<void> {
  const { m, db } = await services();
  const { doc, runTransaction, deleteField } = m.fs;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "rooms", code);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const room = asRoom(snap.data());
    const rest = Object.keys(room.players).filter((id) => id !== uid);
    if (rest.length === 0) { tx.delete(ref); return; }
    const patch: Record<string, unknown> = { [`players.${uid}`]: deleteField() };
    if (room.hostUid === uid) patch["hostUid"] = rest[0];
    tx.update(ref, patch);
  });
}

export async function updateSettings(code: string, settings: RoomSettings): Promise<void> {
  const { m, db } = await services();
  await m.fs.updateDoc(m.fs.doc(db, "rooms", code), { settings });
}

/** O dono inicia (ou começa outra rodada na mesma sala): nova semente e novo número de rodada. */
export async function startMatch(code: string): Promise<void> {
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "rooms", code);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const room = asRoom(snap.data());
    tx.update(ref, { status: "playing", seed: Math.floor(Math.random() * 2 ** 31), startedAt: Date.now(), winner: null, round: (room.round ?? 0) + 1 });
  });
}

/** A partida acabou: a sala NÃO fecha, todos voltam para o lobby. */
export async function finishRoom(code: string, winner: string | null): Promise<void> {
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "rooms", code);
    const snap = await tx.get(ref);
    if (!snap.exists() || asRoom(snap.data()).status !== "playing") return;
    tx.update(ref, { status: "finished", winner });
  });
}

export async function watchRoom(code: string, cb: (room: Room | null) => void): Promise<() => void> {
  const { m, db } = await services();
  return m.fs.onSnapshot(m.fs.doc(db, "rooms", code), (snap) => cb(snap.exists() ? asRoom(snap.data()) : null));
}

// ---------------- posições ao vivo (RTDB se houver, senão Firestore) ----------------
export async function pushLive(code: string, uid: string, live: Live): Promise<void> {
  const r = await realtime();
  if (r) { await r.rt.set(r.rt.ref(r.rdb, `live/${code}/${uid}`), live); return; }
  const { m, db } = await services();
  await m.fs.setDoc(m.fs.doc(db, "rooms", code, "live", uid), live);
}
/** Se a conexão cair, o servidor marca o jogador como fora da partida sozinho. */
export async function armDisconnect(code: string, uid: string): Promise<void> {
  const r = await realtime();
  if (!r) return;
  await r.rt.onDisconnect(r.rt.ref(r.rdb, `live/${code}/${uid}`)).update({ alive: false, diedAt: Date.now() });
}
export async function clearLive(code: string, uid: string): Promise<void> {
  const r = await realtime();
  if (r) { await r.rt.remove(r.rt.ref(r.rdb, `live/${code}/${uid}`)); return; }
  const { m, db } = await services();
  await m.fs.deleteDoc(m.fs.doc(db, "rooms", code, "live", uid));
}
export async function watchLive(code: string, cb: (id: string, live: Live) => void): Promise<() => void> {
  const r = await realtime();
  if (r) {
    const base = r.rt.ref(r.rdb, `live/${code}`);
    const h = (snap: import("firebase/database").DataSnapshot) => { if (snap.key) cb(snap.key, snap.val() as Live); };
    const a = r.rt.onChildAdded(base, h), b = r.rt.onChildChanged(base, h);
    return () => { a(); b(); };
  }
  const { m, db } = await services();
  return m.fs.onSnapshot(m.fs.collection(db, "rooms", code, "live"), (snap) => {
    snap.docChanges().forEach((c) => { if (c.type !== "removed") cb(c.doc.id, c.doc.data() as Live); });
  });
}

/** "Encontrar players": entra em qualquer sala pública aberta, ou cria uma e espera. */
export async function quickJoin(uid: string, me: RoomPlayer): Promise<string> {
  const { m, db } = await services();
  const { collection, query, where, limit, getDocs } = m.fs;
  const found = await getDocs(query(collection(db, "rooms"), where("status", "==", "lobby"), where("settings.isPublic", "==", true), limit(10)));
  for (const d of found.docs) {
    const room = asRoom(d.data());
    if (room.ranked || Object.keys(room.players).length >= MAX_PLAYERS) continue;
    try { return await joinRoom(uid, me, room.code); } catch { /* lotou/começou: tenta a próxima */ }
  }
  return createRoom(uid, me, { ...RANKED_SETTINGS, isPublic: true });
}

// ---------------- Ranqueada 1v1 por classe ----------------
// Ninguém escreve no documento de outro jogador: o jogador com UID maior cria a sala RK-xxxxxx
// e anota o código na própria fila; o outro lê e entra normalmente.
type QueueDoc = { uid: string; name: string; car: string; xp: number; skin: string | null; wheels: string | null; effect: string | null; group: number; t: number; room: string | null };
const asPlayer = (q: QueueDoc): RoomPlayer => ({ name: q.name, car: q.car, xp: q.xp, skin: q.skin, wheels: q.wheels, effect: q.effect });

export async function enterQueue(uid: string, me: RoomPlayer): Promise<void> {
  const { m, db } = await services();
  const q: QueueDoc = { uid, ...me, group: matchGroup(me.xp), t: Date.now(), room: null };
  await m.fs.setDoc(m.fs.doc(db, "queue", uid), q);
}
export async function leaveQueue(uid: string): Promise<void> {
  const { m, db } = await services();
  await m.fs.deleteDoc(m.fs.doc(db, "queue", uid));
}
const queueSeen = new Map<string, { t: number; at: number }>();
/** Chamar a cada ~3 s enquanto procura. Devolve o código da sala quando achar alguém. */
export async function tryMatch(uid: string, me: RoomPlayer): Promise<string | null> {
  const { m, db } = await services();
  const { collection, query, where, limit, getDocs, doc, updateDoc } = m.fs;
  const group = matchGroup(me.xp);
  const now = Date.now();
  await updateDoc(doc(db, "queue", uid), { t: now }).catch(() => undefined); // "estou aqui"
  const snap = await getDocs(query(collection(db, "queue"), where("group", "==", group), limit(20)));
  // Frescor pela hora em que VIMOS o batimento mudar (o relógio do outro aparelho pode estar adiantado/atrasado)
  const others = snap.docs.map((d) => d.data() as QueueDoc).filter((q) => {
    if (q.uid === uid) return false;
    const seen = queueSeen.get(q.uid);
    if (!seen || seen.t !== q.t) { queueSeen.set(q.uid, { t: q.t, at: now }); return true; }
    return now - seen.at < 25000;
  });
  // 1) alguém já abriu uma sala para mim?
  for (const o of others) {
    if (!o.room) continue;
    try { return await joinRoom(uid, me, o.room); } catch { /* sala cheia ou fechada */ }
  }
  // 2) eu sou quem cria a sala (UID maior), se há um adversário esperando
  const rival = others.find((o) => !o.room && o.uid < uid);
  if (rival) {
    const code = await createRoom(uid, me, RANKED_SETTINGS, true);
    await updateDoc(doc(db, "queue", uid), { room: code });
    return code;
  }
  return null;
}
export { asPlayer };
