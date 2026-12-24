/* Shared thermal POS receipt renderer for the tracking page and admin dashboard.
   Needs assets/vendor/qrcode.min.js. */
(function () {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const titleCase = (value) => String(value || "").replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());

  const currencySymbols = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", XAF: "XAF " };

  function formatMoney(amount, currencyCode) {
    const code = String(currencyCode || "USD").toUpperCase();
    const prefix = currencySymbols[code] || `${code} `;
    const val = Number(amount || 0);
    return `${prefix}${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function parseDate(value) {
    if (!value) return new Date();
    const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }

  function formatReceiptDate(value) {
    const d = parseDate(value);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${mm}/${dd}/${yyyy}`;
  }

  function formatReceiptTime(value) {
    const d = parseDate(value);
    return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
  }

  function formatAcceptanceDate(value) {
    const d = parseDate(value);
    const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
    return `${weekday} ${formatReceiptDate(value)}`;
  }

  function qrSvg(text, cellSize) {
    if (typeof window.qrcode !== "function") return "";
    const qr = window.qrcode(0, "M");
    qr.addData(text, "Byte");
    qr.make();
    return qr.createSvgTag({ cellSize, margin: 2, scalable: true });
  }

  function trackUrl(shipment) {
    return `${location.origin}/tracking.html?number=${encodeURIComponent(shipment.tracking_number)}`;
  }

  function receiptNumber(shipment) {
    const ref = String(shipment.order_reference || shipment.tracking_number || "").replace(/[^A-Z0-9-]/gi, "").toUpperCase();
    return `CFX-${ref}`;
  }

  function open(shipment, events, opts = {}) {
    if (!shipment) return;
    let modal = document.querySelector("[data-invoice-modal]");
    if (!modal) {
      modal = document.createElement("div");
      modal.className = "invoice-modal pos-receipt-modal";
      modal.setAttribute("data-invoice-modal", "");
      document.body.appendChild(modal);
    }

    const currency = shipment.currency || "USD";
    const qty = Math.max(1, Number(shipment.quantity || 1));
    const totalFee = Number(shipment.shipping_fee || 0);
    const unitPrice = totalFee / qty;
    const totalFormatted = formatMoney(totalFee, currency);
    const unitFormatted = formatMoney(unitPrice, currency);
    const modeText = opts.modeText || titleCase(shipment.shipment_type || "Parcel");
    const statusText = opts.statusText || titleCase(shipment.status || "Booked");
    const paymentText = titleCase(shipment.payment_status || "pending");
    const dateStr = formatReceiptDate(shipment.created_at);
    const timeStr = formatReceiptTime(shipment.created_at);
    const acceptStr = formatAcceptanceDate(shipment.created_at);
    const url = trackUrl(shipment);
    const qrCode = qrSvg(url, 4);
    const weightText = shipment.package_weight ? `${esc(String(shipment.package_weight))} kg` : "";

    modal.innerHTML = `
      <div class="invoice-backdrop" data-close-invoice></div>
      <div class="invoice-sheet pos-receipt-sheet" role="dialog" aria-modal="true" aria-label="Continental Freight Xpress receipt">
        <div class="invoice-toolbar no-print">
          <button type="button" class="button button-yellow" data-print-invoice>Print / Save PDF</button>
          <button type="button" class="button button-outline-dark" data-close-invoice>Close</button>
        </div>

        <div class="pos-receipt">
          <header class="pos-head">
            <img src="assets/logo.svg" alt="Continental Freight Xpress" class="pos-logo">
            <p class="pos-address">
              CONTINENTAL FREIGHT XPRESS<br>
              350 FIFTH AVENUE, SUITE 4210<br>
              NEW YORK, NY 10118<br>
              info@continentalfreightxpress.com
            </p>
          </header>

          <div class="pos-datetime">
            <span>${esc(dateStr)}</span>
            <span>${esc(timeStr)}</span>
          </div>

          <hr class="pos-rule">

          <div class="pos-cols pos-cols-head">
            <span>Product</span>
            <span class="pos-c">Qty</span>
            <span class="pos-r">Unit<br>Price</span>
            <span class="pos-r">Price</span>
          </div>

          <div class="pos-item">
            <div class="pos-cols pos-item-top">
              <span>${esc(modeText)}</span>
              <span class="pos-c">${esc(String(qty))}</span>
              <span class="pos-r">${esc(unitFormatted)}</span>
              <span class="pos-r">${esc(totalFormatted)}</span>
            </div>
            <div class="pos-item-sub">
              ${shipment.destination ? `<div>${esc(shipment.destination)}</div>` : ""}
              ${weightText ? `<div>Weight: ${weightText}</div>` : ""}
              <div>Acceptance Date:</div>
              <div class="pos-indent">${esc(acceptStr)}</div>
              <div>Tracking #:</div>
              <div class="pos-indent pos-track-num">${esc(shipment.tracking_number)}</div>
            </div>
          </div>

          <hr class="pos-rule">

          <div class="pos-total-row">
            <span>Grand Total:</span>
            <span>${esc(totalFormatted)}</span>
          </div>

          <hr class="pos-rule">

          <div class="pos-notices">
            <p>Track your shipment online at <strong>continentalfreightxpress.com</strong> using your tracking number to get the latest status updates, live map route, and delivery progress.</p>
            <p>All sales final on shipping &amp; freight bookings.<br>
            Refunds for eligible guaranteed services only.<br>
            Payment status: ${esc(paymentText)}.<br>
            Thank you for shipping with Continental Freight Xpress.</p>
            <p>Tell us about your experience.<br>
            Visit continentalfreightxpress.com/contact.html<br>
            or scan this code with your mobile device.</p>
          </div>

          <figure class="pos-qr">
            ${qrCode}
            <figcaption>Scan to track ${esc(shipment.tracking_number)}</figcaption>
          </figure>

          <footer class="pos-foot">
            <div>REF: ${esc(shipment.order_reference || shipment.tracking_number)}</div>
            <div>Receipt #: ${esc(receiptNumber(shipment))}</div>
            <div>Status: ${esc(statusText)}</div>
          </footer>
        </div>
      </div>`;

    modal.hidden = false;
    modal.querySelectorAll("[data-close-invoice]").forEach((el) => el.addEventListener("click", () => { modal.hidden = true; }));
    modal.querySelector("[data-print-invoice]")?.addEventListener("click", () => window.print());
  }

  window.CfxInvoice = { open };
})();
