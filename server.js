/*! Copyright (c) 2026 Continental Freight Xpress. All rights reserved. Proprietary and confidential. Unauthorized copying, cloning, modification or distribution of this file, via any medium, is strictly prohibited. See https://continentalfreightxpress.com/terms.html */
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const db = require("./db");
const mailer = require("./mailer");

const ROOT = __dirname;
const parsedPort = Number.parseInt(process.env.PORT || "3000", 10);
const PORT = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 3000;
const HOST = process.env.HOST || "127.0.0.1";
const sessionCookie = "northstar_admin_session";
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const allowedStatuses = new Set([
  "booked",
  "pending_pickup",
  "picked_up",
  "at_origin_hub",
  "departed_facility",
  "in_transit",
  "arrived_at_hub",
  "customs",
  "customs_cleared",
  "on_hold",
  "awaiting_payment",
  "out_for_delivery",
  "delivery_attempted",
  "ready_for_pickup",
  "delivered",
  "delayed",
  "exception",
  "returned_to_sender",
  "cancelled"
]);
const allowedPaymentStatuses = new Set(["pending", "paid", "refunded", "not_required"]);
const allowedDistanceBands = new Set(["", "local", "regional", "national", "international"]);

function normalizeFlag(value) {
  if (value === true || value === 1) return 1;
  if (typeof value === "string") return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase()) ? 1 : 0;
  return 0;
}

function optionalCm(value, label) {
  return value === "" || value === undefined || value === null ? null : normalizeNumber(value, label, { min: 0, max: 100000 });
}

const allowedShipmentTypes = new Set(["parcel", "pallet", "container", "ocean_freight", "air_freight", "road_freight", "rail_freight", "specialist"]);
const loginAttempts = new Map();
const contactAttempts = new Map();

function takeContactAttempt(request) {
  const forwarded = (request.headers["x-forwarded-for"] || "").toString().split(",")[0].trim();
  const address = forwarded || request.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (contactAttempts.get(address) || []).filter((timestamp) => now - timestamp < 60 * 60 * 1000);
  if (recent.length >= 5) fail(429, "You have sent several messages already. Please wait a while, or email us directly.");
  recent.push(now);
  contactAttempts.set(address, recent);
}
const movingStatuses = new Set(db.MOVING_STATUSES);

