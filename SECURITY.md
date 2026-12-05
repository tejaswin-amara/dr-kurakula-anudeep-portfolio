# Security Policy

## Supported version

Only the `main` branch, and the live site built from it at
<https://dr-kurakula-anudeep.vercel.app>, receive security fixes. There are no other
supported releases.

## Reporting a vulnerability

Please report privately; do not open a public issue or pull request for a security problem.

1. On GitHub, open the repository's **Security** tab and choose **Report a vulnerability**
   (private vulnerability reporting), if that button is shown.
2. Otherwise, use the contact in
   [`public/.well-known/security.txt`](public/.well-known/security.txt), also served at
   `/.well-known/security.txt` on the live site.

Include the affected URL or file, the steps to reproduce, and the impact you expect. Please do not
include anyone's personal data in a report, and do not test with real credentials or against the
`/admin` login beyond what is needed to show the problem.

## What to expect

- Acknowledgement within 7 days.
- A first assessment within 14 days, and a fix or a stated plan for confirmed issues within 30 days.
- Credit in the fix, if you want it.

This is a one-person academic site, so these are best-effort targets.

## Scope and threat model

The site is static (Astro, hosted on Vercel). The only dynamic part is the password-protected
`/admin` and `/api/admin/*`, served by Vercel Functions in the Production environment only. The threats considered, and their mitigations, are in
[`docs/STRIDE.md`](docs/STRIDE.md) and `docs/ADMIN.md`.
