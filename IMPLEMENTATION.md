# Implementation notes

This file describes the current 0.4.1 architecture. Runtime rules live in `shared/rules.js`; the README describes supported installation commands. Tests are executable examples of the protocol and persistence behavior.

## Runtime

- `src/server.js` binds loopback, serves the game at `/` and the separate owner controls at `/control`, and exposes `/api/health`, `/api/state`, `/api/catalog` and `/ws`.
- Catalog/icons are bundled in `resources/gifts/`. The source checkout does not require a neighboring repository. A legacy catalog fallback exists for the original owner workspace only.
- `/vendor/three/` serves the pinned Three.js build and avatar loader addons. The desktop builder copies required addons explicitly because Electron Builder may omit dependency `examples/` directories.
- `desktop/main.cjs` starts the server, opens the control window, isolates renderer contexts and creates the LIVE window on request. If the normal port is busy, it chooses a free port; the OBS link is taken from that actual backend URL.
- Node-mode data defaults to `data/`; desktop data uses the user's app-data directory. Development/QA data and personal profiles do not belong in public source exports or EXE packages.

## Authoritative game state

`src/game.js` owns players, stable seats, inventory, upgrades, fish results, voting, room hearts, records and session persistence. DEMO and LIVE records stay separate. The scene does not choose catches or grant gifts.

`shared/rules.js` defines six rod/outfit tiers, bait quality, fish weight ranges, tempo and bounded settings. Gifts grant bait per unit and cumulative upgrade points. Likes/catches can earn activity points without changing actual gift-coin accounting. An encounter freezes its rod, bait and TOP advantage when the fish bites. Rod breaks repair for free.

Small/medium catches resolve without camera zoom. Eligible large fish can enter a spotlight encounter. KÉO helps and HỤT hinders the current encounter, with one vote per account. `tìm tôi` is accepted only when the director is available.

## Presentation

`public/app.js` connects state/events to the Three.js scene, HUD and audio. `createRiverScene(canvas)` exposes `update`, `tick`, `resize`, quality controls and disposal. It renders into a portrait viewport matching the logical 1080 × 1920 HUD stage.

The world is a winding river with natural banks, shallow stones, deep central water, ambient fish and angler rigs. Detailed rigs are selected near the camera with a bounded visible count; all server-side participants retain independent data. TOP 1–3 have small midstream seats rather than large roofed pavilions.

`src/camera-director.js` schedules quiet-river visits and prioritized event shots. Big-fish/result and manual-find shots prevent ambient cuts. Seats remain stable through a fight/result so a new ranking cannot teleport its angler mid-animation.

`public/river-signs.js` creates world-entry signs and two physical-looking foreground wooden signs. The foreground signs have a separate render pass to keep instructions/gifts readable during camera changes. They are not fixed world-space signs guaranteed to be visible from every camera position. `public/river-overlay.css` styles TOP, room-heart, vote, result and MC panels; `public/hud.js` avoids duplicate featured-catch feeds and competing event cards.

## Control protocol

All clients receive `{type:'state',state}` and `{type:'event',event}`. A local control client identifies itself with `{type:'hello',role:'control'}`. Overlay connections stay read-only. Host/origin, message size, rate and payload bounds are checked.

Supported owner commands include DEMO entry/exit, seed, simulated gift/chat/like/join/break, force bite, camera/find, LIVE connect/disconnect, settings, MC test, gift-board selection and session reset. Simulation commands are rejected in LIVE mode. Viewer strings remain plain text in the HUD and canvas labels.

## Build and verification

Dependencies and development tools are pinned in `package.json`/`pnpm-lock.yaml`; `pnpm-workspace.yaml` permits only Electron/esbuild dependency build scripts. `tools/build-desktop.cjs` creates a local development installer. `tools/build-protected.cjs` creates the distribution EXE separately, with `tools/verify-protected.cjs` checking that artifact. A build does not itself publish it.

The repository includes all visible assets, the verified gift snapshot, generic MC cache and attribution documents. Dynamic named TTS requires Internet and preserves the selected voice settings. Third-party licenses are recorded in `docs/CREDITS.md`, the avatar credits and the vendor license files.
