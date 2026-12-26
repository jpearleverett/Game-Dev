# Dead Letters — Agent Guide (read this first)

This is the authoritative, current-state context for the **Dead Letters** game.
If you change a system described here, update this file. Older docs that described
the pre-redesign game (the whodunit/alibi version) have been removed.

---

## 1. What this is (current state)

**Dead Letters** is an Expo / React Native (SDK 57, RN 0.86, React 19.2) mobile
graphic-novel mystery game. The player is **Ray Coyle**, a former city records clerk
turned reluctant PI in rain-soaked **Marden** who is pulled into a hidden, mystical
layer of reality called **the Under-Map** by information broker **Margot Perrin**. It
is **science-fiction noir mystery, NOT a detective whodunit** — there are no suspects,
alibis, or culprits. The fantasy is *mapping a reality that doesn't want to be
seen*, illustrated end-to-end in a consistent **Pulp Noir Ink + Under-Map Bleed**
detective comic style. All character and place names are audited against
`BANNED_AI_NAMES` in `src/data/storyBible.js` to avoid overused AI clichés.

Story prose, branching decisions, and comic art direction (`visualBeat`) are
**generated on-device by Google Gemini 4 Helium** (`gemini-helium`) through a
Vercel proxy, while live chosen-path graphic-novel panels are generated on demand by
**Gemini Nano Banana 3** (`gemini-nano-banana-3`) anchored to 4 bundled master
reference sheets (`assets/comic/refs/`). The model contract lives in **one place**:
`src/constants/gemini.js` (`GEMINI_MODEL`, `GEMINI_IMAGE_MODEL`, `GEMINI_API_VERSION`
= `v1beta`, `GEMINI_MAX_OUTPUT_TOKENS` = 65,536, `THINKING_LEVELS` =
`['minimal', 'low', 'medium', 'high', 'xhigh']`, `TASK_THINKING_LEVELS`,
`normalizeThinkingLevel`, `normalizeImageThinkingLevel`, `clampMaxOutputTokens`,
`isGemini4Model`, `isThinkingModel`, `supportsExplicitCaching`). No caller passes a
model id; `proxy/api/gemini.js` mirrors the same constants (verified by
`geminiModelContract.test.js` and `proxyHandler.test.js`). Gemini 4 Helium defaults
to `high` thinking when omitted (so every task passes an explicit `thinkingLevel`),
natively accepts `'minimal'`, uses **automatic durable implicit prefix caching**
(95% read discount at >= 4,096 tokens — explicit `cachedContents` is skipped), and
rejects legacy sampling parameters (`temperature`/`topP`/`topK`/`candidateCount`/
`thinkingBudget`).

> **History note:** the game was refactored from an older "noir detective +
> word-puzzle + alibi deduction" design into the Under-Map design. The whodunit
> code has been **deleted**: the Deduction/CaseBoard/Accusation/LogicPuzzle
> screens + their components, DeductionService, caseEntities, and the
> generation-side whodunit cruft (the `caseFile`/suspects/culprit output schema
> and the `<player_deduction>` prompt injection) are gone — so the model no
> longer generates "culprit" framing. A separate **daily word-puzzle mode**
> (EvidenceBoard) still exists and is untouched, but the *story campaign* is all
> Under-Map. `src/data/caseBoard.js` remains only for save back-compat and for
> a couple of constants EvidenceBoard still imports.

---

## 2. The core gameplay loop (story campaign)

Each **chapter** has three subchapters: **A, B, C** (e.g. `001A`, `001B`, `001C`).

```
READ      Read the generated branching narrative (3 segments deep: opening →
          first choice → second choice). Player choices fork the story.
EXAMINE   Tap kind-colored "anomaly" phrases in the prose to COLLECT fragments
          onto the Under-Map.
CONNECT   (A & B beats) Descend into the Under-Map and draw connections between
          fragments. A connection that matches a known relation reveals a NODE
          (a truth about the hidden world). Then "Continue the descent" → next.
THEORY    (C beat = chapter climax) Commit a BELIEF about the hidden world —
          the chapter's decision is framed as competing interpretations. Review
          your evidence (read-only reference; tap a fragment to re-read its clue),
          pick the belief, seal it, then "Cross the threshold" → next chapter. The
          sealed belief steers the next chapter's generation. (The belief is the
          only choice; fragments are not staked/graded — see §8.)
```

Fragments are **cumulative** across the whole campaign and **recur as motifs**
(re-collecting one deepens it). The Under-Map visibly **assembles** over chapters
(a "map is taking shape" depth meter).

### Subchapter → beat routing
`src/utils/puzzleMode.js` `getPuzzleMode(caseNumber, isStoryMode)`:
- Story **A / B** → `PUZZLE_MODE.CONNECT` → route `UnderMap`
- Story **C** → `PUZZLE_MODE.THEORY` → route `Theory`
- Non-story (daily) → `PUZZLE_MODE.EVIDENCE` → route `Board` (EvidenceBoard)

---

## 3. The Under-Map system

**Model:** `src/data/underMap.js` — pure, immutable, fully tested
(`src/services/__tests__/underMap.test.js`). A campaign holds one Under-Map at
`progress.storyCampaign.underMap`.

Shape: `{ fragments, relations, latentRelations, connections, nodes, theories, foil, lastFoilClaimChapter, pendingProbeBonus, ... }` (see §8 for the economy/foil fields).
- **fragment**: `{ id, label, kind, detail, phrase, anomalous, seen, firstCaseNumber, lastCaseNumber, ... }`. `kind ∈ {symbol, place, person, phenomenon}`. `id = frag_<kind>_<label-slug>`. `phrase` is the verbatim prose substring the player taps.
- **relation**: `{ id, a, b, revelation }` — the discoverable connection *truth* (a/b are fragment ids; the model authors these by label, resolved to ids).
- **connection**: a player-made correct link. **node**: the revelation a connection unlocks.
- **theory**: `{ chapter, fragmentIds, interpretation, rejected, correct, grounded, at }` — the sealed C-beat belief. `correct` is tri-state (null = unproven, true = held, false = subverted); `rejected` is the competing readings the player turned away from; `grounded` is tri-state (did the player choose the reading the revealed truths supported? — drives resolution steering, see §8 "Evidence-grounded beliefs").
- **foil**: `{ belief, fromChapter, presence, name } | null` — "The Other Reader," a single evolving antagonist born from the rejected reading. `presence` (clamped [-3,3]) grows when a belief is subverted, recedes when it holds. **Wired end to end:** `TheoryScreen` seals `rejected` → `recordTheory` sets the creed → `resolveTheory` moves `presence` → `promptAssembly._buildOtherReaderSection` steers generation (presence-scaled) → the model names them (`foilName` → captured by `nameFoil`, pinned thereafter) → surfaced in the verdict banner, the Codex card, and the ending. Selectors `foil`/`foilPresence`/`foilIsManifest`/`nameFoil` in `underMap.js`.

Key helpers: `makeFragment`, `addFragments` (dedups by id; **re-collecting deepens a motif** — bumps `seen`), `addRelations` (resolves labels→ids, re-resolves as more fragments arrive; **console-DEBUGs when a relation is held latent** — a latent hold is the designed open loop, not a fault, and it fires on nearly every EXAMINE (twice, since `ingestSceneFragments` computes the map synchronously AND in the functional updater), so it must never be a `warn`), `connectFragments` (returns `{ map, revealed:{node}|null, valid, alreadyConnected }`), `recordTheory` (stores `grounded`). Selectors: `isMotif`, `motifCount`, `mapDepth` (share of relations drawn), `undiscoveredRelationCount`, plus mastery/economy selectors: `senseTier` (0-3 from truths drawn, thresholds `SENSE_TIER_THRESHOLDS=[3,8,15]`), `attunedPartners`, `missWhisper`, `foilThreadsAhead`, `pendingProbeBonus` (daily-stir probe bank, cap `MAX_PROBE_BONUS=2`: granted by `resolveDailyStir`, included in `probeBudgetFor`, consumed/zeroed by `recordDescent`). NOTE: the generation cache signature (`src/utils/underMapGeneration.js`) deliberately excludes `pendingProbeBonus` and `theory.grounded`, so economy/grounding changes never cause spurious regenerations.

**Screens:** `src/screens/UnderMapScreen.js` (CONNECT board — also opened freeform from the Desk), `src/screens/TheoryScreen.js` (C climax belief commit). `GameContext` exposes `ingestSceneFragments`, `connectUnderMap`, `recordUnderMapTheory` (takes `rejected` → seeds the foil), `resolveUnderMapBelief`, `nameUnderMapFoil`, `touchUnderMap`.

**EXAMINE wiring:** `CaseFileScreen` builds `examinableDetails` from `storyMeta.fragments` (those with a `phrase`) and merges them into the branching reader's per-segment `details`. `BranchingNarrativeReader` highlights fragment phrases (kind-colored ink) and, on tap, calls `onExamineFragment` → `ingestSceneFragments`. On narrative completion it backfills the opening's fragments so the CONNECT/THEORY beat always has material.

---

## 4. Story generation pipeline (Gemini 4 Helium + Nano Banana 3)

