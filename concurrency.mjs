import assert from "node:assert/strict";
const base = "http://localhost:8787/api/";
const event = await fetch(base + "create", {
  method: "POST",
  body: JSON.stringify({
    title: "Load test",
    date: "2026-12-12",
    zone: "UTC",
    start: 18,
    end: 36,
    duration: 2,
  }),
});
assert.equal(event.status, 200);
const url = base + (await event.json()).slug;
const { id } = await (await fetch(url)).json();
const timer = setTimeout(() => {
  throw Error("Timeout");
}, 15000);
const clients = Array.from({ length: 20 }, (_, i) => {
  const ws = new WebSocket(url.replace("http", "ws"));
  ws.onopen = () => ws.send(JSON.stringify({ join: "Guest" + i, id }));
  return ws;
});
function until(check) {
  return Promise.all(
    clients.map(
      (ws) =>
        new Promise((resolve) => {
          ws.onmessage = (e) => {
            const { b } = JSON.parse(e.data);
            if (check(b.guests)) resolve();
          };
        }),
    ),
  );
}
await until((g) => g.length === 20);
const done = until(
  (g) => g.length === 20 && g.every((x) => x.slots.includes(18)),
);
const start = performance.now();
clients.forEach((ws) => ws.send(JSON.stringify({ slots: [18], on: true })));
await done;
console.log(
  "All 20 clients received all 20 votes in",
  Math.round(performance.now() - start),
  "ms",
);
clients.forEach((ws) => ws.close());
clearTimeout(timer);
