# Moving to production (lacrosselineupmanager.com)

The database and all data (teams, rosters, games, lineups, stats, activity) stay where they are.
What changes is Clerk: the dev instance becomes a production instance, and the club / coach ids
stored in the database are rewritten to their production equivalents by
`scripts/migrate-clerk-ids.ts`.

## 0. Before anything: back up
- Neon console -> your project -> Branches -> **Create branch** from the main branch, name it
  `pre-production-backup`. Instant and free; restore from it if anything goes wrong.
- Also download the Excel export for each team (Team -> Export).

## 1. Domain + Vercel
- The domain was bought through Vercel, so Vercel is also the DNS host: no registrar changes.
  Vercel project -> Settings -> Domains -> add `lacrosselineupmanager.com` (and `www`, set to
  redirect to the main one). Vercel configures its own records automatically.
- Set `NEXT_PUBLIC_APP_URL=https://lacrosselineupmanager.com` in Vercel (Production).

## 2. Create the Clerk production instance
- Clerk dashboard -> instance switcher (top left) -> **Create production instance**; clone dev
  settings. Domain: `lacrosselineupmanager.com`.
- Add the DNS records Clerk lists (Domains page; usually 5 CNAMEs incl. email) in Vercel:
  Vercel dashboard -> Domains -> `lacrosselineupmanager.com` -> DNS Records -> Add. Use the
  names Clerk shows (e.g. `clerk`, `accounts`, the mail ones) as the record names, type CNAME,
  and Clerk's targets as the values. Then back in Clerk: Verify, then **Deploy certificates**.
