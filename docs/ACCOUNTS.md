# Accounts, sharing and invites — plan

**Recommendation: Supabase** (same as Starfield's planned sync, free tier is plenty for two people).

## Why Supabase
- **Magic-link sign-in.** Each person signs in with their email; no passwords.
- **Permissions enforced in the database** (Postgres Row Level Security), not just in the app:
  - your own envelopes, jars, debts: read + write
  - your partner's: read only
  - joint envelopes and joint jars: read + write for everyone in the household
- **Sync fits the existing data model.** The app already stores every change as an event
  (`js/storage.js`). Sync = push local events to an `events` table, pull everyone else's, re-fold.
  Merging is "union by id".
- Caveat: free projects pause after ~1 week with no activity. Daily use keeps it awake.

## Invites (link, not email)
1. Settings → Invite your partner → app creates a one-time invite code tied to your household.
2. You text the link (`…/envelopes-crew/#invite=CODE`).
3. Partner opens it, signs in with a magic link, and the code adds them to your household.

A link beats an emailed invite because Supabase's built-in email sender is rate-limited; the
partner only needs one sign-in email.

## Sketch of tables
```
households   (id, name, created_by)
members      (household_id, user_id, display_name, color)
invites      (code, household_id, created_by, expires_at, used_by)
events       (id uuid pk, household_id, author_id, table_name, entity_id, type, payload jsonb,
              occurred_at, device_id, seq, schema_version)
```
Row-level rule for `events`, roughly: a member of the household can **read** every event; can
**insert** an event only if `author_id = auth.uid()` and the row it touches is owned by them or is
joint (`payload.owner in (auth.uid(), 'joint')`, checked against the folded state for updates).

## What changes in the app
- `js/storage.js`: add `pushEvents()` / `pullEvents()` (the rest of the app doesn't change).
- `users` rows come from `members`; `profile.me` becomes the signed-in user id.
- The sample partner (`is_demo`) goes away.
- Settings → Invite: real link + copy button (currently a placeholder).
