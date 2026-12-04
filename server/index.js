/**
 * FleetSetu API server.
 *
 *   npm install
 *   npm start                 -> http://localhost:3000
 *   node index.js --reset     -> wipe and re-seed the demo data
 *
 * Demo login:  demo@fleetsetu.in  /  demo1234
 */
const path = require("path");
const express = require("express");
const store = require("./db");
const { hashPassword, verifyPassword, signToken, verifyToken } = require("./auth");

const PORT = process.env.PORT || 3000;
const DRIVE_LIMIT_MINUTES = 600; // fleet policy: 10 hours

const app = express();
app.use(express.json());

// The prototype runs from file:// or GitHub Pages during development, so the
// API has to accept cross-origin calls. Tighten this before real customers.
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ------------------------------------------------------------- helpers

function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ error: "Sign in first." });
  req.user = payload;
  next();
}

function demoOrAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const payload = verifyToken(header.startsWith("Bearer ") ? header.slice(7) : null);
  if (payload) {
    req.user = payload;
    return next();
  }
  // Public demo tenant, so the prototype can load without a login.
  const tenant = store.get("SELECT id, name FROM tenants ORDER BY created_at LIMIT 1");
  if (!tenant) return res.status(404).json({ error: "No tenant seeded. Run with --reset." });
  req.user = { tenantId: tenant.id, demo: true };
  next();
}

const bad = (res, msg) => res.status(400).json({ error: msg });

// ------------------------------------------------------------- health

app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "fleetsetu-api", time: store.now() });
});

// ------------------------------------------------------------- auth

app.post("/api/auth/register", (req, res) => {
  const { company, name, email, password } = req.body || {};
  if (!company || !name || !email || !password) return bad(res, "company, name, email and password are required.");
  if (String(password).length < 8) return bad(res, "Password must be at least 8 characters.");
  if (store.get("SELECT id FROM users WHERE email = ?", [email])) return bad(res, "That email is already registered.");

  const tenantId = store.uid();
  store.run("INSERT INTO tenants VALUES (?,?,?)", [tenantId, company, store.now()]);
  const userId = store.uid();
  store.run("INSERT INTO users VALUES (?,?,?,?,?,?,?)",
    [userId, tenantId, name, email, hashPassword(password), "owner", store.now()]);
  store.run("INSERT INTO stats VALUES (?,?,?,?,?)", [tenantId, 0, 0, 0, 0]);

  res.status(201).json({
    token: signToken({ userId, tenantId }),
    user: { id: userId, name, email, company },
  });
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return bad(res, "email and password are required.");
  const user = store.get("SELECT * FROM users WHERE email = ?", [email]);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: "Wrong email or password." });
  }
  const tenant = store.get("SELECT name FROM tenants WHERE id = ?", [user.tenant_id]);
  res.json({
    token: signToken({ userId: user.id, tenantId: user.tenant_id }),
    user: { id: user.id, name: user.name, email: user.email, company: tenant ? tenant.name : null },
  });
});

app.get("/api/me", auth, (req, res) => {
  const user = store.get("SELECT id, name, email, role FROM users WHERE id = ?", [req.user.userId]);
  if (!user) return res.status(404).json({ error: "User not found." });
  const tenant = store.get("SELECT id, name FROM tenants WHERE id = ?", [req.user.tenantId]);
  res.json({ user, tenant });
});

// ------------------------------------------------------------- today

app.get("/api/today", demoOrAuth, (req, res) => {
  const t = req.user.tenantId;
  const tenant = store.get("SELECT name FROM tenants WHERE id = ?", [t]);
  const stats = store.get("SELECT distance_km, fuel_spend, on_time_pct, idle_cost FROM stats WHERE tenant_id = ?", [t]) || {};

  const alerts = store.all(
    `SELECT a.id, a.severity, a.title, a.detail, a.cost_at_risk, a.status, v.reg_no
       FROM alerts a LEFT JOIN vehicles v ON v.id = a.vehicle_id
      WHERE a.tenant_id = ? AND a.status = 'open'
      ORDER BY a.cost_at_risk DESC, a.created_at`,
    [t]
  );

  const drivers = store.all(
    `SELECT d.id, d.name, d.status, d.drive_minutes, d.rest_minutes, v.reg_no, v.status AS vehicle_status
       FROM drivers d LEFT JOIN vehicles v ON v.id = d.vehicle_id
      WHERE d.tenant_id = ?
      ORDER BY (?) - d.drive_minutes ASC`,
    [t, DRIVE_LIMIT_MINUTES]
  ).map((d) => ({
    ...d,
    drive_limit: DRIVE_LIMIT_MINUTES,
    minutes_left: Math.max(0, DRIVE_LIMIT_MINUTES - d.drive_minutes),
  }));

  const vehicles = store.all(
    `SELECT v.id, v.reg_no, v.status, v.lat, v.lng, v.speed, v.last_seen, d.name AS driver
       FROM vehicles v LEFT JOIN drivers d ON d.id = v.driver_id
      WHERE v.tenant_id = ? ORDER BY v.reg_no`,
    [t]
  );

  const documents = store.all(
    `SELECT doc.kind, doc.expires_on, v.reg_no
       FROM documents doc JOIN vehicles v ON v.id = doc.vehicle_id
      WHERE doc.tenant_id = ? ORDER BY doc.expires_on`,
    [t]
  );

  res.json({
    date: new Date().toISOString().slice(0, 10),
    tenant: tenant ? tenant.name : null,
    stats: {
      distance_km: stats.distance_km || 0,
      fuel_spend: stats.fuel_spend || 0,
      on_time_pct: stats.on_time_pct || 0,
      idle_cost: stats.idle_cost || 0,
    },
    at_risk: alerts.reduce((s, a) => s + (a.cost_at_risk || 0), 0),
    alerts,
    drivers,
    vehicles,
    documents,
  });
});

