# FleetSetu

A fleet operations platform for Indian transporters, built as a software layer on top of the
AIS-140 vehicle location tracking devices that heavy trucks must carry from 1 October 2026.

**Status: prototype.** All data in the prototype is simulated. Nothing is connected to a real
device or backend yet.

## What is in this repository

| Path | What it is |
| --- | --- |
| `index.html` | The clickable prototype. Open it in a browser — no build step, no server. |
| `docs/India_Fleet_Platform_Blueprint.pdf` | Product blueprint: the decision, MVP scope, tech stack, 90-day plan, unit economics and risks. |
| `docs/India_Fleet_Apps_Competitor_Teardown.pdf` | Teardown of WheelsEye, LocoNav, Fleetx and iTriangle: features, pricing, weaknesses and the interface brief. |

## The prototype

Two views in one file, switchable from the top bar.

**Control Tower** — for the dispatcher
- KPI strip: vehicles, on trip, halted, open alerts, rest due
- Live positions map on the Ludhiana to Delhi corridor (Leaflet with OpenStreetMap tiles)
- Alerts feed: unscheduled halt, route deviation, rest due
- Trip board: assigned, in transit, delivered
- Driver duty and rest table with progress against fleet policy

**Driver App** — for the driver
- Duty status: driving, on duty, rest, off duty
- Drive, shift and cycle progress
- Pre-trip inspection checklist
- Trip documents with expiry warnings
- SOS

## Decisions already taken

1. **No hardware.** The platform reads data from AIS-140 devices that transporters already buy.
2. **Not an ELD.** India has no electronic logging mandate, so the product sells on fuel savings,
   driver safety and trip visibility, not on compliance.
3. **Channel sales.** Sell through AIS-140 device dealers and GPS installers, not directly to
   owner-operators.
4. **PWA, not native app.** Vehicle location comes from the device, not the phone, so the driver
   app does not need background GPS.

## Running it

Open `index.html` in any modern browser. An internet connection is needed for the map tiles; if
they are unavailable the page falls back to a corridor view.

## Not built yet

Backend, authentication, database, device integration, billing. The prototype runs on hardcoded
sample data.
