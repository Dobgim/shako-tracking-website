/*! Copyright (c) 2026 Continental Freight Xpress. All rights reserved. Proprietary and confidential. Unauthorized copying, cloning, modification or distribution of this file, via any medium, is strictly prohibited. See https://continentalfreightxpress.com/terms.html */
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = __dirname;
const postgresUrl = (process.env.DATABASE_URL || process.env.POSTGRES_URL || "").trim();
const isPostgres = Boolean(postgresUrl);

let pgPool = null;
let sqliteDb = null;
let initPromise = null;

// Columns added after the first release. Each entry: [name, SQLite type, Postgres type].
const EXTRA_SHIPMENT_COLUMNS = [
  ["distance_band", "TEXT NOT NULL DEFAULT ''", "TEXT NOT NULL DEFAULT ''"],
  ["package_length", "REAL", "DOUBLE PRECISION"],
  ["package_width", "REAL", "DOUBLE PRECISION"],
  ["package_height", "REAL", "DOUBLE PRECISION"],
  ["fragile", "INTEGER NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"],
  ["express_delivery", "INTEGER NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"],
  ["insurance", "INTEGER NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"],
  ["packaging", "INTEGER NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"]
];

const MOVING_STATUSES = ["picked_up", "departed_facility", "in_transit", "customs_cleared", "out_for_delivery"];

function toPgPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function getSqliteDb() {
  if (sqliteDb) return sqliteDb;
  let DatabaseSync;
  ({ DatabaseSync } = require("node:sqlite"));
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const defaultDbPath = isServerless
    ? path.join(os.tmpdir(), "northstar.sqlite")
    : path.resolve(ROOT, "data/northstar.sqlite");
  const databasePath = process.env.DB_PATH
    ? path.resolve(ROOT, process.env.DB_PATH)
    : defaultDbPath;

  try {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    sqliteDb = new DatabaseSync(databasePath);
  } catch (err) {
    console.warn("Falling back to in-memory SQLite database:", err.message);
    sqliteDb = new DatabaseSync(":memory:");
  }
  sqliteDb.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shipments (
      id INTEGER PRIMARY KEY,
      tracking_number TEXT NOT NULL UNIQUE,
      order_reference TEXT NOT NULL UNIQUE,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL DEFAULT '',
      sender_phone TEXT NOT NULL,
      sender_address TEXT NOT NULL,
      receiver_name TEXT NOT NULL,
      receiver_email TEXT NOT NULL DEFAULT '',
      receiver_phone TEXT NOT NULL,
      receiver_address TEXT NOT NULL,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      shipment_type TEXT NOT NULL,
      package_description TEXT NOT NULL,
      package_weight REAL,
      package_dimensions TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1,
      shipping_fee REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_status TEXT NOT NULL DEFAULT 'pending',
      status TEXT NOT NULL DEFAULT 'booked',
      estimated_delivery TEXT NOT NULL DEFAULT '',
      remark TEXT NOT NULL DEFAULT '',
      transit_ms INTEGER NOT NULL DEFAULT 0,
      moving_since TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shipment_events (
      id INTEGER PRIMARY KEY,
      shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      remark TEXT NOT NULL DEFAULT '',
      event_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments(tracking_number);
    CREATE INDEX IF NOT EXISTS idx_shipments_created ON shipments(created_at);
    CREATE INDEX IF NOT EXISTS idx_events_shipment ON shipment_events(shipment_id, event_at);
  `);
  const columns = new Set(sqliteDb.prepare("PRAGMA table_info(shipments)").all().map((col) => col.name));
  if (!columns.has("transit_ms")) sqliteDb.exec("ALTER TABLE shipments ADD COLUMN transit_ms INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("moving_since")) sqliteDb.exec("ALTER TABLE shipments ADD COLUMN moving_since TEXT NOT NULL DEFAULT ''");
  for (const [name, sqliteType] of EXTRA_SHIPMENT_COLUMNS) {
    if (!columns.has(name)) sqliteDb.exec(`ALTER TABLE shipments ADD COLUMN ${name} ${sqliteType}`);
  }
  return sqliteDb;
}

function getPgPool() {
  if (pgPool) return pgPool;
  const { Pool } = require("pg");
  pgPool = new Pool({
    connectionString: postgresUrl,
    ssl: postgresUrl.includes("localhost") || postgresUrl.includes("127.0.0.1")
      ? false
      : { rejectUnauthorized: false },
    max: 5
  });
  return pgPool;
}

async function initSchemaAndAdmin() {
  if (isPostgres) {
    const pool = getPgPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS admins (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
        created_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS shipments (
        id SERIAL PRIMARY KEY,
        tracking_number TEXT NOT NULL UNIQUE,
        order_reference TEXT NOT NULL UNIQUE,
        sender_name TEXT NOT NULL,
        sender_email TEXT NOT NULL DEFAULT '',
        sender_phone TEXT NOT NULL,
        sender_address TEXT NOT NULL,
        receiver_name TEXT NOT NULL,
        receiver_email TEXT NOT NULL DEFAULT '',
        receiver_phone TEXT NOT NULL,
        receiver_address TEXT NOT NULL,
        origin TEXT NOT NULL,
        destination TEXT NOT NULL,
        shipment_type TEXT NOT NULL,
        package_description TEXT NOT NULL,
        package_weight DOUBLE PRECISION,
        package_dimensions TEXT NOT NULL DEFAULT '',
        quantity INTEGER NOT NULL DEFAULT 1,
        shipping_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'USD',
        payment_status TEXT NOT NULL DEFAULT 'pending',
        status TEXT NOT NULL DEFAULT 'booked',
        estimated_delivery TEXT NOT NULL DEFAULT '',
        remark TEXT NOT NULL DEFAULT '',
        transit_ms BIGINT NOT NULL DEFAULT 0,
        moving_since TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS shipment_events (
        id SERIAL PRIMARY KEY,
        shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        remark TEXT NOT NULL DEFAULT '',
        event_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments(tracking_number);
      CREATE INDEX IF NOT EXISTS idx_shipments_created ON shipments(created_at);
      CREATE INDEX IF NOT EXISTS idx_events_shipment ON shipment_events(shipment_id, event_at);
      ALTER TABLE shipments ADD COLUMN IF NOT EXISTS transit_ms BIGINT NOT NULL DEFAULT 0;
      ALTER TABLE shipments ADD COLUMN IF NOT EXISTS moving_since TEXT NOT NULL DEFAULT '';
    `);
    await pool.query(EXTRA_SHIPMENT_COLUMNS.map(([name, , pgType]) => `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS ${name} ${pgType};`).join("\n"));
  } else {
    getSqliteDb();
  }

  // Shipments that were already moving before progress tracking existed start their clock from their last update.
  await rawRun(
    `UPDATE shipments SET moving_since = updated_at WHERE moving_since = '' AND status IN (${MOVING_STATUSES.map(() => "?").join(", ")})`,
    MOVING_STATUSES
  );

  const row = await rawGet("SELECT COUNT(*) AS count FROM admins");
  if (Number(row?.count || 0) > 0) return;

  const email = (process.env.ADMIN_EMAIL || "admin@continentalfreightxpress.com").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(24).toString("base64url");
  if (!email || !email.includes("@")) throw new Error("ADMIN_EMAIL must be a valid email address.");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must contain at least 12 characters.");

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
  await rawRun(
    "INSERT INTO admins (email, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?)",
    [email, salt, passwordHash, new Date().toISOString()]
  );

  if (!process.env.ADMIN_PASSWORD) {
    console.log("Initial admin account created. Save this one-time password now; it will not be printed again:");
    console.log(`Admin email: ${email}`);
    console.log(`Admin password: ${password}`);
  }
}

