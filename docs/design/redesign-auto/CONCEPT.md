# ShiftRelay redesign: car assembly plant (proposal, not approved yet)

## Why switch from the hospital ward
- A ward handover is a small use case. Plants buy shift-handover software as part of their operations stack; shift logbook products for manufacturing already exist.
- In a car plant the cost is easy to see. If the night shift forgets to pass on that a torque tool reads low, the morning shift builds 300 cars with loose wheel nuts. That means a recall.
- Things for the next people to watch (open issues, quality holds, stopped stations, missing parts) are concrete and easy to read on screen.

## The story (fictional)
**Northgate Motors, Plant 2, Final Assembly Line 3.** It runs 3 shifts and 24 stations from T-01 to F-24, with an end-of-line test at EOL.

At 06:00 the night shift lead (Hannah Weber) hands over to the morning lead (Daniel Okafor). The problem screen reads:

> "At 06:00 the night lead goes home. What they knew about Station C-14 goes with them."

## What stays the same (the engine is already built and tested)
| Hospital word | Plant word |
|---|---|
| Ward | Line |
| Bed | Station |
| Patient stay | Open issue (fault, quality hold, parts shortage, safety) |
| Severity (Critical / Watch / Stable) | Andon state (Stop / Warn / Run) |
| Action carried N× | Issue carried N× shifts, STUCK at 3 or more |
| Read-back | Incoming lead reads back each Stop and Warn station |
| Acknowledge, then seal | Same: sealed in Postgres, hash chain, corrections only |
| Vitals chart | Station trend (torque, stops per hour, JPH) |

Postgres triggers, the hash chain, the SQL behind "Carried N×", the race-safe acknowledge and every test carry over. Only the words, the seed data and the screens change.

## Look: "Instrument cluster at night"
- **Palette (owner's brand):** `#1A1A1D` asphalt (base), `#3B1C32` plum, `#6A1E55` magenta, `#A64D79` rose. I added neutrals, lighter tints for text, and andon colours.
- **Keep it simple:** one job per screen. The line console has a shift bar, the line map, open stations, station detail and the sign-off pane. No decorative widgets.
- **Car touches:**
  - a real assembly-line photo on sign-in, credited on screen;
  - cars moving along the line strip;
  - a light carbon-weave texture;
  - the seal stamped like a VIN plate.
- **Type:** Barlow Condensed for headings and numbers (like a dashboard), Inter for body text, JetBrains Mono for IDs and hashes.
- **Motion:**
  - the conveyor moves at takt speed;
  - gauges sweep up when the page loads;
  - Stop stations pulse;
  - with reduced motion on, everything is still.

## Screens in this proposal
1. `signin.html`: the problem story and sign-in.
2. `console.html`: the line map, station detail and the sign-off pane.
3. `sealed.html`: the handover sealed, then an attempted edit refused.

After approval, the rebuild order is:
1. tokens;
2. a rename across the model, seed and UI;
3. the screens;
4. tests;
5. a new video and cover.

## Image credits (shown on screen, not hidden)
- Sign-in photo: [Lenny Kuhne](https://unsplash.com/@lennykuhne) on [Unsplash](https://unsplash.com/photos/gray-vehicle-being-fixed-inside-factory-using-robot-machines-jHZ70nRk7Ns). Free under the Unsplash License. The credit sits under the hero on the sign-in page, and the README credits will list it too.
- No images from Pinterest. Pins are usually re-posts with no clear licence, so only freely licensed Unsplash photos are used.