// ------------------------------------------------------------- fuel

app.get("/api/fuel", demoOrAuth, (req, res) => {
  const t = req.user.tenantId;
  const DIESEL = 88;

  const rows = store.all(
    `SELECT f.month_km, f.baseline_kmpl, f.actual_kmpl, f.gps_km, f.fuel, f.price,
            v.reg_no, d.name AS driver
       FROM fuel_stats f
       JOIN vehicles v ON v.id = f.vehicle_id
       LEFT JOIN drivers d ON d.id = v.driver_id
      WHERE f.tenant_id = ?
      ORDER BY (f.month_km / f.actual_kmpl - f.month_km / f.baseline_kmpl) DESC`,
    [t]
  ).map((r) => {
    const litresActual = r.month_km / r.actual_kmpl;
    const litresExpected = r.month_km / r.baseline_kmpl;
    const lossLitres = litresActual - litresExpected;
    const gapKm = r.month_km - r.gps_km;
    return {
      reg_no: r.reg_no,
      driver: r.driver,
      fuel: r.fuel,
      month_km: r.month_km,
      baseline_kmpl: r.baseline_kmpl,
      actual_kmpl: r.actual_kmpl,
      gps_km: r.gps_km,
      litres_actual: Math.round(litresActual),
      litres_expected: Math.round(litresExpected),
      loss_litres: Math.round(lossLitres),
      loss_rupees: Math.round(lossLitres * r.price),
      gap_km: gapKm,
      gap_pct: Math.round((gapKm / r.month_km) * 1000) / 10,
      variance_pct: Math.round(((r.actual_kmpl - r.baseline_kmpl) / r.baseline_kmpl) * 1000) / 10,
      flagged: r.actual_kmpl < r.baseline_kmpl * 0.92,
    };
  });

  const spend = rows.reduce((s, r) => s + r.litres_actual * 88, 0);
  const expected = rows.reduce((s, r) => s + r.litres_expected * 88, 0);

  const pumps = store.all(
    "SELECT name, fills, short_litres, note FROM pumps WHERE tenant_id = ? ORDER BY short_litres DESC",
    [t]
  ).map((p) => ({ ...p, short_rupees: Math.round(p.short_litres * DIESEL) }));

  res.json({
    tenant: (store.get("SELECT name FROM tenants WHERE id = ?", [t]) || {}).name || null,
    summary: {
      spend: Math.round(spend),
      expected: Math.round(expected),
      leakage: Math.round(spend - expected),
      flagged: rows.filter((r) => r.flagged).length,
      trucks: rows.length,
    },
    rows,
    pumps,
  });
});

// ------------------------------------------------------------- vehicles

app.get("/api/vehicles", auth, (req, res) => {
  res.json(store.all(
    `SELECT v.*, d.name AS driver FROM vehicles v LEFT JOIN drivers d ON d.id = v.driver_id
      WHERE v.tenant_id = ? ORDER BY v.reg_no`, [req.user.tenantId]));
});

app.post("/api/vehicles", auth, (req, res) => {
  const { reg_no, kind } = req.body || {};
  if (!reg_no) return bad(res, "reg_no is required.");
  const id = store.uid();
  store.run(
    "INSERT INTO vehicles (id,tenant_id,reg_no,kind,status,last_seen) VALUES (?,?,?,?,?,?)",
    [id, req.user.tenantId, reg_no, kind || "truck", "idle", store.now()]);
  res.status(201).json(store.get("SELECT * FROM vehicles WHERE id = ?", [id]));
});

app.patch("/api/vehicles/:id", auth, (req, res) => {
  const v = store.get("SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?", [req.params.id, req.user.tenantId]);
  if (!v) return res.status(404).json({ error: "Vehicle not found." });
  const fields = ["status", "driver_id", "lat", "lng", "speed", "kind", "reg_no"];
  for (const f of fields) {
    if (req.body && req.body[f] !== undefined) {
      store.run(`UPDATE vehicles SET ${f} = ? WHERE id = ?`, [req.body[f], v.id]);
    }
  }
  res.json(store.get("SELECT * FROM vehicles WHERE id = ?", [v.id]));
});

// ------------------------------------------------------------- drivers

