import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";

const api = "http://localhost:8787/api/";
async function meeting() {
  const result = await fetch(api + "create", {
    method: "POST",
    body: JSON.stringify({
      title: "Agenda integration",
      date: "2026-12-20",
      start: 18,
      end: 28,
      duration: 2,
      zone: "UTC",
    }),
  });
  assert.equal(result.status, 200);
  return api + (await result.json()).slug;
}
async function join(t, room, name) {
  const { id } = await (await fetch(room)).json();
  const socket = new WebSocket(room.replace("http:", "ws:"));
  t.after(() => socket.close());
  await once(socket, "open");
  socket.send(JSON.stringify({ id, join: name }));
  const [message] = await once(socket, "message");
  const { session } = JSON.parse(message.data);
  assert.ok(session);
  const request = (path, method, key, text) =>
    fetch(room + "/" + path, {
      method,
      headers: { "X-Meeting-Session": session, "X-Agenda-Id": key },
      body: text === undefined ? undefined : JSON.stringify({ text }),
    });
  return {
    socket,
    session,
    lock: (key) => request("lock", "POST", key),
    release: (key) => request("lock", "DELETE", key),
    save: (key, text) => request("tasks", "POST", key, text),
    list: async () => (await request("tasks", "GET", "")).json(),
  };
}

test(
  "a lock belongs to one joined session and one attempt in one meeting",
  { timeout: 15000 },
  async (t) => {
    const room = await meeting();
    const a = await join(t, room, "Bean"),
      b = await join(t, room, "bean");
    assert.notEqual(a.session, b.session);
    assert.equal((await fetch(room + "/lock", { method: "POST" })).status, 403);
    const id = crypto.randomUUID(),
      other = crypto.randomUUID();
    const race = await Promise.all([a.lock(id), b.lock(id)]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 423]);
    const [holder, waiting] = race[0].ok ? [a, b] : [b, a];
    assert.equal((await holder.lock(id)).status, 200);
    assert.equal((await waiting.release(id)).status, 409);
    assert.equal((await waiting.save(id, "Sneak in")).status, 409);
    assert.equal((await holder.save(other, "Wrong attempt")).status, 409);
    assert.equal((await holder.save(id, "   ")).status, 400);
    assert.equal((await holder.save(id, "X".repeat(241))).status, 400);
    const second = await meeting();
    const c = await join(t, second, "Alex");
    assert.equal((await c.lock(id)).status, 200);
    assert.equal((await c.save(id, "Different meeting")).status, 201);
    assert.deepEqual(await waiting.list(), []);
    const changed = once(waiting.socket, "message");
    assert.equal((await holder.save(id, "  Discuss assignment  ")).status, 201);
    const packet = JSON.parse((await changed)[0].data);
    assert.equal(packet.b.agendaCount, 1);
    assert.equal(packet.session, undefined);
    assert.equal((await waiting.lock(other)).status, 200);
    assert.equal((await holder.release(id)).status, 409);
    assert.equal((await waiting.save(other, "Water the plant")).status, 201);
    // A lost POST response followed by a new lease must not duplicate the task.
    assert.equal((await holder.lock(id)).status, 200);
    assert.equal((await holder.save(id, "Discuss assignment")).status, 200);
    const late = await join(t, room, "Alex");
    assert.deepEqual(await late.list(), [
      { text: "Discuss assignment", author: "Bean", id },
      { text: "Water the plant", author: "Bean", id: other },
    ]);
    assert.equal((await c.list()).length, 1);
  },
);

test(
  "cancelling or closing a tab releases the writer",
  { timeout: 12000 },
  async (t) => {
    const room = await meeting();
    const a = await join(t, room, "Bean"),
      b = await join(t, room, "Alex");
    const id = crypto.randomUUID(),
      other = crypto.randomUUID();
    assert.ok((await a.lock(id)).ok);
    assert.equal((await a.release(id)).status, 204);
    assert.ok((await a.lock(other)).ok);
    assert.equal((await a.release(id)).status, 409);
    const closed = once(b.socket, "message");
    a.socket.close();
    await closed;
    assert.equal((await b.lock(id)).status, 200);
    assert.equal((await b.save(id, "Next item")).status, 201);
  },
);

// Exercise the actual server clock without sending the UI's lease renewals.
test(
  "the lease expires even if the holder stays connected",
  { skip: !process.env.TEST_EXPIRY, timeout: 120000 },
  async (t) => {
    const room = await meeting();
    const a = await join(t, room, "Bean"),
      b = await join(t, room, "Alex");
    const id = crypto.randomUUID(),
      next = crypto.randomUUID();
    const response = await a.lock(id);
    assert.equal(response.status, 200);
    const { expires } = await response.json();
    const remaining = expires - Date.now();
    assert.ok(remaining > 80000 && remaining <= 90000);
    assert.equal((await b.lock(next)).status, 423);
    await new Promise((resolve) => setTimeout(resolve, remaining + 250));
    assert.equal((await a.save(id, "Stale")).status, 409);
    assert.equal((await b.lock(next)).status, 200);
    assert.equal((await a.release(id)).status, 409);
    assert.equal((await b.save(next, "Fresh")).status, 201);
    assert.equal((await a.list()).length, 1);
  },
);
