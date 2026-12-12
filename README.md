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
- The last five recent links are displayed from browser history stored locally. Server data expires 30 days after creation, a new guest or a vote change. An expired name can be reused.
