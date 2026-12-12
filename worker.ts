import { DurableObject } from "cloudflare:workers";
import { valid, type Board, type Settings } from "./shared";
type Env = { ROOMS: DurableObjectNamespace<Room> };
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
    const slug = url.pathname.match(/^\/api\/([a-z]+\d{0,3})$/)?.[1];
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
    if (req.headers.get("Upgrade") !== "websocket")
      return Response.json({ title: b.title, id: b.id });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  broadcast(b: Board, except?: WebSocket) {
    const sockets = this.ctx
      .getWebSockets()
      .filter(
        (s) => s !== except && s.readyState === 1 && s.deserializeAttachment(),
      );
    const online = [...new Set(sockets.map((s) => s.deserializeAttachment()))];
    const packet = JSON.stringify({ b, online });
    for (const s of sockets) s.send(packet);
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
          if (s.deserializeAttachment() === name) s.close(4001);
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
    this.broadcast(b);
  }
  webSocketClose(ws: WebSocket) {
    const b = this.board;
    if (b) this.broadcast(b, ws);
  }
}
