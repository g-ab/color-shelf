# Color Shelf — maintainer notes

For whoever changes this app (people or AI assistants). Staff-facing docs are in `README.md`.

## How it fits together

- **App:** `index.html`, one self-contained page (HTML, CSS, JS; no build step, no dependencies), plus `fonts/`. Served by GitHub Pages.
- **Publishing:** `.github/workflows/publish.yml` ("Publish app") publishes on every push to `main` (Settings → Pages → Source: **GitHub Actions**). It can also be run by hand from Actions → Publish app → Run workflow. The older "Deploy from a branch" publisher stopped picking up commits for a while, which is why this workflow exists. After a push, check that the run is green before telling anyone it's live.
- Phones keep a copy of the page for a few minutes. To see a fresh copy, add `?v=<anything>` to the URL; a home-screen icon may need to be removed and added again.
- **Data:** a private Google Sheet, tab **Colors**, one row per color. A **By level** tab (made by `buildByLevelTab()`) shows the shelf as a grid per level, read live from Colors, with foldable levels. A **Feedback** tab (`date, name, suggestion, done`) collects suggestions sent from the app; the script creates it on the first one. The `done` column is for whoever reads them.
- **Bridge:** `apps-script/Code.gs`, a Google Apps Script bound to that Sheet and deployed as a web app (*Execute as: Me*, *Who has access: Anyone*). The app calls its `/exec` URL, set in the `const API = '…'` line in `index.html`.
- Nobody needs an account to use the app. Anyone with the link can change the order, so the link is shared with staff only.

## Things that live outside this repo (easy to break)

- **Changing `Code.gs`** means pasting it into the Sheet's **Extensions → Apps Script** and redeploying with **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. That keeps the same URL. Creating a *new* deployment gives a new URL, which disconnects the app until `API` in `index.html` is updated.
- **Never run `setup()` again** on a Sheet that has data; it refuses, by design.
- The script carries `@OnlyCurrentDoc`, so Google only grants it access to its own Sheet. Keep it.
- It runs under the Google account that deployed it. If that account goes away, the app stops working.

## The Sheet contract

Header row, in any column order: `id, series, name, hex, order, pos, updated`, plus `level, row, cell`. The script finds columns by name; a missing required one makes every call fail with "Missing column …". `level`, `row` and `cell` are optional to the script and added automatically (`ensureLocCols`) the first time they're written.

- `id`: stable key, the series in lowercase without spaces (`sc046`). Rows with an empty `id` are ignored.
- `series`: shown as is (`SC046`). `name`: optional. `hex`: `#rrggbb`. `order`: integer ≥ 0.
- **Location:** `level` (whole number ≥ 1), `row` (`A` = back, `B` = front), `cell` (whole number ≥ 1), shown as a code like **L1-A6**. One color per cell: the script refuses a taken cell ("L1-A6 is already taken by SC034"). There is no fixed number of cells per row.
- **Row order in the Sheet:** `sortColors()` keeps the Colors tab sorted by level → row → cell (then `pos`); it runs after add, restore, and location changes. New rows are appended at the bottom first, which is why the tab drifted out of order before Dec 21.
- `pos`: fallback order only, for colors without a location. The Shelf tab sorts by level → row (A before B) → cell. (The Order list sorts by series number.)
- `updated`: written by the script.
- Text typed in the app is stored as plain text; a leading `= + - @` is escaped so it never becomes a formula.

## API (`Code.gs`)

- `GET` → `{ok, items:[{id, series, name, hex, order, pos}]}`
- `POST` body (sent as `text/plain` JSON, to avoid a CORS preflight): `{action:'update', id, fields}`, `{action:'add', fields, after}` (fields may include `level, row, cell`), `{action:'move', id, after}` (no longer used by the app), `{action:'delete', id}`, `{action:'restore', item:{id, series, name, hex, order, level, row, cell}, after}` (Undo of a removal: same id, same spot), `{action:'clearAll'}`, `{action:'feedback', message, name}` (appends to the Feedback tab, returns `{ok:true}` only). `after` is the id of the color it should follow, or `''` for first on the shelf; `add` without `after` appends at the end. Both renumber `pos` 1..n. A series that already exists (ignoring case, spaces and dashes) is refused on add and on rename. Each returns the full list, or `{ok:false, error}`.
- One-time and maintenance functions, run from the Apps Script editor: `setup()` (first install), `addLocations()` (Dec 18: fills level/row/cell for the original 42 from the `LAYOUT` constant; refuses to run if any level is already filled), `buildByLevelTab()` (rebuild the By level tab; run again if a new level or a cell number above 10 is added).
- Writes run under `LockService`.
- **Cache:** `CacheService` keeps the GET response for up to 120 s (`CACHE_KEY`, `CACHE_SECONDS`). Every write replaces it, and the simple trigger `onEdit` drops it when someone edits the Sheet by hand. Inserting or deleting whole rows by hand doesn't fire `onEdit`, so those can take up to 2 minutes to show.

## App behaviour worth keeping (and why)