// Progress is stored as the total time a shipment has spent moving. Pausing (e.g. on hold) banks the
// elapsed time; resuming starts a new moving stretch, so the package continues from where it stopped.
function nextTransitState(existing, newStatus, nowIso) {
  let transitMs = Number(existing?.transit_ms || 0);
  if (existing?.moving_since) {
    const since = Date.parse(existing.moving_since);
    if (Number.isFinite(since)) transitMs += Math.max(0, Date.parse(nowIso) - since);
  }
  if (newStatus === "booked" || newStatus === "pending_pickup" || newStatus === "cancelled" || newStatus === "returned_to_sender") transitMs = 0;
  return { transitMs: Math.round(transitMs), movingSince: movingStatuses.has(newStatus) ? nowIso : "" };
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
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

async function findAdmin(request) {
  const token = cookieValue(request, sessionCookie);
  if (!token) return null;
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const now = Date.now();
  return db.get(`
    SELECT admins.id, admins.email
    FROM sessions JOIN admins ON admins.id = sessions.admin_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `, [tokenHash, now]);
}

async function requireAdmin(request) {
  const admin = await findAdmin(request);
  if (!admin) fail(401, "Please sign in to continue.");
  return admin;
}

function setSessionCookie(response, token) {
  const secure = process.env.NODE_ENV === "production" || process.env.VERCEL ? "; Secure" : "";
  response.setHeader("Set-Cookie", `${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(sessionLifetimeMs / 1000)}${secure}`);
}

function clearSessionCookie(response) {
  const secure = process.env.NODE_ENV === "production" || process.env.VERCEL ? "; Secure" : "";
  response.setHeader("Set-Cookie", `${sessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function takeLoginAttempt(request) {
  const forwarded = (request.headers["x-forwarded-for"] || "").toString().split(",")[0].trim();
  const address = forwarded || request.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (loginAttempts.get(address) || []).filter((timestamp) => now - timestamp < 15 * 60 * 1000);
  if (recent.length >= 10) {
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
  if (body.distanceBand && !allowedDistanceBands.has(String(body.distanceBand))) fail(400, "Select a valid distance.");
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
    distanceBand: normalizeText(body.distanceBand, "Distance", 20),
    packageLength: optionalCm(body.packageLength, "Length"),
    packageWidth: optionalCm(body.packageWidth, "Width"),
    packageHeight: optionalCm(body.packageHeight, "Height"),
    fragile: normalizeFlag(body.fragile),
    expressDelivery: normalizeFlag(body.expressDelivery),
    insurance: normalizeFlag(body.insurance),
    packaging: normalizeFlag(body.packaging),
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

async function shipmentById(id) {
  return db.get("SELECT * FROM shipments WHERE id = ?", [id]);
}

async function listShipments() {
  return db.all("SELECT * FROM shipments ORDER BY created_at DESC");
}

async function shipmentCreate(body) {
  const input = shipmentInput(body);
  if (!input.packageDimensions && (input.packageLength || input.packageWidth || input.packageHeight)) {
    input.packageDimensions = [input.packageLength, input.packageWidth, input.packageHeight].map((v) => (v ? String(v) : "—")).join(" × ") + " cm";
  }
  const now = new Date().toISOString();
  let trackingNumber = "";
  let orderReference = input.orderReference;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = makeReference("CFX");
    if (!(await db.get("SELECT id FROM shipments WHERE tracking_number = ?", [candidate]))) {
      trackingNumber = candidate;
      break;
    }
  }
  if (!trackingNumber) fail(500, "Could not generate a unique tracking reference. Please try again.");
  if (!orderReference) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = makeReference("ORD");
      if (!(await db.get("SELECT id FROM shipments WHERE order_reference = ?", [candidate]))) {
        orderReference = candidate;
        break;
      }
    }
    if (!orderReference) fail(500, "Could not generate a unique order reference. Please try again.");
  }

  try {
    const shipmentId = await db.insertReturningId(`
      INSERT INTO shipments (
        tracking_number, order_reference, sender_name, sender_email, sender_phone, sender_address,
        receiver_name, receiver_email, receiver_phone, receiver_address, origin, destination,
        shipment_type, package_description, package_weight, package_dimensions, quantity, shipping_fee,
        currency, payment_status, status, estimated_delivery, remark, transit_ms, moving_since, created_at, updated_at,
        distance_band, package_length, package_width, package_height, fragile, express_delivery, insurance, packaging
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      trackingNumber, orderReference, input.senderName, input.senderEmail, input.senderPhone, input.senderAddress,
      input.receiverName, input.receiverEmail, input.receiverPhone, input.receiverAddress, input.origin, input.destination,
      input.shipmentType, input.packageDescription, input.packageWeight, input.packageDimensions, input.quantity, input.shippingFee,
      input.currency, input.paymentStatus, input.status, input.estimatedDelivery, input.remark,
      0, movingStatuses.has(input.status) ? now : "", now, now,
      input.distanceBand, input.packageLength, input.packageWidth, input.packageHeight,
      input.fragile, input.expressDelivery, input.insurance, input.packaging
    ]);
    await db.run(`
      INSERT INTO shipment_events (shipment_id, status, location, remark, event_at)
      VALUES (?, ?, ?, ?, ?)
    `, [shipmentId, input.status, input.origin, "Shipment booked. Tracking updates will appear here as it moves.", now]);
    return shipmentById(shipmentId);
  } catch (error) {
    const msg = String(error.message || "");
    if (msg.includes("UNIQUE constraint failed") || error.code === "23505") {
      fail(409, "That order reference is already in use. Enter a different reference.");
    }
    throw error;
  }
}

