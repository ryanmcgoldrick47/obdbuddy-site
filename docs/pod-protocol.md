# The pod protocol

How Face Studio talks to a pod: to send it faces, a car profile and sounds, to see what's on it, and to preview faces with its live data. `assets/podlink.js` is the browser side, and its `MockPod` answers exactly as described here. The pod's firmware follows this page.

Protocol version 1.

## Connecting

| | USB | Bluetooth |
| --- | --- | --- |
| Browser API | Web Serial | Web Bluetooth |
| Browsers | Chrome and Edge on a computer | Chrome and Edge on a computer, Chrome on Android |
| Finding the pod | USB vendor id `0x303A` (the ESP32-S3's own USB) | GATT service `4f424462-7564-6479-0000-000000000001` |
| To the pod | Serial at 115200 baud, 8N1 | Writes without response to `…0002` (rx), up to 180 bytes each |
| From the pod | The same serial port | Notifications on `…0003` (tx) |

Both are a stream of text, so either side may split a line across reads or notifications. Each side buffers until it has a whole line.

The browser always asks which pod to connect to, and the person picks it; a page can't connect by itself.

## Messages

One JSON object per line, UTF-8, ending in `\n`. A line is at most 64 kB. Lines that aren't JSON, such as boot messages and logs, are ignored.

There are three kinds:

```
{"id":7,"op":"face.show","slot":2}                      a request, from Face Studio
{"re":7,"ok":true}                                      its answer, from the pod
{"re":7,"ok":false,"err":"slot","msg":"There’s no face in that slot."}
{"ev":"face","slot":2}                                  an event, from the pod, unasked
```

- A request has an `id`, a number Face Studio counts up, and an `op`. Its arguments sit beside them.
- The answer has `re`, the request's `id`, and `ok`. A refusal has `err`, a short code, and `msg`, a sentence Face Studio shows as it is. Write `msg` for the person: what happened and what to do.
- The pod answers every request exactly once, in any order.
- Face Studio gives up after 4 s (8 s for `profile.put`, 6 s for `pid.test`) and says the pod didn't answer.

## Requests

### `hello`

The first request on every connection.

```
→ {"id":1,"op":"hello","v":1,"app":"Face Studio"}
← {"re":1,"ok":true,"v":1,"model":"OBDbuddy","fw":"1.0.0","name":"OBDbuddy","slots":16,
   "store":{"used":98304,"size":1048576},"active":0,"car":{"proto":"ISO 15765-4 CAN 11/500"}}
```

`v` is the protocol version. If the pod's is newer than Face Studio's, Face Studio says it needs updating and stops. `car.proto` is the protocol the pod found on the car, or absent when it isn't plugged in.

### `status`

```
→ {"id":2,"op":"status"}
← {"re":2,"ok":true,"store":{"used":98304,"size":1048576},"active":0,"faces":3,"slots":16}
```

### Faces

| op | Arguments | Answer | Refusals |
| --- | --- | --- | --- |
| `faces` | | `faces`: a list of `{slot, name, template, size}`, and `active` | |
| `face.get` | `slot` | `face`, as in a face file | `slot` |
| `face.put` | `face`, and `slot`: a slot to replace, or `null` for a new one | `slot`, where it went | `full`, `space`, `bad` |
| `face.del` | `slot` | | `slot`, `last` |
| `face.show` | `slot` | | `slot` |

Slots count from 0 and close up when a face is removed. The pod keeps at least one face. It checks every face with the same rules as `obdfile.js` before keeping it, and refuses one it can't use with `bad`.

### The car profile

| op | Arguments | Answer |
| --- | --- | --- |
| `profile.get` | | `profile`, or `null` |
| `profile.put` | `profile`, as in a profile file | `pids`, how many of the car's own values it kept |

The pod checks the profile with the same rules as `obdfile.js`, and on its own account: **it only ever sends reading requests**, modes 01, 02, 09, 21 and 22, whatever a profile asks for. A PID with any other mode is refused with `bad`, and the whole profile with it.

### Sounds

Your own alert sounds go before the profile that uses them. Each is a WAV file: 16 kHz, mono, 16-bit, at most 3 s (about 94 kB), named `my_` and up to 24 lowercase letters, digits or `_`.

| op | Arguments | Answer | Refusals |
| --- | --- | --- | --- |
| `sound.begin` | `name`, `bytes`: the file's size | | `name`, `size` (over 200 kB), `space` |
| `sound.data` | `name`, `seq`: 0, 1, 2…, `b64`: up to 2048 bytes of the file, in base64 | | `seq`: a piece out of order |
| `sound.end` | `name`, `crc32`: of the whole file, as 8 hex digits | | `seq`, `crc`: the file arrived damaged |
| `sounds` | | `sounds`: a list of `{name, bytes}` | |
| `sound.del` | `name` | | |
| `sound.play` | `name` | | |

The CRC is the usual CRC-32 (polynomial `EDB88320`, as in zip and PNG). A sound replaces one of the same name only once `sound.end` checks out. An alert whose sound isn't on the pod plays the chime.

### Live data

```
→ {"id":9,"op":"live","on":true,"ids":["spd","ect","atf","x_oil"]}
← {"re":9,"ok":true,"hz":4}
← {"ev":"live","t":512.25,"sig":{"spd":98.4,"ect":89,"atf":81.5,"x_oil":93}}
← …
→ {"id":10,"op":"live","on":false}
```

While it's on, the pod sends a `live` event `hz` times a second with the values asked for (up to 32 ids) that it has: catalogue values, and the car's own. `t` is seconds since the pod started. It stops when asked, and when the connection closes.

### `pid.test`

Asks the car for one PID, once, so a person can check a formula against a real reply.

```
→ {"id":11,"op":"pid.test","pid":{"header":"7E0","mode":"22","pid":"1310","formula":"A-40"}}
← {"re":11,"ok":true,"bytes":[123,0],"value":83}
```

`bytes` are the reply's data bytes, after the mode and PID echo: what the formula calls `A`, `B` and on. `value` is the formula's result, or `null`. The same rule holds here: a mode that isn't a reading mode is refused with `mode`, and the request never goes to the car. Other refusals: `formula` (it can't be read), `car` (no answer from the car in time).

## Events

| ev | Sent when | Fields |
| --- | --- | --- |
| `face` | The pod's own buttons changed the face | `slot` |
| `live` | While live data is on | `t`, `sig` |

## Refusal codes

| err | Meaning |
| --- | --- |
| `slot` | No face in that slot |
| `full` | All the face slots are taken |
| `space` | Not enough storage left |
| `last` | The last face can't be removed |
| `name` | A sound's name isn't `my_…` |
| `size` | A sound is too big |
| `seq` | A piece of a sound came out of order, or wasn't started |
| `crc` | A sound arrived damaged |
| `mode` | Not a reading request |
| `formula` | A formula can't be read |
| `car` | The car didn't answer |
| `bad` | A face or profile that can't be used, with the reason in `msg` |
| `op` | A request this pod doesn't know |

## Checking it without a pod

Face Studio's Pod tab has a simulated pod: `MockPod` in `assets/podlink.js`, wired to the page by `MockTransport` with a few milliseconds' delay each way. It keeps 16 face slots and 1 MB of storage in memory, drives its own highway run for live data, makes up a reply for `pid.test`, and has the pod's back and forward buttons.