app.get("/api/drivers", auth, (req, res) => {
  res.json(store.all(
    `SELECT d.*, v.reg_no FROM drivers d LEFT JOIN vehicles v ON v.id = d.vehicle_id
      WHERE d.tenant_id = ? ORDER BY d.name`, [req.user.tenantId]));
});

app.post("/api/drivers", auth, (req, res) => {
  const { name, phone, licence_no } = req.body || {};
  if (!name) return bad(res, "name is required.");
  const id = store.uid();
  store.run(
    "INSERT INTO drivers (id,tenant_id,name,phone,licence_no,status) VALUES (?,?,?,?,?,?)",
    [id, req.user.tenantId, name, phone || null, licence_no || null, "off duty"]);
  res.status(201).json(store.get("SELECT * FROM drivers WHERE id = ?", [id]));
});

// ------------------------------------------------------------- trips

app.get("/api/trips", auth, (req, res) => {
  res.json(store.all(
    `SELECT t.*, v.reg_no, d.name AS driver FROM trips t
       LEFT JOIN vehicles v ON v.id = t.vehicle_id
       LEFT JOIN drivers d ON d.id = t.driver_id
      WHERE t.tenant_id = ? ORDER BY t.created_at DESC`, [req.user.tenantId]));
});

app.post("/api/trips", auth, (req, res) => {
  const { lr_no, from_city, to_city, vehicle_id, driver_id, load_desc } = req.body || {};
  if (!lr_no || !from_city || !to_city) return bad(res, "lr_no, from_city and to_city are required.");
  const id = store.uid();
  store.run(
    "INSERT INTO trips (id,tenant_id,lr_no,vehicle_id,driver_id,from_city,to_city,status,load_desc,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [id, req.user.tenantId, lr_no, vehicle_id || null, driver_id || null, from_city, to_city, "assigned", load_desc || null, store.now()]);
  res.status(201).json(store.get("SELECT * FROM trips WHERE id = ?", [id]));
});

app.patch("/api/trips/:id", auth, (req, res) => {
  const t = store.get("SELECT * FROM trips WHERE id = ? AND tenant_id = ?", [req.params.id, req.user.tenantId]);
  if (!t) return res.status(404).json({ error: "Trip not found." });
  for (const f of ["status", "eta", "note", "vehicle_id", "driver_id"]) {
    if (req.body && req.body[f] !== undefined) {
      store.run(`UPDATE trips SET ${f} = ? WHERE id = ?`, [req.body[f], t.id]);
    }
  }
  res.json(store.get("SELECT * FROM trips WHERE id = ?", [t.id]));
});

// ------------------------------------------------------------- alerts

app.get("/api/alerts", auth, (req, res) => {
  res.json(store.all(
    `SELECT a.*, v.reg_no FROM alerts a LEFT JOIN vehicles v ON v.id = a.vehicle_id
      WHERE a.tenant_id = ? AND a.status = 'open' ORDER BY a.cost_at_risk DESC`, [req.user.tenantId]));
});

app.patch("/api/alerts/:id", auth, (req, res) => {
  const a = store.get("SELECT * FROM alerts WHERE id = ? AND tenant_id = ?", [req.params.id, req.user.tenantId]);
  if (!a) return res.status(404).json({ error: "Alert not found." });
  store.run("UPDATE alerts SET status = ? WHERE id = ?", [(req.body && req.body.status) || "acknowledged", a.id]);
  res.json(store.get("SELECT * FROM alerts WHERE id = ?", [a.id]));
});

// ------------------------------------------------------------- duty

app.get("/api/duty", auth, (req, res) => {
  res.json(store.all(
    `SELECT l.*, d.name AS driver FROM duty_logs l JOIN drivers d ON d.id = l.driver_id
      WHERE l.tenant_id = ? ORDER BY l.created_at DESC LIMIT 100`, [req.user.tenantId]));
});

app.post("/api/duty", auth, (req, res) => {
  const { driver_id, status, note } = req.body || {};
  if (!driver_id || !status) return bad(res, "driver_id and status are required.");
  const d = store.get("SELECT * FROM drivers WHERE id = ? AND tenant_id = ?", [driver_id, req.user.tenantId]);
  if (!d) return res.status(404).json({ error: "Driver not found." });
  const id = store.uid();
  store.run("INSERT INTO duty_logs VALUES (?,?,?,?,?,?)",
    [id, req.user.tenantId, driver_id, status, note || null, store.now()]);
  store.run("UPDATE drivers SET status = ? WHERE id = ?", [status, driver_id]);
  res.status(201).json({ id, driver_id, status, note: note || null });
});

// ------------------------------------------------------------- static

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "index.html"));
});

app.use((req, res) => res.status(404).json({ error: "Not found." }));

// ------------------------------------------------------------- start

(async () => {
  const reset = process.argv.includes("--reset");
  const info = await store.init();
  if (reset) {
    store.reset();
    console.log("Demo data reset.");
  } else if (info.created) {
    console.log("Database created with demo data.");
  }
  app.listen(PORT, () => {
    console.log(`FleetSetu API on http://localhost:${PORT}`);
    console.log(`Demo login: demo@fleetsetu.in / demo1234`);
  });
})();
