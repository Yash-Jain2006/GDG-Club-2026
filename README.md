# GDG On Campaus Medicaps University (GDG OC MU)

Full-stack web application for **GDG On Campaus Medicaps University (GDG OC MU)**, built with React, Vite, Tailwind CSS, Express, SQLite (`better-sqlite3`), and TypeScript.

## Project Structure

```text
├── client/          # React + Vite frontend
│   ├── public/      # Static assets (logos, favicon, theme script)
│   └── src/
│       ├── components/  # UI, layout, 3D solar scene, forms
│       ├── lib/         # API client, formatting, hooks, utilities
│       └── pages/       # Public & admin routes
├── server/          # Express API & SSR/static server
│   ├── cli/         # Admin creation, backup, and restore CLIs
│   ├── middleware/  # Auth, CSRF, rate limiting, error handling
│   ├── routes/      # Public, auth, registration, admin, health routes
│   └── storage/     # SQLite, JSON store, sessions, uploads, backups
├── shared/          # Shared Zod schemas and types
├── tests/           # Vitest unit & integration tests
└── e2e/             # Playwright end-to-end tests
```

## Prerequisites

- **Node.js** `>= 22.12`
- Native build tools (e.g. Visual Studio C++ Build Tools on Windows, `build-essential` on Linux) for `better-sqlite3` and `@node-rs/argon2` if prebuilds are unavailable for your Node version.

## Getting Started

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Configure environment variables:

   ```bash
   cp .env.example .env
   ```

   Set `SESSION_SECRET`, `TICKET_SECRET`, and admin/SMTP settings as needed (see `.env.example`).
3. Start development servers (API + Vite client):

   ```bash
   npm run dev
   ```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run Express API (`tsx watch`) and Vite dev server concurrently |
| `npm run build` | Build client (`dist/client`) and server (`dist/server`) |
| `npm start` | Start production server (`node dist/server/server/index.js`) |
| `npm run typecheck` | Typecheck server, shared, tests, and client |
| `npm test` | Run Vitest suite |
| `npm run test:e2e` | Run Playwright E2E tests |
| `npm run admin:create` | Create an admin user via CLI |
| `npm run backup` | Back up application data |
| `npm run restore` | Restore application data |
