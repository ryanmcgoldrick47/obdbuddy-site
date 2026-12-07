# The gallery API (proposed, not running)

Face Studio's Gallery tab shows the faces that come with the site (`faces/`) and the faces people publish. In this version, publishing keeps the face in the browser that published it: nothing is sent anywhere. This page is the API a shared gallery would have, so the switch is one small adapter in `assets/studio.js` (the `gallery` object: `list`, `publish`, `remove`) and nothing else changes.

## What gets published

Only what a face file holds: the layout, colours, the values it shows (with definitions for the car's own values), a name, and optionally what it's for and a display name. Never the car profile, alert levels, sounds, PIDs or anything about the car. There are no accounts and no cookies.

## Endpoints

All JSON, under `https://obdbuddy.app/api/`.

### List faces

```
GET /api/faces?template=trio&sort=new&cursor=…
```

| Parameter | Meaning |
| --- | --- |
| `template` | Optional: only this layout |
| `sort` | `new` (default) or `popular` |
| `cursor` | From the last page's `next` |

```json
{ "faces": [{ "id": "k3v9q2", "date": "2026-12-08T09:30:00Z", "opens": 41, "face": { "name": "Tow", "template": "trio", "palette": "ink", "slots": ["atf", "ect", "boost"], "about": "Gearbox and coolant while towing", "author": "Sam" } }],
  "next": "…" }
```

Pages of 30. `opens` counts how often the face was opened in Face Studio.

### One face

```
GET /api/faces/k3v9q2
```

Answers one entry as above. Face Studio links to a published face as `studio.html?g=k3v9q2`.

### Publish

```
POST /api/faces
{ "face": { … }, "author": "Sam", "about": "Gearbox and coolant while towing" }
```

```json
{ "id": "k3v9q2", "key": "…" }
```

The server checks the face with `obdfile.js`'s `cleanFace` (the same file runs in Node) and refuses anything over 8 kB. `key` is shown once: Face Studio keeps it in the browser that published the face, and it's the only way to take the face down again.

### Unpublish

```
DELETE /api/faces/k3v9q2
Authorization: Key …
```

### Opened, and reported

```
POST /api/faces/k3v9q2/opened
POST /api/faces/k3v9q2/report    { "why": "rude name" }
```

## Refusals

Errors answer with an HTTP status and `{ "err": "…", "msg": "…" }`, a sentence Face Studio shows as it is.

| Status | err | When |
| --- | --- | --- |
| 400 | `bad` | The face can't be used: `msg` says why |
| 403 | `key` | The key doesn't match |
| 404 | `gone` | No face with that id |
| 413 | `size` | Over 8 kB |
| 429 | `slow` | Too many publishes from one place: 10 an hour |

## Keeping it tidy

- Names, `about` and `author` go through a word list before a face is listed.
- A face reported three times is hidden until someone looks at it.
- The server keeps no addresses, only a short-lived count per address for the publishing limit.

## Where it could run

The site is static on GitHub Pages with Cloudflare in front, so a Cloudflare Worker under `/api/` with a D1 table (`id, date, face, opens, reports, key_hash`) would fit without a server to look after. That's a suggestion, not a decision.
