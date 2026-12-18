# Deploying Switchyard to Vercel

Two Vercel projects from this one repository, plus a MongoDB Atlas cluster. See SPEC section 13 for why.

```text
browser ──► client project (static files + rewrites)
              ├─ /api/*, /sdk/*, /healthz ──► server project (Express as one function) ──► MongoDB Atlas
              └─ everything else ───────────► index.html
```

The browser only ever talks to the client project's origin, so the session cookie is first-party and no CORS is needed (ADR 004).
SDK clients can call the client project's `/sdk/*` or the server project's URL directly.

## 1. MongoDB Atlas

1. Create a cluster. Atlas clusters are replica sets, which Switchyard needs for transactions (ADR 003).
2. Create a database user with read and write access to one database (for example `switchyard`).
3. Under Network Access, allow `0.0.0.0/0`. Vercel functions have no fixed addresses, so an allow-list of IPs does not work; the
   database user's password is the protection.
4. Copy the connection string and put the database name in it: `mongodb+srv://USER:PASSWORD@HOST/switchyard?retryWrites=true&w=majority`.

## 2. Server project

| Setting | Value |
| --- | --- |
| Root Directory | `server` |
| Framework Preset | Other |
| Build / Output | none (leave empty) |
| Install Command | default (Vercel installs the workspace from the repository root) |

`server/api/index.js` is the function; `server/vercel.json` sends every path to it.

Environment variables (Production):

| Name | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | the Atlas string above |
| `JWT_SECRET` | 32 or more random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `TRUST_PROXY_HOPS` | `1` |

`BCRYPT_ROUNDS` defaults to 12. Production refuses anything below 10. Do not set `RATE_LIMIT_ENABLED=false`.

Setting a variable without printing it, from a shell where it is already exported:

```bash
printenv MONGODB_URI | vercel env add MONGODB_URI production
```

## 3. Client project

| Setting | Value |
| --- | --- |
| Root Directory | `client` |
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |

`client/vercel.json` rewrites `/api`, `/sdk` and `/healthz` to the server project. **Its host must be the server project's real
production URL.** It is committed as `https://switchyard-api.vercel.app`; if Vercel gave the server project another name, edit the
three `destination` values and redeploy the client.

## 4. Seed (optional, once)

The seed creates `demo@switchyard.dev`, a "Demo Shop" project, six flags and audit history. It refuses to run with
`NODE_ENV=production`, so run it from your machine with the database string exported and `NODE_ENV` unset:

```bash
export MONGODB_URI='mongodb+srv://...'   # the same string as above
export JWT_SECRET='any 32+ character value'   # required by config validation, unused by the seed
npm run seed
```

Re-running replaces the previous demo project. The seed prints the demo password and both SDK keys: send its output to `/dev/null` (or only keep the first line) when you seed a shared database. The demo password is public (it is in the README), so the demo account is
for looking around, not for anything real.

## 5. Check it

```bash
node scripts/smoke.mjs https://YOUR-CLIENT-URL
```

It checks `/healthz`, register, login, session, creating a project and a flag, evaluating through an SDK key, and that a wrong key
gets 401. It leaves one throwaway user and project (names start with `smoke`).

## Things to know

- **Cold starts.** The first request after a quiet period waits for the function and the database. The client pings `/healthz`
  at load and shows "Waking the server up" if the answer takes longer than 2.5 seconds.
- **Connection reuse.** A warm instance connects to MongoDB once (`connectDbOnce`) and reuses the connection.
- **Rate limits are per instance.** They live in memory, so each warm function counts separately and a restart resets them. They slow
  down password guessing; they are not an exact quota. A shared store such as Redis would fix this and is out of scope.
- **Misconfiguration.** A missing or invalid variable, or an unreachable database, makes every request answer 503 with
  `SERVICE_UNAVAILABLE`. The cause is in the function logs (Vercel dashboard, Logs), never in the response.