async function shipmentUpdate(id, body) {
  const existing = await shipmentById(id);
  if (!existing) fail(404, "Shipment not found.");
  const status = body.status === undefined ? existing.status : normalizeText(body.status, "Shipment status", 32, true);
  const paymentStatus = body.paymentStatus === undefined ? existing.payment_status : normalizeText(body.paymentStatus, "Payment status", 24, true);
  const location = body.location === undefined ? "" : normalizeText(body.location, "Current location", 160);
  const publicRemark = body.trackingRemark === undefined ? "" : normalizeText(body.trackingRemark, "Tracking update", 500);
  const internalRemark = body.remark === undefined ? existing.remark : normalizeText(body.remark, "Internal remark", 1000);
  const estimate = body.estimatedDelivery === undefined ? existing.estimated_delivery : normalizeOptionalDate(body.estimatedDelivery, "Estimated delivery");
  const shippingFee = body.shippingFee === undefined || body.shippingFee === "" ? Number(existing.shipping_fee || 0) : normalizeNumber(body.shippingFee, "Shipping fee", { min: 0, max: 99999999 });
  const currency = body.currency === undefined ? existing.currency : normalizeText(body.currency, "Currency", 3, true).toUpperCase();
  if (!allowedStatuses.has(status)) fail(400, "Select a valid shipment status.");
  if (!allowedPaymentStatuses.has(paymentStatus)) fail(400, "Select a valid payment status.");
  if (!/^[A-Z]{3}$/.test(currency)) fail(400, "Currency must be a three-letter code.");

  const updatedAt = new Date().toISOString();
  const transit = status === existing.status && existing.moving_since
    ? { transitMs: Number(existing.transit_ms || 0), movingSince: existing.moving_since }
    : nextTransitState(existing, status, updatedAt);
  await db.run(`
    UPDATE shipments SET status = ?, payment_status = ?, estimated_delivery = ?, shipping_fee = ?, currency = ?, remark = ?,
      transit_ms = ?, moving_since = ?, updated_at = ?
    WHERE id = ?
  `, [status, paymentStatus, estimate, shippingFee, currency, internalRemark, transit.transitMs, transit.movingSince, updatedAt, id]);
  if (body.status !== undefined || body.location !== undefined || publicRemark) {
    const eventRemark = publicRemark || `Shipment status updated to ${status.replaceAll("_", " ")}.`;
    await db.run(`
      INSERT INTO shipment_events (shipment_id, status, location, remark, event_at)
      VALUES (?, ?, ?, ?, ?)
    `, [id, status, location, eventRemark, updatedAt]);
  }
  return shipmentById(id);
}