- Enable **Organizations**. Under Restrictions, make sign-up invite-only (or restricted).
- If you offer Google sign-in, create your own Google OAuth credentials and enter them in Clerk.
- Recreate Paths / branding / sign-out redirect (Clerk doesn't copy them).

## 3. Recreate the club(s) in production
- Create each club in the production instance with **exactly the same name** as in dev
  (the migration matches clubs by name).
- Sign up yourself with the same email, and make yourself `org:admin` in the club.
- Invite each coach from the production Admin page (same emails as before). No need to assign
  teams yet.

## 4. Remap the data (run on your computer)
```bash
# Preview - changes nothing
OLD_CLERK_SECRET_KEY=sk_test_xxx NEW_CLERK_SECRET_KEY=sk_live_xxx npm run migrate:clerk-ids

# When the preview looks right
OLD_CLERK_SECRET_KEY=sk_test_xxx NEW_CLERK_SECRET_KEY=sk_live_xxx npm run migrate:clerk-ids -- --apply
```
- Clubs matched by name; people matched by email.
- People already signed up in production keep their team assignments. People who haven't yet
  become pending assignments by email and attach automatically once they join the club and an
  admin opens the Admin page.
- It runs in one transaction, and it's safe to re-run (e.g. after more coaches sign up).

## 5. Switch the app over
- Vercel (Production env vars): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_...`,
  `CLERK_SECRET_KEY=sk_live_...`. Keep the same `DATABASE_URL`. Redeploy.
- Keep `pk_test` / `sk_test` only in Preview/Development.
- For local development, create a Neon branch of production and put its connection string in
  `.env.local` so local work and `db:push` never touch real data.

## 6. Check
- Sign in at lacrosselineupmanager.com as admin: teams, rosters, games, lineups all present.
- Sign in as a coach: only their assigned teams show.
- Activity page names resolve for everyone who has signed up in production.
- Tell coaches their old dev login stops working; they use the production invite.

Order matters: do step 4 **before** step 5 (or within minutes of it), so there's no window where
the live app is on production keys but the data still points at dev ids.

## Game film storage (Cloudflare R2)
Coaches upload a whole game (about 2 GB); the browser cuts it into ~200 MB clips and sends each one
straight to an R2 bucket. Clips can be downloaded for 24 hours and are then erased. One-time setup:

1. Cloudflare dashboard -> R2 -> **Create bucket** (e.g. `lineup-film`). Keep it private.
2. Bucket -> Settings -> **CORS policy** -> add:
   `[{"AllowedOrigins":["https://lacrosselineupmanager.com","http://localhost:3000"],"AllowedMethods":["PUT","GET"],"AllowedHeaders":["content-type"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3600}]`
3. Bucket -> Settings -> **Object lifecycle rules** -> add a rule: delete objects 1 day after upload
   (a safety net; the app itself erases film at 24 hours).
4. R2 -> **Manage API tokens** -> create a token with *Object Read & Write* limited to that bucket.
   Note the Account ID, Access Key ID and Secret Access Key.
5. Vercel (Production env vars; also `.env.local` for local testing):
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, and `CRON_SECRET`
   (any long random string - Vercel sends it to the daily cleanup job in `vercel.json`). Redeploy.
6. Run `npm run db:push` for the `game_films` / `game_film_parts` / `team_features` tables.
7. Switch the feature on for a team: Platform admin → open the club's "Team premium" list → Turn on beside the team. (Game film is per team; Practice plans stay per club.)

Until step 5 is done, the game page shows "Film upload isn't set up for this app yet."

## Parent clips (Cloudflare R2, 60-day retention)
Parents upload short clips (up to 500 MB each) from the parents' video page (`/film/<token>`, link + PIN)
and share them with other parents. Clips are kept **60 days** and then erased, and the page tells
parents so. This needs its **own bucket** because the film bucket above has a bucket-wide 1-day
lifecycle rule. One-time setup:

1. Cloudflare dashboard -> R2 -> **Create bucket** (e.g. `lineup-clips`). Keep it private.
2. Bucket -> Settings -> **CORS policy** -> same JSON as the film bucket (PUT and GET from
   `https://lacrosselineupmanager.com` and `http://localhost:3000`, `AllowedHeaders: ["content-type"]`).
3. Bucket -> Settings -> **Object lifecycle rules** -> delete objects **65 days** after upload
   (a safety net only; the app itself erases at 60 days, from the daily cron and whenever the parents' page loads).
4. Make sure the R2 API token (Object Read & Write) covers **both** buckets - edit the token and add the new one.
5. Vercel env var `R2_CLIPS_BUCKET` = the bucket name (the other R2 vars are shared). Redeploy.
6. Run `npm run db:push` (or the platform admin's **Update database** button) for the `parent_clips` table (migration 0025).
7. Switch it on per team: Platform admin -> the club's "Team premium" list -> **Parent clip sharing** -> Turn on.
   The team also needs the parents' video link + PIN turned on (Games tab).

Limits (constants in `src/lib/clip-plan.ts`): 500 MB per clip, 100 clips per game or tournament,
25 GB per team. Coaches can delete any clip from the Games tab; deleting a game or tournament erases its clips.
Until step 5 is done the parents' page says clip uploads aren't set up yet.

## Paid accounts (Stripe)
Coaches sign up themselves and pay through Stripe Checkout:
- **Individual coach** - $30 / year, 1 team.
- **Club** - $300 / year, up to 12 teams, any number of coaches.
- Both start with a **30-day free trial** (card required; charged when the trial ends unless canceled).
- If a subscription ends (canceled, or the card keeps failing) the account is **read-only for 30 days**
  (everything can be viewed and exported, nothing can be changed), then **locked** until renewed.
  Nothing is ever deleted.
- Clubs that existed before billing have no subscription row and keep full access with no team limit.
  A platform admin can also click **Make complimentary** on any club at /platform.
- A club admin can invite an individual coach to **merge**: the coach moves their team into the club
  (Billing page -> "Bring in an individual coach"), and their own plan is canceled with a refund of the unused time.

Constants and rules live in `src/lib/billing-plan.ts` (prices, team limits, trial and read-only days).

One-time setup:
1. Create a Stripe account (stripe.com) and stay in **Test mode** at first.
2. Developers -> API keys -> copy the **Secret key** (`sk_test_...`) into Vercel as `STRIPE_SECRET_KEY`.
3. Developers -> Webhooks -> **Add endpoint**: `https://lacrosselineupmanager.com/api/stripe/webhook`, events
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`. Copy its **Signing secret** (`whsec_...`) into Vercel as `STRIPE_WEBHOOK_SECRET`.
4. Settings -> Billing -> **Customer portal** -> activate it (let customers update their card, see invoices and
   cancel; cancel at the end of the billing period).
5. (Optional) Product catalog: create yearly prices of $30 and $300 and put their ids in `STRIPE_PRICE_INDIVIDUAL` /
   `STRIPE_PRICE_CLUB`. Without them the app creates the prices itself from the built-in amounts.
6. Run `npm install` (adds the `stripe` package), then `npm run db:push` (or the platform page's **Update database**
   button) for the `club_subscriptions` and `merge_invites` tables (migration 0026). Redeploy.
7. Try it: sign up with a new email, choose a plan, pay with the test card `4242 4242 4242 4242` (any future date, any CVC).
   You should land back in the app and see the account under Billing. Cancel it from "Manage billing" to see the read-only banner.
8. Clerk -> Organizations -> make sure the default **membership limit** is high enough for clubs (Clerk's default is small).
9. Going live: switch Stripe to live mode, create the live webhook endpoint, and replace the two env vars with the live
   `sk_live_...` key and the live signing secret. Sales tax is not handled yet (Stripe Tax can be added later).
