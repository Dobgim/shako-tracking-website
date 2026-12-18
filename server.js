const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

let DatabaseSync = null;
try {
  ({ DatabaseSync } = require("node:sqlite"));
} catch {
  DatabaseSync = null;
}

const ROOT = __dirname;
const parsedPort = Number.parseInt(process.env.PORT || "3000", 10);
const PORT = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 3000;
const HOST = process.env.HOST || "127.0.0.1";
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const defaultDbPath = isServerless
  ? path.join(os.tmpdir(), "northstar.sqlite")
  : path.resolve(ROOT, "data/northstar.sqlite");
const databasePath = process.env.DB_PATH
  ? path.resolve(ROOT, process.env.DB_PATH)
  : defaultDbPath;
const sessionCookie = "northstar_admin_session";
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const allowedStatuses = new Set(["booked", "picked_up", "in_transit", "customs", "out_for_delivery", "delivered", "delayed", "exception", "cancelled"]);
const allowedPaymentStatuses = new Set(["pending", "paid", "refunded", "not_required"]);
const allowedShipmentTypes = new Set(["parcel", "pallet", "container", "ocean_freight", "air_freight", "road_freight", "rail_freight", "specialist"]);
const loginAttempts = new Map();

let database = null;
let databaseInitError = null;

function initDatabase() {
  if (!DatabaseSync) {
    databaseInitError = new Error("SQLite (node:sqlite) is unavailable in this Node.js runtime.");
    return;
  }
  try {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    database = new DatabaseSync(databasePath);
  } catch (err) {
    console.warn("Falling back to in-memory SQLite database:", err.message);
    database = new DatabaseSync(":memory:");
  }
  database.exec(`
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
  initializeAdmin();
}

try {
  initDatabase();
} catch (error) {
  databaseInitError = error;
  console.error("Database initialization failed:", error.message);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function initializeAdmin() {
  const adminCount = database.prepare("SELECT COUNT(*) AS count FROM admins").get().count;
  if (adminCount > 0) return;

  const email = (process.env.ADMIN_EMAIL || "admin@northstar.local").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(24).toString("base64url");
  if (!email || !email.includes("@")) throw new Error("ADMIN_EMAIL must be a valid email address.");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must contain at least 12 characters.");

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
  database.prepare("INSERT INTO admins (email, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(email, salt, passwordHash, new Date().toISOString());

  if (!process.env.ADMIN_PASSWORD) {
    console.log("Initial admin account created. Save this one-time password now; it will not be printed again:");
    console.log(`Admin email: ${email}`);
    console.log(`Admin password: ${password}`);
    console.log("Only a password hash is stored in the database. Change the password from the Account security menu.");
  }
}

function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers
  });
  response.end(JSON.stringify(value));
}

function fail(status, message) {
  throw new HttpError(status, message);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > 100 * 1024) {
        tooLarge = true;
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(new HttpError(413, "Request body is too large."));
        return;
      }
      try {
        const content = Buffer.concat(chunks).toString("utf8");
        const body = content ? JSON.parse(content) : {};
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          reject(new HttpError(400, "Request body must be a JSON object."));
          return;
        }
        resolve(body);
      } catch {
        reject(new HttpError(400, "Request body must be valid JSON."));
      }
    });
    request.on("error", reject);
  });
}

function requireSameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return;
  try {
    if (new URL(origin).host !== request.headers.host) fail(403, "This request origin is not allowed.");
  } catch (error) {
    if (error instanceof HttpError) throw error;
    fail(403, "This request origin is not allowed.");
  }
}

function cookieValue(request, name) {
  const cookieHeader = request.headers.cookie || "";
  const pair = cookieHeader.split(";").map((value) => value.trim()).find((value) => value.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : "";
}

function findAdmin(request) {
  const token = cookieValue(request, sessionCookie);
  if (!token) return null;
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const now = Date.now();
  return database.prepare(`
    SELECT admins.id, admins.email
    FROM sessions JOIN admins ON admins.id = sessions.admin_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(tokenHash, now) || null;
}

function requireAdmin(request) {
  const admin = findAdmin(request);
  if (!admin) fail(401, "Please sign in to continue.");
  return admin;
}

function setSessionCookie(response, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader("Set-Cookie", `${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(sessionLifetimeMs / 1000)}${secure}`);
}

function clearSessionCookie(response) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader("Set-Cookie", `${sessionCookie}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
}

function takeLoginAttempt(request) {
  const address = request.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (loginAttempts.get(address) || []).filter((timestamp) => now - timestamp < 15 * 60 * 1000);
  if (recent.length >= 5) {
    loginAttempts.set(address, recent);
    fail(429, "Too many sign-in attempts. Wait 15 minutes and try again.");
  }
  return {
    recordFailure() {
      recent.push(now);
      loginAttempts.set(address, recent);
    },
    clear() {
      loginAttempts.delete(address);
    }
  };
}

function normalizeText(value, label, maxLength, required = false) {
  if (typeof value !== "string") {
    if (!required && (value === undefined || value === null)) return "";
    fail(400, `${label} must be text.`);
  }
  const text = value.trim();
  if (required && !text) fail(400, `${label} is required.`);
  if (text.length > maxLength) fail(400, `${label} must be ${maxLength} characters or fewer.`);
  return text;
}

function normalizeEmail(value, label) {
  const email = normalizeText(value, label, 160).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, `${label} must be a valid email address.`);
  return email;
}

function normalizeOptionalDate(value, label) {
  const date = normalizeText(value, label, 10);
  if (!date) return "";
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    fail(400, `${label} must be a valid date.`);
  }
  return date;
}

function normalizeNumber(value, label, { min = 0, max = 100000000, integer = false, defaultValue = null } = {}) {
  if ((value === undefined || value === null || value === "") && defaultValue !== null) return defaultValue;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    fail(400, `${label} must be a number between ${min} and ${max}${integer ? " (whole number)" : ""}.`);
  }
  return number;
}

function makeReference(prefix) {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${crypto.randomInt(100000, 1000000)}`;
}

function shipmentInput(body) {
  const status = normalizeText(body.status || "booked", "Shipment status", 32, true);
  const paymentStatus = normalizeText(body.paymentStatus || "pending", "Payment status", 24, true);
  const shipmentType = normalizeText(body.shipmentType || "parcel", "Shipping product", 32, true);
  const currency = normalizeText(body.currency || "USD", "Currency", 3, true).toUpperCase();
  if (!allowedStatuses.has(status)) fail(400, "Select a valid shipment status.");
  if (!allowedPaymentStatuses.has(paymentStatus)) fail(400, "Select a valid payment status.");
  if (!allowedShipmentTypes.has(shipmentType)) fail(400, "Select a valid shipping product.");
  if (!/^[A-Z]{3}$/.test(currency)) fail(400, "Currency must be a three-letter code.");

  return {
    senderName: normalizeText(body.senderName, "Sender name", 120, true),
    senderEmail: normalizeEmail(body.senderEmail, "Sender email"),
    senderPhone: normalizeText(body.senderPhone, "Sender phone", 40, true),
    senderAddress: normalizeText(body.senderAddress, "Sender address", 500, true),
    receiverName: normalizeText(body.receiverName, "Receiver name", 120, true),
    receiverEmail: normalizeEmail(body.receiverEmail, "Receiver email"),
    receiverPhone: normalizeText(body.receiverPhone, "Receiver phone", 40, true),
    receiverAddress: normalizeText(body.receiverAddress, "Receiver address", 500, true),
    origin: normalizeText(body.origin, "Origin", 160, true),
    destination: normalizeText(body.destination, "Destination", 160, true),
    shipmentType,
    packageDescription: normalizeText(body.packageDescription, "Package description", 1000, true),
    packageWeight: body.packageWeight === "" || body.packageWeight === undefined ? null : normalizeNumber(body.packageWeight, "Package weight", { min: 0, max: 1000000 }),
    packageDimensions: normalizeText(body.packageDimensions, "Package dimensions", 100),
    quantity: normalizeNumber(body.quantity, "Package count", { min: 1, max: 10000, integer: true, defaultValue: 1 }),
    shippingFee: normalizeNumber(body.shippingFee, "Shipping fee", { min: 0, max: 99999999, defaultValue: 0 }),
    currency,
    paymentStatus,
    status,
    estimatedDelivery: normalizeOptionalDate(body.estimatedDelivery, "Estimated delivery"),
    orderReference: normalizeText(body.orderReference, "Order reference", 80),
    remark: normalizeText(body.remark, "Internal remark", 1000)
  };
}

function shipmentById(id) {
  return database.prepare("SELECT * FROM shipments WHERE id = ?").get(id);
}

function listShipments() {
  return database.prepare("SELECT * FROM shipments ORDER BY created_at DESC").all();
}

function shipmentCreate(body) {
  const input = shipmentInput(body);
  const now = new Date().toISOString();
  let trackingNumber;
  let orderReference = input.orderReference;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    trackingNumber = makeReference("NS");
    if (!database.prepare("SELECT id FROM shipments WHERE tracking_number = ?").get(trackingNumber)) break;
    trackingNumber = "";
  }
  if (!trackingNumber) fail(500, "Could not generate a unique tracking reference. Please try again.");
  if (!orderReference) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      orderReference = makeReference("ORD");
      if (!database.prepare("SELECT id FROM shipments WHERE order_reference = ?").get(orderReference)) break;
      orderReference = "";
    }
    if (!orderReference) fail(500, "Could not generate a unique order reference. Please try again.");
  }

  database.exec("BEGIN");
  try {
    const result = database.prepare(`
      INSERT INTO shipments (
        tracking_number, order_reference, sender_name, sender_email, sender_phone, sender_address,
        receiver_name, receiver_email, receiver_phone, receiver_address, origin, destination,
        shipment_type, package_description, package_weight, package_dimensions, quantity, shipping_fee,
        currency, payment_status, status, estimated_delivery, remark, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      trackingNumber, orderReference, input.senderName, input.senderEmail, input.senderPhone, input.senderAddress,
      input.receiverName, input.receiverEmail, input.receiverPhone, input.receiverAddress, input.origin, input.destination,
      input.shipmentType, input.packageDescription, input.packageWeight, input.packageDimensions, input.quantity, input.shippingFee,
      input.currency, input.paymentStatus, input.status, input.estimatedDelivery, input.remark, now, now
    );
    const shipmentId = Number(result.lastInsertRowid);
    database.prepare(`
      INSERT INTO shipment_events (shipment_id, status, location, remark, event_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(shipmentId, input.status, input.origin, "Shipment booked. Tracking updates will appear here as it moves.", now);
    database.exec("COMMIT");
    return shipmentById(shipmentId);
  } catch (error) {
    database.exec("ROLLBACK");
    if (String(error.message).includes("UNIQUE constraint failed")) {
      fail(409, "That order reference is already in use. Enter a different reference.");
    }
    throw error;
  }
}

function shipmentUpdate(id, body) {
  const existing = shipmentById(id);
  if (!existing) fail(404, "Shipment not found.");
  const status = body.status === undefined ? existing.status : normalizeText(body.status, "Shipment status", 32, true);
  const paymentStatus = body.paymentStatus === undefined ? existing.payment_status : normalizeText(body.paymentStatus, "Payment status", 24, true);
  const location = body.location === undefined ? "" : normalizeText(body.location, "Current location", 160);
  const publicRemark = body.trackingRemark === undefined ? "" : normalizeText(body.trackingRemark, "Tracking update", 500);
  const internalRemark = body.remark === undefined ? existing.remark : normalizeText(body.remark, "Internal remark", 1000);
  const estimate = body.estimatedDelivery === undefined ? existing.estimated_delivery : normalizeOptionalDate(body.estimatedDelivery, "Estimated delivery");
  if (!allowedStatuses.has(status)) fail(400, "Select a valid shipment status.");
  if (!allowedPaymentStatuses.has(paymentStatus)) fail(400, "Select a valid payment status.");

  const updatedAt = new Date().toISOString();
  database.exec("BEGIN");
  try {
    database.prepare(`
      UPDATE shipments SET status = ?, payment_status = ?, estimated_delivery = ?, remark = ?, updated_at = ?
      WHERE id = ?
    `).run(status, paymentStatus, estimate, internalRemark, updatedAt, id);
    if (body.status !== undefined || body.location !== undefined || publicRemark) {
      const eventRemark = publicRemark || `Shipment status updated to ${status.replaceAll("_", " ")}.`;
      database.prepare(`
        INSERT INTO shipment_events (shipment_id, status, location, remark, event_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, status, location, eventRemark, updatedAt);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
  return shipmentById(id);
}

function adminSummary() {
  const counts = database.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('picked_up', 'in_transit', 'customs', 'out_for_delivery') THEN 1 ELSE 0 END) AS in_transit,
      SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN payment_status = 'pending' THEN 1 ELSE 0 END) AS payment_pending
    FROM shipments
  `).get();
  return Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, value || 0]));
}

