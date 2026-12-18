# ADR 004: The browser reaches the API on the same origin

- Status: accepted
- Date: 2026-12-17

## Context

The client and API are separate applications, running on different ports locally and different hosts in production. The
dashboard needs a session that injected scripts cannot steal, which rules out `localStorage`. An `HttpOnly` cookie solves
that, but a cookie sent across sites needs `SameSite=None`, credentialed CORS and CSRF tokens, and browsers increasingly
block third-party cookies.

## Decision

The browser only ever talks to its own origin, with relative URLs such as `/api/v1/projects`.

- **Locally:** the Vite dev server proxies `/api` to the Express port.
- **In production:** Vercel rewrites forward `/api/*`, `/sdk/*` and `/healthz` to the API project. A last rewrite serves
  `index.html` for client-side routes.

The session cookie is `HttpOnly; SameSite=Lax; Path=/`, plus `Secure` in production. It has no `Domain`, so it belongs to the
origin the browser sees.

SDK clients are servers and do not use cookies. They call `/sdk/v1` on the API host directly.

## Consequences

- No CORS configuration and no CSRF tokens. `SameSite=Lax` keeps the cookie off cross-site POST, PUT and PATCH requests.
  This holds only while no GET request changes state, which is therefore a rule.
- Local and production behave the same way, so cookie bugs show up in development.
- Proxies sit between the user and Express, so `req.ip` is the proxy's address unless `trust proxy` is set to the right number
  of hops. This matters for IP rate limits and is configured with `TRUST_PROXY_HOPS`.
- The API host is still reachable directly. Anyone bypassing Vercel goes through fewer proxies and can forge one entry of
  `X-Forwarded-For`, so IP limits are not the only defence: login is also limited per email.
- The rewrite adds one network hop to dashboard requests.

## Alternatives considered

- **CORS with a `SameSite=None` cookie.** Needs CSRF protection and breaks where third-party cookies are blocked.
- **Bearer token in `localStorage`.** Any XSS can steal the session.
- **Express serving the built client.** Also same-origin and simpler to run, but gives up Vercel's CDN and preview
  deployments. It remains a good option for self-hosting in one process.
