# Face files, car profiles and share links

Face Studio (`studio.html`) saves two kinds of file. Both are UTF-8 JSON, and both are read and checked by `assets/obdfile.js`, which runs in the browser and in Node.

| File | What it holds | Shared with others? |
| --- | --- | --- |
| `.obdface` | One face: its layout, colours and the values it shows | Yes: files, links and the gallery |
| `.obdprofile` | One car: the values it adds with its own PIDs, the alert levels, and which sounds play | Only if you send the file yourself |

A face is only layout. Alert levels, sounds and PIDs belong to the car profile, so a face made for one car works on any other, and publishing a face never publishes anything about your car.

Readers drop fields they don't know, cut text to its maximum length and clamp numbers to their range. They refuse a file only when it can't be used: an unknown layout, a PID that can't be read, or a file from a newer version.

## Faces

```json
{
  "format": "obdface",
  "version": 1,
  "face": {
    "name": "Tow",
    "template": "trio",
    "palette": "ink",
    "slots": ["atf", "ect", "boost"],
    "about": "Gearbox and coolant while towing",
    "author": "Sam"
  }
}
```

| Field | Type | Rules |
| --- | --- | --- |
| `name` | text | Up to 24 characters. Empty means "My face" |
| `template` | text | One of the layouts below, or `custom` for a design of your own |
| `palette` | text | `ink`, `sand`, `ice`, `night`, `green` or `amber`. Anything else reads as `ink` |
| `cols` | object | Optional: your own colours over the set's, by role (`fg`, `dim`, `faint`, `acc`, `warn`, `alarm`, `cold`, `go`), each `#RRGGBB` |
| `bg` | text | Optional: the screen's background, `#RRGGBB`. Black when it's left out |
| `slots` | list | Up to 4 value ids, in the layout's order. `null` leaves an optional slot empty. A design lists the values its parts show, up to 16, worked out from its parts |
| `els` | list | A design only: its parts, up to 64. See [Designs](#designs) |
| `about` | text | Optional, up to 80 characters |
| `author` | text | Optional, up to 32 characters. Set when a face is published |
| `desk` | `true` | Optional: a face for the desk, which the pod shows while it's plugged into a computer. It shows [the desk's values](#on-a-desk) |
| `shift` | number | Launch, or a design with shift lights or a launch timer: the shift-light rpm, 2000 to 12000. Default 6000 |
| `lightsFrom` | number | The same faces: where the lights start, 1000 to `shift − 200`. Default 55% of `shift` |
| `metrics` | object | Only for the car's own values the face shows. See [The car's own values](#the-cars-own-values) |

### Layouts

| `template` | Name | Slots (the first *n* are needed) |
| --- | --- | --- |
| `hero` | Hero, one big number | Big number, below it (1) |
| `duo` | Duo, two dials | Left, right (2) |
| `trio` | Trio, a dial and two values | Dial, bottom left, bottom right (3) |
| `quad` | Quad, four values | Top left, top right, bottom left, bottom right (4) |
| `needle` | Needle, a needle gauge | Needle, below it (1) |
| `graph` | Graph, the last minute | Graphed, below it (1) |
| `tilt` | Tilt, pitch and roll | Below the dials (0) |
| `ball` | Ball, a floating compass | Below the ball (0) |
| `dial` | Bezel, a compass ring | Inside, left; inside, right (0) |
| `buddy` | Mate, a character | Left eye, right eye (2) |
| `launch` | Launch, shift lights and a timer | None: it uses `shift` and `lightsFrom` |
| `custom` | A design of your own | None: its parts name their values |

Every layout is made of the same parts a design uses, so Face Studio opens any face as parts on its canvas. A layout stays a layout, small and drawn by the pod itself, until one of its parts changes; then it is saved as a design.

### Values

Any car with a CAN OBD port gives these. The levels are the standard ones; a car profile can change them.

| id | Name | Unit | Range | Warn | Alarm |
| --- | --- | --- | --- | --- | --- |
| `spd` | Vehicle speed | km/h | 0 to 160 | | |
| `rpm` | Engine speed | rpm | 0 to 4500 | above 4000 | above 4300 |
| `load` | Engine load | % | 0 to 100 | | |
| `glat` | Cornering g | g | −1 to 1 | | |
| `trip` | Trip | km | 0 to 999 | | |
| `ect` | Coolant | °C | 40 to 120 | above 105 | above 110 |
| `atf` | Gearbox oil | °C | 40 to 130 | above 110 | above 120 |
| `iat` | Intake air | °C | 0 to 80 | above 60 | |
| `egt` | Exhaust temp | °C | 100 to 850 | above 700 | above 760 |
| `boost` | Boost | kPa | 0 to 160 | | |
| `soot` | DPF soot | % | 0 to 100 | above 80 | |
| `regen` | DPF regen | on or off | | | |
| `lph` | Fuel flow | L/h | 0 to 40 | | |
| `econ` | Fuel economy | L/100 km | 0 to 30 | | |
| `fuel` | Fuel level | % | 0 to 100 | below 15 | below 8 |
| `volt` | Battery | V | 11 to 15 | below 12.6 | below 12 |
| `pitch` | Pitch | ° | −40 to 40 | past 30 either way | past 38 |
| `roll` | Roll | ° | −40 to 40 | past 25 either way | past 32 |
| `hdg` | Heading | ° | 0 to 360 | | |

Coolant and gearbox oil also show as cold below 60 °C and 40 °C. Pitch and roll come from the pod's own motion sensor and the heading from its compass, not the car. Launch keeps its own run time, 0 to 100 km/h, quarter-mile and trap speed values.

Every face, in the car or on a desk, can also show `sec`, the seconds of the pod's own clock (0 to 60), for example as a ring of 60 lights.

#### On a desk

A desk face (`"desk": true`) shows the computer's values, the pod's focus timer and what the computer is playing, instead of the car's.

| id | Name | Unit | Range | Warn | Alarm |
| --- | --- | --- | --- | --- | --- |
| `cpu` | CPU load | % | 0 to 100 | | |
| `gpu` | GPU load | % | 0 to 100 | | |
| `ram` | Memory in use | % | 0 to 100 | above 90 | |
| `cput` | CPU temperature | °C | 30 to 100 | above 85 | above 95 |
| `gput` | GPU temperature | °C | 30 to 100 | above 83 | above 92 |
| `focus` | Focus time left | time | 0 to 25 minutes | | |
| `rounds` | Focus rounds done | | 0 to 4 | | |
| `song` | Song | words | | | |
| `artist` | Artist | words | | | |
| `tpos` | Track position | % | 0 to 100 | | |
| `tin` | Track time played | time | 0 to 10 minutes | | |
| `tleft` | Track time left | time | 0 to 10 minutes | | |

A time is a number of seconds, written `m:ss` (`tleft` with a minus in front). Words show as they come, up to 32 characters; a number part showing them shrinks them to fit. Mate on a desk follows the computer: it dozes while the computer idles, concentrates when it's flat out, and sweats when a temperature passes its level.

### Designs

A design (`"template": "custom"`) is a list of parts in `els`, drawn in order with the last on top, on the 466 × 466 screen: 0, 0 is the top left and 233, 233 the centre.

```json
{
  "name": "Desk clock",
  "template": "custom",
  "palette": "ink",
  "els": [
    { "t": "clock", "fmt": "hm", "y": 250, "fs": 120 },
    { "t": "clock", "fmt": "date", "y": 318, "fs": 26, "ff": "b", "ls": 3, "c": "dim" },
    { "t": "ctext", "s": "OBDBUDDY", "r": 196 },
    { "t": "text", "s": "REGEN", "y": 74, "fs": 16, "c": "acc", "when": "on", "wid": "regen" }
  ]
}
```

A part keeps only what differs from its defaults, and readers clamp every number to its range. All parts have `t`, their type, and `x`, `y` and `o` (opacity, 0.05 to 1). A colour (`c`, `tc`, `mc`, `off`) is a role, `bg` for the background, or `#RRGGBB`. Angles are degrees clockwise from three o'clock. Type settings are `fs` size, `fw` weight (300 to 800), `ff` (`c` condensed or `b` standard), `a` align (`middle`, `start`, `end`) and `ls` letter spacing.

| `t` | What it draws | Its settings |
| --- | --- | --- |
| `value` | A value as a number | `id`, type settings, `u` its unit after it, `deg` a degree sign, `pre` its label in front, `fit` shrinks long numbers, `hd` the heading as `no` a number, `deg` degrees, `card` a compass point or `both`, `al` amber and red past its levels, `rot` |
| `label` | A value's words | `id`, `what`: `lab` short label, `unit`, `ku` the unit with ×1000 for large ranges, `name`, `min` or `max`; type settings, `rot` |
| `text` | Text, up to 32 characters | `s`, type settings, `rot` |
| `ctext` | Text round a circle, up to 40 characters | `s`, `r` radius, `at` the angle it's centred on, `inv` reads along the bottom, type settings |
| `clock` | The time or the date | `fmt`: `hm` 24-hour, `hm12`, `hms`, `ampm`, `date` (TUE 8 DEC), `dm` (8 DEC) or `day`; type settings, `rot` |
| `arc` | A value as an arc | `id`, `r`, `w`, `a0` start, `sw` sweep (negative runs anticlockwise), `seg` lights (0 for a smooth fill) and `gap` between them, `cap`, `v` fills to the value, `tr` track, `z` warning bands, `tc`, `al` |
| `bar` | A value as a straight bar | `id`, `l` length, `w`, `rot`, `seg`, `gap`, `cap`, `tr`, `z`, `tc`, `al` |
| `needle` | A needle | `id`, `r` length, `w`, `tail`, `hub`, `a0`, `sw`, `al` |
| `ticks` | A scale | `id` numbers it, `auto` marks from its range, `nums`, `r`, `n` marks, `maj` a long one every, `l`, `ml`, `w`, `mw`, `nfs`, `nr`, `a0`, `sw`, `mc` |
| `graph` | The last minute of a value | `id`, `wd`, `ht`, `lw`, `fill`, `grid`, `lims` its highest and lowest beside it, `al` |
| `lamp` | A light, lit while its value is on | `id`, `r`, `ic` icon, `off` |
| `icon` | An icon | `ic`, `s` size, `id` colours it by that value's state, `rot`, `al` |
| `circle`, `rect`, `line` | Shapes | `r`; `wd`, `ht`, `rr` corners, `rot`; `x2`, `y2`, `dash`, `cap`. `w` is the outline, 0 fills the shape |
| `compass` | The heading | `st`: `ring` round the edge or `ball` floating, `r`, `mc` north |
| `mate` | Mate, a value in each eye | `id`, `id2`, `s` size |
| `tilt` | Pitch from the side or roll from behind | `st`: `pitch` or `roll`, `s`, `nums` the angle and its name, `mc` the pointer, `al` |
| `shift` | Shift lights round an arc | `n` lights, `r`, `w`, `a0`, `sw`, `gap`, `fl` flashes at the shift point. They follow the face's `shift` and `lightsFrom` |
| `timer` | The launch timer: 0 to 100 km/h, quarter mile, trap speed | `s`, `mc` the results |

Any part can also have:

| Key | Meaning |
| --- | --- |
| `when` | When it shows: `always` (the default), while a value is `on` or `off`, or at its `warn` or `alarm` level |
| `wid` | The value `when` watches. Left out, it's the part's own `id` |
| `bl` | Blinks while it shows |
| `hid` | Hidden: kept in the design but not drawn |
| `lk` | Locked, so the editor doesn't move it |

A face that shows the launch timer runs on its own clock, and the faces with Mate or the timer keep the screen when an alarm would hand it to a value.

## Car profiles

```json
{
  "format": "obdprofile",
  "version": 1,
  "profile": {
    "name": "My car",
    "car": "2016 diesel wagon, 2.8",
    "notes": "",
    "pids": [
      { "id": "x_oil", "name": "Oil temp", "lab": "OIL", "unit": "°C", "min": 0, "max": 160, "dp": 0,
        "w": 120, "a": 135, "header": "7E0", "mode": "22", "pid": "1310", "formula": "A-40", "every": 2 }
    ],
    "limits": { "atf": { "w": 105, "a": 115 } },
    "alerts": {
      "atf": { "on": true, "warn": "chime", "alarm": "airhorn", "takeover": true },
      "volt": { "on": true, "warn": "chime", "alarm": "my_horn", "takeover": false }
    }
  }
}
```

| Field | Type | Rules |
| --- | --- | --- |
| `name` | text | Up to 32 characters |
| `car` | text | Optional, up to 60 characters |
| `notes` | text | Optional, up to 400 characters |
| `pids` | list | Up to 32 of the car's own values |
| `limits` | object | New levels for catalogue values, by id: any of `w`, `a`, `wl`, `al`, `cold` |
| `alerts` | object | Up to 32 values the pod watches whichever face is on, by id |
| `faces` | list | Optional, up to 16 faces, for a profile that brings its faces along |

### Levels

| Key | Meaning |
| --- | --- |
| `w`, `a` | Warn and alarm above this |
| `wl`, `al` | Warn and alarm below this |
| `cold` | Shows as cold below this |

The same levels colour the faces and set off the alerts.

### Alerts

| Field | Meaning |
| --- | --- |
| `on` | Whether the pod watches it. Default `true` |
| `warn`, `alarm` | The sound for each level: `chime`, `beeps`, `airhorn`, `boing`, `wahwah`, `rimshot`, `none`, or one of your own, `my_…` |
| `takeover` | In an alarm, the face hands over to this value until it settles. Default `true` |

Your own sounds are not in the file. Face Studio sends them to the pod with the profile (see [the pod protocol](pod-protocol.md)). On a pod that doesn't have the sound, the alert plays the chime.

## The car's own values

Each entry in `pids` is a value the pod reads with a PID the car's makers chose. Its id starts with `x_`; when a file leaves it out, it's made from the label (`OIL` gives `x_oil`, then `x_oil2`).

| Field | Rules |
| --- | --- |
| `name` | Up to 32 characters, shown in Face Studio and in alerts |
| `lab` | Up to 8 characters, shown on faces, in capitals |
| `unit` | Up to 8 characters |
| `min`, `max` | The range the faces draw. `max` must be above `min` |
| `dp` | Decimals shown, 0 to 2 |
| `w`, `a`, `wl`, `al`, `cold` | Its levels, as above |
| `header` | The request's CAN id: 3 hex digits (`7E0`), or 8 for 29-bit ids |
| `mode` | `01`, `02`, `09`, `21` or `22`. See below |
| `pid` | 2 or 4 hex digits |
| `formula` | How the reply's bytes become the value. See below |
| `every` | Seconds between reads, 1 to 60 |

**Only reading requests.** Mode 01 is current data, 02 freeze frame, 09 vehicle information, and 21 and 22 read a value by its identifier. Anything that writes, resets, clears codes or opens a diagnostic session (04, 10, 11, 14, 27, 2E, 31 and the rest) is refused by Face Studio when the file is read, and refused again by the pod.

### Formulas

`A` to `H` are the reply's data bytes, after the mode and PID echo. A formula can use:

- numbers, in decimal (`0.25`) or hex (`0x40`)
- `+ - * / %`, brackets, and a minus sign in front of a value
- `& | ^ << >>` for bits, with the same precedence as in C and JavaScript
- `min(x, y)`, `max(x, y)`, `abs(x)`
- `s8(A)`, a byte as signed (−128 to 127), and `s16(A, B)`, two bytes as signed
- `bit(A, n)`, bit *n* of a byte (0 or 1)

| Formula | Reads |
| --- | --- |
| `A-40` | One byte, offset by 40: temperatures |
| `(A*256+B)/4` | Two bytes, a quarter each: engine speed |
| `s16(A,B)/10` | A signed two-byte value in tenths |
| `bit(A,3)` | One flag |

Formulas are at most 120 characters. There are no names other than these, so a formula can't do anything but arithmetic. A reply too short for the bytes the formula uses gives no value.

## Share links

A link carries the face itself, after the `#`:

```
https://obdbuddy.app/studio.html#face=1.<the face as JSON, in base64url>
```

The part after `#` stays in the browser, so opening a link sends nothing to a server. Face Studio reads the face, checks it like a file, then takes it out of the address. A link carries what a face file carries and nothing more: no levels, sounds or PIDs, only the definitions of the car's own values the face shows. The `1` is the version; a link from a newer version is refused with a message.

## The faces that come with the site

`faces/*.obdface` are our own faces, and `faces/index.json` lists them: the car's for the Gallery tab, and the desk faces (`"desk": true`) for the Desk tab:

```json
{ "version": 1, "faces": [{ "file": "tow.obdface", "face": { "name": "Tow", "template": "trio", "palette": "ink", "slots": ["atf", "ect", "boost"] } }] }
```
