// Salas, partida rápida e ranqueada por liga em cima do Firestore.
import { services } from "./firebase";
import { MAX_PLAYERS, RANKED_SETTINGS, canMatchRanked, newCode, normalizeCode, type Live, type Room, type RoomPlayer, type RoomSettings } from "../game/match";

const fail = (m: string): never => { throw new Error(m); };
const asRoom = (d: unknown): Room => d as Room;

export async function createRoom(uid: string, me: RoomPlayer, settings: RoomSettings): Promise<string> {
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  for (let i = 0; i < 6; i++) {
    const code = newCode("BP");
    let ok = false;
    await runTransaction(db, async (tx) => {
      const ref = doc(db, "rooms", code);
      if ((await tx.get(ref)).exists()) return;
      const room: Room = { code, hostUid: uid, status: "lobby", ranked: false, seed: 0, settings, players: { [uid]: me }, winner: null, startedAt: null };
      tx.set(ref, room);
      ok = true;
    });
    if (ok) return code;
  }
  return fail("Não consegui criar a sala agora. Tente de novo.");
}

export async function joinRoom(uid: string, me: RoomPlayer, input: string): Promise<string> {
  const code = normalizeCode(input) ?? fail("Código inválido. Exemplo: BP-565798");
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "rooms", code);
    const snap = await tx.get(ref);
    if (!snap.exists()) return fail("Sala não encontrada.");
    const room = asRoom(snap.data());
    if (room.players[uid]) return;
    if (room.status !== "lobby") return fail("Essa partida já começou.");
    if (Object.keys(room.players).length >= MAX_PLAYERS) return fail("Sala cheia (máximo de 4).");
    tx.update(ref, { [`players.${uid}`]: me });
  });
  return code;
}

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

export async function startMatch(code: string): Promise<void> {
  const { m, db } = await services();
  await m.fs.updateDoc(m.fs.doc(db, "rooms", code), {
    status: "playing",
    seed: Math.floor(Math.random() * 2 ** 31),
    startedAt: Date.now(),
    winner: null,
  });
}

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

export async function resetRoomToLobby(code: string): Promise<void> {
  const { m, db } = await services();
  const { doc, runTransaction } = m.fs;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "rooms", code);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    tx.update(ref, { status: "lobby", winner: null, startedAt: null });
  });
}

export async function watchRoom(code: string, cb: (room: Room | null) => void): Promise<() => void> {
  const { m, db } = await services();
  return m.fs.onSnapshot(m.fs.doc(db, "rooms", code), (snap) => cb(snap.exists() ? asRoom(snap.data()) : null));
}

export async function pushLive(code: string, uid: string, live: Live): Promise<void> {
  const { m, db } = await services();
  await m.fs.setDoc(m.fs.doc(db, "rooms", code, "live", uid), live);
}

export async function watchLive(code: string, cb: (id: string, live: Live) => void): Promise<() => void> {
  const { m, db } = await services();
  return m.fs.onSnapshot(m.fs.collection(db, "rooms", code, "live"), (snap) => {
    snap.docChanges().forEach((c) => { if (c.type !== "removed") cb(c.doc.id, c.doc.data() as Live); });
  });
}

export async function quickJoin(uid: string, me: RoomPlayer): Promise<string> {
  const { m, db } = await services();
  const { collection, query, where, limit, getDocs } = m.fs;
  const found = await getDocs(query(collection(db, "rooms"), where("status", "==", "lobby"), where("settings.isPublic", "==", true), limit(10)));
  for (const d of found.docs) {
    const room = asRoom(d.data());
    if (room.ranked || Object.keys(room.players).length >= MAX_PLAYERS) continue;
    try { return await joinRoom(uid, me, room.code); } catch {}
  }
  return createRoom(uid, me, { ...RANKED_SETTINGS, isPublic: true });
}

type QueueDoc = {
  uid: string; name: string; car: string; rating: number; exp: number;
  skin?: string; wheel?: string; effect?: string; t: number; room: string | null;
};

export async function enterQueue(uid: string, me: RoomPlayer): Promise<void> {
  const { m, db } = await services();
  const q: QueueDoc = {
    uid, name: me.name, car: me.car, rating: me.rating, exp: me.exp,
    skin: me.skin, wheel: me.wheel, effect: me.effect, t: Date.now(), room: null,
  };
  await m.fs.setDoc(m.fs.doc(db, "queue", uid), q);
}

export async function leaveQueue(uid: string): Promise<void> {
  const { m, db } = await services();
  await m.fs.deleteDoc(m.fs.doc(db, "queue", uid));
}

export async function watchQueue(uid: string, cb: (room: string | null) => void): Promise<() => void> {
  const { m, db } = await services();
  return m.fs.onSnapshot(m.fs.doc(db, "queue", uid), (snap) => cb(snap.exists() ? ((snap.data() as QueueDoc).room ?? null) : null));
}

export async function tryMatch(uid: string, myExp: number): Promise<void> {
  const { m, db } = await services();
  const { collection, query, where, limit, getDocs, doc, runTransaction } = m.fs;
  const snap = await getDocs(query(collection(db, "queue"), where("room", "==", null), limit(25)));
  const now = Date.now();
  const others = snap.docs
    .map((d) => d.data() as QueueDoc)
    .filter((q) => q.uid !== uid && now - q.t < 90000 && canMatchRanked(myExp, q.exp ?? 0))
    .sort((a, b) => Math.abs((a.exp ?? 0) - myExp) - Math.abs((b.exp ?? 0) - myExp));

  const other = others[0];
  if (!other) return;

  await runTransaction(db, async (tx) => {
    const mine = doc(db, "queue", uid), theirs = doc(db, "queue", other.uid);
    const [a, b] = [await tx.get(mine), await tx.get(theirs)];
    if (!a.exists() || !b.exists()) return;
    const qa = a.data() as QueueDoc, qb = b.data() as QueueDoc;
    if (qa.room || qb.room) return;
    const code = newCode("RK");
    const room: Room = {
      code, hostUid: uid, status: "playing", ranked: true, seed: Math.floor(Math.random() * 2 ** 31),
      settings: RANKED_SETTINGS, winner: null, startedAt: Date.now(),
      players: {
        [uid]: { name: qa.name, car: qa.car, rating: qa.rating, exp: qa.exp ?? 0, skin: qa.skin, wheel: qa.wheel, effect: qa.effect },
        [other.uid]: { name: qb.name, car: qb.car, rating: qb.rating, exp: qb.exp ?? 0, skin: qb.skin, wheel: qb.wheel, effect: qb.effect },
      },
    };
    tx.set(doc(db, "rooms", code), room);
    tx.update(mine, { room: code });
    tx.update(theirs, { room: code });
  });
}
