# Hide and seek

A private web app for running a hide-and-seek transit game in the San Francisco Bay Area. Hiders share a hand of cards, seekers share a board of questions, and the server runs the clocks and enforces the rules.

An unofficial companion for people who own the game. Card and question text is paraphrased.

## Run it locally

```sh
pnpm install
cp .env.example .env.local   # then set GAME_PASSWORD and ADMIN_PASSWORD
pnpm dev
```

- Players join at `/`. The admin runs rounds at `/admin`.
- On localhost each tab is a separate player, and you can use a fake location that you move by tapping the map. Open new tabs instead of duplicating one, because a duplicate copies the session.
- The game is saved in `.data/`. Delete that folder and restart to start over.

## Deploy to Vercel

1. Import this repo as a new Vercel project.
2. In the project's Storage tab, connect an Upstash Redis database. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Under Settings, Environment Variables, add `GAME_PASSWORD` and `ADMIN_PASSWORD`. Use two different, hard-to-guess values.
4. Redeploy so the new variables take effect.

Use one database per deployment. Preview deployments connected to the same database share the live game.

## Good to know

- Phones stop sharing location when locked or in another app. The page keeps the screen awake while it's open. At least one seeker needs it open for the hiders' dot to be live.
- Joining under an existing name signs you in as that player, which is how you recover from a dead phone.
- Changing either password signs everyone out.

## Code

- `src/lib/engine.ts`: the rules, as plain functions on one game object
- `src/lib/cards.ts`, `src/lib/questions.ts`: the deck and the question board
- `src/lib/view.ts`: what each side is allowed to see
- `src/lib/store.ts`: Redis in production, a file locally

`pnpm test` runs the rules tests.
