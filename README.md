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
- When a question can be answered from a map, each hider's phone works out the answer and shows how it got there. Hiders can send something else instead. Transit line, street, city district and metro line questions are always left to the hiders.
- Seekers can tap "Ruled out" on the map to shade everywhere past answers rule out. Answers from before the hiders moved, or asked under Trickster, start unticked. Elevation answers aren't shaded.
- A thermometer can't be ended until the phone has covered the distance. If the phone is wrong, "End anyway" works, and everyone sees it in the timeline.
- The map data is from OpenStreetMap, so it can disagree with your maps app. It covers roughly Napa to Morgan Hill, and the coast to Brentwood.
- Joining under an existing name signs you in as that player, which is how you recover from a dead phone.
- If something goes down mid-game, the page keeps showing the last update, timers included, even after a refresh. A lost GPS signal falls back to the phone's last position, and the map falls back to a basic outline. Actions need the server, so use the group chat until it's back.
- Changing either password signs everyone out.

## Code

- `src/lib/engine.ts`: the rules, as plain functions on one game object
- `src/lib/cards.ts`, `src/lib/questions.ts`: the deck and the question board
- `src/lib/view.ts`: what each side is allowed to see
- `src/lib/suggest.ts`: how each question is answered from two locations
- `src/lib/ruled-out.ts`: what each answer rules out, as shapes on the map
- `scripts/build-geo.mjs`: downloads the map data in `public/geo` again
- `src/lib/store.ts`: Redis in production, a file locally

`pnpm test` runs the rules tests.
