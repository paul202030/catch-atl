# Contributing with AI Prompts (No Coding Required)

Copy one of the prompts below into your AI assistant, fill in the blanks, and paste the output into a GitHub issue or pull request. A human maintainer reviews every submission before it goes live.

---

## 1. Add a Scenic Daylight Detour Near a Station

```text
Create a JSON entry for Catch ATL's public/data/packs/walks.json file for this place in Atlanta:
- Name: [e.g. Lenox Park Boardwalk]
- Nearest rail station ID (e.g. lenox, midtown, king-memorial): [station-id]
- Kind (must be one of: park, art, view, landmark, path): [kind]
- Short 1-sentence description (no hype, daylight-safe note if helpful): [description]
- Latitude / Longitude: [lat, lon]
- Suggested dwell time in seconds (e.g. 300 for 5 min): [seconds]
- Official or public info URL (https://): [url]
- Optional dated event window ("from": "YYYY-MM-DD", "until": "YYYY-MM-DD"): [optional]

Return only valid JSON matching:
{
  "id": "kebab-case-id",
  "name": "...",
  "kind": "...",
  "lat": 33.0,
  "lon": -84.0,
  "near": "station-id",
  "blurb": "...",
  "dwellSec": 300,
  "source": "https://..."
}
```

---

## 2. Add a Confirmed CQ400 Train ID (Especially East–West Blue Line `1xx`)

```text
Create a JSON entry for Catch ATL's public/data/cq400.json `knownTrains` array:
- Train ID (e.g. 106, 404, 305): [id]
- Line (RED, GOLD, or BLUE): [line]
- Corridor (NS or EW): [corridor]
- Route description (e.g. H.E. Holmes ↔ Indian Creek): [route]
- Date & station where you saw it in passenger service: [date, station]

Return only valid JSON matching:
{
  "trainId": "106",
  "line": "BLUE",
  "corridor": "EW",
  "route": "H.E. Holmes ↔ Indian Creek",
  "verifiedBy": "community",
  "note": "Spotted in passenger service on YYYY-MM-DD at Station."
}
```

---

## 3. Update the Rollout Watch Baseline

```text
Update Catch ATL's docs/MARTA_ROLLOUT_WATCH.md and public/data/cq400.json fleet count with this verified public news link:
- Source URL: [https://...]
- Date: [YYYY-MM-DD]
- Reported CQ400 trains in service: [count]
- Reported CQ400 trains delivered: [count or "unchanged"]
Summarize in 2 neutral sentences and note whether it is single-source or officially confirmed.
```
