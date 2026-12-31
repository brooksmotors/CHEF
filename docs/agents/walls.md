# Walls: who is kept from what

Closed unless opened. Refuse before anything is made or fetched. One place and one test per wall. Changing one needs a fresh security look (PR line `Muur-controle:`).

| Wall | Place | Test |
|---|---|---|
| Nobody without a session reads or writes: everything under `/api/` answers 401, except `/api/me`, `/api/login`, `/api/logout`, `/auth/google` | `server/server.js` `handle` | `server.test.js` "login needs the right code" |
| Only who may in **now**: approval is asked again on every request | `server/auth.js` `mayIn` | "Google tokens" (refusal works at once) |
| A session is signed with a secret nobody can guess (`CHEF_SECRET`, else from the AI key, else random) | `server/auth.js` `secret` | "a session cannot be made up" |
| Google token: signature, audience, issuer, end date, confirmed address | `verifyGoogleToken` | "Google tokens" |
| Brake on signing in, per real caller (X-Real-IP) | `throttle` | "the brake on signing in" |
| Own household's book, own chat | `server.js` `place` | "recipes are shared in the household" |
| `/api/admin` only for `OWNER_EMAILS` (with a code or without a sign-in: everybody in) | `auth.isOwner` | "usage is counted" |
| The server only opens public addresses: checked before, at every hop and while connecting | `server/page.js` `checkHost`, `publicLookup`, `isPrivateIp` | `page.test.js` |
| A stranger's page cannot keep the server busy: read once, front to back | `takeBlocks`, `cut` | "a page made to be slow" |
| Cost: day and month limit per person, answer length fixed here | `server/ai.js` | "everyone has a daily limit" |
| Other sites cannot frame Chef; no plugins, no other base address | headers in `handle` | "other sites cannot show Chef" |
| Picture and name with feedback never go to a public repo | `server/feedback.js` | "a public repo never gets the picture" |

On screen: every value goes through `esc()` (also in attributes) or is a number made by `cleanRecipe`.
New address: add it here and decide who may, in the same PR.