async function handleApi(request, response, url) {
  const pathname = url.pathname;
  if (!pathname.startsWith("/api/")) return false;
  if (request.method === "POST" || request.method === "PATCH" || request.method === "DELETE") requireSameOrigin(request);

  if (pathname === "/api/health" && request.method === "GET") {
    sendJson(response, 200, { status: "ok", database: "connected" });
    return true;
  }

  if (pathname === "/api/track" && request.method === "GET") {
    const trackingNumber = (url.searchParams.get("number") || "").trim().toUpperCase();
    if (!trackingNumber || trackingNumber.length > 64) fail(400, "Enter a valid tracking reference.");
    const shipment = database.prepare(`
      SELECT tracking_number, order_reference, origin, destination, shipment_type,
             package_description, package_weight, package_dimensions, quantity,
             shipping_fee, currency, payment_status, status, estimated_delivery,
             created_at, updated_at
      FROM shipments WHERE tracking_number = ?
    `).get(trackingNumber);
    if (!shipment) fail(404, "We could not find that tracking reference. Check the number or contact our team.");
    const events = database.prepare(`
      SELECT status, location, remark, event_at
      FROM shipment_events WHERE shipment_id = (SELECT id FROM shipments WHERE tracking_number = ?)
      ORDER BY event_at ASC, id ASC
    `).all(trackingNumber);
    sendJson(response, 200, { shipment, events });
    return true;
  }

  if (pathname === "/api/admin/login" && request.method === "POST") {
    const attempt = takeLoginAttempt(request);
    const body = await readJson(request);
    const email = normalizeText(body.email, "Email", 160, true).toLowerCase();
    const password = normalizeText(body.password, "Password", 1024, true);
    const admin = database.prepare("SELECT id, email, password_salt, password_hash FROM admins WHERE email = ?").get(email);
    const candidate = admin ? crypto.scryptSync(password, admin.password_salt, 64) : Buffer.alloc(64);
    const expected = admin ? Buffer.from(admin.password_hash, "hex") : Buffer.alloc(64);
    const valid = admin && expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected);
    if (!valid) {
      attempt.recordFailure();
      fail(401, "Email or password is incorrect.");
    }
    attempt.clear();
    database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
    const token = crypto.randomBytes(32).toString("base64url");
    const now = Date.now();
    database.prepare("INSERT INTO sessions (token_hash, admin_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .run(crypto.createHash("sha256").update(token).digest("hex"), admin.id, now, now + sessionLifetimeMs);
    setSessionCookie(response, token);
    sendJson(response, 200, { admin: { email: admin.email } });
    return true;
  }

  if (pathname === "/api/admin/session" && request.method === "GET") {
    const admin = findAdmin(request);
    sendJson(response, 200, { admin: admin ? { email: admin.email } : null });
    return true;
  }

  if (pathname === "/api/admin/logout" && request.method === "POST") {
    const token = cookieValue(request, sessionCookie);
    if (token) {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    }
    clearSessionCookie(response);
    sendJson(response, 200, { message: "Signed out." });
    return true;
  }

  if (pathname === "/api/admin/password" && request.method === "POST") {
    const admin = requireAdmin(request);
    const body = await readJson(request);
    const currentPassword = normalizeText(body.currentPassword, "Current password", 1024, true);
    const newPassword = normalizeText(body.newPassword, "New password", 1024, true);
    if (newPassword.length < 12) fail(400, "New password must contain at least 12 characters.");
    const record = database.prepare("SELECT password_salt, password_hash FROM admins WHERE id = ?").get(admin.id);
    const candidate = crypto.scryptSync(currentPassword, record.password_salt, 64);
    const expected = Buffer.from(record.password_hash, "hex");
    if (!crypto.timingSafeEqual(candidate, expected)) fail(401, "Current password is incorrect.");
    if (currentPassword === newPassword) fail(400, "Choose a new password different from your current password.");
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = crypto.scryptSync(newPassword, salt, 64).toString("hex");
    database.prepare("UPDATE admins SET password_salt = ?, password_hash = ? WHERE id = ?").run(salt, passwordHash, admin.id);
    database.prepare("DELETE FROM sessions WHERE admin_id = ?").run(admin.id);
    clearSessionCookie(response);
    sendJson(response, 200, { message: "Password changed. Sign in again with your new password." });
    return true;
  }

  if (pathname === "/api/admin/summary" && request.method === "GET") {
    requireAdmin(request);
    sendJson(response, 200, { summary: adminSummary(), recent: listShipments().slice(0, 8) });
    return true;
  }

  if (pathname === "/api/admin/shipments" && request.method === "GET") {
    requireAdmin(request);
    sendJson(response, 200, { shipments: listShipments() });
    return true;
  }

  if (pathname === "/api/admin/shipments" && request.method === "POST") {
    requireAdmin(request);
    const shipment = shipmentCreate(await readJson(request));
    sendJson(response, 201, { shipment });
    return true;
  }

  const shipmentMatch = pathname.match(/^\/api\/admin\/shipments\/(\d+)$/);
  if (shipmentMatch && request.method === "GET") {
    requireAdmin(request);
    const shipment = shipmentById(Number(shipmentMatch[1]));
    if (!shipment) fail(404, "Shipment not found.");
    const events = database.prepare(`
      SELECT id, status, location, remark, event_at
      FROM shipment_events WHERE shipment_id = ?
      ORDER BY event_at ASC, id ASC
    `).all(shipment.id);
    sendJson(response, 200, { shipment, events });
    return true;
  }
  if (shipmentMatch && request.method === "PATCH") {
    requireAdmin(request);
    const shipment = shipmentUpdate(Number(shipmentMatch[1]), await readJson(request));
    sendJson(response, 200, { shipment });
    return true;
  }
  if (shipmentMatch && request.method === "DELETE") {
    requireAdmin(request);
    const id = Number(shipmentMatch[1]);
    const existing = shipmentById(id);
    if (!existing) fail(404, "Shipment not found.");
    database.prepare("DELETE FROM shipments WHERE id = ?").run(id);
    sendJson(response, 200, { deleted: true, tracking_number: existing.tracking_number });
    return true;
  }

  fail(404, "API route not found.");
}

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"]
]);

