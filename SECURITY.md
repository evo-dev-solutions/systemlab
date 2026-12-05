# Security policy

## Supported versions

Only the latest release on `main` (deployed at https://evo-dev-solutions.netlify.app/systemlab/) is supported.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private vulnerability reporting
(_Security → Report a vulnerability_) on this repository. We aim to acknowledge reports within 72 hours.

## Design notes

- Static site, no backend, no cookies, no analytics, no credentials handled.
- No network access at all: the CSP allows only same-origin scripts and the simulation worker (`connect-src 'self'`).
- Imported files and shared links are parsed as data and validated (`parseArchitecture`): unknown components, bad connections and out-of-range parameters are rejected or clamped.
- Every user-provided string (component names, architecture names) is HTML-escaped before rendering.
- URL parameters (`s`, `lang`, `#a=`) are validated against allow-lists and size limits.
- `localStorage` only keeps your last diagram, theme and language on your device; failures are ignored.
