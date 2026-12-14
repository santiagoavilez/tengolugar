# Security policy

Tengo Lugar runs in production at [tengolugar.com](https://tengolugar.com) and stores real client names and phone numbers. Please report vulnerabilities privately, never in a public issue, pull request or discussion.

_En español: reportá las vulnerabilidades en privado por los canales de abajo, nunca en un issue público._

## How to report

1. **Preferred:** GitHub private vulnerability reporting, from the repository's **Security** tab → **Report a vulnerability**.
2. **Alternative:** email [santiagoavilezdev@gmail.com](mailto:santiagoavilezdev@gmail.com) with the subject `[security] Tengo Lugar`.

Include what is affected (URL, endpoint or file), the steps to reproduce, the impact you observed, and how to contact you.

## What to expect

This is a small project maintained by its founder, so these are goals, not guarantees:

- An acknowledgement within 7 days.
- An assessment, and a fix plan when the report is confirmed, within 30 days.
- Credit in the fix if you want it.

Please give us a reasonable time to fix the issue before you disclose it.

## Scope

In scope: this repository and the app at `tengolugar.com`, mainly anything that lets one business, professional or client read or change another's data, bypass sign-in or roles, reach a booking without its private link, or expose phone numbers or receipts.

Out of scope: denial of service and load tests, spam, social engineering, physical attacks, findings that need a compromised device, missing best-practice headers without a working exploit, and vulnerabilities in third-party services (Clerk, Supabase, Vercel, Cloudinary, Meta). Report those to their vendors.

## Testing rules

- Use only your own accounts and the public demo (`/probar`). Never access, change or keep other people's data; if you reach some by accident, stop, do not keep it, and tell us.
- Do not send WhatsApp messages or bookings to real businesses or clients.
- Do not run automated scanners against production.

We will not take legal action against research that follows this policy in good faith.

Only the latest code on `main`, as deployed to production, is supported.
