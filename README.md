# obdbuddy.app

The website for OBDbuddy, a small round dash pod that reads a car through its OBD port and shows the data as faces you choose.

Live at https://obdbuddy.app

## What's here

| File | What it is |
| --- | --- |
| `index.html` | The page, with its styles inline |
| `assets/face.js` | Draws the faces as SVG (the pod's face templates, ported), and lists the layouts and values |
| `assets/drive.js` | The simulated drive, the Launch run, the desk (a computer's load, temperatures, focus timer and music) and the alert sounds, shared by the page and Face Studio |
| `assets/site.js` | The page's story: which face shows when, the pod's buttons, the stops, the desk chapter (its own faces, the same as the desk `.obdface` files) and the clips |
| `studio.html`, `assets/studio.js` | Face Studio: make faces, set alert levels and sounds, add a car's own PIDs, share and publish faces, and send it all to a pod. Linked from the page's "Set it up from your browser"; `studio.html?tab=desk` opens it on the Desk tab. Not indexed yet (`noindex`, not in the sitemap) |
| `assets/obdfile.js` | Face files, car profiles, share links and PID formulas: reads and checks them, in the browser and in Node |
| `assets/podlink.js` | Talks to a pod over USB or Bluetooth, and a simulated pod that answers the same way |
| `faces/` | The faces that come with the site, as `.obdface` files, and `index.json` for the gallery |
| `docs/` | The face and profile formats, the pod protocol, and the proposed gallery API |
| `assets/pod-stage.webp`, `assets/pod-glass.webp` | The live pod beside the story: a render of the pod with its screen off, and the glass's reflections (white, mostly see-through) that go over the live face |
| `assets/faces.mp4`, `assets/faces-poster.webp` | The clip in "Pick a face": eight faces, then a Launch run, rendered from the CAD (720 × 900, no sound). It plays only while it's on screen, and not by itself with reduced motion |
| `assets/build.mp4`, `mount.mp4`, `gauge.mp4`, `desk.mp4` and their `-poster.webp` | The other clips (1200 × 800, no sound, each poster its clip's first frame): how it's built, sliding it off its mount and the gauge-pod ring in "Parked", and the desk faces in "Off the dash, onto your desk". They play the same way |
| `assets/spin.js`, `assets/spin/` | The 360 view in "Parked": 72 rendered frames, 5° apart |
| `assets/back.webp` | The back close-up in "Parked" |
| `assets/pod-*.svg`, `assets/slide-*.svg` | Drawings made by `tools/art.js`: the slide-off steps, and the pod in the share image |
| `assets/og.png` | The link-preview picture, a screenshot of `tools/og.html` |
| `assets/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | Icons |
| `404.html`, `robots.txt`, `sitemap.xml` | The usual extras |
| `CNAME`, `.nojekyll` | GitHub Pages: the custom domain, and no Jekyll build |

No build step and no tracking. Fonts are Barlow and Barlow Condensed from Google Fonts.

## Preview it

Any static server, from this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000.

## The rendered pod

The renders come from the Blender kit beside the CAD, not from this repo. Its `stage.py` writes the stage pod and its glass at 720 × 876, and the CSS that puts the face on the screen: the `left`, `top`, `width` and `transform` of `.pod > .face` in `index.html`. A new render needs those four values too.

Encode the two PNGs to WebP as they are, without resizing: ffmpeg's scaler leaves alpha at 1/255 in the see-through areas, which shows as a faint box on the page.

The 360 view's frames come from the same kit: its `render.py` renders them at 960 × 960 (`--shot spin --pct 80`), and `spin_post.py` cleans the floor's faint veil off them. Encode those as they are too. When the frames change, bump `?v` in `assets/spin.js` and on the first frame in `index.html`, or the CDN keeps serving the old ones for hours.

`assets/back.webp` is the back close-up render, scaled to 1200 × 1200.

## Redraw the drawings

```
node tools/art.js
```

## Remake the share image

With the preview server running:

```
chrome --headless=new --hide-scrollbars --window-size=1200,630 --screenshot=assets/og.png http://localhost:8000/tools/og.html
```

## Hosting

GitHub Pages builds from `main`, root folder. The custom domain is in `CNAME`.

DNS is on Cloudflare, all records proxied:

- `obdbuddy.app`: four A records, 185.199.108.153, 185.199.109.153, 185.199.110.153 and 185.199.111.153
- `www`: CNAME to `ryanmcgoldrick47.github.io`

SSL/TLS mode is Full. Cloudflare's certificate covers the domain, so GitHub's "Enforce HTTPS" stays off. `.app` is HTTPS-only in every browser anyway.
