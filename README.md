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

Five views in one file, switchable from the top bar. No build step and no server.

**Today** - the home screen, built as an attention list rather than a map
- "Needs attention": open issues sorted by money at risk, each with one action
- Four numbers with a comparison: distance run, fuel spend, on-time delivery, idle cost
- Driver rest, closest to the limit first
- Positions map as a short strip at the bottom, not the hero

**Trucks** - every vehicle with status, driver, route and speed
**Drivers** - duty and rest position for each driver
**Trips** - board of assigned, in transit and delivered

**Driver App** - for the driver
- Duty status: driving, on duty, rest, off duty
- Drive, shift and cycle progress
- Pre-trip inspection checklist
- Trip documents with expiry warnings
- SOS

The home screen follows the competitor teardown: the market is built around the vehicle, so
FleetSetu opens with what went wrong today instead of a map.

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