function serveStatic(request, response, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    fail(400, "Invalid URL path.");
  }
  if (pathname === "/") pathname = "/index.html";
  const relativePath = pathname.replace(/^[/\\]+/, "");
  const filePath = path.resolve(ROOT, relativePath);
  if (!filePath.startsWith(`${ROOT}${path.sep}`) || !contentTypes.has(path.extname(filePath).toLowerCase())) {
    fail(404, "Page not found.");
  }
  let stats;
  try {
    stats = fs.statSync(filePath);
  } catch {
    fail(404, "Page not found.");
  }
  if (!stats.isFile()) fail(404, "Page not found.");
  response.writeHead(200, {
    "Content-Type": contentTypes.get(path.extname(filePath).toLowerCase()),
    "Content-Length": stats.size,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff"
  });
  fs.createReadStream(filePath).pipe(response);
}

async function handleRequest(request, response) {
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https://images.unsplash.com https://maps.googleapis.com https://maps.gstatic.com data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self' https://maps.googleapis.com https://maps.gstatic.com; connect-src 'self' https://maps.googleapis.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname === "/api/config" && request.method === "GET") {
      sendJson(response, 200, { mapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "" });
      return;
    }
    if (url.pathname.startsWith("/api/") && (!database || databaseInitError)) {
      fail(503, databaseInitError ? databaseInitError.message : "Database is currently unavailable.");
    }
    const handled = await handleApi(request, response, url);
    if (handled) return;
    if (request.method !== "GET" && request.method !== "HEAD") fail(405, "Method not allowed.");
    serveStatic(request, response, url);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status >= 500) console.error("Request failed:", error);
    if (response.headersSent) {
      response.destroy();
      return;
    }
    sendJson(response, status, { error: status === 500 ? "An unexpected server error occurred." : error.message });
  }
}

module.exports = handleRequest;

if (require.main === module && !process.env.VERCEL) {
  const server = http.createServer(handleRequest);

  server.on("error", (error) => {
    console.error("Could not start Northstar Logistics:", error.message);
    if (database) database.close();
    process.exitCode = 1;
  });

  server.listen(PORT, HOST, () => {
    console.log(`Northstar Logistics is running at http://${HOST}:${PORT}`);
    console.log(`SQLite database: ${databasePath}`);
  });

  function shutdown() {
    server.close(() => {
      if (database) database.close();
      process.exit(0);
    });
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
