/*! Copyright (c) 2026 Continental Freight Xpress. All rights reserved. Proprietary and confidential. Unauthorized copying, cloning, modification or distribution of this file, via any medium, is strictly prohibited. See https://continentalfreightxpress.com/terms.html */
// Outgoing email through the company mailbox (Hostinger SMTP by default).
// Credentials come only from environment variables: SMTP_USER and SMTP_PASS are required.
const nodemailer = require("nodemailer");

const BRAND = "Continental Freight Xpress";
const SITE_URL = (process.env.SITE_URL || "https://continentalfreightxpress.com").replace(/\/+$/, "");
const SUPPORT_EMAIL = process.env.SMTP_USER || "info@continentalfreightxpress.com";

let transporter = null;

function isConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (transporter) return transporter;
  const port = Number(process.env.SMTP_PORT || 465);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.hostinger.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
  return transporter;
}

function fromAddress() {
  return `"${process.env.MAIL_FROM_NAME || BRAND}" <${process.env.SMTP_USER}>`;
}

function inboxAddress() {
  return process.env.CONTACT_INBOX || process.env.SMTP_USER;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function layout({ preheader, heading, intro, rows = [], button, footerNote }) {
  const rowHtml = rows
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "")
    .map(([label, value]) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e8edf2;color:#647284;font-size:13px;width:42%;vertical-align:top">${esc(label)}</td><td style="padding:10px 0;border-bottom:1px solid #e8edf2;color:#071b32;font-size:14px;font-weight:600;vertical-align:top">${esc(value).replace(/\n/g, "<br>")}</td></tr>`)
    .join("");
  const buttonHtml = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 6px"><tr><td style="background:#f3bd3e;border-radius:4px"><a href="${esc(button.href)}" style="display:inline-block;padding:14px 26px;color:#071b32;font-weight:700;font-size:14px;text-decoration:none">${esc(button.label)} &rarr;</a></td></tr></table>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:0;background:#eef2f6;font-family:Arial,Helvetica,sans-serif">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader || "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td style="background:#071b32;padding:22px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="padding-right:12px"><img src="${SITE_URL}/assets/icon-192.png" width="44" height="44" alt="" style="display:block;border-radius:10px"></td>
    <td><div style="color:#ffffff;font-size:17px;font-weight:800;letter-spacing:2px">CONTINENTAL</div><div style="color:#b7c4d2;font-size:10px;font-weight:700;letter-spacing:3px;margin-top:3px">FREIGHT <span style="color:#f3bd3e">XPRESS</span></div></td>
  </tr></table>
</td></tr>
<tr><td style="height:4px;background:#f3bd3e"></td></tr>
<tr><td style="padding:30px 28px 8px">
  <h1 style="margin:0 0 12px;color:#071b32;font-size:22px;line-height:1.3">${esc(heading)}</h1>
  <p style="margin:0 0 18px;color:#36485c;font-size:15px;line-height:1.6">${intro}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowHtml}</table>
  ${buttonHtml}
</td></tr>
<tr><td style="padding:22px 28px 28px;color:#647284;font-size:12px;line-height:1.6">
  ${footerNote ? `<p style="margin:0 0 10px">${footerNote}</p>` : ""}
  <p style="margin:0">Questions? Reply to this email or write to <a href="mailto:${esc(SUPPORT_EMAIL)}" style="color:#1c5d91">${esc(SUPPORT_EMAIL)}</a>.<br>
  ${BRAND} · <a href="${SITE_URL}" style="color:#1c5d91">${SITE_URL.replace(/^https?:\/\//, "")}</a></p>
</td></tr>
</table></td></tr></table></body></html>`;
}

const modeLabels = {
  air_freight: "Air freight", ocean_freight: "Ocean freight", container: "Container shipment", rail_freight: "Rail freight",
  road_freight: "Road freight", parcel: "Parcel", pallet: "Pallet freight", specialist: "Specialist cargo"
};

function formatDate(value) {
  if (!value) return "To be confirmed";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function shipmentRows(shipment) {
  const pieces = Number(shipment.quantity || 1);
  return [
    ["Tracking number", shipment.tracking_number],
    ["Order reference", shipment.order_reference],
    ["Service", modeLabels[shipment.shipment_type] || shipment.shipment_type],
    ["From", shipment.origin],
    ["To", shipment.destination],
    ["Contents", shipment.package_description],
    ["Packages", `${pieces} ${pieces === 1 ? "package" : "packages"}${shipment.package_weight ? ` · ${shipment.package_weight} kg` : ""}`],
    ["Estimated delivery", formatDate(shipment.estimated_delivery)]
  ];
}

// Sends the "shipment created" email to the sender and the receiver (whichever have an email address).
async function sendShipmentCreated(shipment) {
  const result = { sent: [], failed: [], skipped: "" };
  const recipients = [];
  if (shipment.sender_email) recipients.push({ role: "sender", email: shipment.sender_email, name: shipment.sender_name });
  if (shipment.receiver_email && shipment.receiver_email.toLowerCase() !== String(shipment.sender_email || "").toLowerCase()) {
    recipients.push({ role: "receiver", email: shipment.receiver_email, name: shipment.receiver_name });
  }
  if (!recipients.length) {
    result.skipped = "No sender or receiver email address on this shipment.";
    return result;
  }
  if (!isConfigured()) {
    result.skipped = "Email is not configured on the server (SMTP_USER / SMTP_PASS).";
    return result;
  }
  const trackUrl = `${SITE_URL}/tracking.html?number=${encodeURIComponent(shipment.tracking_number)}`;
  await Promise.all(recipients.map(async (person) => {
    const isSender = person.role === "sender";
    const firstName = String(person.name || "").trim().split(/\s+/)[0] || "there";
    const heading = isSender ? "Your shipment has been booked" : "A shipment is on its way to you";
    const intro = isSender
      ? `Hello ${esc(firstName)}, thank you for shipping with ${BRAND}. Your shipment to <strong>${esc(shipment.receiver_name)}</strong> has been booked. Use the tracking number below to follow it live, every step of the way.`
      : `Hello ${esc(firstName)}, <strong>${esc(shipment.sender_name)}</strong> has sent you a shipment with ${BRAND}. Use the tracking number below to follow it live until it reaches you.`;
    try {
      await getTransporter().sendMail({
        from: fromAddress(),
        to: person.email,
        replyTo: inboxAddress(),
        subject: `${isSender ? "Shipment booked" : "Incoming shipment"}: ${shipment.tracking_number}`,
        text: `${heading}\n\nTracking number: ${shipment.tracking_number}\nFrom: ${shipment.origin}\nTo: ${shipment.destination}\nEstimated delivery: ${formatDate(shipment.estimated_delivery)}\n\nTrack your shipment: ${trackUrl}\n\n${BRAND}`,
        html: layout({
          preheader: `Tracking number ${shipment.tracking_number} · ${shipment.origin} to ${shipment.destination}`,
          heading,
          intro,
          rows: shipmentRows(shipment),
          button: { label: "Track your shipment", href: trackUrl },
          footerNote: "Keep this email. You can share the tracking link with anyone who needs to follow the shipment."
        })
      });
      result.sent.push(person.email);
    } catch (error) {
      console.error(`Shipment email to ${person.role} failed:`, error.message);
      result.failed.push(person.email);
    }
  }));
  return result;
}

// Delivers a website enquiry to the company inbox. Replying in the inbox answers the client directly.
async function sendContactMessage(input) {
  if (!isConfigured()) throw new Error("Email is not configured on the server.");
  const rows = [
    ["Name", input.name],
    ["Email", input.email],
    ["Phone", input.phone],
    ["Topic", input.topic],
    ["Plan", input.plan],
    ["Tracking number", input.reference],
    ["Message", input.message],
    ["Sent from", input.page]
  ];
  await getTransporter().sendMail({
    from: fromAddress(),
    to: inboxAddress(),
    replyTo: `"${String(input.name).replace(/["\r\n]/g, "")}" <${input.email}>`,
    subject: `Website enquiry: ${input.topic || input.plan || "New message"} from ${input.name}`,
    text: rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n"),
    html: layout({
      preheader: `${input.name} sent a message through the website`,
      heading: "New message from your website",
      intro: `<strong>${esc(input.name)}</strong> sent this through the website. Press <strong>Reply</strong> to answer them directly.`,
      rows
    })
  });
}

async function verify() {
  if (!isConfigured()) return false;
  await getTransporter().verify();
  return true;
}

module.exports = { isConfigured, sendShipmentCreated, sendContactMessage, verify };
