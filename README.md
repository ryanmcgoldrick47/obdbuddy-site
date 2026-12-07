# obdbuddy.app

The website for OBDbuddy, a small round dash pod that reads a car through its OBD port and shows the data as faces you choose.

Live at https://obdbuddy.app

## What's here

| File | What it is |
| --- | --- |
| `index.html` | The page, with its styles inline |
| `assets/face.js` | Draws the faces as SVG (the pod's face templates, ported) |
| `assets/site.js` | The simulated drive the page follows, the Launch run, the pod's buttons and the alert sounds |
| `assets/pod-*.svg`, `assets/slide-*.svg` | Pod drawings, made by `tools/art.js` |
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

## Redraw the pod pictures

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