function ensureReady() {
  if (!initPromise) {
    initPromise = initSchemaAndAdmin().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function rawGet(sql, params = []) {
  if (isPostgres) {
    const res = await getPgPool().query(toPgPlaceholders(sql), params);
    return res.rows[0] || null;
  }
  return getSqliteDb().prepare(sql).get(...params) || null;
}

async function rawAll(sql, params = []) {
  if (isPostgres) {
    const res = await getPgPool().query(toPgPlaceholders(sql), params);
    return res.rows;
  }
  return getSqliteDb().prepare(sql).all(...params);
}

async function rawRun(sql, params = []) {
  if (isPostgres) {
    const res = await getPgPool().query(toPgPlaceholders(sql), params);
    return { changes: res.rowCount || 0, lastInsertRowid: res.rows?.[0]?.id ?? null };
  }
  return getSqliteDb().prepare(sql).run(...params);
}

async function get(sql, params = []) {
  await ensureReady();
  return rawGet(sql, params);
}

async function all(sql, params = []) {
  await ensureReady();
  return rawAll(sql, params);
}

async function run(sql, params = []) {
  await ensureReady();
  return rawRun(sql, params);
}

async function insertReturningId(sql, params = []) {
  await ensureReady();
  if (isPostgres) {
    const pgSql = `${toPgPlaceholders(sql)} RETURNING id`;
    const res = await getPgPool().query(pgSql, params);
    return Number(res.rows[0].id);
  }
  const res = getSqliteDb().prepare(sql).run(...params);
  return Number(res.lastInsertRowid);
}

function close() {
  if (pgPool) {
    pgPool.end().catch(() => {});
    pgPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

module.exports = {
  isPostgres,
  MOVING_STATUSES,
  engine: isPostgres ? "postgres" : "sqlite",
  ensureReady,
  get,
  all,
  run,
  insertReturningId,
  close
};