- **Locked while loading.** On open, and when the app returns after more than 60 s in the background, it shows placeholder cards and disables every control until fresh data arrives. The app never shows a cached list. This is deliberate: tapping + on an out-of-date number would overwrite someone else's change. Don't "speed it up" by showing a stored copy first.
- After 10 s with no answer, or straight away with no signal, it shows **Still connecting… / Try again**.
- **Status line** under the title: `Loading` → idle count; `Saving…` → `Saved` (2 s) → idle; `Offline · N changes waiting`, with an amber dot on unsent cards.
- **Writes:** quantity taps are debounced (600 ms) per color, then sent one at a time through a queue. With no signal they stay queued and retry every 8 s and on the browser's `online` event. Background refreshes every 15 s are skipped while anything is unsent.
- No redraw while someone is typing a number or the edit dialog is open.
- **Search** ignores case, spaces, dashes, accents and leading zeros (`sc 46` finds `SC046`).
- **Location replaces After/Before.** The color window has **Location: Level · Row (A · back / B · front) · Cell**, all required; a taken cell is refused in the app and in the script. Placing a color = typing its location; the list order follows from it. No hint text under the fields (the owner asked for none). Series numbers are stored in capitals without spaces (`sc 120` → `SC120`).
- **List by level:** cards are grouped under sticky **Level N** headers (no count beside them: the owner asked for none), row A before B; colors without a location sit under **No location yet** at the end. Tapping a header folds/unfolds that level; folded levels are remembered on the phone (`localStorage`, `colorShelfFolded`). While searching there are no level headers (the owner found them too prominent) and every match shows, ranked by `rank()`: exact series or code, then `46`/`sc46` → SC046, then starts-with, then name, then series or name containing it, then location code containing it; ties go by series number (shelf order when the search is a location code like `l2`). Card look (owner's choices): SC number in Inter Medium 17 px, 5 px above the location line, 8 px corners on cards and steppers. Each card shows its code (**L1-A6**) and the name, if any; no "Tap to add name" placeholder.
- **Windows pin the page:** every dialog opens through `openDlg()`, which pins the body (`body.noscroll`, `position:fixed` at the current scroll) so iOS can't scroll the list behind; the last window to close restores the scroll position. On phones the backdrop of the full-screen windows is solid, so nothing shows through.
- **Full-screen windows on phones:** the add/edit and suggestion windows take the whole screen under 600 px, sized to `visualViewport` (CSS vars `--vvh`, `--vvt`) so the keyboard never hides anything. The window itself never scrolls (`overflow:hidden`): only its `.dbody` (the fields) does, with `overscroll-behavior:contain`, so a swipe in the text box can't move the window or the page. The text box has no resize handle.
- **Search** also matches location codes (`l1-a6`, `L1A6`).
- **Ask for an improvement:** the round message-bubble button next to the title opens a form: the suggestion and **Your name**, both required: **Send** stays greyed out until both are filled in (and the script refuses a suggestion without text or a name). The name is remembered on that phone (`localStorage`, key `colorShelfName`) so it's filled in next time. An ✕ close button at the top right (id `fbCancel`), **Send** alone at the bottom. It's sent straight away, not through the write queue; with no signal it shows an error and keeps the text.
- **Color window header:** title, then **⋯** right beside it (edit only), and an **✕** close button at the top right (id `fCancel`); the bottom row has only **Save**.
- **Removing a color is protected.** The edit window's **⋯** button (next to the "Edit color" title) opens a menu with **Remove color** → a confirmation ("Remove SC005 · Ochre?") → removed, with **Undo** for 8 s that restores the same id, name, swatch, quantity and shelf spot. Undo does not put the card back on screen straight away: the status line shows `Restoring SC005…` and the card reappears, already in its spot, when the Sheet confirms (an instant local insert briefly showed it in the wrong place). History: on Dec 8 colors were deleted by mistake with no confirmation and had to be recovered from the Sheet's version history; deleting was then turned off, and brought back in this guarded form at the owner's request. Keep both the confirmation and the Undo.
- **Clearing one color:** the red ✕ badge on the card's top-left, with Undo for 5 s. **Clear order** asks for confirmation.
- **Font:** Inter, self-hosted in `fonts/` (latin + latin-ext subsets, variable weight, from `@fontsource-variable/inter`; licence in `fonts/OFL.txt`). Keep it local rather than Google Fonts: no extra server on the first load. The latin file is preloaded; latin-ext only downloads when a name needs those characters.
- Everything from the Sheet goes into the page escaped or as `textContent`.

## Testing changes

The workspace usually can't reach Google, so test against a stand-in:
- Run `Code.gs` in Node with small fakes for `SpreadsheetApp`, `CacheService`, `LockService`, `ContentService` and `Utilities`, behind a local HTTP server.
- Route `https://script.google.com/**` to it from Playwright, with a phone-sized viewport.
- Cover: a slow open (3 s and 12 s), no signal on open (Try again), losing signal mid-count (queue and dots, then sent), two pages seeing each other's changes, and a hand edit in the Sheet clearing the cache.
