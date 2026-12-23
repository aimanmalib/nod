# Security policy

Nod is a hackathon entry for the Kipps.AI Developer Hackathon Season 2. The hotel, its guests and their bookings are fictional,
but the server holds real secrets and handles real WhatsApp numbers when it is connected to a Kipps agent, so reports are welcome.

## Supported versions

| Version | Supported |
|---|---|
| `main` and the live demo at https://nod.sasateguh.com | Yes |
| Older tags | No; fixes land on `main` |

## Reporting a vulnerability

Please do not open a public issue for a security problem. Contact the maintainer privately through the GitHub profile
[github.com/aimanmalib](https://github.com/aimanmalib) and include:

1. what you found and what an attacker could do with it,
2. numbered steps to reproduce it, against your own local copy (`npm run start`) where possible,
3. what you expected and what happened instead,
4. any fix you suggest.

You should get a first answer within 3 days. Please give us 30 days to fix the problem before you publish details.

## Scope

In scope: this repository and the demo site above, in particular

- the agent's API functions `POST /api/kipps/<secret>/<function>` (secret path segment, optional `X-Nod-Key` header),
- the signed one-time decision links `/d/<token>`,
- the owner's admin actions (`Authorization: Bearer` token),
- anything that could expose a phone number, a secret or another guest's booking.

Out of scope: the Kipps.AI platform, WhatsApp and Meta services (report those to their owners), denial of service by volume,
and findings that need a stolen server secret.

Do not test against accounts, numbers or data that are not yours.

## How the server protects itself

- Secrets reach the container only through `env_file` and are never committed; [.env.example](.env.example) lists names without
  values. A secret shorter than 32 characters is refused: the functions and admin actions answer no one, and the server will not sign
  decision links.
- Function secrets and the admin token are compared after hashing both sides, so the comparison takes the same time whatever the
  input (`src/kipps/auth.ts`).
- Decision links are HMAC-SHA256 signed, expire, and carry a one-time nonce that is consumed when the manager acts
  (`src/escalation/links.ts`, [D-N02](docs/decisions/D-N02-signed-decision-page.md)). The token itself is never logged.
- Guest and manager phone numbers are not stored in git, logs or the event export; numbers shown are masked. The bot's own
  business number is in the README, for judges
  ([D-N11](docs/decisions/D-N11-no-phone-numbers.md)).
- No language model runs on the server: every decision comes from the deterministic policy engine in `src/policy`
  ([D-N03](docs/decisions/D-N03-deterministic-server.md)).
