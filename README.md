# Color Shelf

A small phone app for checking the color bottle shelf and building the order list.

- **The app** is `index.html`, hosted for free on GitHub Pages.
- **The data** (references, names, swatches, order quantities) lives in a Google Sheet that stays private to you.
- **The bridge** between them is a short Google Apps Script (`apps-script/Code.gs`) attached to that Sheet.

Nobody needs an account to use the app: anyone with the link can open it, count and copy the order.
Only share the link with people you trust, since anyone who has it can change the order.

**Privacy:** nothing in this repo contains your Google account details. The script's web address (pasted into `index.html`) is a random ID, not your email, and it can only do what `Code.gs` does with the color list. The script is limited to the one Sheet it's attached to (`@OnlyCurrentDoc`), so it can't read your other files.

---

## One-time setup (about 15 minutes)

### 1. Create the Sheet and add the script

1. Go to [sheets.new](https://sheets.new) to create an empty Google Sheet. Name it, for example, **Color Shelf data**.
2. In the Sheet's menu, choose **Extensions → Apps Script**.
3. Delete everything in the editor, paste the whole content of `apps-script/Code.gs`, and click **Save** (the disk icon).
4. In the toolbar, pick **setup** in the function dropdown, then click **Run**.
   - Google asks you to authorize: choose your account. If you see "Google hasn't verified this app", click **Advanced → Go to … (unsafe)**. It's your own script, so this is expected.
   - When it finishes, go back to the Sheet: a **Colors** tab now holds your 42 references and the current order.

### 2. Publish the script as a web app

1. In the Apps Script editor, click **Deploy → New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone
4. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

### 3. Connect the app to it

1. In this GitHub repo, open `index.html` and click the pencil icon to edit it.
2. Find this line near the top of the script:
   ```js
   const API = 'PASTE_YOUR_SCRIPT_URL_HERE';
   ```
   Replace `PASTE_YOUR_SCRIPT_URL_HERE` with the URL you copied (keep the quotes).
3. Click **Commit changes**.

### 4. Turn on GitHub Pages

1. In the repo, go to **Settings → Pages**.
2. Under "Build and deployment", set **Source: Deploy from a branch**, **Branch: main**, folder **/ (root)**, and **Save**.
3. After a minute, the page shows your app's address, like `https://YOUR-NAME.github.io/color-shelf/`.

**On your phone:** open that address and use **Share → Add to Home Screen** (iPhone) or **⋮ → Add to Home screen** (Android) so it opens like an app.

---

## Day to day

- **Use the app** to tap + / − on what needs ordering, then open **Order list → Copy list** and paste it into your message.
- **Clear order** resets every quantity to 0 for the next round.
- **Open the Sheet** whenever you want to fix names or add many references at once. Just keep the header row (`id, series, name, hex, order, pos, updated`) as it is. For new rows, fill `id` with the reference in lowercase without spaces (e.g. `sc120`).
- **Undo a mistake:** in the Sheet, **File → Version history** shows every earlier state.

## What the status line means

The line under the title tells you what the app is doing:

- **⟳ Loading**: the app is fetching the latest list. Placeholder cards show and nothing can be changed until fresh numbers arrive, so you never edit an out-of-date count. This also happens when you come back to the app after more than a minute away.
- **⚠ Still connecting…**: the Sheet hasn't answered after 10 seconds (or there's no signal). Tap **Try again**.
- **⟳ Saving…** → **✓ Saved**: your change is on its way, then stored in the Sheet.
- **⚠ Offline · 2 changes waiting**: no signal. Keep going; cards with an amber dot haven't been sent yet and go out by themselves when the signal is back.

## If something goes wrong

- **"Can't reach the list right now"** usually means no signal. Your taps are kept and sent when the connection comes back.
- **"Not saved: Missing column …"** means a header in the Sheet was renamed or deleted. Put it back.
- **Changed `Code.gs` later?** Use **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. This keeps the same URL, so the app needs no change. (Creating a *new* deployment gives a new URL that you'd have to paste into `index.html` again.)

## Speed

The script keeps a short-lived copy of the list (up to 2 minutes) so most loads don't need to read the Sheet. The copy is replaced on every change made in the app, and dropped automatically when someone edits the Sheet by hand, so the app never shows older data than the Sheet. (Deleting or inserting whole rows by hand can take up to 2 minutes to show.)

The first load after the script has been idle for a while is slower (Google has to start it up); that's what the Loading screen covers.

## Cost and maintenance

Free. Google runs the script and stores the Sheet; GitHub hosts the page. There's no server to keep alive, and nothing goes to sleep when unused. The only dependency is the Google account that deployed the script: use an account that will stay around (e.g. a shared work account).