async function adminSummary() {
  const counts = await db.get(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('picked_up', 'at_origin_hub', 'departed_facility', 'in_transit', 'arrived_at_hub', 'customs', 'customs_cleared', 'out_for_delivery') THEN 1 ELSE 0 END) AS in_transit,
      SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN payment_status = 'pending' THEN 1 ELSE 0 END) AS payment_pending
    FROM shipments
  `);
  return {
    total: Number(counts?.total || 0),
    in_transit: Number(counts?.in_transit || 0),
    delivered: Number(counts?.delivered || 0),
    payment_pending: Number(counts?.payment_pending || 0)
  };
}

async function handleApi(request, response, url) {
  const pathname = url.pathname;
  if (!pathname.startsWith("/api/")) return false;
  if (request.method === "POST" || request.method === "PATCH" || request.method === "DELETE") requireSameOrigin(request);

  if (pathname === "/api/config" && request.method === "GET") {
    sendJson(response, 200, { mapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "" });
    return true;
  }

  if (pathname === "/api/contact" && request.method === "POST") {
    const body = await readJson(request);
    // Hidden field real visitors never fill in; bots usually do. Pretend success so they move on.
    if (body.website) {
      sendJson(response, 200, { ok: true });
      return true;
    }
    const input = {
      name: normalizeText(body.name, "Your name", 120, true),
      email: normalizeEmail(body.email, "Email address"),
      phone: normalizeText(body.phone, "Phone", 40),
      topic: normalizeText(body.topic, "Topic", 80),
      plan: normalizeText(body.plan, "Plan", 80),
      reference: normalizeText(body.reference, "Tracking number", 64),
      message: normalizeText(body.message, "Message", 5000),
      page: normalizeText(body.page, "Page", 80)
    };
    if (!input.email) fail(400, "Enter your email address so we can reply.");
    if (!input.message && !input.plan) fail(400, "Enter a message.");
    takeContactAttempt(request);
    if (!mailer.isConfigured()) fail(503, "Our message service is not available right now. Please email us directly.");
    try {
      await mailer.sendContactMessage(input);
    } catch (error) {
      console.error("Contact message failed:", error.message);
      fail(502, "Your message could not be sent right now. Please try again or email us directly.");
    }
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (pathname === "/api/health" && request.method === "GET") {
    await db.ensureReady();
    sendJson(response, 200, { status: "ok", database: db.engine, email: mailer.isConfigured() ? "configured" : "not configured" });
    return true;
  }

  if (pathname === "/api/track" && request.method === "GET") {
    const trackingNumber = (url.searchParams.get("number") || "").trim().toUpperCase();
    if (!trackingNumber || trackingNumber.length > 64) fail(400, "Enter a valid tracking reference.");
    const shipment = await db.get(`
      SELECT tracking_number, order_reference, origin, destination, shipment_type,
             sender_name, sender_email, sender_phone, sender_address,
             receiver_name, receiver_email, receiver_phone, receiver_address,
             package_description, package_weight, package_dimensions, quantity,
             distance_band, package_length, package_width, package_height,
             fragile, express_delivery, insurance, packaging,
             shipping_fee, currency, payment_status, status, estimated_delivery,
             transit_ms, moving_since, created_at, updated_at
      FROM shipments WHERE tracking_number = ?
    `, [trackingNumber]);
    if (!shipment) fail(404, "We could not find that tracking reference. Check the number or contact our team.");
    const events = await db.all(`
      SELECT status, location, remark, event_at
      FROM shipment_events WHERE shipment_id = (SELECT id FROM shipments WHERE tracking_number = ?)
      ORDER BY event_at ASC, id ASC
    `, [trackingNumber]);
    shipment.transit_ms = Number(shipment.transit_ms || 0);
    sendJson(response, 200, { shipment, events, server_time: new Date().toISOString() });
    return true;
  }

  if (pathname === "/api/admin/login" && request.method === "POST") {
    const attempt = takeLoginAttempt(request);
    const body = await readJson(request);
    const email = normalizeText(body.email, "Email", 160, true).toLowerCase();
    const password = normalizeText(body.password, "Password", 1024, true);
    const admin = await db.get("SELECT id, email, password_salt, password_hash FROM admins WHERE email = ?", [email]);
    const candidate = admin ? crypto.scryptSync(password, admin.password_salt, 64) : Buffer.alloc(64);
    const expected = admin ? Buffer.from(admin.password_hash, "hex") : Buffer.alloc(64);
    const valid = admin && expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected);
    if (!valid) {
      attempt.recordFailure();
      fail(401, "Email or password is incorrect.");
    }
    attempt.clear();
    await db.run("DELETE FROM sessions WHERE expires_at <= ?", [Date.now()]);
    const token = crypto.randomBytes(32).toString("base64url");
    const now = Date.now();
    await db.run(
      "INSERT INTO sessions (token_hash, admin_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      [crypto.createHash("sha256").update(token).digest("hex"), admin.id, now, now + sessionLifetimeMs]
    );
    setSessionCookie(response, token);
    sendJson(response, 200, { admin: { email: admin.email } });
    return true;
  }

  if (pathname === "/api/admin/session" && request.method === "GET") {
    const admin = await findAdmin(request);
    sendJson(response, 200, { admin: admin ? { email: admin.email } : null });
    return true;
  }

  if (pathname === "/api/admin/logout" && request.method === "POST") {
    const token = cookieValue(request, sessionCookie);
    if (token) {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      await db.run("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    }
    clearSessionCookie(response);
    sendJson(response, 200, { message: "Signed out." });
    return true;
  }

  if (pathname === "/api/admin/password" && request.method === "POST") {
    const admin = await requireAdmin(request);
    const body = await readJson(request);
    const currentPassword = normalizeText(body.currentPassword, "Current password", 1024, true);
    const newPassword = normalizeText(body.newPassword, "New password", 1024);
    const newEmail = normalizeEmail(body.newEmail, "Admin email");
    const record = await db.get("SELECT email, password_salt, password_hash FROM admins WHERE id = ?", [admin.id]);
    const candidate = crypto.scryptSync(currentPassword, record.password_salt, 64);
    const expected = Buffer.from(record.password_hash, "hex");
    if (!crypto.timingSafeEqual(candidate, expected)) fail(401, "Current password is incorrect.");
    const emailChanged = Boolean(newEmail) && newEmail !== record.email;
    if (newPassword && newPassword.length < 12) fail(400, "New password must contain at least 12 characters.");
    const passwordChanged = Boolean(newPassword) && newPassword !== currentPassword;
    if (!emailChanged && !passwordChanged) fail(400, "Enter a new email address or a new password.");
    if (emailChanged && await db.get("SELECT id FROM admins WHERE email = ? AND id <> ?", [newEmail, admin.id])) {
      fail(409, "Another admin account already uses that email address.");
    }
    if (emailChanged) await db.run("UPDATE admins SET email = ? WHERE id = ?", [newEmail, admin.id]);
    if (passwordChanged) {
      const salt = crypto.randomBytes(16).toString("hex");
      const passwordHash = crypto.scryptSync(newPassword, salt, 64).toString("hex");
      await db.run("UPDATE admins SET password_salt = ?, password_hash = ? WHERE id = ?", [salt, passwordHash, admin.id]);
    }
    await db.run("DELETE FROM sessions WHERE admin_id = ?", [admin.id]);
    clearSessionCookie(response);
    const what = emailChanged && passwordChanged ? "Email and password" : emailChanged ? "Admin email" : "Password";
    sendJson(response, 200, { message: `${what} changed. Sign in again with your new details.` });
    return true;
  }

  if (pathname === "/api/admin/summary" && request.method === "GET") {
    await requireAdmin(request);
    const [summary, allRows] = await Promise.all([adminSummary(), listShipments()]);
    sendJson(response, 200, { summary, recent: allRows.slice(0, 8) });
    return true;
  }

  if (pathname === "/api/admin/shipments" && request.method === "GET") {
    await requireAdmin(request);
    sendJson(response, 200, { shipments: await listShipments() });
    return true;
  }

  if (pathname === "/api/admin/shipments" && request.method === "POST") {
    await requireAdmin(request);
    const shipment = await shipmentCreate(await readJson(request));
    let emails;
    try {
      emails = await mailer.sendShipmentCreated(shipment);
    } catch (error) {
      console.error("Shipment emails failed:", error.message);
      emails = { sent: [], failed: [], skipped: "Email could not be sent." };
    }
    sendJson(response, 201, { shipment, emails });
    return true;
  }

  const shipmentMatch = pathname.match(/^\/api\/admin\/shipments\/(\d+)$/);
  if (shipmentMatch && request.method === "GET") {
    await requireAdmin(request);
    const shipment = await shipmentById(Number(shipmentMatch[1]));
    if (!shipment) fail(404, "Shipment not found.");
    const events = await db.all(`
      SELECT id, status, location, remark, event_at
      FROM shipment_events WHERE shipment_id = ?
      ORDER BY event_at ASC, id ASC
    `, [shipment.id]);
    sendJson(response, 200, { shipment, events });
    return true;
  }
  if (shipmentMatch && request.method === "PATCH") {
    await requireAdmin(request);
    const shipment = await shipmentUpdate(Number(shipmentMatch[1]), await readJson(request));
    sendJson(response, 200, { shipment });
    return true;
  }
  if (shipmentMatch && request.method === "DELETE") {
    await requireAdmin(request);
    const id = Number(shipmentMatch[1]);
    const existing = await shipmentById(id);
    if (!existing) fail(404, "Shipment not found.");
    await db.run("DELETE FROM shipments WHERE id = ?", [id]);
    sendJson(response, 200, { deleted: true, tracking_number: existing.tracking_number });
    return true;
  }

  fail(404, "API route not found.");
}

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".ico", "image/x-icon"],
  [".webmanifest", "application/manifest+json"]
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

const previewStatusLabels = {
  booked: "Booked", pending_pickup: "Pending pickup", picked_up: "Picked up", at_origin_hub: "At origin hub",
  departed_facility: "Departed facility", in_transit: "In transit", arrived_at_hub: "Arrived at hub",
  customs: "In customs", customs_cleared: "Customs cleared", on_hold: "On hold", awaiting_payment: "Awaiting payment",
  out_for_delivery: "Out for delivery", delivery_attempted: "Delivery attempted", ready_for_pickup: "Ready for pickup",
  delivered: "Delivered", delayed: "Delayed", exception: "Needs attention", returned_to_sender: "Returned to sender",
  cancelled: "Cancelled"
};
const previewModeLabels = {
  air_freight: "Air freight", ocean_freight: "Ocean freight", container: "Container shipment", rail_freight: "Rail freight",
  road_freight: "Road freight", parcel: "Parcel", pallet: "Pallet freight", specialist: "Specialist cargo"
};

function escapeAttr(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function clip(value, max) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function previewDate(value) {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// tracking.html is served through here so a shared tracking link previews the shipment itself
// (status, route, estimated delivery) in messaging apps and social networks.
async function serveTrackingPage(request, response, url) {
  let page = fs.readFileSync(path.join(ROOT, "tracking.html"), "utf8");
  const numbers = (url.searchParams.get("number") || "").split(",").map((v) => v.trim().toUpperCase()).filter(Boolean);
  const trackingNumber = numbers.length === 1 && numbers[0].length <= 64 ? numbers[0] : "";
  if (trackingNumber) {
    const shipment = await db.get(
      "SELECT id, tracking_number, origin, destination, shipment_type, status, estimated_delivery, quantity, package_weight FROM shipments WHERE tracking_number = ?",
      [trackingNumber]
    ).catch(() => null);
    const proto = String(request.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
    const host = request.headers["x-forwarded-host"] || request.headers.host || "localhost";
    const pageUrl = `${proto}://${host}/tracking.html?number=${encodeURIComponent(trackingNumber)}`;
    let title;
    let description;
    if (shipment) {
      const latest = await db.get(
        "SELECT location, event_at FROM shipment_events WHERE shipment_id = ? ORDER BY event_at DESC, id DESC LIMIT 1",
        [shipment.id]
      ).catch(() => null);
      const status = previewStatusLabels[shipment.status] || shipment.status;
      const mode = previewModeLabels[shipment.shipment_type] || "Shipment";
      const parts = [`${mode} from ${clip(shipment.origin, 60)} to ${clip(shipment.destination, 70)}.`, `Status: ${status}.`];
      if (shipment.status === "delivered") parts.push("Delivered.");
      else if (shipment.estimated_delivery) parts.push(`Estimated delivery: ${previewDate(shipment.estimated_delivery)}.`);
      if (latest?.location) parts.push(`Last update: ${clip(latest.location, 50)}, ${previewDate(latest.event_at)}.`);
      const pieces = Number(shipment.quantity || 1);
      parts.push(`${pieces} ${pieces === 1 ? "package" : "packages"}${shipment.package_weight ? ` · ${shipment.package_weight} kg` : ""}.`);
      parts.push("Open the link to follow the package live on the map with distance covered, speed and arrival time.");
      title = `Shipment ${shipment.tracking_number} · ${status} | Continental Freight Xpress`;
      description = parts.join(" ");
    } else {
      title = `Track shipment ${trackingNumber} | Continental Freight Xpress`;
      description = `Live tracking for Continental Freight Xpress shipment ${trackingNumber}. Open the link to see its current status, position on the map and estimated arrival.`;
    }
    const t = escapeAttr(title);
    const d = escapeAttr(description);
    page = page
      .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
      .replace(/(<meta name="description" content=")[^"]*(")/, `$1${d}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${t}$2`)
      .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${d}$2`)
      .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${escapeAttr(pageUrl)}$2`)
      .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${t}$2`)
      .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${d}$2`);
  }
  const body = Buffer.from(page, "utf8");
  // Google Maps JS needs a wider policy than the rest of the site (tiles, fonts, workers from Google hosts).
  response.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob: https://images.unsplash.com https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com https://*.tawk.to https://cdn.jsdelivr.net https://tawk.link https://s3.amazonaws.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.tawk.to; font-src 'self' data: https://fonts.gstatic.com https://*.tawk.to; script-src 'self' 'unsafe-eval' blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.tawk.to https://cdn.jsdelivr.net; connect-src 'self' data: blob: https://*.googleapis.com https://*.google.com https://*.gstatic.com https://*.tawk.to wss://*.tawk.to; worker-src blob:; frame-src https://*.google.com https://*.tawk.to; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  response.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(request.method === "HEAD" ? undefined : body);
}

async function handleRequest(request, response) {
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https://images.unsplash.com https://maps.googleapis.com https://maps.gstatic.com data: https://*.tawk.to https://cdn.jsdelivr.net https://tawk.link https://s3.amazonaws.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.tawk.to; font-src 'self' https://fonts.gstatic.com data: https://*.tawk.to; script-src 'self' https://maps.googleapis.com https://maps.gstatic.com https://*.tawk.to https://cdn.jsdelivr.net; connect-src 'self' https://maps.googleapis.com https://*.tawk.to wss://*.tawk.to; frame-src https://*.tawk.to; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    const handled = await handleApi(request, response, url);
    if (handled) return;
    if (request.method !== "GET" && request.method !== "HEAD") fail(405, "Method not allowed.");
    if (url.pathname === "/tracking.html" || url.pathname === "/tracking") {
      await serveTrackingPage(request, response, url);
      return;
    }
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
    console.error("Could not start Continental Freight Xpress:", error.message);
    db.close();
    process.exitCode = 1;
  });

  server.listen(PORT, HOST, () => {
    console.log(`Continental Freight Xpress is running at http://${HOST}:${PORT}`);
    console.log(`Database engine: ${db.engine}`);
  });

  function shutdown() {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
