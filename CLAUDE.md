# Color Shelf — maintainer notes

For whoever changes this app (people or AI assistants). Staff-facing docs are in `README.md`.

## How it fits together

- **App:** `index.html`, one self-contained page (HTML, CSS, JS; no build step, no dependencies), plus `fonts/`. Served by GitHub Pages.
- **Publishing:** `.github/workflows/publish.yml` ("Publish app") publishes on every push to `main` (Settings → Pages → Source: **GitHub Actions**). It can also be run by hand from Actions → Publish app → Run workflow. The older "Deploy from a branch" publisher stopped picking up commits for a while, which is why this workflow exists. After a push, check that the run is green before telling anyone it's live.
- Phones keep a copy of the page for a few minutes. To see a fresh copy, add `?v=<anything>` to the URL; a home-screen icon may need to be removed and added again.
- **Data:** a private Google Sheet, tab **Colors**, one row per color. A **Feedback** tab (`date, name, suggestion, done`) collects suggestions sent from the app; the script creates it on the first one. The `done` column is for whoever reads them.
- **Bridge:** `apps-script/Code.gs`, a Google Apps Script bound to that Sheet and deployed as a web app (*Execute as: Me*, *Who has access: Anyone*). The app calls its `/exec` URL, set in the `const API = '…'` line in `index.html`.
- Nobody needs an account to use the app. Anyone with the link can change the order, so the link is shared with staff only.

## Things that live outside this repo (easy to break)

- **Changing `Code.gs`** means pasting it into the Sheet's **Extensions → Apps Script** and redeploying with **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. That keeps the same URL. Creating a *new* deployment gives a new URL, which disconnects the app until `API` in `index.html` is updated.
- **Never run `setup()` again** on a Sheet that has data; it refuses, by design.
- The script carries `@OnlyCurrentDoc`, so Google only grants it access to its own Sheet. Keep it.
- It runs under the Google account that deployed it. If that account goes away, the app stops working.

## The Sheet contract

Header row, in any column order: `id, series, name, hex, order, pos, updated`. The script finds columns by name, and a missing one makes every call fail with "Missing column …".

- `id`: stable key, the series in lowercase without spaces (`sc046`). Rows with an empty `id` are ignored.
- `series`: shown as is (`SC046`). `name`: optional. `hex`: `#rrggbb`. `order`: integer ≥ 0.
- `pos`: shelf order on the Shelf tab (the Order list sorts by series number).
- `updated`: written by the script.
- Text typed in the app is stored as plain text; a leading `= + - @` is escaped so it never becomes a formula.

## API (`Code.gs`)

- `GET` → `{ok, items:[{id, series, name, hex, order, pos}]}`
- `POST` body (sent as `text/plain` JSON, to avoid a CORS preflight): `{action:'update', id, fields}`, `{action:'add', fields, after}`, `{action:'move', id, after}`, `{action:'delete', id}`, `{action:'restore', item:{id, series, name, hex, order}, after}` (Undo of a removal: same id, same spot), `{action:'clearAll'}`, `{action:'feedback', message, name}` (appends to the Feedback tab, returns `{ok:true}` only). `after` is the id of the color it should follow, or `''` for first on the shelf; `add` without `after` appends at the end. Both renumber `pos` 1..n. A series that already exists (ignoring case, spaces and dashes) is refused on add and on rename. Each returns the full list, or `{ok:false, error}`.
- Writes run under `LockService`.
- **Cache:** `CacheService` keeps the GET response for up to 120 s (`CACHE_KEY`, `CACHE_SECONDS`). Every write replaces it, and the simple trigger `onEdit` drops it when someone edits the Sheet by hand. Inserting or deleting whole rows by hand doesn't fire `onEdit`, so those can take up to 2 minutes to show.

## App behaviour worth keeping (and why)

- **Locked while loading.** On open, and when the app returns after more than 60 s in the background, it shows placeholder cards and disables every control until fresh data arrives. The app never shows a cached list. This is deliberate: tapping + on an out-of-date number would overwrite someone else's change. Don't "speed it up" by showing a stored copy first.
- After 10 s with no answer, or straight away with no signal, it shows **Still connecting… / Try again**.
- **Status line** under the title: `Loading` → idle count; `Saving…` → `Saved` (2 s) → idle; `Offline · N changes waiting`, with an amber dot on unsent cards.
- **Writes:** quantity taps are debounced (600 ms) per color, then sent one at a time through a queue. With no signal they stay queued and retry every 8 s and on the browser's `online` event. Background refreshes every 15 s are skipped while anything is unsent.
- No redraw while someone is typing a number or the edit dialog is open.
- **Search** ignores case, spaces, dashes, accents and leading zeros (`sc 46` finds `SC046`).
- **Adding and placing colors:** the color window asks **Where does it go on the shelf?** with *After / Before* + a color, and, once a color is picked, a hint underneath ("It will sit between SC046 and SC051."); nothing shows before that. The app turns that into `after` (the id to follow, `''` for first). For a new color the color is **required** ("Choose a color…"); Save is refused until one is picked, so colors never land at the end by accident. Editing shows the current spot (after its neighbour, or before the next one if it's first) and can move it. Series numbers are stored in capitals without spaces (`sc 120` → `SC120`).
- **Ask for an improvement:** the round message-bubble button next to the title opens a form: the suggestion and **Your name**, both required (the script refuses a suggestion without a name). The name is remembered on that phone (`localStorage`, key `colorShelfName`) so it's filled in next time. Cancel / Send. It's sent straight away, not through the write queue; with no signal it shows an error and keeps the text.
- **Removing a color is protected.** The edit window's **⋯** button (next to the "Edit color" title) opens a menu with **Remove color** → a confirmation ("Remove SC005 · Ochre?") → removed, with **Undo** for 8 s that restores the same id, name, swatch, quantity and shelf spot. Undo does not put the card back on screen straight away: the status line shows `Restoring SC005…` and the card reappears, already in its spot, when the Sheet confirms (an instant local insert briefly showed it in the wrong place). History: on Dec 8 colors were deleted by mistake with no confirmation and had to be recovered from the Sheet's version history; deleting was then turned off, and brought back in this guarded form at the owner's request. Keep both the confirmation and the Undo.
- **Clearing one color:** the red ✕ badge on the card's top-left, with Undo for 5 s. **Clear order** asks for confirmation.
- **Font:** Inter, self-hosted in `fonts/` (latin + latin-ext subsets, variable weight, from `@fontsource-variable/inter`; licence in `fonts/OFL.txt`). Keep it local rather than Google Fonts: no extra server on the first load. The latin file is preloaded; latin-ext only downloads when a name needs those characters.
- Everything from the Sheet goes into the page escaped or as `textContent`.

## Testing changes

The workspace usually can't reach Google, so test against a stand-in:
- Run `Code.gs` in Node with small fakes for `SpreadsheetApp`, `CacheService`, `LockService`, `ContentService` and `Utilities`, behind a local HTTP server.
- Route `https://script.google.com/**` to it from Playwright, with a phone-sized viewport.
- Cover: a slow open (3 s and 12 s), no signal on open (Try again), losing signal mid-count (queue and dots, then sent), two pages seeing each other's changes, and a hand edit in the Sheet clearing the cache.
