/**
 * FleetSetu data layer.
 *
 * Uses sql.js - a portable SQLite build that runs in plain JavaScript, so the
 * server needs no native compilation and no database installation. The whole
 * database is one file: server/data/fleetsetu.db
 *
 * When the product goes to real customers this file is the only one that has
 * to change: the SQL below moves to PostgreSQL with PostGIS.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const initSqlJs = require("sql.js");

const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "fleetsetu.db");

let db = null;

const SCHEMA = `
CREATE TABLE tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL
);

CREATE TABLE drivers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  licence_no TEXT,
  status TEXT NOT NULL DEFAULT 'off duty',
  drive_minutes INTEGER NOT NULL DEFAULT 0,
  shift_minutes INTEGER NOT NULL DEFAULT 0,
  cycle_minutes INTEGER NOT NULL DEFAULT 0,
  rest_minutes INTEGER NOT NULL DEFAULT 480,
  vehicle_id TEXT
);

CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  reg_no TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'truck',
  status TEXT NOT NULL DEFAULT 'idle',
  driver_id TEXT,
  lat REAL,
  lng REAL,
  speed INTEGER NOT NULL DEFAULT 0,
  last_seen TEXT
);

CREATE TABLE trips (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  lr_no TEXT NOT NULL,
  vehicle_id TEXT,
  driver_id TEXT,
  from_city TEXT NOT NULL,
  to_city TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'assigned',
  eta TEXT,
  load_desc TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE alerts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  vehicle_id TEXT,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT,
  cost_at_risk INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE duty_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  driver_id TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  expires_on TEXT
);

CREATE TABLE stats (
  tenant_id TEXT PRIMARY KEY,
  distance_km INTEGER NOT NULL DEFAULT 0,
  fuel_spend INTEGER NOT NULL DEFAULT 0,
  on_time_pct INTEGER NOT NULL DEFAULT 0,
  idle_cost INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE fuel_stats (
  tenant_id TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  month_km INTEGER NOT NULL,
  baseline_kmpl REAL NOT NULL,
  actual_kmpl REAL NOT NULL,
  gps_km INTEGER NOT NULL,
  fuel TEXT NOT NULL DEFAULT 'diesel',
  price REAL NOT NULL DEFAULT 88,
  PRIMARY KEY (tenant_id, vehicle_id)
);

CREATE TABLE pumps (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  fills INTEGER NOT NULL DEFAULT 0,
  short_litres REAL NOT NULL DEFAULT 0,
  note TEXT
);
`;

function uid() {
  return crypto.randomUUID();
}

function now() {
  return new Date().toISOString();
}

let pendingSave = false;

function save() {
  if (!db) return;
  if (pendingSave) return;
  pendingSave = true;
  setTimeout(() => {
    pendingSave = false;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
  }, 40);
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

function get(sql, params = []) {
  return all(sql, params)[0] || null;
}

function run(sql, params = []) {
  db.run(sql, params);
  save();
}

// ---------------------------------------------------------------- seed

function seed(db_) {
  const tenantId = uid();
  const t = now();

  db_.run("INSERT INTO tenants VALUES (?,?,?)", [tenantId, "Punjab Roadlines (demo)", t]);

  const { hashPassword } = require("./auth");
  db_.run("INSERT INTO users VALUES (?,?,?,?,?,?,?)", [
    uid(), tenantId, "Paramjeet Kaur", "demo@fleetsetu.in",
    hashPassword("demo1234"), "owner", t,
  ]);

  const drivers = [
    ["Gurpreet Singh", "+91 98765 10001", "PB-10-2019-004471", "driving", 378, 655, 1590, 485, "PB-10-AX-4471"],
    ["Ramesh Yadav", "+91 98765 10002", "HR-55-2018-012008", "driving", 528, 610, 1410, 450, "HR-55-BT-1208"],
    ["Sunil Kumar", "+91 98765 10003", "DL-1C-2017-009932", "driving", 570, 660, 1680, 400, "DL-1C-AB-9932"],
    ["Jaspreet Kaur", "+91 98765 10004", "PB-08-2020-009014", "driving", 246, 420, 1260, 555, "PB-08-MN-9014"],
    ["Harjit Kaur", "+91 98765 10005", "PB-10-2016-007712", "on duty", 72, 180, 900, 620, "PB-10-CD-7712"],
    ["Mahendra Rathore", "+91 98765 10006", "RJ-14-2019-003390", "rest", 0, 0, 0, 125, "RJ-14-GH-3390"],
  ];
  const driverIds = {};
  for (const d of drivers) {
    const id = uid();
    driverIds[d[0]] = id;
    db_.run(
      "INSERT INTO drivers (id,tenant_id,name,phone,licence_no,status,drive_minutes,shift_minutes,cycle_minutes,rest_minutes,vehicle_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      [id, tenantId, ...d]
    );
  }

  const vehicles = [
    ["PB-10-AX-4471", "halted", "Gurpreet Singh", 30.11, 76.72, 0],
    ["HR-55-BT-1208", "moving", "Ramesh Yadav", 29.39, 76.85, 44],
    ["DL-1C-AB-9932", "moving", "Sunil Kumar", 28.74, 77.11, 61],
    ["PB-10-CD-7712", "loading", "Harjit Kaur", 30.88, 75.86, 0],
    ["PB-08-MN-9014", "moving", "Jaspreet Kaur", 31.29, 75.62, 54],
    ["CH-01-AK-6650", "blocked", "Balwinder Singh", 30.73, 76.78, 0],
    ["RJ-14-GH-3390", "delivered", "Mahendra Rathore", 26.95, 75.82, 0],
    ["UP-14-KL-2287", "idle", "Anil Verma", 28.46, 77.03, 0],
  ];
  const vehicleIds = {};
  for (const v of vehicles) {
    const id = uid();
    vehicleIds[v[0]] = id;
    db_.run(
      "INSERT INTO vehicles (id,tenant_id,reg_no,status,driver_id,lat,lng,speed,last_seen) VALUES (?,?,?,?,?,?,?,?,?)",
      [id, tenantId, v[0], v[1], driverIds[v[2]] || null, v[3], v[4], v[5], t]
    );
  }

  // Link each driver to the vehicle row, now that vehicle ids exist.
  for (const v of vehicles) {
    if (v[2] && driverIds[v[2]]) {
      db_.run("UPDATE drivers SET vehicle_id = ? WHERE id = ?", [vehicleIds[v[0]], driverIds[v[2]]]);
    }
  }

  const trips = [
    ["LR-20841", "PB-10-CD-7712", "Harjit Kaur", "Ludhiana", "Delhi", "assigned", null, "18.4 t steel", "Loading"],
    ["LR-20844", "CH-01-AK-6650", "Balwinder Singh", "Chandigarh", "Jaipur", "assigned", null, "12 t cement", "Docs pending"],
    ["LR-20833", "PB-10-AX-4471", "Gurpreet Singh", "Ludhiana", "Delhi", "in transit", "14:20", "18.4 t steel", null],
    ["LR-20837", "HR-55-BT-1208", "Ramesh Yadav", "Ambala", "Delhi", "in transit", "15:05", "9 t auto parts", null],
    ["LR-20839", "PB-08-MN-9014", "Jaspreet Kaur", "Jalandhar", "Delhi", "in transit", "16:40", "14 t textiles", null],
    ["LR-20821", "RJ-14-GH-3390", "Mahendra Rathore", "Delhi", "Jaipur", "delivered", null, "20 t FMCG", "POD signed"],
    ["LR-20818", "UP-14-KL-2287", "Anil Verma", "Ludhiana", "Gurugram", "delivered", null, "11 t plywood", "POD signed"],
    ["LR-20812", "DL-1C-AB-9932", "Sunil Kumar", "Amritsar", "Chandigarh", "delivered", null, "16 t rice", "POD signed"],
  ];
  for (const tr of trips) {
    db_.run(
      "INSERT INTO trips (id,tenant_id,lr_no,vehicle_id,driver_id,from_city,to_city,status,eta,load_desc,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      [uid(), tenantId, tr[0], vehicleIds[tr[1]] || null, driverIds[tr[2]] || null,
       tr[3], tr[4], tr[5], tr[6], tr[7], tr[8], t]
    );
  }

  const alerts = [
    ["high", "Truck halted 42 minutes at Karnal", "PB-10-AX-4471 · Gurpreet Singh · no reason recorded", 18400, "PB-10-AX-4471"],
    ["mid", "Route deviation, 8 km off corridor", "HR-55-BT-1208 · Ramesh Yadav · 11 minutes ago", 0, "HR-55-BT-1208"],
    ["mid", "Rest due in 30 minutes", "DL-1C-AB-9932 · Sunil Kumar · 9 h 30 m of 10 h driven", 0, "DL-1C-AB-9932"],
    ["low", "e-way bill missing on LR-20844", "CH-01-AK-6650 · Balwinder Singh · truck cannot leave", 0, "CH-01-AK-6650"],
    ["low", "Insurance expires in 12 days", "PB-10-CD-7712 · renew before 13 January", 0, "PB-10-CD-7712"],
  ];
  for (const a of alerts) {
    db_.run(
      "INSERT INTO alerts (id,tenant_id,vehicle_id,severity,title,detail,cost_at_risk,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [uid(), tenantId, vehicleIds[a[4]] || null, a[0], a[1], a[2], a[3], "open", t]
    );
  }

  const docs = [
    ["PB-10-CD-7712", "Insurance", "2027-01-13"],
    ["PB-10-AX-4471", "Fitness", "2027-03-02"],
    ["DL-1C-AB-9932", "Permit", "2026-12-28"],
  ];
  for (const d of docs) {
    db_.run("INSERT INTO documents VALUES (?,?,?,?,?)",
      [uid(), tenantId, vehicleIds[d[0]] || null, d[1], d[2]]);
  }

  // Fuel audit: each truck measured against its own 6-week baseline, not
  // against another truck and not against a manufacturer figure.
  const fuel = [
    ["PB-10-AX-4471", 6240, 4.10, 3.55, 6180, "diesel", 88],
    ["HR-55-BT-1208", 5418, 3.85, 3.80, 5360, "diesel", 88],
    ["DL-1C-AB-9932", 7122, 4.20, 4.18, 7050, "diesel", 88],
    ["PB-10-CD-7712", 5210, 3.60, 3.18, 4870, "diesel", 88],
    ["PB-08-MN-9014", 6820, 4.40, 4.35, 6775, "diesel", 88],
    ["CH-01-AK-6650", 3912, 8.90, 8.85, 3880, "diesel", 88],
    ["RJ-14-GH-3390", 4980, 3.95, 3.48, 4795, "diesel", 88],
    ["UP-14-KL-2287", 4610, 4.05, 4.02, 4570, "diesel", 88],
  ];
  for (const f of fuel) {
    if (!vehicleIds[f[0]]) continue;
    db_.run(
      "INSERT INTO fuel_stats (tenant_id,vehicle_id,month_km,baseline_kmpl,actual_kmpl,gps_km,fuel,price) VALUES (?,?,?,?,?,?,?,?)",
      [tenantId, vehicleIds[f[0]], f[1], f[2], f[3], f[4], f[5], f[6]]
    );
  }

  const pumps = [
    ["HP pump, Karnal bypass", 14, 43.2, "Same truck runs 9% worse after fills here than elsewhere"],
    ["IOC, Ambala Cantt", 9, 16.4, "Two fills 4 L short of the slip quantity"],
    ["HP, Ludhiana Focal Point", 22, 0, "No variance found"],
  ];
  for (const p of pumps) {
    db_.run("INSERT INTO pumps VALUES (?,?,?,?,?,?)",
      [uid(), tenantId, p[0], p[1], p[2], p[3]]);
  }

  db_.run("INSERT INTO stats VALUES (?,?,?,?,?)", [tenantId, 2140, 41200, 86, 6800]);

  return tenantId;
}

// ---------------------------------------------------------------- init

async function init() {
  const SQL = await initSqlJs({
    locateFile: (f) => path.join(__dirname, "node_modules", "sql.js", "dist", f),
  });

  if (fs.existsSync(DB_FILE)) {
    db = new SQL.Database(fs.readFileSync(DB_FILE));
    return { created: false };
  }

  db = new SQL.Database();
  db.run(SCHEMA);
  const tenantId = seed(db);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
  return { created: true, tenantId };
}

function reset() {
  db = new (db.constructor)();
  db.run(SCHEMA);
  const tenantId = seed(db);
  fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
  return tenantId;
}

module.exports = { init, reset, all, get, run, uid, now, DB_FILE };
