# En-Trama Studio

A desktop organizer for research. Save text, links, images, videos and files while you browse, link them on canvases, and write the conclusion they lead to. It keeps everything on your computer, has no accounts, and is available in English and Spanish.

## Run it

Needs Node.js 22.12 or later.

```bash
npm ci
npm run desktop   # the desktop app
npm run dev       # the interface alone, at http://localhost:3000
```

## Check it

```bash
npm run lint          # types
npm test              # saving, backups, recovery, files and the browser link
npm run build && npm run test:desktop   # drives the real desktop app
CHROME=/path/to/chrome-for-testing npm run test:browser   # saves from a real browser into the app
```

## Make the installers

| Command | Result | Where it must run |
| --- | --- | --- |
| `npm run dist:win` | Microsoft Store package (`.appx`) | Windows 10 or later |
| `npm run dist:win:test` | Ordinary `.exe` installer, for testing | Windows |
| `npm run dist:mac` | `.dmg` | macOS |

`.github/workflows/desktop.yml` makes all of them. Start it from the Actions tab.

**Microsoft Store.** `dist:win` needs three environment variables, copied exactly from Partner Center > Product identity: `STORE_IDENTITY_NAME`, `STORE_PUBLISHER` and `STORE_PUBLISHER_NAME`. Microsoft signs the package, so no certificate is needed. See [STORE.md](STORE.md) for the listing text.

**Mac.** Signing needs an Apple Developer account. Without the secrets named in the workflow, the `.dmg` is unsigned and only suits testing.

## Where the work is saved

| System | Folder |
| --- | --- |
| Windows | `Documents\En-Trama Studio` |
| Mac | `~/Library/Application Support/en-trama-studio/Workspace` |

`workspace.json` is the live file. `Files` holds added documents and pictures. `Inbox` holds browser items until the workspace file has them. `Browser extension` is the copy that Chrome or Edge loads. `Backups` keeps the last 14 daily copies and the last 10 made before an import or sample change. A photo added at full size keeps its original there, and the pages show a WebP copy of at most 1440 pixels across. If the live file cannot be read, the app renames it to `unreadable-…`, opens the newest good backup and says so.

To move from the older browser version: export there from Settings, then import here.

## Code

```text
app/page.tsx          screens
app/globals.css       all styling; colours are variables at the top
components/canvas.tsx      canvases: linking, filters, folding, the overview
components/cords.tsx       the cords and knots of the canvas, after the Andean quipu
components/sources.tsx     the list of sources from Ecuador (addresses in lib/ecuador.ts)
components/conclusion.tsx  weighing evidence, writing the answer, saving the document
components/thumbs.tsx    a reference's thumbnail, and groups of them
components/library.tsx   the library views (Desk, Sheet, Shelves, List) and the thumbnail options
lib/storage.ts        loading, saving and checking a workspace
lib/board.ts          where items sit on a canvas, how it is filtered and arranged, and rules for links and evidence
lib/capture.ts        browser items, dropped files and pasted text
electron/             window, security rules, workspace (store.js), files (files.js), space on the disk (space.js), browser link (browser-link.js)
build/icons.js        redraws every icon, and the mark in the extension, from build/mark.json
extension/            Chrome and Edge extension
supabase/             database draft for possible future sync; not used
```

## Pieces

A piece is an artwork in progress: one sheet that gathers pictures, sounds, words, notes and a palette. A sound tied to a picture plays when the picture's button is pressed. The sheet is saved as a PNG, or as one HTML page that holds its pictures and sounds and plays them in any browser.

```text
components/pieces.tsx   the list of pieces and the sheet
lib/piece.ts            sizes, places, arranging, and how cords run
lib/piece-css.ts        the four looks; the app and every saved board use this same text
lib/sound.ts            loudness of a sound, and `playable`, which a saved page carries as text
lib/colours.ts          the palette, taken from the pictures
lib/film.ts             which links are videos, and the address of each site's player
lib/save-board.ts       the PNG and the HTML page
lib/example-piece.ts    the example, with pictures made with AI and sounds made with code
lib/browser-files.ts    added files, when the interface runs in a web browser
```

Videos from YouTube, Vimeo, Instagram and TikTok open in the site's own player, over the sheet, only after play is pressed. `electron/main.js` lists the allowed players and sends the app's address as the referrer, which YouTube requires. In a page opened straight from a file YouTube refuses to play, so there it opens in a new tab.

Pieces are stored as canvases with a `piece` field, new in version 1.8.0.

## The browser extension

The extension shows a **Save to En-Trama** button beside selected text. Right-click saves links, images, videos and pages, and Alt+Shift+S saves the selection or the page. Its popup can instead save every selection automatically, or do nothing. Text fields are always skipped.

It talks to the app over `127.0.0.1` (port 47615, 47616 or 47617). The app answers only its own extension, which it knows by the `Origin` that the browser writes. When the app is closed, the extension keeps the items and sends them later.

**Before publishing it** to the Chrome Web Store and Edge Add-ons: remove `key` from the uploaded `manifest.json`, then add the IDs that the stores assign to `EXTENSIONS` in `electron/browser-link.js`.

## Thumbnails

`lib/thumbnails.ts` looks for references without a picture and asks `electron/thumbnails.js` for one: first the picture the site offers for link previews (`og:image`), then a screenshot of the page taken in a hidden window. PDF and video files get a picture of their first page or a still. Pictures are shrunk and kept in the Files folder.

The visits use a separate in-memory session: no cookies or sign-ins, no permissions, no downloads, no pop-ups, and requests to `localhost`, `.local` names and private IP addresses are refused. Settings can turn them off, and each reference's dialog can choose another picture.

## The tutorial

Nine steps in a separate practice workspace (`?walkthrough=1`), started from the sidebar, the first-run panel or Settings. `lib/lesson.ts` decides the current step from the practice data, `app/tutorial.ts` highlights the next control, and `components/field-note.tsx` is the sample web page. It never writes to `workspace.json`. Progress is kept in the app's own profile.

`components/art.tsx` shows the pictures in `public/art/`. The sample items about Guayaquil and Galápagos are in `lib/showcase-data.ts`, with pictures in `public/art/ecuador/`. `public/art/samples/` stays for libraries that still hold the older samples. `components/wall.tsx` draws the light on Overview from the hour of the computer; `public/art/plaster.jpg` is its wall.
