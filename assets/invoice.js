/*! Copyright (c) 2026 Continental Freight Xpress. All rights reserved. Proprietary and confidential. Unauthorized copying, cloning, modification or distribution of this file, via any medium, is strictly prohibited. See https://continentalfreightxpress.com/terms.html */
/* Shared invoice + receipt renderer for the tracking page and the admin dashboard.
   Needs assets/vendor/qrcode.min.js and assets/vendor/JsBarcode.code128.min.js. */
(function () {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const titleCase = (value) => String(value || "").replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const orDash = (value) => (value === null || value === undefined || String(value).trim() === "" ? "—" : esc(value));

  function formatDate(value, withTime) {
    if (!value) return "—";
    const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
    if (Number.isNaN(date.getTime())) return esc(value);
    return esc(date.toLocaleString(undefined, withTime
      ? { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }
      : { year: "numeric", month: "long", day: "numeric" }));
  }

  function qrSvg(text, cellSize) {
    if (typeof window.qrcode !== "function") return "";
    const qr = window.qrcode(0, "M");
    qr.addData(text, "Byte");
    qr.make();
    return qr.createSvgTag({ cellSize, margin: 2, scalable: true });
  }

  function trackUrl(shipment) {
    const base = `${location.origin}/tracking.html`;
    return `${base}?number=${encodeURIComponent(shipment.tracking_number)}`;
  }

  function receiptNumber(shipment) {
    const ref = String(shipment.order_reference || shipment.tracking_number || "").replace(/[^A-Z0-9-]/gi, "").toUpperCase();
    return `RCPT-${ref}`;
  }

  function party(title, name, address, phone, email) {
    return `
      <div class="inv-party">
        <h4>${title}</h4>
        <p class="inv-party-name">${orDash(name)}</p>
        <dl>
          <dt>Address</dt><dd>${orDash(address)}</dd>
          <dt>Phone</dt><dd>${orDash(phone)}</dd>
          <dt>Email</dt><dd>${orDash(email)}</dd>
        </dl>
      </div>`;
  }

  /**
   * Render the invoice into the shared modal.
   * opts: { statusText, modeText, footNote }
   */
  function open(shipment, events, opts = {}) {
    if (!shipment) return;
    let modal = document.querySelector("[data-invoice-modal]");
    if (!modal) {
      modal = document.createElement("div");
      modal.className = "invoice-modal";
      modal.setAttribute("data-invoice-modal", "");
      document.body.appendChild(modal);
    }

    const list = Array.isArray(events) ? events : [];
    const last = list.at(-1);
    const currency = esc(shipment.currency || "USD");
    const feeNumber = Number(shipment.shipping_fee || 0);
    const fee = feeNumber.toFixed(2);
    const payment = String(shipment.payment_status || "pending");
    const paid = payment === "paid" || payment === "not_required";
    const amountPaid = payment === "paid" ? fee : "0.00";
    const balance = paid ? "0.00" : fee;
    const statusText = opts.statusText || titleCase(shipment.status);
    const modeText = opts.modeText || titleCase(shipment.shipment_type);
    const invoiceNo = shipment.order_reference || shipment.tracking_number;
    const receiptNo = receiptNumber(shipment);
    const url = trackUrl(shipment);
    const issued = formatDate(shipment.created_at, false);
    const qrMain = qrSvg(url, 4);
    const qrReceipt = qrSvg(
      `CONTINENTAL FREIGHT XPRESS RECEIPT\nReceipt: ${receiptNo}\nInvoice: ${invoiceNo}\nTracking: ${shipment.tracking_number}\nAmount: ${shipment.currency || "USD"} ${fee}\nPayment: ${titleCase(payment)}\nVerify: ${url}`,
      3
    );

    modal.innerHTML = `
      <div class="invoice-backdrop" data-close-invoice></div>
      <div class="invoice-sheet" role="dialog" aria-modal="true" aria-label="Shipment invoice and receipt">
        <div class="invoice-toolbar no-print">
          <button type="button" class="button button-yellow" data-print-invoice>Print / Save PDF</button>
          <button type="button" class="button button-outline-dark" data-close-invoice>Close</button>
        </div>

        <div class="inv-head">
          <div class="inv-brand">
            <img src="assets/logo.svg" alt="Continental Freight Xpress" class="invoice-logo">
            <h2>Shipment invoice</h2>
            <dl class="inv-meta">
              <dt>Invoice no.</dt><dd>${esc(invoiceNo)}</dd>
              <dt>Tracking no.</dt><dd>${esc(shipment.tracking_number)}</dd>
              <dt>Issued</dt><dd>${issued}</dd>
              <dt>Payment</dt><dd><span class="invoice-badge inv-pay-${esc(payment)}">${esc(titleCase(payment))}</span></dd>
            </dl>
          </div>
          <figure class="inv-qr">
            ${qrMain}
            <figcaption>Scan to track &amp; verify<br><strong>${esc(shipment.tracking_number)}</strong></figcaption>
          </figure>
        </div>

        <div class="inv-parties">
          ${party("From · Sender", shipment.sender_name, shipment.sender_address, shipment.sender_phone, shipment.sender_email)}
          ${party("To · Receiver", shipment.receiver_name, shipment.receiver_address, shipment.receiver_phone, shipment.receiver_email)}
        </div>

        <h4 class="inv-section-title">Shipment information</h4>
        <dl class="inv-facts">
          <div><dt>Status</dt><dd>${esc(statusText)}</dd></div>
          <div><dt>Shipment type</dt><dd>${esc(modeText)}</dd></div>
          <div><dt>Shipment date</dt><dd>${issued}</dd></div>
          <div><dt>Estimated delivery</dt><dd>${shipment.estimated_delivery ? formatDate(shipment.estimated_delivery, false) : "TBD"}</dd></div>
          <div><dt>Origin</dt><dd>${orDash(shipment.origin)}</dd></div>
          <div><dt>Destination</dt><dd>${orDash(shipment.destination)}</dd></div>
          <div><dt>Current location</dt><dd>${orDash(last?.location || shipment.origin)}</dd></div>
          <div><dt>Last update</dt><dd>${formatDate(last?.event_at || shipment.updated_at, true)}</dd></div>
        </dl>

        <h4 class="inv-section-title">Package details</h4>
        <div class="inv-table-wrap">
          <table class="invoice-table">
            <thead><tr><th>Description</th><th>Type</th><th>Parcels</th><th>Weight</th><th>Dimensions</th><th class="num">Amount</th></tr></thead>
            <tbody>
              <tr>
                <td>${orDash(shipment.package_description || modeText)}</td>
                <td>${esc(modeText)}</td>
                <td>${esc(String(shipment.quantity || 1))}</td>
                <td>${shipment.package_weight ? `${esc(String(shipment.package_weight))} kg` : "—"}</td>
                <td>${orDash(shipment.package_dimensions)}</td>
                <td class="num">${currency} ${fee}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="inv-totals">
          <div><span>Subtotal</span><span>${currency} ${fee}</span></div>
          <div><span>Amount paid</span><span>${currency} ${amountPaid}</span></div>
          <div class="inv-grand"><span>Balance</span><strong>${currency} ${balance}</strong></div>
        </div>

        <div class="inv-receipt">
          <div class="inv-receipt-copy">
            <h4>Payment receipt</h4>
            <p><strong>Receipt no.</strong> ${esc(receiptNo)}</p>
            <p><strong>Payment status</strong> ${esc(titleCase(payment))}</p>
            <p><strong>Amount</strong> ${currency} ${fee}</p>
            <svg class="inv-barcode" data-inv-barcode aria-label="Barcode for ${esc(shipment.tracking_number)}"></svg>
          </div>
          <figure class="inv-qr inv-qr-small">
            ${qrReceipt}
            <figcaption>Receipt QR</figcaption>
          </figure>
        </div>

        <p class="invoice-foot">${esc(opts.footNote || "Thank you for shipping with Continental Freight Xpress.")}</p>
      </div>`;

    const barcode = modal.querySelector("[data-inv-barcode]");
    if (barcode && typeof window.JsBarcode === "function") {
      try {
        window.JsBarcode(barcode, shipment.tracking_number, {
          format: "CODE128", height: 52, width: 1.6, margin: 0, fontSize: 13, textMargin: 4,
          font: "monospace", background: "transparent", lineColor: "#071b32"
        });
      } catch { barcode.remove(); }
    }

    modal.hidden = false;
    modal.querySelectorAll("[data-close-invoice]").forEach((el) => el.addEventListener("click", () => { modal.hidden = true; }));
    modal.querySelector("[data-print-invoice]")?.addEventListener("click", () => window.print());
  }

  window.CfxInvoice = { open };
})();