- **Service:** `src/services/storyGeneration/` — `generation.js` (orchestration), `promptAssembly.js` (prefix-stable XML prompt builder `buildHeliumPrompt`), `prompts.js` (static master prompt + 4 curated Marden voice exemplars + `BANNED_AI_NAMES` guard), `schemas.js` (strict JSON schemas with per-segment `visualBeat`), `validation.js` (parse + normalize + quality), `lazyBranching.js`, `personality.js`, `threads.js`, `storyArc.js`.
- **Visual pipeline:** `src/data/visualBible.js` (pure Pulp Noir Ink art bible, cast/location sheets, prompt compiler), `src/assets/comicAssets.js` (static `require(...)` registry for 36 bundled artworks in `assets/comic/`), `src/services/ComicPanelService.js` (just-in-time Nano Banana 3 panel generation with Expo SDK 57 `File`/`Directory` LRU disk cache — max 120 files / 25 MB, zero base64 in AsyncStorage — and instant location fallback).
- **Hook:** `src/hooks/useStoryGeneration.js` → `src/context/StoryContext.js` (`ensureStoryContent`) → `src/hooks/useStoryEngine.js`.
- **Proxy:** `proxy/api/gemini.js` (Vercel Edge function at `https://game-dev-tan.vercel.app/api/gemini`), supporting SSE text streaming on `gemini-helium`, `operation: 'generateImage'` on `gemini-nano-banana-3`, and legacy cache lifecycle ops. Configured via `GEMINI_PROXY_URL` (see `.env.example`).
- **Caching:** Gemini 4 Helium **automatic durable implicit prefix caching** (prefix-stable prompt layout: `<world_canon>` + `<style_exemplars>` + `<story_so_far>` chapters `1..N-1` stay byte-identical across subchapters `A→B→C→Layer-2`, earning the 95% read discount without explicit `cachedContents` RPCs) + in-memory `generatedCache` in `src/data/storyContent.js` + persisted `src/storage/generatedStoryStorage.js` (with fallback-overwrite + pruning).
- **Prose corpus:** 14 native Marden exemplars in `src/data/storyBible.js` (`EXAMPLE_PASSAGES` ×10, `EXTENDED_STYLE_GROUNDING` ×4), with 4 curated Marden exemplars (`CURATED_STYLE_EXEMPLARS`) sent per request, guarded by `promptCorpus.test.js`. `buildManyShotExamples()` stays retired (`''`).
- **Tiered thinking levels (`TASK_THINKING_LEVELS`):** `narrative: 'medium'`, `pathDecisions: 'medium'`, `layer2: 'low'`, `repair: 'low'`, `validation: 'low'`, `personality: 'minimal'`, `imageGen: 'minimal'`. No legacy sampling params are ever sent.

### Under-Map steers generation (`<under_map_state>`)
`promptAssembly.js` `_buildPlayerTheorySection(underMap, currentChapter)` builds a
block injected into the main narrative prompt AND the pathDecisions prompt. It
lists the player's **collected fragments (with kinds)**, **revealed nodes**, and
**sealed theory**, and instructs the model to:
1. Author at least one relation linking a NEW fragment to one the player ALREADY HOLDS (cross-chapter weaving).
2. Build the prose on truths the player has revealed.
3. Re-surface recurring motifs by reusing an earlier fragment's exact label.
4. **Resolve grounded beliefs causally**: if the sealed theory's `grounded` is true the resolution should normally HOLD; if false it should normally be SUBVERTED (mapping well must buy clarity).
5. **Belief lifecycle**: resolve a sealed belief within ~2 chapters; if one has gone unanswered ≥2 chapters (computed from `currentChapter`), the prompt escalates to "resolve it in THIS chapter".

The Under-Map is threaded in via `useStoryGeneration.js` (`underMapRef` →
`options.underMap` → `this.currentUnderMap` in generation.js).

Alongside it, `_buildOtherReaderSection(underMap)` injects a separate, presence-scaled
`<the_other_reader>` block (the foil — see §3) into both prompts.

**The Under-Map is also the dynamic CONSISTENCY spine.** `_buildContinuityAnchorSection`
(promptAssembly.js) injects the player's **revealed node truths** and **sealed
beliefs** (with their resolved status: held / subverted / unproven) into the
end-of-prompt `<continuity_anchors>` block as HARD "do not contradict" canon — the
high-attention position that counters long-context dilution.
This is distinct from `<under_map_state>` (a generative "weave this in" instruction).
Note: the old model-emitted `consistencyFacts` ledger is **retired** — it was
removed from the schemas (`schemas.js`), so the model no longer emits facts and the
path-keyed `consistencyFactsByPathKey` persistence in `validation.js`/`context.js`
is dead (kept only by `branchFacts.test.js`). The `ESTABLISHED FACTS` prompt
section now renders only the static `CONSISTENCY_RULES`; dynamic facts come from the
Under-Map canon above + `narrativeThreads` + the full realized story text.

### C-beat decisions are BELIEFS — and they are EVIDENCE-GROUNDED
`prompts.js` pathDecisions section frames the 9 path-specific C decisions as
competing **interpretations of the hidden world** (declarative beliefs like
*"Margot Perrin is guiding you in"* vs *"The symbol is a tracking lock"*), not
imperative actions.

