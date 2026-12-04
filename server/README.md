# FleetSetu API

The backend for the FleetSetu prototype. Plain Node.js and Express, with SQLite
that runs inside JavaScript, so there is nothing to install except npm packages.

## Requirements

Node.js 18 or newer. Nothing else - no database server, no Docker.

## Run it

```bash
cd server
npm install
npm start
```

Open <http://localhost:3000>. The prototype is served from the same address and
loads its rows from the API, so what you see is real data from the database.

The first run creates `server/data/fleetsetu.db` and seeds it with the demo
fleet.

**Demo login:** `demo@fleetsetu.in` / `demo1234`

To wipe everything and start again:

```bash
npm run reset
```

## Endpoints

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| GET | `/api/health` | no | Liveness check |
| POST | `/api/auth/register` | no | Create a company and its owner account |
| POST | `/api/auth/login` | no | Sign in, returns a 7-day token |
| GET | `/api/me` | yes | Current user and company |
| GET | `/api/today` | optional | Everything the home screen needs: alerts, stats, driver rest, vehicles, documents |
| GET | `/api/fuel` | optional | Fuel audit: spend, expected spend, leakage, per-truck km/l against baseline, odometer vs GPS, pump findings |
| GET | `/api/vehicles` | yes | List vehicles |
| POST | `/api/vehicles` | yes | Add a vehicle |
| PATCH | `/api/vehicles/:id` | yes | Update status, position, driver |
| GET | `/api/drivers` | yes | List drivers |
| POST | `/api/drivers` | yes | Add a driver |
| GET | `/api/trips` | yes | List trips |
| POST | `/api/trips` | yes | Create a trip |
| PATCH | `/api/trips/:id` | yes | Move a trip along |
| GET | `/api/alerts` | yes | Open alerts, highest money at risk first |
| PATCH | `/api/alerts/:id` | yes | Acknowledge an alert |
| GET | `/api/duty` | yes | Recent duty status changes |
| POST | `/api/duty` | yes | Record a duty status from the driver app |

Send the token as `Authorization: Bearer <token>`.

## Data model

`tenants`, `users`, `vehicles`, `drivers`, `trips`, `alerts`, `duty_logs`,
`documents`, `stats`.

Every table carries `tenant_id` and every query filters on it. One query that
forgets this returns another transporter's trucks.

## Notes before real customers

- `/api/today` answers without a token and falls back to the first tenant, so the
  public prototype can load. Turn that off before real data goes in.
- CORS is wide open for development.
- `FLEETSETU_SECRET` must be set to a long random string in production; the
  built-in default is for local use only.
- SQLite keeps the whole database in memory and writes it to one file. That is
  fine for a pilot. Move to PostgreSQL with PostGIS when more than a few
  hundred vehicles report at once.
