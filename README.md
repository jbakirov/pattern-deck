# Pattern Deck

Flashcards for the coding-interview problems you've solved. Each card asks you to recall the
**pattern**, the **key insight** and the **complexity**. You grade yourself, and a
spaced-repetition scheduler (SM-2, as in Anki) decides when you see the card again.

It is a Progressive Web App: plain HTML/CSS/JS, no build step and no dependencies.
It runs offline from your iPhone's Home Screen.

## Run it locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

To try it on your iPhone over Wi-Fi, open `http://<your-mac-ip>:8000` in Safari. Over plain
HTTP the app works, but offline mode (the service worker) is off. For the real thing, deploy it.

## Put it on your iPhone

1. Host the folder on any static HTTPS host, for example **GitHub Pages**: push this folder
   to a repo, then Settings → Pages → deploy from branch. Netlify and Cloudflare Pages also work.
2. Open the URL in **Safari** → Share → **Add to Home Screen**.
3. Always open it from the Home Screen icon. That copy has its own storage and works offline.

After changing files, bump `VERSION` in `sw.js` so phones download the new version.
It shows up the next time the app is opened.

## Where the data lives

All data is in **IndexedDB on the device**. There is no server and no account.

- `cards`: one record per problem
- `reviews`: one record per grading (used for the streak, heatmap and weak spots)
- Preferences (theme, session size) are in `localStorage`.

Deleting the Home Screen app deletes its data, so use **Settings → Export backup**
now and then. On iOS it opens the share sheet, so you can save to Files or iCloud Drive.

## Import format

**Settings → Import** accepts either a backup file or a plain list of problems:

```json
[
  {
    "number": 3,
    "url": "https://example.com/problems/longest-substring-without-repeating-characters/",
    "title": "Longest Substring Without Repeating Characters",
    "slug": "longest-substring-without-repeating-characters",
    "difficulty": "Medium",
    "patterns": ["Sliding Window", "Hash Map"],
    "statement": "Given a string s, find the length of the longest substring without repeating characters.",
    "example": "s = \"abcabcbb\" → 3",
    "insight": "Grow the right edge; on a repeat, jump left past the char's last seen index.",
    "code": "def lengthOfLongestSubstring(s): ...",
    "language": "python",
    "time": "O(n)",
    "space": "O(min(n, Σ))",
    "gotcha": "Forgot the >= left check."
  }
]
```

- Only `number` (or `slug`) is required; everything else is optional.
- Common export field names also work: `questionFrontendId`, `titleSlug`, `topicTags: [{ "name": … }]`, and `tags`.
- `url` is any link to the problem; it becomes the card's **Open problem** link.
- Cards are matched by problem number. Re-importing **fills in or updates** fields but never
  blanks out what you wrote, merges patterns, and keeps your review schedule.
- New cards without a schedule are due today.

`data/catalog.json` is an optional offline list of `{ number, title, slug, difficulty }` used to
auto-fill the Add screen when you type a problem number. It ships empty.

## Files

```
index.html            app shell
manifest.webmanifest  PWA manifest (name, icons, standalone display)
sw.js                 service worker (offline cache)
css/app.css           styles; light and dark themes via CSS variables
js/app.js             hash router + tab bar
js/db.js              IndexedDB access
js/srs.js             spaced-repetition scheduling
js/data.js            import / export / merge
js/views/*.js         Today, Review, Add/Edit, Library, Settings
tools/make-icons.py   regenerates icons/*.png
```

Review shortcuts on a keyboard: `Space` flips, `H` shows a hint, `1–4` grade, `Esc` exits.
On the phone: tap or swipe up to flip; on the answer side, swipe right for Good and left for Again.
