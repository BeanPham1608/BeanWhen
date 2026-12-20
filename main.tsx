import { useEffect, useState, useRef, Fragment } from "react";
import { createRoot } from "react-dom/client";
import {
  Bean,
  ArrowRight,
  CalendarDays,
  Globe2,
  Link2,
  Users,
  Clock3,
  Check,
  Sparkles,
  ChevronRight,
  RotateCcw,
  LogOut,
} from "lucide-react";
import { analyse, day, time, type Settings, type Board } from "./shared";
import { Agenda } from "./Agenda";
import "./style.css";

const slug = location.pathname.slice(1);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 10);
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmt = (date: string, i: number, opts: Intl.DateTimeFormatOptions) =>
  day(date, i).toLocaleDateString("en-AU", { ...opts, timeZone: "UTC" });
const recent: Record<string, string> = JSON.parse(localStorage.recent || "{}");
async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}
function Share() {
  const [status, set] = useState(
    sessionStorage.copied === slug ? "Copied!" : "Copy link",
  );
  useEffect(() => {
    delete sessionStorage.copied;
    const id = setTimeout(() => set("Copy link"), 3000);
    return () => clearTimeout(id);
  }, [status]);
  return (
    <div className="share">
      <input
        readOnly
        aria-label="Meeting URL"
        value={location.href}
        onFocus={(e) => e.target.select()}
      />
      <button
        onClick={async () => {
          if (await copy(location.href)) set("Copied!");
          else window.prompt("Copy this meeting link", location.href);
        }}
      >
        {status === "Copied!" ? <Check /> : <Link2 />}
        {status}
      </button>
    </div>
  );
}
function Home() {
  const [s, set] = useState<Settings>({
    title: "",
    date: today,
    start: 18,
    end: 36,
    duration: 2,
    zone,
  });
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!s.title.trim() || busy) return;
    wait(true);
    try {
      const r = await fetch("/api/create", {
        method: "POST",
        body: JSON.stringify(s),
      });
      if (!r.ok) throw Error();
      const { slug } = await r.json();
      if (await copy(location.origin + "/" + slug))
        sessionStorage.copied = slug;
      location.assign("/" + slug);
    } catch {
      warn("Couldn’t create the meeting. Check your connection and try again.");
      wait(false);
    }
  }
  return (
    <>
      <main className="home">
        <section className="intro">
          <div className="art" aria-hidden="true">
            <svg
              viewBox="0 0 195 110"
              fill="none"
              stroke="#272137"
              strokeWidth="3.5"
              strokeLinecap="round"
            >
              <g transform="rotate(-12 60 55)">
                <rect
                  x="19"
                  y="24"
                  width="95"
                  height="74"
                  rx="13"
                  fill="#b19af9"
                />
                <rect
                  x="15"
                  y="18"
                  width="95"
                  height="74"
                  rx="13"
                  fill="white"
                />
                <path d="M16 41h93M39 10v16M85 10v16" />
                <path d="M36 64l6 6 12-14" stroke="#7041db" />
                <circle cx="73" cy="63" r="9" fill="#ffcf52" />
              </g>
              <path
                d="M104 94C66 75 87 42 110 43C129 44 118 11 151 19C198 32 165 123 104 94Z"
                fill="#bba1ff"
              />
              <path d="M125 63v5M148 52v5M135 70q7 5 11-5M87 72Q70 89 66 78M164 71q21 5 22-10M118 99l-4 8h-8M142 96l6 10h8" />
              <path d="M87 7l6 9M108 6l-3 10M178 13h14M185 6v14" />
            </svg>
          </div>
          <h1>
            Find a time
            <br />
            that <em>clicks.</em>
          </h1>
          <p>
            Share one link, tap when you’re free and see where everyone
            overlaps.
          </p>
          <div className="legend">
            <span>Some available</span>
            <span>Everyone available</span>
          </div>
        </section>
        <form className="panel" onSubmit={create}>
          <h2>
            <CalendarDays /> New meeting
          </h2>
          <label>
            Meeting name
            <input
              required
              maxLength={80}
              placeholder="e.g. Maths assignment"
              value={s.title}
              onChange={(e) => set({ ...s, title: e.target.value })}
            />
          </label>
          <label>
            Week starting
            <input
              type="date"
              required
              value={s.date}
              onChange={(e) => set({ ...s, date: e.target.value })}
            />
          </label>
          <div className="row">
            {(["start", "end"] as const).map((k) => (
              <label key={k}>
                {k === "start" ? "From" : "To"}
                <select
                  value={s[k]}
                  onChange={(e) => set({ ...s, [k]: +e.target.value })}
                >
                  {range(49)
                    .filter((i) => (k === "start" ? i < s.end : i > s.start))
                    .map((i) => (
                      <option key={i} value={i}>
                        {i === 48 ? "Midnight" : time(i)}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </div>
          <label>
            Meeting length
            <select
              value={s.duration}
              onChange={(e) => set({ ...s, duration: +e.target.value })}
            >
              {[1, 2, 3, 4].map((i) => (
                <option key={i} value={i}>
                  {30 * i} minutes
                </option>
              ))}
            </select>
          </label>
          <small>
            <Globe2 />
            {zone.replaceAll("_", " ")}
          </small>
          {s.end - s.start < s.duration && (
            <p>Allow more time for your meeting.</p>
          )}
          <button
            className="primary"
            disabled={busy || s.end - s.start < s.duration}
          >
            {busy ? "Creating…" : "Create meeting"}
            <ArrowRight />
          </button>
          {error}
        </form>
      </main>
      {Object.keys(recent).length > 0 && (
        <section className="recent">
          <h3>Recent meetings</h3>
          {Object.entries(recent)
            .reverse()
            .slice(0, 5)
            .map(([k, v]) => (
              <a key={k} href={"/" + k}>
                {v}
                <ChevronRight />
              </a>
            ))}
        </section>
      )}
    </>
  );
}
function EventPage() {
  const [info, setInfo] = useState<{ title: string; id: string }>();
  const [name, setName] = useState("");
  const [draft, edit] = useState("");
  const [b, update] = useState<Board>();
  const [online, presence] = useState<string[]>([]);
  const [error, warn] = useState("");
  const [session, connect] = useState("");
  const socket = useRef<WebSocket | null>(null);
  useEffect(() => {
    fetch("/api/" + slug)
      .then(async (r) => {
        if (!r.ok) return warn("Meeting not found or expired.");
        const data = await r.json();
        setInfo(data);
        edit(localStorage[data.id] || "");
        localStorage.recent = JSON.stringify({ ...recent, [slug]: data.title });
      })
      .catch(() => warn("Unable to load meeting. Refresh to retry."));
  }, []);
  useEffect(() => {
    if (!name || !info) return;
    let stopped = false;
    function open() {
      if (stopped) return;
      const ws = new WebSocket(
        location.origin.replace(/^http/, "ws") + "/api/" + slug,
      );
      socket.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ join: name, id: info!.id }));
      ws.onmessage = (e) => {
        const { b, online, session } = JSON.parse(e.data);
        update(b);
        presence(online);
        if (session) connect(session);
        localStorage[info!.id] = name;
      };
      ws.onclose = (e) => {
        if (stopped) return;
        connect("");
        if (e.code === 4001) {
          delete localStorage[info!.id];
          location.assign("/");
        } else if (e.code === 4003 || e.code === 4004)
          warn(
            e.code === 4003
              ? "Meeting is full."
              : "Meeting expired. Please refresh.",
          );
        else setTimeout(open, 1500);
      };
    }
    open();
    return () => {
      stopped = true;
      socket.current?.close();
    };
  }, [name, info]);
  if (error || !info)
    return (
      <main className="center panel">
        {error || "Loading…"} <a href="/">Home</a>
      </main>
    );
  if (!b)
    return (
      <form
        className="center panel"
        onSubmit={(e) => {
          e.preventDefault();
          setName(draft.trim());
        }}
      >
        <h2>{info.title}</h2>
        <Share />
        <label>
          Your nickname
          <input
            required
            maxLength={24}
            placeholder="e.g. Bean"
            value={draft}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <p>
          Matching names share votes. Use a distinct nickname unless you’re
          returning.
        </p>
        <button className="primary" disabled={!!name || !draft.trim()}>
          {name ? "Connecting…" : "Join meeting"}
          <ArrowRight />
        </button>
      </form>
    );
  return (
    <Meeting
      b={b}
      name={name}
      online={online}
      session={session}
      send={(m) => {
        if (socket.current?.readyState === 1)
          socket.current.send(JSON.stringify(m));
      }}
    />
  );
}
function Meeting({
  b,
  name,
  online,
  session,
  send,
}: {
  b: Board;
  name: string;
  online: string[];
  session: string;
  send: (m: unknown) => void;
}) {
  const live = !!session;
  const me = b.guests.find((g) => g.name.toLowerCase() === name.toLowerCase())!;
  const [focus, inspect] = useState(-1);
  const [mode, change] = useState("Tap");
  const drag = useRef<{ start: number; on: boolean } | null>(null);
  const [preview, paint] = useState<number[]>([]);
  const { counts, best, score } = analyse(b);
  const date = (i: number) =>
    fmt(b.date, Math.floor(i / 48), {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const label = (i: number) => date(i) + " · " + time(i % 48);
  const n = b.guests.length;
  function vote(slots: number[], on: boolean) {
    if (live) send({ slots, on });
  }
  function finish(commit: boolean) {
    if (commit && drag.current && preview.length)
      vote(preview, drag.current.on);
    drag.current = null;
    paint([]);
  }
  return (
    <main className="event">
      <div className="heading">
        <div>
          <h2>{b.title}</h2>
          <small>
            <Globe2 />
            {b.zone} · {live ? "Live" : "Reconnecting…"}
          </small>
        </div>
        <Share />
      </div>
      <div className="layout">
        <section className="panel table">
          <div className="heading">
            <strong>Availability</strong>
            <div className="modes">
              {["Tap", "Drag", "View"].map((m) => (
                <button
                  key={m}
                  aria-pressed={mode === m}
                  onClick={() => change(m)}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <p>
            {mode === "View"
              ? "Select a time to see who’s free."
              : mode === "Tap"
                ? "Tap a slot to toggle your vote. Purple outlines are yours."
                : "Drag up or down within a day. Switch to Tap to scroll."}
          </p>
          <div className="scroll">
            <div
              className="grid"
              style={{ touchAction: mode === "Drag" ? "none" : "auto" }}
              onPointerMove={(e) => {
                const a = drag.current;
                if (!a) return;
                const target = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest<HTMLElement>("[data-i]");
                if (!target) return;
                const t = +target.dataset.i! % 48,
                  start = a.start % 48;
                paint(
                  range(Math.abs(t - start) + 1).map(
                    (k) => a.start + k * Math.sign(t - start),
                  ),
                );
              }}
              onPointerUp={() => finish(true)}
              onPointerCancel={() => finish(false)}
            >
              <div className="corner" />
              {range(7).map((i) => (
                <div className="day" key={i}>
                  {fmt(b.date, i, { weekday: "short" })}
                  <b>{fmt(b.date, i, { day: "numeric", month: "short" })}</b>
                </div>
              ))}
              {range(b.end - b.start).map((r) => (
                <Fragment key={r}>
                  <div className="hour">{time(r + b.start)}</div>
                  {range(7).map((d) => {
                    const i = d * 48 + r + b.start,
                      c = counts[i],
                      mine = me.slots.includes(i);
                    const full = c === n && n > 1;
                    return (
                      <button
                        data-i={i}
                        key={i}
                        disabled={!live}
                        aria-label={
                          label(i) + ", " + c + " of " + n + " available"
                        }
                        aria-pressed={mine}
                        title={b.guests
                          .filter((g) => g.slots.includes(i))
                          .map((g) => g.name)
                          .join(", ")}
                        className={
                          "slot " +
                          (full ? "green" : c ? "yellow" : "") +
                          (preview.includes(i) ? " preview" : "") +
                          (focus === i ? " focus" : "")
                        }
                        onPointerDown={(e) => {
                          if (mode !== "Drag") return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          drag.current = { start: i, on: !mine };
                          paint([i]);
                          inspect(i);
                        }}
                        onClick={(e) => {
                          inspect(i);
                          if (mode === "Tap" || (mode === "Drag" && !e.detail))
                            vote([i], !mine);
                        }}
                      >
                        {c || ""}
                        {mine && <Check />}
                      </button>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </div>
          <div className="legend">
            <span>Some available</span>
            <span>Everyone available</span>
          </div>
        </section>
        <aside>
          <section className="panel best">
            <h3>
              <Sparkles />
              Best time
            </h3>
            {best < 0 ? (
              "Waiting for a full " + b.duration * 30 + "-minute window."
            ) : (
              <>
                <h2>{date(best)}</h2>
                <strong>
                  {time(best % 48)} – {time((best % 48) + b.duration)}
                </strong>
                <p>
                  {score} of {n} available · {b.duration * 30} min
                </p>
              </>
            )}
          </section>
          <section className="panel guests">
            <h3>
              <Users />
              Guests ({n})
            </h3>
            {focus >= 0 && (
              <small>
                <Clock3 />
                {label(focus)}
              </small>
            )}
            {b.guests.map((g) => (
              <div className="person" key={g.name}>
                <i
                  className={online.includes(g.name) ? "online" : ""}
                  title={online.includes(g.name) ? "Online" : "Offline"}
                />
                {g.name}
                {g === me ? " (you)" : ""}
                <small>
                  {focus < 0
                    ? g.slots.length + " slots"
                    : g.slots.includes(focus)
                      ? "Free"
                      : "No vote"}
                </small>
              </div>
            ))}
            <button
              disabled={!live || !me.slots.length}
              onClick={() =>
                confirm("Clear your availability?") && vote(me.slots, false)
              }
            >
              <RotateCcw />
              Clear my votes
            </button>
            <button
              disabled={!live}
              onClick={() =>
                confirm("Remove your nickname and votes from this meeting?") &&
                send({ leave: true })
              }
            >
              <LogOut />
              Leave meeting
            </button>
          </section>
        </aside>
      </div>
      <Agenda
        base={"/api/" + slug}
        session={session}
        count={b.agendaCount ?? 0}
      />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <>
    <header>
      <a href="/">
        <Bean />
        BeanWhen
      </a>
      <span>Free · No account needed</span>
    </header>
    {slug ? <EventPage /> : <Home />}
  </>,
);
