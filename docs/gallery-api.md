# The gallery API

Face Studio's Gallery tab shows three lists: faces from owners (this API), the faces this browser published (with the keys to take them down), and the faces that come with the site (`faces/`). The API is a Cloudflare Worker with a D1 database at `https://obdbuddy.app/api/`; its code lives in its own repository, `obdbuddy-gallery`. Face Studio talks to it through `api()` in `assets/studio.js`; on `127.0.0.1` or `localhost` it uses a local copy at `http://127.0.0.1:8787/api` (`npm run dev` in that repository).

## What gets published

Only what a face file holds: the layout, colours (a set and any of the owner's own), the values it shows (with definitions for the car's own values), a name, and optionally what it's for and a display name. Never the car profile, alert levels, sounds, PIDs or anything about the car. A face goes up at once. There are no accounts and no cookies.

## How it stays fair

- Every face passes `OBDFile.cleanFace`, the same checks Face Studio and the pod use, and is at most 20,000 characters of JSON.
- Names, descriptions, display names and text on the face are checked for rude words (the `obscenity` word list, with ordinary words like "cockpit" let through) and for web addresses.
- A visitor can publish 10 faces an hour and 30 a day; everyone together, 1,000 a day.
- Likes, opens and reports count once a day per visitor and face. Three reports hide a face until it's looked at.
- A visitor is a hash of their IP address, the day and a secret: it changes every day, and no IP address is stored.
- Writes need `Content-Type: application/json`, and browsers on other sites are refused, so another page can't like or report faces through a visitor's browser.
- A form field people never see catches robots: when it's filled in, the answer looks like success and nothing is published.

## Endpoints

All JSON. Errors answer `{ "error": "…" }` in words to show people as they are.

### List faces

```
GET /api/faces?sort=new&template=dial&cursor=24
```

| Parameter | Meaning |
| --- | --- |
| `sort` | `new` (default) or `popular` (likes count three times, opens once) |
| `template` | Optional: only this layout |
| `cursor` | From the last page's `next` |

```json
{ "faces": [{ "id": "k3v9q2ma", "created": 1796677180014, "likes": 4, "opens": 41,
    "face": { "name": "Tow", "template": "trio", "palette": "ink", "slots": ["atf", "ect", "boost"], "about": "Gearbox and coolant while towing", "author": "Sam" } }],
  "next": "24" }
```

Pages of 24; `next` is `null` on the last page.

### One face

```
GET /api/faces/k3v9q2ma
```

One entry as above. With its key (`X-Face-Key`), it answers even when reports have hidden it, with `"hidden": true`. Face Studio links to a published face as `studio.html?g=k3v9q2ma`.

### Publish

```
POST /api/faces
Content-Type: application/json

{ "face": { … a face … }, "website": "" }
```

Answers `201 { "id": "k3v9q2ma", "key": "…", "created": 1796677180014 }`. The key is shown once: Face Studio keeps it in the browser (`obd.studio.published`), and only it can take the face down. Refusals: `400` not a face, `413` too big, `415` not JSON, `422` rude words or a web address, `429` the visitor's limit, `503` the day's limit.

### Take it down

```
DELETE /api/faces/k3v9q2ma
X-Face-Key: …
```

`403` without the right key.

### Like, open, report

```
POST /api/faces/k3v9q2ma/like      (or /opened, /report)
Content-Type: application/json

{}
```

Answers `{ "ok": true, "counted": true, "likes": 5, "opens": 41 }`; `counted` is false when this visitor already did it today.

### Hear when it's ready (news sign-up)

The home page's sign-up form, in "Where it's at":

```
POST /api/interest
Content-Type: application/json

{ "email": "sam@example.com", "car": "Make, model and year", "website": "" }
```

Answers `201 { "ok": true }`, the same for a new email and one already on the list, so the form can't be used to check who signed up. A repeat keeps the first date and only replaces the car when a new one is given. `car` is optional (80 characters); `website` is the hidden robot field (filled in: answered `201` and not kept). Refusals: `400` no email or one that doesn't look right, `413` too long, `415` not JSON, `403` from another site, `429` five sign-ups an hour from one visitor, `503` 2,000 in a day. The page shows the `error` sentence as it is.

The list is private: nothing on the site shows it, no IP address is kept with an email, and nothing is emailed automatically. When there's news, the CSV goes into a newsletter tool that adds the unsubscribe link the form promises.

### Looking after it

With `Authorization: Bearer <admin token>` (a Worker secret):

- `GET /api/admin/faces`: the last 100 faces, hidden and reported first, with their report counts.
- `POST /api/admin/faces/<id>/hide` and `/show` (showing clears the reports).
- `DELETE /api/faces/<id>` takes any face down.
- `GET /api/admin/interest`: the sign-up list, newest first (`{ "count", "signups": [{ "email", "car", "created", "updated" }] }`); add `?format=csv` for a spreadsheet.
- `DELETE /api/admin/interest/<email>`: takes someone off the list, for example when they email to ask.
