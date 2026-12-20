import { DurableObject } from "cloudflare:workers";
import {
  valid,
  leaseMs,
  maxTopicLength,
  maxTopics,
  type AgendaItem,
  type Board,
  type Settings,
} from "./shared";
type Env = { ROOMS: DurableObjectNamespace<Room> };
type Lease = { session: string; id: string; author: string; expires: number };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const leaseKey = "agenda-lease";
const agendaJson = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const words =
  "avocado mango kiwi lime peach bean pear fig melon plum cherry berry apple papaya ginger mint basil toast waffle donut cocoa latte mocha chai lemon olive peanut almond cashew honey maple cookie panda otter koala penguin bunny duck seal frog fox kitten puppy comet moon star cloud rain snow sun coral fern oak pine daisy tulip rose lily".split(
    " ",
  );
const key = (s: string) => s.trim().toLowerCase();
const fail = (status = 400) => new Response(null, { status });
export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (req.headers.has("Origin") && req.headers.get("Origin") !== url.origin)
      return fail(403);
    const room = (slug: string) => env.ROOMS.getByName(slug);
    if (url.pathname === "/api/create" && req.method === "POST") {
      if (Number(req.headers.get("content-length")) > 2048) return fail(413);
      try {
        const { title, date, start, end, duration, zone } =
          await req.json<Settings>();
        if (
          !valid({ title, date, start, end, duration, zone }) ||
          typeof zone !== "string"
        )
          return fail();
        new Intl.DateTimeFormat("en", { timeZone: zone });
        for (let i = 0; i < 10; i++) {
          const slug =
            words[Math.floor(Math.random() * words.length)] +
            (i < 3 ? "" : Math.floor(2 + Math.random() * 999));
          if (
            await room(slug).create({
              title: title.trim(),
              date,
              start,
              end,
              duration,
              zone,
            })
          )
            return Response.json({ slug });
        }
        return fail(503);
      } catch {
        return fail();
      }
    }
    const slug = url.pathname.match(
      /^\/api\/([a-z]+\d{0,3})(?:\/(?:tasks|lock))?$/,
    )?.[1];
    return slug && slug.length < 20 ? room(slug).fetch(req) : fail(404);
  },
};
export class Room extends DurableObject<Env> {
  get board() {
    return this.ctx.storage.kv.get<Board>("event");
  }
  create(s: Settings) {
    if (this.board) return false;
    this.save({ ...s, id: crypto.randomUUID(), guests: [] });
    return true;
  }
  save(b: Board) {
    this.ctx.storage.kv.put("event", b);
    this.ctx.storage.setAlarm(Date.now() + 30 * 86400000);
  }
  async alarm() {
    for (const ws of this.ctx.getWebSockets()) ws.close(4004, "Expired");
    await this.ctx.storage.deleteAll();
  }
  async fetch(req: Request) {
    const b = this.board;
    if (!b) return fail(404);
    const action = new URL(req.url).pathname.split("/")[3];
    if (action) {
      let text = "";
      if (action === "tasks" && req.method === "POST") {
        if (Number(req.headers.get("content-length")) > 4096) return fail(413);
        const body = await req.json<{ text?: string }>().catch(() => null);
        if (typeof body?.text !== "string") return fail();
        text = body.text.trim();
        if (!text || text.length > maxTopicLength || /[\r\n]/.test(text))
          return fail();
      }
      return this.agenda(req, action, text);
    }
    if (req.headers.get("Upgrade") !== "websocket")
      return Response.json({ title: b.title, id: b.id });
    const [client, server] = Object.values(new WebSocketPair());
    // A private per-connection ID survives hibernation and distinguishes tabs
    // even when the meeting merges their nicknames.
    this.ctx.acceptWebSocket(server, [crypto.randomUUID()]);
    return new Response(null, { status: 101, webSocket: client });
  }
  private releaseSession(ws: WebSocket) {
    const [session] = this.ctx.getTags(ws);
    const kv = this.ctx.storage.kv;
    if (session && kv.get<Lease>(leaseKey)?.session === session)
      kv.delete(leaseKey);
  }
  // All request body reads finish before this point. No await between checking
  // ownership and writing, so two requests cannot enter the same critical section.
  private agenda(req: Request, action: string, text: string) {
    const session = req.headers.get("X-Meeting-Session");
    if (!session || !uuid.test(session)) return fail(403);
    const [socket] = this.ctx.getWebSockets(session);
    const author = socket?.deserializeAttachment();
    const b = this.board;
    if (
      !b ||
      socket?.readyState !== 1 ||
      !author ||
      !b.guests.some((g) => g.name === author)
    )
      return fail(403);
    const kv = this.ctx.storage.kv;
    const items = () => kv.get<AgendaItem[]>("agenda") ?? [];
    if (action === "tasks" && req.method === "GET") return agendaJson(items());
    if (
      req.method !== "POST" &&
      !(action === "lock" && req.method === "DELETE")
    )
      return fail(405);

    const id = req.headers.get("X-Agenda-Id");
    if (!id || !uuid.test(id)) return fail();
    const now = Date.now();
    const lease = kv.get<Lease>(leaseKey);
    const held = lease && lease.expires > now;
    const owner = held && lease.session === session && lease.id === id;
    if (action === "lock") {
      if (req.method === "DELETE") {
        if (held && !owner) return fail(409);
        if (owner) kv.delete(leaseKey);
        return new Response(null, { status: 204 });
      }
      if (held && !owner) return agendaJson({ author: lease.author }, 423);
      const expires = now + leaseMs;
      kv.put(leaseKey, { session, id, author, expires });
      return agendaJson({ expires });
    }
    if (!owner) return fail(409);
    const list = items();
    const existing = list.find((item) => item.id === id);
    if (existing) {
      kv.delete(leaseKey);
      return existing.text === text && existing.author === author
        ? agendaJson(existing)
        : fail(400);
    }
    if (list.length >= maxTopics) return fail(422);
    const item = { id, text, author };
    list.push(item);
    kv.put("agenda", list);
    b.agendaCount = list.length;
    this.save(b);
    kv.delete(leaseKey);
    this.broadcast(b);
    return agendaJson(item, 201);
  }
  broadcast(b: Board, except?: WebSocket, joining?: WebSocket) {
    const sockets = this.ctx
      .getWebSockets()
      .filter(
        (s) => s !== except && s.readyState === 1 && s.deserializeAttachment(),
      );
    const online = [...new Set(sockets.map((s) => s.deserializeAttachment()))];
    const packet = JSON.stringify({ b, online });
    for (const s of sockets) {
      if (s === joining) {
        const [session] = this.ctx.getTags(s);
        s.send(JSON.stringify({ b, online, session }));
      } else s.send(packet);
    }
  }
  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const b = this.board;
    if (!b || typeof data !== "string" || data.length > 4096)
      return ws.close(4000);
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return ws.close(4000);
    }
    if (!m) return ws.close(4000);
    const name = ws.deserializeAttachment();
    if (!name) {
      if (
        typeof m.join !== "string" ||
        !m.join.trim() ||
        m.join.length > 24 ||
        m.id !== b.id
      )
        return ws.close(4004);
      const existing = b.guests.find((g) => key(g.name) === key(m.join));
      if (!existing) {
        if (b.guests.length >= 50) return ws.close(4003);
        b.guests.push({ name: m.join.trim(), slots: [] });
        this.save(b);
      }
      ws.serializeAttachment(existing?.name ?? m.join.trim());
    } else {
      const g = b.guests.find((g) => g.name === name);
      if (!g) return ws.close(4001);
      if (m.leave) {
        b.guests = b.guests.filter((x) => x !== g);
        for (const s of this.ctx.getWebSockets())
          if (s.deserializeAttachment() === name) {
            this.releaseSession(s);
            s.close(4001);
          }
      } else if (
        Array.isArray(m.slots) &&
        typeof m.on === "boolean" &&
        m.slots.every(
          (i: number) =>
            Number.isInteger(i) &&
            i >= 0 &&
            i < 336 &&
            i % 48 >= b.start &&
            i % 48 < b.end,
        )
      ) {
        const set = new Set(g.slots);
        for (const i of m.slots) m.on ? set.add(i) : set.delete(i);
        g.slots = [...set];
      } else return;
      this.save(b);
    }
    this.broadcast(b, undefined, name ? undefined : ws);
  }
  webSocketClose(ws: WebSocket) {
    this.releaseSession(ws);
    const b = this.board;
    if (b) this.broadcast(b, ws);
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}
