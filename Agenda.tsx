import { useEffect, useRef, useState } from "react";
import { Check, ListChecks, LoaderCircle, Plus } from "lucide-react";
import { leaseMs, maxTopicLength, maxTopics, type AgendaItem } from "./shared";

type Connection = { base: string; session: string };

export function Agenda({
  base,
  session,
  count,
}: Connection & { count: number }) {
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [version, reload] = useState(0);

  // Board updates carry only the item count. Don't reload on unrelated votes.
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    setFailed(false);
    fetch(base + "/tasks", {
      headers: { "X-Meeting-Session": session },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const list: AgendaItem[] = await response.json();
        if (!controller.signal.aborted) setItems(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [base, session, count, version]);

  return (
    <section className="panel agenda" aria-labelledby="agenda-heading">
      <div className="heading">
        <h3 id="agenda-heading">
          <ListChecks />
          Agenda
        </h3>
        {!editing && count < maxTopics && (
          <button
            className="add-topic"
            aria-label="Add agenda item"
            title="Add agenda item"
            disabled={!session}
            onClick={() => setEditing(true)}
          >
            <Plus />
          </button>
        )}
      </div>
      <ul aria-live="polite">
        {items.map((item) => (
          <li key={item.id}>
            <span>{item.text}</span>
            <small>{item.author}</small>
          </li>
        ))}
      </ul>
      {failed ? (
        <div role="alert">
          Couldn’t refresh the agenda.{" "}
          <button onClick={() => reload((v) => v + 1)}>Retry</button>
        </div>
      ) : count > items.length ? (
        <small>Updating agenda…</small>
      ) : (
        !count && !editing && <small>Tap + to add the first topic.</small>
      )}
      {count >= maxTopics ? (
        <small>This agenda is full.</small>
      ) : (
        editing && (
          <TopicEditor
            base={base}
            session={session}
            close={() => setEditing(false)}
          />
        )
      )}
    </section>
  );
}

function TopicEditor({
  base,
  session,
  close,
}: Connection & { close: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState("");
  const [owner, setOwner] = useState("");
  const [message, setMessage] = useState("Requesting the agenda…");
  const [paused, pause] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retry, restart] = useState(0);
  const [error, setError] = useState("");
  const lastActivity = useRef(0);
  const canEdit = !!session && owner === session && !paused;

  useEffect(() => {
    if (!session || paused) return;
    const headers = { "X-Meeting-Session": session, "X-Agenda-Id": id };
    let stopped = false,
      held = false,
      delay = 800;
    let timer: number;
    function release() {
      void fetch(base + "/lock", {
        method: "DELETE",
        headers,
        keepalive: true,
      }).catch(() => {});
    }
    async function acquire() {
      if (held && Date.now() - lastActivity.current >= leaseMs) {
        setOwner("");
        pause(true);
        return;
      }
      try {
        const r = await fetch(base + "/lock", {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(10_000),
        });
        if (stopped) {
          // A delayed renewal can arrive after a save or cancellation.
          if (r.ok) release();
          return;
        }
        if (r.ok) {
          if (!held) lastActivity.current = Date.now();
          held = true;
          delay = 800;
          setOwner(session);
          // Renew while typing. An abandoned editor must yield to other guests.
          timer = window.setTimeout(acquire, leaseMs / 3);
          return;
        }
        if (r.status === 423) {
          const { author } = await r.json();
          if (stopped) return;
          setMessage(author + " is adding a topic. Retrying automatically…");
        } else if (r.status === 403 || r.status === 404) {
          setOwner("");
          setMessage("Session ended. Rejoin the meeting to add a topic.");
          return;
        } else throw Error();
      } catch {
        if (stopped) return;
        setMessage("Couldn’t reach the meeting. Retrying…");
      }
      held = false;
      setOwner("");
      timer = window.setTimeout(acquire, delay + Math.random() * 300);
      delay = Math.min(delay * 1.5, 3000);
    }
    setMessage("Requesting the agenda…");
    void acquire();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      if (held) release();
    };
  }, [base, session, id, paused, retry]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || saving || !draft.trim()) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(base + "/tasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Meeting-Session": session,
          "X-Agenda-Id": id,
        },
        body: JSON.stringify({ text: draft.trim() }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) {
        close();
      } else if (response.status === 409) {
        setOwner("");
        restart((v) => v + 1);
        setError("Your turn expired. Submit again when the field reopens.");
      } else throw Error();
    } catch {
      setError("Couldn’t confirm the save. Check the list and retry.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className="topic-editor"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !saving) close();
      }}
    >
      {canEdit ? (
        <>
          <input
            autoFocus
            required
            aria-label="Agenda topic"
            placeholder="What should we discuss?"
            maxLength={maxTopicLength}
            value={draft}
            readOnly={saving}
            onChange={(e) => {
              lastActivity.current = Date.now();
              setDraft(e.target.value);
            }}
          />
          <button className="save-topic" disabled={!draft.trim() || saving}>
            <Check />
            {saving ? "Adding…" : "Add"}
          </button>
        </>
      ) : paused ? (
        <>
          <small role="status">Editing paused. Your draft is here.</small>
          <button type="button" onClick={() => pause(false)}>
            Resume
          </button>
        </>
      ) : (
        <small role="status">
          <LoaderCircle />
          {session ? message : "Reconnecting to the meeting…"}
        </small>
      )}
      <button type="button" disabled={saving} onClick={close}>
        Cancel
      </button>
      {error && <small role="alert">{error}</small>}
    </form>
  );
}