**Evidence grounding (the puzzle→story causal link):** each pathDecision also
emits `groundedKey` ('A'|'B', required — which reading the player's REVEALED
truths better support) and per-option `evidence` (up to 2 short references to
revealed truths the reading leans on). The chain:
`schemas.js` (PATHDECISIONS_ONLY_SCHEMA) → `validation._convertDecisionFormat`
(carries `evidence` + `groundedKey`) → `storyDecision.decisionOptionsFrom`
(stamps per-option `grounded` tri-state so it survives route params) →
`TheoryScreen` (renders evidence echoes per belief: ◆ if it matches a revealed
node — `evidenceSurfaced`, blurred nodes vouch for nothing — ◇ "you never
surfaced this" otherwise; records `grounded` on the sealed theory) →
`_buildPlayerTheorySection` steers `beliefResolution` (grounded→hold,
ungrounded→subvert). **A player who maps more sees more at the THEORY beat and
earns clarity causally** — do not break this chain.

---

## 5. State, persistence, and CRITICAL invariants

- `src/hooks/usePersistence.js` owns `progress` (a `useState`) and `updateProgress`. **`updateProgress` supports a functional updater `updateProgress(prev => updates)` and auto-persists** (debounced AsyncStorage save). There is no separate manual save needed.
- `src/context/GameContext.js` is the hub (state + dispatch). `src/utils/gameLogic.js` `normalizeStoryCampaignShape` repairs/normalizes the campaign (incl. `underMap`, legacy `caseBoard`).

### ⚠️ Invariants you must not break (these caused real, hard bugs)

1. **Campaign advances MUST use functional `updateProgress(prev => …)`.** Object-merge writes against a closure `progress` clobber concurrent background-generation writes (this stranded the player at 001A). The advance helpers live in `src/utils/storyAdvance.js` (`advanceWithDecision`, `advanceSubchapter`) and are used by `useStoryEngine` (`applyPreDecision`, `selectDecision`, `selectDecisionBeforePuzzle`) and `GameContext.completeLogicPuzzle`. **Never** reintroduce a stale `saveStoredProgress({...progress})`.
2. **Advance is FORWARD-ONLY and derived from the completed case.** `completeLogicPuzzle` computes the next position from the *param* `caseNumber` (via `caseOrder`/`parseCaseNumber`), and only moves forward. This is robust to nav/campaign drift — do not re-add a `caseNumber === activeCaseNumber` hard guard that can permanently skip.
3. **The generated entry assembly must carry `fragments`/`relations`.** In `generation.js` the final `storyEntry` is built from a *field whitelist* — it must include `fragments` and `relations`, or the board never populates for generated chapters.
4. **EXAMINE needs verbatim, SHORT phrases.** A fragment's `phrase` must be a short (2-5 word) substring that appears character-for-character in the rendered prose, or the reader can't highlight it. The prompt enforces this; `validation.js` `_deriveFragmentsFromBranching` also derives fragments from the prose `details` (which the model fills reliably) as a fallback.

---

## 6. Repository map (the parts that matter)

```
src/
  navigation/AppNavigator.js     Stack routes. Story puzzle routes: UnderMap, Theory. Daily: Board.
  context/
    GameContext.js               State+dispatch hub; completeLogicPuzzle (advance), under-map actions
    StoryContext.js              ensureStoryContent + background generation
    AudioContext.js
  hooks/
    usePersistence.js            progress + updateProgress (functional, auto-save)
    useStoryEngine.js            decision/advance functions (functional)
    useStoryGeneration.js        Gemini generateForCase; threads the Under-Map into options
    useNavigationActions.js      screen navigation actions
  screens/
    CaseFileScreen.js            READ + EXAMINE; routes to the beat puzzle
    UnderMapScreen.js            CONNECT board (A/B gate + freeform from Desk)
    TheoryScreen.js              C climax: commit a belief
    EvidenceBoardScreen.js       DAILY word-puzzle (non-story). Still live.
    DeskScreen.js, StoryCampaignScreen.js, CaseSolvedScreen.js, ... (menus/meta)
  components/
    BranchingNarrativeReader.js  graphic-novel branching reader + inline EXAMINE + comic panels
    ComicPanelCard.js            bordered noir comic panel card + caption box + Under-Map glow
    ComicPanelLightbox.js        full-screen pinch/tap lightbox modal for comic artwork
  assets/
    comicAssets.js               static require() registries for 36 bundled comic artworks
  constants/gemini.js            THE model contract (gemini-helium, gemini-nano-banana-3, thinking levels)
  data/
    underMap.js                  Under-Map pure model (the spine)
    visualBible.js               pure Pulp Noir Ink style bible, cast/location sheets, panel prompt builder
    storyBible.js                Ray Coyle / Margot Perrin / Marden canon + BANNED_AI_NAMES + exemplars
    storyContent.js              getStoryEntry, generatedCache, path keys, parseCaseNumber, computeBranchPathKey
    storyNarrative.json          STATIC chapter-1A content (full 13-node branch tree + visualBeats + panelKeys). Only 001A.ROOT is authored; other keys are generated/cached.
    cases.js                     SEASON_ONE_CASES placeholders
    caseBoard.js                 LEGACY (retired alibi board) — kept only for save back-compat + EvidenceBoard constants
  utils/
    storyAdvance.js              pure advance helpers (advanceWithDecision/advanceSubchapter/caseOrder)
    storyDecision.js             resolveStoryDecision / decisionOptionsFrom (shared by CaseFile + Theory)
    puzzleMode.js                getPuzzleMode/getPuzzleRouteName (CONNECT/THEORY/EVIDENCE)
    gameLogic.js                 normalizeStoryCampaignShape, formatCaseNumber
  services/
    ComicPanelService.js         just-in-time Nano Banana 3 panel resolver + Expo FS LRU disk cache
    storyGeneration/             Gemini 4 Helium LLM pipeline (see §4)
  storage/                       AsyncStorage progress + generated-story persistence
assets/comic/                    36 bundled Pulp Noir Ink artworks (refs, screens, endings, locations, ch001a)
scripts/                         generate-comic-art.mjs (asset regen), smoke-test-gemini.mjs (live CLI smoke test)
proxy/                           Vercel Gemini proxy (Edge function: Helium text + Nano Banana 3 images)
docs/gemini_*.md                 Gemini API reference (caching/structured-output/thinking/etc.) — keep
```

---

## 7. Running, building, and testing

- **Run on device (Termux / Android, same-device Expo Go):**
  ```sh
  git pull origin <branch>
  npm install
  printf 'GEMINI_PROXY_URL=https://game-dev-tan.vercel.app/api/gemini\n' > .env   # .env is gitignored, so a pull never brings it
  npx expo start -c --localhost
  ```
  Then in Expo Go tap **Enter URL manually** and type `exp://127.0.0.1:8081`.
  - `--localhost` matters on Termux: the default `--host lan` advertises a LAN IP, which
    breaks when wifi is off or the interface isn't visible from the Termux namespace.
    Same-device Expo Go always reaches `127.0.0.1`. (`-m/--host`, `--lan`, `--localhost`,
    `--tunnel`, `-p/--port` are the relevant flags.)
  - There is no `adb` in Termux, so the CLI's `a` key / `npm run android` cannot launch
    Expo Go — open the `exp://` URL by hand.
  - The `-c` clears the bundler cache; needed after content/prompt changes.
  - Expo Go must be the **SDK 57** build (the current store build). Expo Go refuses
    to open a project whose SDK does not match it — that is what an
    "incompatible with this version of Expo Go" screen means.
  - ⚠️ **Two Termux-specific startup messages, both understood:**
    - *"It looks like you're trying to use TypeScript…"* — Expo globs the project for
      `**/*.@(ts|tsx)` (ignoring `node_modules` and `*.d.ts`,
      `TypeScriptProjectPrerequisite.js`). ONE stray `.ts` anywhere triggers it, and
      **declining does not proceed** — it raises a `CommandError` and the server
      exits. This project is pure JS, so either delete the stray file
      (`find . -path ./node_modules -prune -o -name '*.ts' -print`) or set
      `EXPO_NO_TYPESCRIPT_SETUP=1` in `.env` (verified: the server starts and serves
      a correct SDK 57 manifest even with a stray `.ts` present).
    - *"An unknown error occurred while installing React Native DevTools …
      reading 'arm64'"* — **cosmetic, ignore it.** Termux reports
      `process.platform === 'android'`, which is absent from the DevTools shell's
      platform table, so the lookup throws. `dev-middleware` logs it and continues
      (`createDevMiddleware.js`, the `fusebox_shell_preparation_attempt` /
      `unexpected_error` branch); Metro starts normally. There is no opt-out flag.
      The only thing lost is the RN DevTools debugger UI, which the game does not need.
  - A **fresh run** is required after generation/content changes (see the last bullet) —
    cached chapters replay the old prose.
- **Verified boot facts (run rather than reasoned):**
  - `npx expo export --platform android` (**5.1 MiB / 5.3 MB** Hermes bytecode, **18 MB** total export, 1,336 modules, 90 assets)
    and `npx expo export --platform web` (**3.3 MiB / 3.4 MB** JS bundle, **16 MB** total export, 970 modules, 87 assets)
    both bundle clean with zero warnings. That is the cheapest whole-graph check that every
    import resolves; run both after a broad refactor (also enforced by `.github/workflows/ci.yml`).
  - `npx expo-doctor` passes **21/21 checks** (`npm run doctor`).
  - Expo Go's bundled native modules are listed in `expo/bundledNativeModules.json`.
    `react-native-view-shot` (`5.1.0`) is **in** it (so `ShareCard` works in Expo Go;
    `lottie-react-native` was removed after Lottie stubs were replaced with native RN animations).
    `react-native-purchases` is **not** — see the lazy-import note below. `react-native-sse` /
    `react-native-confetti-cannon` are absent from the list because they are pure JS, which is fine.
  - ⚠️ **`extra` must OMIT unset values, never set them to `null`.** Expo's config
    normalization serializes a `null` inside `extra` as `{}` in the manifest it serves
    (confirmed by fetching the dev-server manifest; the same manifest shows
    `"staticConfigPath": {}`). `{}` is **truthy**, so every `extra.foo || null` read kept
    it: `LLMService` sent `X-App-Token: [object Object]` on every request, which would
    have 401'd **100% of generations** the day an operator set `APP_TOKEN` in Vercel, and
    a production build would have handed `Purchases.configure` a `{}` apiKey instead of
    falling back to the mock. `app.config.js` now builds `extra` through `optional()` +
    `compact()`; `LLMService`/`PurchaseService` additionally coerce to a non-empty string.
    Guarded by `appConfigExtra.test.js`. `AnalyticsService` already did this correctly
    (`typeof key === 'string'`) — copy that pattern for any new `extra` key.
  - ⚠️ **`react-native-purchases` is imported lazily** (`loadPurchases()` in
    `PurchaseService.js`) and must stay that way. Its module body runs
    `new NativeEventEmitter(NativeModules.RNPurchases)` at import time, and RN's
    constructor asserts non-null **when `Platform.OS === 'ios'`** — so a static import
    white-screened iOS Expo Go at boot before any game code ran. Android was unaffected
    because that invariant is iOS-only, which is why a Pixel playtest never caught it.
- **Cloud agents can run the RN Web UI and live model when the environment is configured.** Use Expo (`npx expo start -c`) for UI/manual testing and `npm run smoke-test` with `GEMINI_PROXY_URL` for live generation checks when a task needs end-to-end validation.
- Baseline automated verification still applies:
  - `npm test` (`npx jest`) — **two projects** (`jest.config.js`), currently **72 suites / 672 tests**:
    `logic` (babel-jest, node env, expo stubbed) covers `src/data|services|storage|utils/**/__tests__`;
    `ui` (`jest-expo` preset, no expo stub) covers `src/assets|components|screens|hooks|context|navigation/**/__tests__`
    (explicitly including `src/assets/` integrity suites and all 9 `src/screens/__tests__/` suites)
    and can actually MOUNT React Native components and resolve bundled asset `require()`s. A test's
    project is decided by its PATH, so a test that imports the RN module graph or bundled assets
    belongs under `assets/`, `hooks/`, `components/`, `screens/`, `context/` or `navigation/`.
    Use `npm run test:ci` (`jest --ci --coverage`) for project-wide coverage across `src/**/*.{js,jsx}`
    and `proxy/api/gemini.js` (**60.23% stmts / 48.05% branches / 63.62% funcs / 61.81% lines**).
    Note `react-test-renderer` (`19.2.3`, pinned to `react`) produces no
    layout, so anything driven by measured width (the reader's pagination) can't be asserted on rendered text.
  - Babel parse-check any RN file you edit: `node -e 'require("@babel/core").transformFileSync("<path>")'`.
- After changing generation/content, the player must start a **fresh** run (cached pre-change entries won't reflect changes).

---

## 8. Where we left off / open threads

**Working & verified on-device:** full loop A→B→C→next chapter; campaign advance (no 1C→1A reset); EXAMINE fragments appear and are tappable in generated chapters; belief-framed C climax; cross-chapter weaving + revealed-truth steering + recurring motifs + a "map is taking shape" depth meter.

**Belief payoff is SHIPPED (don't re-build it).** A sealed belief is borne out or subverted and accrues into the ending reached. The model emits `beliefResolution { resolvesChapter, correct, line }` (schema + `promptAssembly.js` prompt pressure to subvert); `CaseFileScreen` shows an in-scene verdict banner ("YOUR READING HELD TRUE / WAS SUBVERTED") and calls `onResolveBelief` → `resolveTheory`; `clarity()`/`endingVariant()` drive the 3-variant finale in `src/data/endings.js` (`EndingScreen`, `CodexScreen` worldview readout). The whole spine lives on `theory.correct`.

**READ-beat polish (shipped, in `BranchingNarrativeReader` + `TypewriterText`):** uncollected anomalies shimmer (a **backgroundColor** pulse — do NOT change it to `opacity`; opacity on a nested `<Text>` is a no-op in RN, which is why the first version never animated); a per-page "ANOMALIES SENSED n/m" meter ticks + flares a mote and stamps "PAGE FULLY SENSED"; the Under-Map bleeds violet/cyan through the page margins, deepening with `mapDepth`; an examine sting (`playSelect`); punctuation-aware "dramatic pacing" in the typewriter; a Playfair drop-cap on the scene opening. All honor `reducedMotion` (read from `GameContext`).

**Theory screen is read-only evidence + one decision (post-playtest).** The C-beat shows WHAT YOU UNCOVERED (truths) → YOUR EVIDENCE (fragments, **read-only**; tap to expand a clue) → WHAT DO YOU BELIEVE? (the lone decision, last/above SEAL). The old "stake your evidence" selection was a fake choice — `theory.fragmentIds` is recorded but never read by clarity/generation/foil — so it's gone; all fragments are recorded silently. The belief is the only thing the chapter answers.

**Verdict & echo presentation (post-playtest).** The belief verdict **stamps** onto the case file on arrival (`stampAnim`: scale-slam + haptic + slight tilt — held square, subverted askew) then rests compact, so the payoff feels earned without being a wall. The verdict shows kicker + your belief + a one-line summary; the echo is lean (the mapped-truth `nodeRef` only, de-duped) — neither previews the scene's own sentences anymore. The Under-Map constellation also de-emphasizes "inert" fragments (those in no still-unfound relation) so the connectable threads stay vivid.

**The Other Reader (foil) is SHIPPED end to end (Phases 1-5).** The Station-Eleven "Prophet" mirror: the reading the player rejects at a C-beat gets a champion who is vindicated each time the player is subverted, escalating from a rumor to a named, recurring antagonist, and paying off in the verdict banner / Codex / ending. See the `foil` entry in §3. **Unverified on-device** — it's LLM-driven; needs a playtest that deliberately seals-then-subverts a couple of beliefs to push `presence` to ≥2 and confirm the prompt yields a coherent recurring antagonist (not a generic thug) with a stable name.

**Perceived-latency / seamless generation (shipped).** The two gateways that used to
expose generation time — finishing the CONNECT beat and sealing a THEORY — are now hidden
behind cover the player is already spending:
- **Theory prefetch no longer self-clobbers.** `TheoryScreen` speculatively prefetches the
  next chapter for *each* candidate belief on mount (`prefetchTheoryBranches` →
  `prefetchNextChapterBranchesAfterC`, keyed by `underMapByOption` + a per-belief
  `underMapGenerationSignature`). Sealing calls `recordUnderMapTheory`, which mutates the
  campaign Under-Map (M0→M1) and re-renders the screen — which **re-fired the prefetch
  effect with a double-recorded map**, overwriting the correctly-signed prefetch so
  `crossThreshold`'s signature check missed and the player ate a full regen. The effect now
  bails when `sealed` (`if (sealed) return;`), so the pre-seal signature survives and the
  cross is an instant cache hit. This is THE fix for the post-seal wait.
- **Cross WAITS for the next chapter (no fallback flash).** `crossThreshold` `await`s
  `ensureStoryContent` (keyed to the sealed-belief map + `requireFreshUnderMap`) before
  navigating to `Sealed`. With the prefetch-clobber fix above this is usually an instant
  cache hit; the honest "Crossing…" hold on a cold cache is still preferable to navigating
  early and rendering placeholder/fallback prose (which an earlier decouple attempt did —
  reverted). NOTE: the real bottleneck is raw generation latency (~70s/scene, single slot),
  not gateway positioning — see the latency caveat below.
- **The CONNECT beat warms the next subchapter on open.** `UnderMapScreen` calls
  `prefetchAfterUnderMapReveal(gateCaseNumber, map)` on mount (not just on first reveal), so
  the whole connection-drawing puzzle is cover. Deduped; `handleContinue` already hits the
  cache without forcing a regen.
The cache-key contract these rely on lives in `src/utils/underMapGeneration.js`
(`underMapGenerationSignature`).

**GENERATION ECONOMY (measured on-device on historical 3.8 Flash baseline).** A single A-beat transition
generated the SAME scene THREE times in 51s and the player still waited 30s. Three
independent mechanisms, all now fixed and guarded by `generationSlotPriority.test.js`:
- **The A/B chain prefetch was unsigned.** `triggerPrefetchAfterBranchingComplete`
  passed an `underMap` but no `refreshKey`, and never wrote to
  `generatedUnderMapSignaturesRef`. Both halves were fatal to its own purpose: its
  generation key stayed the bare `NNNX_PATH` so a later signed prefetch could not
  dedupe onto it, and because no signature was recorded the freshness-gated read
  could never ACCEPT its output. Every A→B and B→C burned a full ~25s generation
  that was structurally unusable, while holding one of only two slots.
- **The wait queue was strictly FIFO**, so the player's blocking request sat behind
  speculative prefetches (5.2s of the 30s) — pure loss. `_releaseGenerationSlot` now
  drains a `isUserFacing` waiter first. (The flag already existed and only affected
  logging.) Do NOT "fix" this by raising `maxConcurrentGenerations`; 2 is the mobile
  ceiling. Ordering is the lever.
- **`forceRegenerate` skipped the post-wait existence re-check**, so a scene that
  landed 2ms before the slot was granted was refused unseen and a third full
  generation ran (25s of the 30s). What the gate actually needs is not "regenerate
  regardless" but "an entry written against at least this Under-Map state", so the
  signature is now stamped ONTO the stored entry (`storyEntry.underMapSignature` —
  it is a field whitelist, invariant §5.3) and the re-check asks that question. This
  also makes freshness survive a restart: it used to live only in a session-lifetime
  ref, so every reload regenerated scenes already on disk.
- ⚠️ **A canon-only signature (nodes/theories/foil, dropping fragments) was proposed
  and REJECTED after review.** During a gated descent `resolveReading` touches only
  nodes and connections, so canon and the full signature move in lockstep at exactly
  the CONNECT gate the split was meant to fix — it would have loosened a real guard
  and measured zero improvement. An empty map, however, genuinely constrains nothing,
  so the `'empty'` sentinel is now treated as "no freshness requirement" (it is
  truthy, and it is every gate in chapters 1-2).

**LATENCY REALITY (on-device, 2026-06-09):** the above only hides generation when the
generation FITS inside the cover window. On a Pixel 10 Pro a single scene took **~70s**
(measured historically on `gemini-3.5-flash`; `thinkingLevel: 'medium'`, ~84% cached prompt, ~3.9k completion
tokens; not yet re-measured on `gemini-helium`),
nearly all of it model *thinking* (TTFT). Cover windows (a CONNECT puzzle, a THEORY
deliberation) are ~20-40s — so the prefetch is *correct* (logs show all duplicate requests
dedupe onto one in-flight generation) but starts only ~1 beat ahead and **cannot fully cover
70s with 20-40s**. This is a hard ceiling while thinking stays at `medium` and lookahead stays
context-accurate (both deliberate product choices — keep prose quality, keep branching
coherence). Don't expect the gateway wait to vanish; expect it reduced and never *worse*.

What IS done within those choices: **`maxConcurrentGenerations` is now 2** (was 1). This
guarantees the urgent scene the player waits for always has a free slot instead of queuing
behind a speculative prefetch, and lets the two C-beat belief branches prewarm in PARALLEL
(`prefetchNextChapterBranchesAfterC` now fires `startOne('A')`/`startOne('B')` via
`Promise.allSettled`). To keep that safe, each belief prefetch is keyed by its Under-Map
signature `refreshKey` (`compactUnderMapSignature`), so a SEAL's `crossThreshold` generation
(same signature → same `generationKey`) **dedupes onto the in-flight prefetch** rather than
starting a duplicate that would fill the second slot. Do NOT raise concurrency above 2 on
mobile, and do NOT drop the prefetch `refreshKey` alignment or parallel speculation becomes a
self-block. The remaining levers (NOT taken, by choice): `thinkingLevel` `medium`→`low`
(`generation.js` ~475/531) for raw speed at a prose-quality cost; deeper-than-1-beat lookahead
for more cover at a branching-coherence cost.

**Read-back "THE CASE SO FAR" (shipped, in-reader paging).** Paging back used to dead-end at
page 1 of the current subchapter. Now `BranchingNarrativeReader` **prepends every PRIOR
subchapter's *realized* prose as read-only pages** (`historyPages`), so the left tap zone / `‹`
arrow flips continuously back through the earlier case — same paper, same flip, same `PAGE`
chrome (history pages show a `NN<letter> · EARLIER` stamp + a chapter label) — all the way to
the very start, and a floating **"RETURN TO NOW ››"** pill (shown only while `activePage <
liveStartIndex`) jumps back to the live page. Read-only pages are inert: `details: []`, no
typewriter, no EXAMINE, `isPageCompleted` forced true. The reader composes `allPages =
[...historyPages, ...pages]`; index-sensitive logic (clamps, arrows, choice scroll targets,
`PAGE` numbering = `index - liveStartIndex + 1`) is relative to `allPages`/`liveStartIndex`,
while completion detection still keys off the LIVE `pages`. It opens positioned on the live
page (`initialScrollIndex` + `getItemLayout`) and, if history arrives a beat late (async load),
a delta-shift effect preserves the page under the player instead of jumping. `CaseFileScreen`
assembles `caseHistory` **async** via `getStoryEntryAsync` (hydrates from persistent storage —
**no prior subchapter is skipped**, even on a freshly resumed session), reading each chapter at
the branch the player took (`computeBranchPathKey`), and passes it as the `history` prop. The
current subchapter stays owned by the live reader. (The earlier modal `CaseHistoryOverlay` was
replaced by this and deleted.) ⚠️ The assembly effect is keyed on a **stable string signature**
(`historyDepKey`), NOT on `storyCampaign.choiceHistory`/`branchingChoices` array refs — those
refs are recreated by `normalizeStoryCampaignShape` on EVERY campaign write (incl. an EXAMINE
Under-Map write), which used to rebuild `caseHistory` mid-read → `liveStartIndex` flips → the
reader jumps into an earlier subchapter and flickers. Keep that effect keyed on the signature.

**Evidence-grounded beliefs are SHIPPED (the puzzle→story causal link).** See §4
"C-beat decisions are BELIEFS". The headline: connecting more truths now literally
buys a better-informed THEORY choice (evidence echoes mark which readings the
player's own surfaced truths vouch for), and choosing the grounded reading steers
resolution toward HOLD (ungrounded → SUBVERT). `theory.grounded` is the spine.
**Unverified on-device** (LLM-driven): needs a playtest confirming the model sets
`groundedKey` sensibly and the echoes feel fair. Also added belief-lifecycle prompt
pressure (resolve within ~2 chapters; hard "resolve NOW" once stale).

**CONNECT is a mastery system (sense tiers), not a slot machine.** Shipped in
`underMap.js` + `UnderMapScreen`:
- **Misses teach (always):** a failed probe whispers honestly which of the two
  fragments still "hums" with an unfound thread (`missWhisper`) — a spent probe
  always buys information.
- **Sense tiers** (earned by total truths drawn, `SENSE_TIER_THRESHOLDS=[3,8,15]`):
  tier 1 ATTUNED — holding a fragment makes its still-hidden partners glimmer
  (`attunedPartners`); tier 2 THE MAP REMEMBERS — a missed probe involving a motif
  costs nothing; tier 3 DEEPSIGHT — first miss of each descent forgiven. A header
  line on the board names the current tier.
- **The daily stir pays the campaign:** resolving it banks +1 probe (cap 2) for the
  next gated descent (`pendingProbeBonus`), surfaced in the probe meter label.
- **Foil pressure on the board:** when presence ≥1, the footer shows "THE OTHER
  READER HAS MAPPED N THREADS YOU HAVEN'T" (`foilThreadsAhead` — honest, capped by
  what actually remains undiscovered).

**Finale/post-game is COMPLETE.** `TheoryScreen.crossThreshold`'s chapter-12 path now
calls `GameContext.markCampaignComplete` (sets `storyCampaign.completed/completedAt/
endingId`, marks 012C complete, clears `preDecision` so the ending can't be re-sealed)
before `navigation.replace('Ending')`. `DeskScreen` has a post-game state (file
CLOSED, "Revisit the ending" → `selectEnding` recomputed from the frozen map, wired in
`AppNavigator`). Restart-for-NG+ stays on `StoryCampaignScreen`.

**Retention hooks wired.** `src/services/dailyStirNotifications.js` (previously dead
code) is now wired in `GameContext`: the daily stir reminder, plus a one-shot
**unlock-verdict notification** at `nextStoryUnlockAt` ("The Under-Map has answered —
your reading is about to be tested"), cancelled when the lock is consumed early or the
campaign completes. Desk lock copy is now belief-framed ("The city answers in HH:MM:SS").
The THEORY cross has a diegetic `ThresholdHold` overlay (cycling lines) for the cold-cache wait.

**Ops floor:** `eas.json` exists (dev/preview/production profiles). The proxy supports
`REQUIRE_APP_TOKEN=true` (refuses to run open in production; logs a warning per-request
when running open). `src/services/ErrorReporting.js` captures uncaught errors +
unhandled rejections into a persisted AsyncStorage ring buffer (installed in `App.js`,
fed by `ErrorBoundary`); point it at Sentry when one is added. **Operator TODO (not in
repo):** set `APP_TOKEN` + `REQUIRE_APP_TOKEN=true` in Vercel, set EAS secrets
(`GEMINI_PROXY_URL`, `APP_TOKEN`), and add store metadata/privacy-policy URL before submission.

**Tension economy + open loops (shipped — "greatest game" pass, round 2).**
- **Probes are tight now:** `PROBE_BASE` is 2 (was 3). Misses whisper, so scarcity
  plays fair; the daily-stir +1 is meant to be coveted.
- **Latent (dangling) threads** — the mechanical open loop. `addRelations` no longer
  drops a relation whose endpoint isn't held: it's stored in `map.latentRelations`
  and **auto-promotes** to a real relation when the missing fragment arrives
  (`promoteLatentRelations`, called from both `addFragments` and `addRelations`).
  Selectors `latentThreadCount` / `latentFragmentIds`. The board draws a dashed stub
  trailing off latent fragments ("N threads dive deeper") and `<under_map_state>`
  lists hanging threads with the EXACT missing label so the model pays them off.
  The prompt also asks every A/B scene to author ONE dangling thread on purpose.
  This doubles as label-drift recovery (relations wait instead of dying).
- **Full-clear is celebrated, rare by design:** "CHAPTER MAPPED CLEAN" stamp in the
  descent summary when remaining===0.
- **Gate cadence starts early:** `FIRST_GATED_CHAPTER=3` with a 6h gate (chapters
  3-5), 12h from chapter 6 (`storyAdvance.js`). Chapters 1-2 binge-able. The prompt
  now instructs the verdict to land in the chapter's A-beat OPENING (the return reward).
- **Motif drift:** prompt asks for one line of changed meaning when a motif recurs.
- **THE QUAKE (ch 7):** `_buildPlayerTheorySection` injects a recontextualization
  instruction against the player's OLDEST motif at `currentChapter === 7` — reframe,
  never contradict, revealed node truths.

**Foil incursion + New Game+ (shipped).**
- **Incursion:** at presence ≥2, opening a gated descent lets the foil claim ONE
  still-hidden relation (`claimByFoil`, once per chapter via `lastFoilClaimChapter`):
  the connection appears in blood-red ink, its node blurred with `foilClaimed` +
  `foilReading` (their false reading). Reclaim = probe the pair and choose the TRUE
  reading — `resolveReading`'s upgrade path clears the claim and returns
  `reclaimed: true` ("RECLAIMED FROM THE OTHER READER" card). Wired:
  `GameContext.claimUnderMapByFoil` ← `UnderMapScreen` mount effect.
- **NG+:** restarting after a COMPLETED campaign (`enterStoryCampaign({reset:true})`)
  seeds the fresh map via `seedNewGamePlus` — the foil carries over named at
  presence 1 with `fromChapter: null`, which `_buildOtherReaderSection` renders as a
  prior-season reader ("they know how Ray reads"). `storyCampaign.ngPlus` counts runs.
  The presence ≤1 "keep unnamed" prompt clauses now defer to an existing name.
- **Re-read gate:** a reading the player blurs is locked for the rest of that descent
  (per-mount `blockedPairsRef` in `UnderMapScreen`) — "Re-read the scene, then return"
  is now mechanics, fused with the read-back pager.

**Identity & measurement (shipped).**
- **Share card:** `src/components/ShareCard.js` (react-native-view-shot + expo-sharing,
  both Expo Go-safe) renders the player's constellation + stats + latest belief +
  foil line to an image and opens the share sheet. Wired: Codex header SHARE link,
  Ending screen Share button.
- **Closing report:** `endings.closingReport(map, ending)` — deterministic case-file
  last page (each sealed belief + verdict, top motifs, the foil's last entry, final
  clarity), rendered on `EndingScreen`.
- **Analytics sink:** `AnalyticsService` now has an optional PostHog-compatible HTTP
  transport (no SDK dependency; batched; bounded buffer; silently local without
  `POSTHOG_API_KEY` — see `.env.example` / `app.config.js` extra). Funnel events wired:
  `examine_fragment`, `probe_miss`, `node_revealed`, `descent_complete`,
  `generation_wait` (real wait ms at both gateways), `theory_sealed` (with grounded),
  `belief_resolved`, `campaign_complete` (clarity), `foil_claim`, `ng_plus_start`,
  `share_card`, `notification_open` (via `installNotificationOpenListener`),
  `app_error` (ErrorReporting forwards). DescentHold/ThresholdHold cover the cold-cache
  waits diegetically at both gateways.
- **FTUE:** Tutorial now teaches whispers/sense tiers/daily-thread probe and frames
  the Other Reader. (5 steps.)

**Chapter-1 pre-bundling was evaluated and REJECTED:** generated 001B/001C content is
cached per `(caseNumber, pathKey)` but written to continue the player's REALIZED 001A
branch — bundling one continuation would break continuity for 8 of 9 paths (same
rationale as rejecting deeper lookahead). First-session cover instead relies on
prefetch-at-second-choice (already in place) + the DescentHold. Season 2 scaffolding:
`docs/SEASON_2_ARCHITECTURE.md`.

**MODEL UPGRADE + END-TO-END SWEEP (historical pass — model later upgraded to Gemini 4 Helium below).**

- **Model (at that pass):** `gemini-3.8-flash` everywhere behind `src/constants/gemini.js`
  (subsequently upgraded to `gemini-helium` — see §1 and the 2026-12-26 overhaul below).
  API surface moved `v1alpha` → `v1beta`; a model id persisted by an older build is
  overridden at `init()`; `maxOutputTokens` is omitted when unset and clamped to 65,536;
  multi-part candidates are joined instead of taking part[0]; permanent 4xx are no longer
  retried; 429 is honoured; the SSE read has an overall deadline.
- **Prompts, per Gemini 3.x+ guidance:** chain-of-thought scaffolding and self-critique
  checklists removed (thinking does that work now), instructions moved after bulk context,
  consistent XML delimiters, and the same rule stated once instead of four times.
  Redundancy actively degrades these models.
- **The evidence-grounded belief chain was inert and is repaired.** The pathDecisions
  merge rebuilt each decision from a literal that dropped `groundedKey`, so every belief
  reached the Theory screen ungrounded. Do not reintroduce a hand-rolled merge there;
  it must go through `_convertDecisionFormat`.
- **The repair pass no longer eats data.** `_fixContent` regenerates against a schema
  with no `pathDecisions` and, on a C beat, none of the Under-Map fields; whatever the
  in-force schema cannot re-emit is carried across in `preservedAcrossRepair`, and the
  canonical narrative is rebuilt (`ensureCanonicalNarrative`) instead of being stored empty.
- **Rewards are earned, not granted.** The Desk's daily-stir card only opens the board;
  the +1 probe and the days-mapped streak are paid by drawing a true reading on the
  FREEFORM board or by solving the daily word puzzle. Settling deepens the drifted
  fragment (`seen` + 1), which moves the generation signature, so it must never happen
  inside a gated A/B descent - that would invalidate the prefetch the descent exists to cover.
- **Restarts are real restarts.** `storyGenerationService.resetGeneratedContent()` drops
  the AsyncStorage keys, `storyContent`'s in-memory `generatedCache`, the service's
  `generatedStory` mirror and the chapter-start prefix caches. Called from
  `usePersistence.clearProgress` and from `enterStoryCampaign({reset:true})`. Clearing
  storage alone replayed the previous run's prose.
- **Under-Map model:** the fragment cap is soft for load-bearing fragments (an evicted
  endpoint used to orphan a relation forever, capping depth below 100%); the label
  resolver prefers the newest fragment carrying a label; New Game+ keeps the player's
  streak record; a carried-over foil keeps `fromChapter: null`; the empty-signature
  sentinel actually fires.
- **`intro` is rendered.** Nine path-specific climax framings a chapter were generated,
  validated, persisted and shown nowhere. The Theory screen renders it above the readings.
- **Prompt corpus:** see §4 (many-shot retired, native exemplars in). The chapter beat
  types, the revelation gradient, a subtext example and two schema field examples were
  still describing the retired whodunit and are rewritten to the Under-Map design.
  `tempoModifier` (was `wordCountModifier`) selects a pacing note; it never multiplied a
  word count, since segment length is fixed at 380-420 by the schema.
- **Second pass (the game itself).** The audit's game-quality, CONNECT/THEORY and
  rest-of-app dimensions turned up loop-level defects that are now fixed: ATTUNED
  named the exact partner for free (it glimmers a superset that narrows by tier —
  `attunedGlimmer`); the Desk board was unmetered, so the campaign puzzle could be
  brute-forced from the Desk (it meters under `FREEFORM_DESCENT_KEY`); the probe
  budget was recomputed per mount while the used count was persisted, so re-reading
  shrank it (frozen into `descent.probeBudget`); `mapDepth` counted blurred and
  foil-claimed connections as drawn; blurred readings were rendered nowhere; the
  gate countdown returned the literal string "Unlocking soon" forever, in two
  copies of one helper. Also: notifications are opt-in (`settings.notificationsEnabled`),
  the ending is revisited by its recorded id (`selectEndingById`), and the
  chapter-12 belief now counts as a half vote toward the ending it was previously
  unable to affect. **Descents are stored per key** (`underMap.descents`, keyed by
  gate case number or `FREEFORM_DESCENT_KEY`) — with one slot, opening the Desk's
  board mid-gate refunded the gated descent's probes. `campaignSimulation.test.js`
  walks a whole run through the model in call order, which is where a change that
  is locally right but breaks the sequence now shows up.
- **Tests (at that pass): 316, two projects.** New: `geminiModelContract`, `promptCorpus`,
  `storyEntryShape`, `rewardWiring`, `campaignAdvanceInvariants`, `proxyHandler`
  (which RUNS the real proxy handler rather than grepping it), `normalizeStoryCampaign`,
  `BranchingNarrativeReader` (the first test that mounts a component), plus additions
  to `underMap`, `endings`, `storyDecision`, `storyAdvance`, `promptCorpus`,
  `validation.deriveFragments`, `playerTheoryPrompt`, `underMapGenerationSignature`.

**MEMORY-CHAIN AUDIT (historical follow-up pass).** A dedicated audit of "does chapter 12 still
know what I did in chapter 1?" found the promise was NOT being kept. All fixed, all
guarded by `lateChapterMemory.test.js`, which builds a real chapter-12 prompt from a
full-season state and asserts on the sentinels that come out:
- **The canon block carried a window, not the canon.** `<continuity_anchors>` heads
  itself "Immutable canon — do not contradict" and carried the newest 8 truths and 3
  beliefs, so chapters 1-8's beliefs were outside it entirely. Limits are now
  `ANCHOR_NODE_LIMIT`/`ANCHOR_BELIEF_LIMIT` (40/12), sized to hold a whole season
  (~4k chars against a 1M window), arc-scoped truths guaranteed.
- **Chapter 1 was the first thing pruned.** It is stored under pathKey `ROOT`, and
  `'AABBA…'.startsWith('ROOT')` is false, so the opening scored 0 from the on-path
  bonus against a never-prune threshold of 500 — the lowest-scored entry in the save.
  `generatedStoryStorage` treats ROOT as the prefix it is.
- **`narrativeThreads` never reached the extractor.** The field is REQUIRED by the
  output schema and persisted on every entry, but all four `previousChapters.push`
  whitelists in `context.js` dropped it, so the structured-thread branch (its stated
  first priority) was dead and 100% of threads came from a regex over prose — no
  urgency, no dueChapter, nothing ever CRITICAL. Also fixed the regex's ungrouped
  alternation, which was yielding bare stubs like "Jack promised".
- **The consequences block reported a template.** `constants.js` ships a whodunit-era
  `001C` entry that was consulted BEFORE derivation, so every run asserted "Jack chose
  the methodical, evidence-focused approach" whatever the player sealed. Derivation now
  runs first, off `choiceHistory.optionTitle/optionFocus`; the templates are fallbacks.
  ONGOING EFFECTS also sliced the FIRST five of a chapter-ordered list (frozen on
  chapters 1-2 forever) and the phrasing was built for imperative titles.
- **The climax call had no record of the run.** `pathDecisions` authors the nine
  competing readings and starts a fresh conversation with no story text (correct — that
  is the recitation guard), but it also had no anchors, so it could offer a reading the
  story contradicted five chapters back. It gets `<continuity_anchors>` now.
- **The generative block was recency-only.** `<under_map_state>` offered the newest 6
  truths and only `theories[0]`, so from ~ch3 the material a scene was BUILT ON was
  always last chapter's, and a belief that slipped its window became unresolvable.
  Truths lead with arc-scoped (`THEORY_TRUTH_LIMIT`); older unanswered beliefs are
  listed with the `resolvesChapter` they need.
- **A restart could be grounded on the previous run.** `resetGeneratedContent` cleared
  the local key maps but not `llmService.caches`, whose keys are deterministic and live
  16h — so a restart in that window repeating the same choices generated on top of run
  one's prose. It deletes the `story_static_`/`story_chStart_` caches it owns.
- **The CONNECT gate served stale scenes.** `ensureStoryContent` honours a cached scene
  unless the caller ASKS for freshness; the A/B gates passed the map without asking, so
  a descent could reveal two truths and be handed a scene written before they existed.
- **Unresolved beliefs counted for nothing.** `beliefResolution` is optional with no
  floor and `clarity()` drops an unproven belief from numerator AND denominator. The
  half-vote that rescued the ch-12 belief now covers every untested one (via `grounded`).
  The anchor block also said "let the world test it" about beliefs years overdue, which
  contradicted the instruction to close them.
- **The verdict could land on the wrong belief.** `_normalizeBeliefResolution` snapped an
  unmatched chapter to `theories[0]`; with two outstanding that is a coin flip, and the
  prompt now asks for the OVERDUE one. It snaps only when unambiguous, else drops.
- **Tests (at that pass): 401.** New: `generationSlotPriority` (the slot economy + the three
  fixes below), `notificationsExpoGo` (pins the lazy expo-notifications import),
  `audioController.expoAudio` (pins the expo-audio migration),
  `absoluteFillContract` (guards the removed `StyleSheet.absoluteFillObject`),
  `appConfigExtra` (the `extra` null-→-`{}` manifest contract), `lateChapterMemory`, `threadLedger`,
  `decisionConsequences.derivation`, plus additions to `continuityAnchorUnderMap`,
  `playerTheoryPrompt`, `endings`, `generatedStoryStorage.prune`,
  `validation.deriveFragments`.

**EXPO SDK 54 → 57 UPGRADE (historical pass).** Expo Go ships SDK 57 and refuses to open
an SDK 54 project, so the project moved rather than pinning an old client.
`expo` 54.0.30→57.0.19 (later aligned to `~57.0.34`), `react-native` 0.81.5→0.86.3, `react`/`react-dom` 19.1→19.2.3,
`@react-native-community/netinfo` 11→12, `react-native-view-shot` 4→5, every `expo-*`
to its SDK 57 pin. Verified (at that pass): 377 tests green, `expo export --platform android` bundles
clean with zero warnings, `expo-doctor` 21/21, dev server advertises `exposdk:57.0.0`.
- **`expo-av` was REMOVED from the SDK** (its npm `latest`, 16.0.8, is an SDK 54 build).
  All audio moved to **`expo-audio`**, which differs in SHAPE, not just names — the
  mapping is documented at the top of `src/hooks/useAudioController.js` and pinned by
  `src/hooks/__tests__/audioController.expoAudio.test.js`. The traps: `volume`/`loop`/
  `playing` are synchronous PROPERTIES (not `await set*Async`); there is **no `stop()`**
  (use `pause()`); there is **no `replayAsync()`** (use `await seekTo(0)` then `play()`);
  release is `remove()`. `setAudioModeAsync` is a top-level export and its fields were
  renamed (`allowsRecordingIOS`→`allowsRecording`, `staysActiveInBackground`→
  `shouldPlayInBackground`, `playsInSilentModeIOS`→`playsInSilentMode`) — the old names
  are accepted and IGNORED, which silently mutes the game behind the iOS silent switch.
  The hook swallows player errors (audio is non-critical), so every one of these fails
  SILENTLY rather than crashing.
- **`createAudioPlayer` is synchronous**, so two pieces of machinery that existed only
  to manage async loads are gone: the in-flight promise-dedup map in `useAudioController`,
  and the `cancelled` flag in `CaseFileScreen` that guarded a real leak (cleanup running
  before the sound handle existed). That race is now structurally impossible — do not
  reintroduce an async create there.
- **`@expo/vector-icons` was never declared as a dependency.** It resolved only because
  `expo` hoisted it in SDK 54; SDK 57 does not. 15 files import it, including most
  top-level screens, so this was a hard boot failure that 365 green tests sailed past.
  It is the reason `npx expo export` belongs in the verification loop: it is the only
  check that exercises the whole module graph the way the device does.
- RN 0.86 moved its Jest preset to `@react-native/jest-preset`, now a devDependency.
- Checked and needing NO change: `netinfo` v12 keeps `fetch`/`addEventListener`;
  `react-native-view-shot` v5 explicitly preserves `ref.current.capture()`;
  `react-native-sse` still exposes the private `_xhr` that `LLMService` watches, and
  RN 0.86's `XMLHttpRequest` still dispatches `loadend` (the SSE end-of-stream guard).
- ⚠️ **`StyleSheet.absoluteFillObject` was DELETED in RN 0.85.** Only `absoluteFill`
  remains (zero occurrences of the old name in the whole published 0.86.3 package).
  This repo spread it into 39 overlay styles across 22 files, and `{...undefined}` is
  legal JS that yields `{}` — so Metro, Babel, both Jest projects and `expo export`
  were ALL silent while every overlay lost `position/top/right/bottom/left` and became
  an in-flow flex child (the CONNECT node-reveal card, the DescentHold/ThresholdHold
  covers, an input-blocking scrim). All 39 now use `absoluteFill`, guarded by
  `absoluteFillContract.test.js`.
- ⚠️ **`player.remove()` is NOT teardown.** expo-audio's `AudioModule.kt` defines
  `Function("remove") { players.remove(player.id) }` — registry bookkeeping only. It
  neither stops playback nor frees the native ExoPlayer. The real teardown is
  `pause()` → `remove()` → `release()`, in that order (releasing first strands the
  registry entry). Without it the Case File ambient bed looped under every later
  screen, and since that effect is keyed on `[ambienceVolume]`, every drag of the
  Settings slider leaked another copy.
- ⚠️ **`player.playing` is ExoPlayer's `isPlaying`, which is FALSE while buffering.**
  Guarding a stop on it let a fast screen change skip the pause, so the bed faded up
  under the next screen and looped there. `stopLoop`/`stopAll` now pause
  unconditionally (harmless on an idle player) and `startLoop` plays unconditionally
  (`play()` is idempotent — it sets playWhenReady, it does not seek).
- ⚠️ **`interruptionMode` must be passed explicitly** (`'duckOthers'`). Unset, Android
  takes exclusive focus: a notification chime PAUSES the music and ambience outright
  instead of dipping them, and launching the game hard-stops the player's own music.
- ⚠️ **RN 0.85 defaults every `<Text>` to `overflow: 'hidden'`**
  (`defaultTextToOverflowHidden`, on by default; `Text.js` prepends
  `styles.default`). That clips `textShadow` glows to the text box — the neon
  Under-Map look. Because RN *prepends*, an app-level `overflow: 'visible'` wins; the
  18 glow styles with `textShadowRadius >= 6` now set it. Do NOT blanket-apply this:
  View styles like `nodeCard` use `overflow: 'hidden'` deliberately.
- The `expo-audio` config plugin defaults to `recordAudioAndroid: true` and
  `enableBackgroundPlayback: true`, which put a **Microphone** permission on the store
  listing for a game that never records. It is configured off in `app.config.js`.
- ⚠️ **`expo-notifications` must be imported LAZILY** (`getNotifications()` in
  `src/services/dailyStirNotifications.js`) and must stay that way. Importing it AT
  ALL red-screens the app at boot in Expo Go on Android — "[runtime not ready]",
  before a pixel renders. The throw is nowhere near anything this game calls: it is a
  module-scope SIDE EFFECT. `DevicePushTokenAutoRegistration.fx.js` registers a global
  push-token subscription when it loads (`addPushTokenListener(...)` at ~line 78,
  guarded only by the native module existing), `index.js` re-exports from that module,
  and `addPushTokenListener` calls `warnOfExpoGoPushUsage()`, which throws on Android
  in Expo Go because remote push left Expo Go in SDK 53. So the game crashed over a
  push feature it never uses. Deferring the require keeps that module from evaluating
  at startup; in Expo Go on Android the service reports `notificationsAvailable()`
  false and every entry point degrades to the silent no-op it already had for a denied
  permission (the reminder and unlock verdict are lost, the game is not). A
  development build has no such restriction. Guarded by `notificationsExpoGo.test.js`,
  which makes the module throw on require and asserts the service still imports.
  (An earlier pass recorded the OPPOSITE conclusion here — that this was checked and
  fine — by verifying only that the GAME calls none of the four throwing functions,
  and never checking whether expo-notifications calls them itself at import. It does.)
- **Unverified on device:** the audio migration is behavioral. Listen for the desk/board/
  narrative music beds, the rain/lamp ambience, the page-flip SFX and the Settings volume
  sliders actually taking effect.

**OPS: a 401 from the proxy means APP_TOKEN mismatch, nothing else.** The proxy
returns 401 for exactly one reason — `APP_TOKEN` is set on the Vercel deployment and
the token the client sent did not match (`proxy/api/gemini.js`: `if (appToken) { if
(providedToken !== appToken) 401 }`). It hits EVERY path identically (SSE stream,
`createCache`, cache lifecycle), so the logs look like an outage while the real fix is
one line of config: `APP_TOKEN=<value>` in `.env` (reaching the app through
`app.config.js` → `extra.appToken`), or the matching EAS secret for a build. All five
proxy request sites already attach `X-App-Token` when it is set — the code was never
the problem. ⚠️ **A Vercel env var marked Sensitive cannot be read back** — not by
`vercel env ls`, `vercel env pull`, or the dashboard. `vercel env pull` happily writes
`APP_TOKEN=""` for one, and an empty value is OMITTED from `extra` by `optional()`, so
the app sends no header and the 401 looks identical to never having configured it. The
only fix for a lost token is to ROTATE it (`vercel env rm` + `vercel env add` for BOTH
production and preview) and then **redeploy** — Vercel injects env vars at deploy time,
so changing the setting alone leaves the running deployment on the old value. `applicationError` in `LLMService` now prints that remedy once per
session on any 401/403 instead of leaving a bare "Unauthorized" in the log.

**Open / candidate next work:**
- **On-device playtest of the whole sweep above** — it is all LLM- and feel-dependent:
  does Gemini 4 Helium (`gemini-helium`) hold the prose register with the native corpus, is the latency envelope
  different, do the rewritten beat types read as the Under-Map rather than a procedural.
- **On-device playtest of the new loop mechanics** (all code-complete but LLM/feel-dependent): evidence echoes + groundedKey fairness at a C-beat; sense-tier pacing (do tiers land ~ch2/ch4/ch7?); the unlock-verdict notification firing on a real device; the post-game Desk after finishing chapter 12.
- **Tune cross-chapter weaving strength.** The model is *instructed* to link new fragments to earlier ones; it's LLM-driven, so verify on device whether links actually recur and feel meaningful. If weak, increase prompt pressure or add a deterministic "seed an earlier fragment into each scene" step. (The new `addRelations` console warning makes dropped/unresolved relations visible.)
- **Generation length.** Scenes generate ~600-650 words (below the 900 minimum; expansion is disabled for speed). Revisit if quality/length needs to rise.
- **Legacy cleanup (optional):** the retired `consistencyFacts` ledger still has
  inert plumbing in `context.js`/`validation.js`/`decisionConsequences.js` (the model
  emits none, so every branch is a no-op). Its test file is gone; the two live tests
  in it moved to `StoryGenerationService.pathContext.test.js`. Removing the plumbing
  touches the generation hot path for no player-visible gain, so it was left marked
  rather than deleted.
- **Legacy cleanup (optional):** `caseBoard.js` and the `GameContext` case-board actions are retired but kept for save back-compat; `EvidenceBoardScreen`/daily mode is independent. Remove only with intent.

**GEMINI 4 HELIUM + GRAPHIC-NOVEL OVERHAUL (2026-12-26).** End-to-end rebuild across all 12 chapters and every screen:
- **Anti-AI-Cliché Name Overhaul:** All player-facing canon names replaced to remove overused AI clichés (`Jack Halloway` → **Ray Coyle**, `Victoria Blackwell` → **Margot Perrin**, `Ashport` → **Marden**, `Murphy's Bar` → **Tully's Bar**, `Harmon Exchange` / `Acheron` → **Fulton Exchange**, `Brineglass` → **Cantwell Viaduct**, `Sentinel Library` → **Marden Records Annex**, `Marco` → **Benny**, `Nadia Prine` → **Mona Prine**, `Renata Voss` → **Renata Novak**, `Kessel Row` → **Tanner Row**). `BANNED_AI_NAMES` in `src/data/storyBible.js` is injected into the master system prompt so Gemini never names generated NPCs or locations with clichés (`Vance`, `Voss`, `Thorne`, `Elara`, `Ashport`, `Oakhaven`, etc.).
- **Gemini 4 Helium (`gemini-helium`) + Nano Banana 3 (`gemini-nano-banana-3`):**
  - Migrated `src/constants/gemini.js`, `src/services/LLMService.js`, and `proxy/api/gemini.js` to `gemini-helium` (text/narrative/art direction) and `gemini-nano-banana-3` (`operation: 'generateImage'` with multi-reference inline images, `responseModalities: ['IMAGE']`, `imageConfig`).
  - Replaced explicit `cachedContents` RPCs on Gemini 4 Helium with prefix-stable prompt layout (`buildHeliumPrompt` in `promptAssembly.js`) to hit Helium's 95%-discounted automatic durable implicit prefix cache.
  - Added tiered `TASK_THINKING_LEVELS` (`narrative: 'medium'`, `pathDecisions: 'medium'`, `layer2: 'low'`, `repair: 'low'`, `validation: 'low'`, `personality: 'minimal'`, `imageGen: 'minimal'`).
  - Added `visualBeat` to every branching prose node in `schemas.js`, `lazyBranching.js`, `validation.js`, and `storyNarrative.json` (all 13 nodes of `001A`).
- **Pulp Noir Ink Graphic-Novel Visual System:**
  - Generated and bundled 36 zero-text Pulp Noir Ink + Under-Map Bleed illustrations under `assets/comic/` (4 master reference sheets, 8 key screen covers/headers/verdicts, 4 endings, 7 Marden location establishing panels, 13 full Chapter 001A panels), registered statically in `src/assets/comicAssets.js`.
  - Built `src/data/visualBible.js`, `src/services/ComicPanelService.js` (Expo SDK 57 `File`/`Directory` LRU disk cache, 120 files / 25 MB cap, in-flight promise dedup, instant bundled 001A + location fallback), `src/components/ComicPanelCard.js`, and `src/components/ComicPanelLightbox.js`.
  - Upgraded `BranchingNarrativeReader.js` (dedicated `PAGE_TYPES.PANEL` opening each segment, corner panel toggle on prose pages, read-back history thumbnails, `PAGE_TYPES.LOADING` with retry UI for Layer-2) and all 14+ game screens (`Splash`, `Prologue`, `Desk`, `Sealed`, `CaseFile`, `UnderMap`, `Theory`, `Ending`, `EndingGallery`, `Codex`, `ChapterSelect`, `Archive`, `StoryCampaign`, `Stats`, `Settings`, `Tutorial`, `Menu`, `StoryGenerationOverlay`, `ErrorBoundary`).
- **12-Chapter Gameplay & State Fixes:**
  - Removed forced chapter lock timers by default (`settings.dailyPacingEnabled: false`, opt-in toggle in Settings); unlocked continuous 12-chapter playthroughs while keeping `fullUnlock` bypass intact.
  - Fixed `removeTheory` / `retractUnderMapTheory` for lossless Theory Reconsider (zero stale foil/theory mutation), 0-fragment Theory sealing, and `matchingActiveCase` guard.
  - Fixed freeform Desk Under-Map probe deadlock via `descentStateFor(map, FREEFORM_DESCENT_KEY, { dayKey, chapter })` auto-refresh on new day or chapter.
  - Fixed `StatsScreen` scroll clipping + excluded `foilClaimed` nodes from confirmed revelations, fixed `StoryGenerationOverlay` undefined fonts/styles, fixed `ErrorBoundary` `COLORS.textPrimary`, fixed Settings Reset Alert confirmation & `__DEV__` gating, wired `checkNightReaderAchievement`, and fixed non-fallback chapters overwriting stale fallback entries regardless of clock skew.
  - Fixed `proxy/api/gemini.js` + `LLMService.js` `generateImage` response payload, exported `confirmedNodes`/`latentRelations`/`motifFragments` from `src/data/underMap.js`, and included `.slice(-12)` ongoing choice effects in `<chapter_plan>`.
- **Asset Cleanup, Dependency Hygiene & CI Verification (current state):**
  - Replaced all 10 silent audio stubs with real atmospheric noir MP3s (pruned 22 orphan MP3 stubs), regenerated flagship comic art & branding icons, pruned unused fonts/wordlists/icons, subpath-imported Google Fonts and `MaterialCommunityIcons`.
  - Aligned all SDK 57 packages (`npx expo-doctor` **21/21 passed**), explicitly declared `expo-constants`, pinned `react-test-renderer` to `19.2.3`, pruned unused dependencies (`lottie-react-native`, `@lottiefiles/dotlottie-react`, `@react-native-community/slider`, `expo-status-bar`, `ajv`, `chokidar`, `fs-extra`, `lamejs`, `patch-package`, `pngjs`), and added `test:ci`, `smoke-test`, and `doctor` npm scripts.
  - Added store-ready iOS config (`ios.infoPlist.ITSAppUsesNonExemptEncryption: false`, `ios.requireFullScreen: true`), `'expo-notifications'` plugin in `app.config.js`, cleaned dead `.txt` extension from `metro.config.js`, wired `src/assets/**/__tests__/` and `src/screens/__tests__/` + project-wide `collectCoverageFrom` into `jest.config.js`, and added `.github/workflows/ci.yml`.
  - Added `scripts/generate-comic-art.mjs` and `scripts/smoke-test-gemini.mjs`.
  - **Verified:** `npm run doctor` (`npx expo-doctor`) **21/21 passed**; `npm run test:ci` (`jest --ci --coverage`) **72/72 suites (672/672 tests)** green across `logic` and `ui` (including `src/assets/__tests__/` [`audioIntegrity.test.js`, `comicAssets.test.js`] and all 9 `src/screens/__tests__/` suites, 0 failures/timeouts); project-wide coverage across `src/**/*.{js,jsx}` + `proxy/api/gemini.js`: **60.23% stmts / 48.05% branches / 63.62% funcs / 61.81% lines** (`src/screens/`: 82.02% lines; `proxy/api/gemini.js`: 84.86% lines); `npx expo export --platform android` (**5.1 MiB / 5.3 MB** Hermes bundle, **18 MB** total, 1,336 modules, 90 assets) and `--platform web` (**3.3 MiB / 3.4 MB** JS bundle, **16 MB** total, 970 modules, 87 assets) both bundle clean with zero warnings.

**Diagnostics:** the `[ADV]`/`[FRAG]`/`[EXAMINE]` console logs used to debug the reset and fragment flow have been removed.
