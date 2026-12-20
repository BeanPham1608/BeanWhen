# BeanWhen

A small, account-free group scheduler built with React, TypeScript, Vite and Cloudflare Workers. Each short event name maps to a SQLite-backed Durable Object with persistent key-value storage, a 30-day expiration alarm and hibernating WebSockets. No external database, API key or purchased domain is required.

## Run

Use Node 24 LTS and npm. Run `npm ci`, then `npm run dev`. Open http://localhost:8787. Restart the command to rebuild frontend changes. Local data stays in .wrangler and is separate from production.

## Verify

With the local server running, use `node concurrency.mjs` for a 20-client broadcast test. Run `npx playwright install chromium --only-shell` then `npm test` for scheduling logic and a two-browser test. Both integration tests create local events.

## Deploy

Use a Cloudflare Workers Free account. Run `npx wrangler login`, then `npm run deploy`. Choose a workers.dev subdomain if prompted. The command publishes the app and applies the SQLite Durable Object migration in wrangler.jsonc. Check the printed HTTPS URL on two devices. Usage limits apply. Avoid upgrading to a paid plan if you need a hard zero-cost limit.

## Behaviour

- Enter creates a seven-day board in the creator's time zone. The browser may block automatic clipboard writes, so Copy link remains available.
- Tap toggles a half-hour. Drag paints or clears consecutive slots in one day. View inspects votes without changing them. Purple outlines mark your votes.
- Yellow means a proposal or partial agreement. Green requires every guest and at least two people. Offline guests still count. Best time maximises guests free throughout the entire duration, breaking ties chronologically.
- Links are guessable. Names are trimmed and compared case-insensitively. Anyone using the same nickname can edit or remove those votes. Use only with trusted groups and avoid sensitive information.
- The last five recent links are displayed from browser history stored locally. Server data expires 30 days after creation, a new guest, a vote change or an agenda addition. An expired name can be reused.

## Meeting agenda

Every guest can press **+** below the meeting and add a single-line topic. Enter or **Add** saves it, and Escape or **Cancel** discards the draft. While another tab holds the lock, the editor waits and retries automatically. Guests can still vote, read topics, or cancel the wait. The lock does not guarantee first-come, first-served ordering.

Topics and the lock live in the meeting's existing SQLite-backed Durable Object. Existing meetings start with an empty list. Saving a topic resets the same 30-day expiration timer as voting. There is no new Cloudflare binding or migration. The agenda allows up to 250 entries of 240 characters per meeting.

### Protocol

A joined WebSocket gets a private session ID in its welcome message. Send that ID in `X-Meeting-Session`. For each new topic, generate one UUID and send it in `X-Agenda-Id` for every edit request, including retries. Tokens belong to one tab, even when votes use a shared nickname.

| Request under `/api/{slug}` | Behaviour                                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /tasks`                | Returns the ordered list. Clients reload it on join, reconnect and agenda count changes.                                              |
| `POST /lock`                | Acquires or renews a 90-second lease for this session and draft. On 423, retry with a delay and jitter.                               |
| `POST /tasks`               | Accepts a JSON object with a text field. Checks the lease, appends once, releases and notifies the room. A stale writer receives 409. |
| `DELETE /lock`              | Releases this draft's lock on cancellation. Another session cannot release it.                                                        |

The server releases a disconnected guest's lock. A lost connection with no close notification is covered by lease expiration. The browser stops renewing idle drafts and keeps their text in memory for **Resume**.

With the local server on port 8787, run `node --test agenda.integration.mjs` for the concurrency tests. Set `TEST_EXPIRY=1` to also exercise a real 90-second timeout.
