# GetCertified

AI-proctored student assessment portal — Express + Node's built-in SQLite backend, React + Vite + Tailwind frontend.

## Structure

- `server/` — REST API (Express), SQLite (via `node:sqlite`, no native build step), JWT auth, AI-proctoring support routes (face/phone/voice detection endpoints, screen-recording upload, secondary-device QR pairing).
- `client/` — React app: student test-taking flow + admin panel (Question Bank, Students, Results, Admin Users).

## Local development

```bash
# Server
cd server
cp .env.example .env     # edit as needed
npm install
npm run seed              # creates demo logins, prints them to the console
npm start                  # http://localhost:4000

# Client (separate terminal)
cd client
cp .env.example .env      # point VITE_API_URL at the server above
npm install
npm run dev                 # http://localhost:5173
```

Demo logins after `npm run seed`:
- Admin (full access): `admin` / `admin123`
- Admin (question bank only): `editor` / `editor123`
- Student: roll `101` / `student123`

## Data storage

The server reads/writes `data.sqlite` and an `uploads/` folder (screen recordings, proctoring snapshots) under `server/` by default. On a host with a persistent disk mounted somewhere else, set the `DATA_DIR` environment variable to that mount path so data survives redeploys — see `server/src/paths.js`.

## Deploying

A `render.yaml` Blueprint is included for [Render](https://render.com): one web service for the API (with a persistent disk for `DATA_DIR`) and one static site for the client. In the Render dashboard, create a new Blueprint from this repo and fill in the env vars marked `sync: false` (CLIENT_URL, VITE_API_URL, and SMTP/webhook settings if you use them).

Any other Node host with persistent disk works too (Railway, Fly.io, a VPS) — just make sure `DATA_DIR` points somewhere that isn't wiped on redeploy, and that the client's `VITE_API_URL` points at wherever the API ends up.
