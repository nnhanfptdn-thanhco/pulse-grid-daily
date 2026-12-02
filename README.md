# ⚡ PulseGrid Daily — One-Stroke Daily Circuit Puzzle for Reddit

**PulseGrid Daily** is a fast, tactile, one-stroke circuit logic puzzle built natively for Reddit using **Devvit Web (0.15)** for **Reddit's Game of the Day Hackathon**.

Every day at UTC midnight, every Redditor gets the exact same deterministic **6×6 circuit board** directly inside a Reddit feed post: connect numbered nodes **1 → 8** in order, dodge crimson laser barriers, energize every cell on the grid in one unbroken path, lock in your daily streak, climb the subreddit leaderboard, and post a spoiler-free constellation card to the comments!

---

## Gameplay Rules

1. **Start at Node 1:** Tap or drag starting from Node `1`.
2. **Visit Nodes in Order:** Pass through nodes `1 → 2 → 3 → ...` sequentially.
3. **Fill Every Cell:** All cells on the grid must be energized in one continuous orthogonal stroke before reaching the final node.
4. **Avoid Laser Barriers:** Crimson glowing walls block passage between two adjacent cells.
5. **Controls:**
   - **Mobile & Desktop Pointer:** Drag smoothly across cells (drag backward one cell to undo cleanly, or tap any earlier cell to rewind).
   - **Keyboard:** `Arrow Keys` or `WASD` to step, `Z`/`Backspace` to undo, `H` for smart hint, `R` to reset.

---

## Why It Fits Reddit's Daily Game Loop

- **Inline Feed Entry (`splash.html`):** Displays a live miniature preview of today's actual puzzle board, community solver count, average solve time, and the player's current streak directly in the feed.
- **One Shared Daily Board (`YYYY-MM-DD` UTC):** Deterministic seeded Hamiltonian backbite algorithm generates guaranteed-solvable daily boards with zero external database dependency.
- **Anti-Cheat Server Verification:** The Hono backend (`src/server/routes/api.ts`) regenerates today's canonical board and validates the player's exact path before awarding medals (`⚡ Flawless`, `🥇 Gold`, `🥈 Silver`, `🥉 Completed`) and updating Redis leaderboards.
- **Daily Streaks & Spoiler-Free Comment Cards:** Players can post their emoji constellation grid (`⚡` nodes + `🟦` cells) directly to the post's comment section via `POST /api/share-comment` without spoiling the route for others.
- **Unlimited Practice Mode:** Includes `5×5 Easy`, `6×6 Standard`, and `7×7 Hard` practice generators once players finish the Daily board.

---

## Project Architecture

```text
pulse-grid-daily/
├── devvit.json                 # Devvit Web app manifest (splash + expanded game + Redis/Reddit permissions)
├── package.json
├── vite.config.ts
└── src/
    ├── shared/
    │   ├── api.ts              # Shared request/response TypeScript interfaces
    │   └── puzzle.ts           # Deterministic backbite puzzle generator, validator, hints, scoring, share card
    ├── server/
    │   ├── index.ts            # Hono entrypoint wrapped with @devvit/web/server
    │   ├── core/
    │   │   ├── post.ts         # Custom post creator
    │   │   └── store.ts        # Redis leaderboard, daily stats, streaks, and share locks
    │   ├── routes/
    │   │   ├── api.ts          # GET /api/daily, POST /api/complete, POST /api/share-comment
    │   │   ├── menu.ts         # Moderator post creation menu endpoint
    │   │   └── triggers.ts     # Auto-post on app install
    │   └── puzzle.test.ts      # Node test suite + 50-board solvability stress tests
    └── client/
        ├── splash.html / splash.tsx
        ├── game.html / game.tsx
        ├── components/         # PulseBoard, VictoryModal, LeaderboardView
        └── lib/                # Procedural Web Audio synthesizer & API client with local fallback
```

---

## Development & Deployment Commands

```bash
# 1. Install dependencies
npm install

# 2. Run unit tests (deterministic generator, 50-board stress test, validator, hints)
npm run test:unit

# 3. Typecheck & lint
npm run test:types
npm run lint

# 4. Build client + server bundles (dist/client & dist/server)
npm run build

# 5. Authenticate with Reddit Devvit & playtest live on your test subreddit
npm run login
npm run dev

# 6. Upload app version to Reddit Developer Portal
npm run deploy
```
