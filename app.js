const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"></use></svg>`;

const pageLinks = [
  ["index.html", "Home"],
  ["about.html", "About"],
  ["services.html", "Services"],
  ["tracking.html", "Tracking"],
  ["membership.html", "Membership"],
  ["policies.html", "Policies"],
  ["faq.html", "FAQs"],
  ["contact.html", "Contact"]
];

const currentPage = location.pathname.split("/").pop() || "index.html";
const header = document.querySelector("[data-site-header]");
if (header) {
  header.innerHTML = `
    <div class="topbar"><div class="container topbar-inner"><span>GLOBAL FREIGHT, PERSONAL SERVICE</span><a href="mailto:hello@northstarlogistics.example">Need a hand? Talk to our team ${icon("arrow")}</a></div></div>
    <header class="site-header"><div class="container nav-wrap">
      <a class="brand" href="index.html" aria-label="Northstar Logistics home"><span class="brand-mark">${icon("northstar")}</span><span class="brand-name">NORTHSTAR<small>LOGISTICS</small></span></a>
      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="primary-navigation"><span></span><span></span><span></span><span class="sr-only">Toggle navigation</span></button>
      <nav class="primary-nav" id="primary-navigation" aria-label="Main navigation">
        ${pageLinks.map(([href, label]) => `<a href="${href}"${currentPage === href ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
        <a class="nav-cta" href="tracking.html">Track a shipment ${icon("arrow")}</a>
      </nav>
    </div></header>`;
}

const footer = document.querySelector("[data-site-footer]");
if (footer) {
  footer.innerHTML = `
    <footer class="site-footer"><div class="container footer-main">
      <div class="footer-brand-col"><a class="brand brand-footer" href="index.html"><span class="brand-mark">${icon("northstar")}</span><span class="brand-name">NORTHSTAR<small>LOGISTICS</small></span></a><p>Freight for every kind of journey. Thoughtful support from pickup to delivery.</p><a class="footer-contact-link" href="mailto:hello@northstarlogistics.example">hello@northstarlogistics.example</a></div>
      <div class="footer-links"><h2>Explore</h2><a href="about.html">About Northstar</a><a href="services.html">Shipping services</a><a href="tracking.html">Track a shipment</a><a href="membership.html">Membership</a></div>
      <div class="footer-links"><h2>Here for you</h2><a href="faq.html">Frequently asked questions</a><a href="policies.html">Customer policies</a><a href="contact.html">Contact our team</a><a href="policies.html#claims">Refunds & claims</a></div>
      <div class="footer-news"><p class="eyebrow eyebrow-light"><span class="eyebrow-line"></span> ON YOUR ROUTE</p><p>Better shipping begins with a better conversation.</p><a class="text-link text-link-yellow" href="contact.html">Let’s talk ${icon("arrow")}</a></div>
    </div><div class="container footer-bottom"><span>© <span data-year></span> Northstar Logistics. All rights reserved.</span><span>Clear updates. Fair terms. Real people.</span><a href="policies.html">Privacy & service policies</a></div></footer>`;
}

document.querySelectorAll("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });

const menuToggle = document.querySelector(".menu-toggle");
const primaryNav = document.querySelector(".primary-nav");
if (menuToggle && primaryNav) {
  menuToggle.addEventListener("click", () => {
    const expanded = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!expanded));
    primaryNav.classList.toggle("is-open", !expanded);
  });
  primaryNav.addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      menuToggle.setAttribute("aria-expanded", "false");
      primaryNav.classList.remove("is-open");
    }
  });
}

const statusLabels = {
  booked: "Booked",
  pending_pickup: "Pending pickup",
  picked_up: "Picked up",
  at_origin_hub: "At origin hub",
  departed_facility: "Departed facility",
  in_transit: "In transit",
  arrived_at_hub: "Arrived at hub",
  customs: "In customs",
  customs_cleared: "Customs cleared",
  on_hold: "On hold",
  awaiting_payment: "Awaiting payment",
  out_for_delivery: "Out for delivery",
  delivery_attempted: "Delivery attempted",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  delayed: "Delayed",
  exception: "Needs attention",
  returned_to_sender: "Returned to sender",
  cancelled: "Cancelled"
};

const activeMovingStatuses = new Set(["picked_up", "departed_facility", "in_transit", "customs_cleared", "out_for_delivery"]);

const shipmentModes = {
  air_freight: { label: "Air freight", speedKmh: 850, movingLabel: "In flight" },
  ocean_freight: { label: "Ocean freight", speedKmh: 35, movingLabel: "At sea" },
  container: { label: "Container ship", speedKmh: 35, movingLabel: "At sea" },
  rail_freight: { label: "Rail freight", speedKmh: 90, movingLabel: "By rail" },
  road_freight: { label: "Road freight", speedKmh: 60, movingLabel: "On the road" },
  parcel: { label: "Road courier", speedKmh: 60, movingLabel: "On the road" },
  pallet: { label: "Road freight", speedKmh: 60, movingLabel: "On the road" },
  specialist: { label: "Specialist transport", speedKmh: 60, movingLabel: "In transit" }
};

let mapsPromise = null;
const liveTimers = [];
const trackedRecords = new Map();

function clearLiveTimers() {
  while (liveTimers.length) {
    clearInterval(liveTimers.pop());
  }
}

function getShipmentMode(type) {
  return shipmentModes[type] || { label: "Road freight", speedKmh: 60, movingLabel: "On the road" };
}

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function interpolatePoint(a, b, fraction) {
  const t = Math.max(0, Math.min(1, fraction));
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t
  };
}

function formatDuration(hours) {
  if (!Number.isFinite(hours) || hours <= 0) return "Arriving now";
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const days = Math.floor(totalMinutes / (60 * 24));
  const remHours = Math.floor((totalMinutes % (60 * 24)) / 60);
  if (days > 0) return `${days}d ${remHours}h`;
  return `${remHours}h ${totalMinutes % 60}m`;
}

function computeProgressState(shipment, events, distanceKm) {
  const mode = getShipmentMode(shipment.shipment_type);
  const effectiveDistance = distanceKm && distanceKm > 1 ? distanceKm : (shipment.shipment_type === "air_freight" ? 1800 : shipment.shipment_type === "ocean_freight" || shipment.shipment_type === "container" ? 2600 : 420);
  const totalHours = effectiveDistance / mode.speedKmh;
  const startIso = events?.[0]?.event_at || shipment.created_at || shipment.updated_at;
  const startMs = startIso ? new Date(startIso).getTime() : Date.now();
  const elapsedHours = Math.max(0, (Date.now() - startMs) / 3600000);
  const rawPct = totalHours > 0 ? (elapsedHours / totalHours) * 100 : 0;

  let percent = 0;
  let speedDisplay = 0;
  let moving = false;
  let stateNote = "Awaiting dispatch";

  switch (shipment.status) {
    case "booked":
    case "pending_pickup":
      percent = 0;
      stateNote = shipment.status === "pending_pickup" ? "Pending pickup at origin" : "Booked at origin · awaiting pickup";
      break;
    case "picked_up":
      percent = Math.min(8, Math.max(3, rawPct));
      speedDisplay = Math.round(mode.speedKmh * 0.5);
      moving = true;
      stateNote = "Picked up · departing origin";
      break;
    case "at_origin_hub":
      percent = 10;
      speedDisplay = 0;
      stateNote = "Processed at origin hub";
      break;
    case "departed_facility":
      percent = Math.min(35, Math.max(12, rawPct));
      speedDisplay = mode.speedKmh;
      moving = true;
      stateNote = `Departed facility · ${mode.speedKmh} km/h`;
      break;
    case "in_transit":
      percent = Math.min(91, Math.max(10, rawPct));
      speedDisplay = mode.speedKmh;
      moving = true;
      stateNote = `${mode.movingLabel} · ${mode.speedKmh} km/h`;
      break;
    case "arrived_at_hub":
      percent = Math.min(78, Math.max(45, rawPct));
      speedDisplay = 0;
      stateNote = "Arrived at transit hub";
      break;
    case "customs":
      percent = Math.min(78, Math.max(48, rawPct));
      speedDisplay = 0;
      stateNote = "Paused at customs clearance";
      break;
    case "customs_cleared":
      percent = Math.min(88, Math.max(60, rawPct));
      speedDisplay = mode.speedKmh;
      moving = true;
      stateNote = `Customs cleared · ${mode.speedKmh} km/h`;
      break;
    case "on_hold":
      percent = Math.min(85, Math.max(12, rawPct));
      speedDisplay = 0;
      stateNote = "On hold · paused until released";
      break;
    case "awaiting_payment":
      percent = Math.min(85, Math.max(8, rawPct));
      speedDisplay = 0;
      stateNote = "Paused · awaiting payment";
      break;
    case "out_for_delivery":
      percent = Math.min(98, Math.max(92, rawPct));
      speedDisplay = Math.min(mode.speedKmh, 45);
      moving = true;
      stateNote = "Out for final delivery";
      break;
    case "delivery_attempted":
      percent = 95;
      speedDisplay = 0;
      stateNote = "Delivery attempted · awaiting redelivery";
      break;
    case "ready_for_pickup":
      percent = 98;
      speedDisplay = 0;
      stateNote = "Ready for pickup at destination";
      break;
    case "delivered":
      percent = 100;
      speedDisplay = 0;
      stateNote = "Delivered at destination";
      break;
    case "delayed":
      percent = Math.min(85, Math.max(14, rawPct));
      speedDisplay = 0;
      stateNote = "Delayed · held in transit";
      break;
    case "exception":
      percent = Math.min(85, Math.max(14, rawPct));
      speedDisplay = 0;
      stateNote = "Exception · paused pending review";
      break;
    case "returned_to_sender":
      percent = 0;
      speedDisplay = 0;
      stateNote = "Returned to sender";
      break;
    case "cancelled":
      percent = 0;
      speedDisplay = 0;
      stateNote = "Shipment cancelled";
      break;
    default:
      percent = Math.min(90, Math.max(10, rawPct));
      speedDisplay = mode.speedKmh;
      moving = true;
      stateNote = `${mode.movingLabel} · ${mode.speedKmh} km/h`;
  }

  const coveredKm = (effectiveDistance * percent) / 100;
  const remainingKm = Math.max(0, effectiveDistance - coveredKm);
  const etaHours = moving && speedDisplay > 0 ? remainingKm / speedDisplay : 0;

  return {
    percent,
    speedKmh: speedDisplay,
    nominalSpeedKmh: mode.speedKmh,
    modeLabel: mode.label,
    moving,
    stateNote,
    distanceKm: effectiveDistance,
    coveredKm,
    remainingKm,
    etaText: shipment.status === "delivered" ? "Completed" : moving ? formatDuration(etaHours) : "Paused"
  };
}

async function loadGoogleMaps() {
  if (window.google?.maps) return window.google.maps;
  if (mapsPromise) return mapsPromise;
  mapsPromise = (async () => {
    const response = await fetch("/api/config", { headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const config = await response.json();
    const apiKey = (config.mapsApiKey || "").trim();
    if (!apiKey) return null;
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geometry`;
      script.async = true;
      script.defer = true;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
    return window.google?.maps || null;
  })().catch(() => {
    mapsPromise = null;
    return null;
  });
  return mapsPromise;
}

function geocodeAddress(geocoder, address) {
  return new Promise((resolve) => {
    geocoder.geocode({ address }, (results, status) => {
      if (status === "OK" && results?.[0]?.geometry?.location) {
        const loc = results[0].geometry.location;
        resolve({ lat: loc.lat(), lng: loc.lng() });
      } else {
        resolve(null);
      }
    });
  });
}

function updateLiveTelemetryUI(card, state) {
  const pct = state.percent;
  const pctLabel = pct > 0 && pct < 100 ? pct.toFixed(2) : pct.toFixed(0);
  const fill = card.querySelector("[data-progress-fill]");
  const pctEl = card.querySelector("[data-progress-pct]");
  const speedEl = card.querySelector("[data-live-speed]");
  const distEl = card.querySelector("[data-live-distance]");
  const etaEl = card.querySelector("[data-live-eta]");
  const noteEl = card.querySelector("[data-live-note]");
  const pinEl = card.querySelector("[data-radar-pin]");

  if (fill) fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  if (pctEl) pctEl.textContent = `${pctLabel}%`;
  if (speedEl) speedEl.textContent = `${state.speedKmh} km/h`;
  if (distEl) distEl.textContent = `${Math.round(state.coveredKm).toLocaleString()} / ${Math.round(state.distanceKm).toLocaleString()} km`;
  if (etaEl) etaEl.textContent = state.etaText;
  if (noteEl) noteEl.textContent = state.stateNote;
  if (pinEl) pinEl.style.left = `${Math.max(0, Math.min(100, pct))}%`;
}

async function mountLiveMap(card, shipment, events) {
  const mapEl = card.querySelector("[data-live-map]");
  const fallbackEl = card.querySelector("[data-map-fallback]");
  let distanceKm = null;

  const initialState = computeProgressState(shipment, events, distanceKm);
  updateLiveTelemetryUI(card, initialState);

  let map = null;
  let originPos = null;
  let destPos = null;
  let vehicleMarker = null;
  let traveledLine = null;
  let remainingLine = null;

  const maps = await loadGoogleMaps();
  if (maps && mapEl) {
    const geocoder = new maps.Geocoder();
    const [o, d] = await Promise.all([
      geocodeAddress(geocoder, shipment.origin),
      geocodeAddress(geocoder, shipment.destination)
    ]);
    if (o && d) {
      originPos = o;
      destPos = d;
      distanceKm = Math.max(1, haversineKm(originPos, destPos));
      const state = computeProgressState(shipment, events, distanceKm);
      const currentPos = interpolatePoint(originPos, destPos, state.percent / 100);

      if (fallbackEl) fallbackEl.hidden = true;
      mapEl.hidden = false;

      map = new maps.Map(mapEl, {
        center: currentPos,
        zoom: 5,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        styles: [
          { featureType: "water", stylers: [{ color: "#d7e3ee" }] },
          { featureType: "landscape", stylers: [{ color: "#f4f6f8" }] },
          { featureType: "road", stylers: [{ color: "#dde4ec" }] }
        ]
      });

      const bounds = new maps.LatLngBounds();
      bounds.extend(originPos);
      bounds.extend(destPos);
      map.fitBounds(bounds, 48);

      new maps.Marker({
        position: originPos,
        map,
        title: `Origin: ${shipment.origin}`,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 7,
          fillColor: "#071b32",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 2
        }
      });

      new maps.Marker({
        position: destPos,
        map,
        title: `Destination: ${shipment.destination}`,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: "#f3bd3e",
          fillOpacity: 1,
          strokeColor: "#071b32",
          strokeWeight: 2
        }
      });

      traveledLine = new maps.Polyline({
        path: [originPos, currentPos],
        geodesic: true,
        strokeColor: "#f3bd3e",
        strokeOpacity: 1,
        strokeWeight: 4,
        map
      });

      remainingLine = new maps.Polyline({
        path: [currentPos, destPos],
        geodesic: true,
        strokeColor: "#071b32",
        strokeOpacity: 0.45,
        strokeWeight: 2,
        icons: [{
          icon: { path: "M 0,-1 0,1", strokeOpacity: 0.7, scale: 3 },
          offset: "0",
          repeat: "14px"
        }],
        map
      });

      const heading = maps.geometry?.spherical?.computeHeading
        ? maps.geometry.spherical.computeHeading(new maps.LatLng(originPos), new maps.LatLng(destPos))
        : 0;

      vehicleMarker = new maps.Marker({
        position: currentPos,
        map,
        title: `${shipment.tracking_number} · ${state.stateNote}`,
        icon: {
          path: maps.SymbolPath.FORWARD_CLOSED_ARROW,
          scale: 6,
          fillColor: state.statusColor || "#071b32",
          fillOpacity: 1,
          strokeColor: "#f3bd3e",
          strokeWeight: 2,
          rotation: heading
        },
        zIndex: 999
      });

      updateLiveTelemetryUI(card, state);
    }
  }

  const updateTick = () => {
    const state = computeProgressState(shipment, events, distanceKm);
    updateLiveTelemetryUI(card, state);
    if (map && originPos && destPos && vehicleMarker && traveledLine && remainingLine) {
      const pos = interpolatePoint(originPos, destPos, state.percent / 100);
      vehicleMarker.setPosition(pos);
      vehicleMarker.setTitle(`${shipment.tracking_number} · ${state.stateNote}`);
      traveledLine.setPath([originPos, pos]);
      remainingLine.setPath([pos, destPos]);
    }
  };

  if (activeMovingStatuses.has(shipment.status)) {
    const timer = setInterval(updateTick, 1000);
    liveTimers.push(timer);
  }
}

function openReceiptModal(reference) {
  const record = trackedRecords.get(reference);
  if (!record) return;
  const { shipment, events } = record;
  let modal = document.querySelector("[data-invoice-modal]");
  if (!modal) {
    modal = document.createElement("div");
    modal.className = "invoice-modal";
    modal.setAttribute("data-invoice-modal", "");
    document.body.appendChild(modal);
  }
  const mode = getShipmentMode(shipment.shipment_type);
  const fee = Number(shipment.shipping_fee || 0).toFixed(2);
  const currency = escapeHtml(shipment.currency || "USD");
  const statusText = statusLabels[shipment.status] || shipment.status;
  const paymentText = String(shipment.payment_status || "pending").replaceAll("_", " ").toUpperCase();
  const issueDate = new Date(shipment.created_at || Date.now()).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

  modal.innerHTML = `
    <div class="invoice-backdrop" data-close-invoice></div>
    <div class="invoice-sheet" role="dialog" aria-modal="true" aria-label="Shipment receipt and invoice">
      <div class="invoice-toolbar no-print">
        <button type="button" class="button button-yellow" data-print-invoice>Print / Save PDF</button>
        <button type="button" class="button button-outline-dark" data-close-invoice>Close</button>
      </div>
      <div class="invoice-head">
        <img src="assets/logo.svg" alt="Northstar Logistics" class="invoice-logo">
        <div class="invoice-meta">
          <span class="invoice-badge">${escapeHtml(paymentText)}</span>
          <strong>INVOICE #${escapeHtml(shipment.order_reference || reference)}</strong>
          <small>Issued: ${escapeHtml(issueDate)}</small>
        </div>
      </div>
      <div class="invoice-grid">
        <div>
          <h4>Shipment details</h4>
          <p><strong>Tracking ref:</strong> ${escapeHtml(shipment.tracking_number)}</p>
          <p><strong>Order ref:</strong> ${escapeHtml(shipment.order_reference || "—")}</p>
          <p><strong>Mode:</strong> ${escapeHtml(mode.label)}</p>
          <p><strong>Status:</strong> ${escapeHtml(statusText)}</p>
        </div>
        <div>
          <h4>Route</h4>
          <p><strong>Origin:</strong> ${escapeHtml(shipment.origin)}</p>
          <p><strong>Destination:</strong> ${escapeHtml(shipment.destination)}</p>
          <p><strong>Estimated delivery:</strong> ${escapeHtml(shipment.estimated_delivery || "TBD")}</p>
        </div>
      </div>
      <table class="invoice-table">
        <thead><tr><th>Description</th><th>Qty</th><th>Weight</th><th>Dimensions</th><th>Amount</th></tr></thead>
        <tbody>
          <tr>
            <td>${escapeHtml(shipment.package_description || mode.label)}</td>
            <td>${escapeHtml(String(shipment.quantity || 1))}</td>
            <td>${shipment.package_weight ? `${escapeHtml(String(shipment.package_weight))} kg` : "—"}</td>
            <td>${escapeHtml(shipment.package_dimensions || "—")}</td>
            <td>${currency} ${fee}</td>
          </tr>
        </tbody>
      </table>
      <div class="invoice-total">
        <span>Total shipping fee</span>
        <strong>${currency} ${fee}</strong>
      </div>
      <p class="invoice-foot">Last milestone: ${escapeHtml(events?.at(-1)?.location || shipment.origin)} · Thank you for shipping with Northstar Logistics.</p>
    </div>`;
  modal.hidden = false;
  modal.querySelectorAll("[data-close-invoice]").forEach((el) => el.addEventListener("click", () => { modal.hidden = true; }));
  modal.querySelector("[data-print-invoice]")?.addEventListener("click", () => window.print());
}

async function findShipment(reference) {
  const response = await fetch(`/api/track?number=${encodeURIComponent(reference)}`, { headers: { Accept: "application/json" } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not find that shipment.");
  return data;
}

function renderShipmentResult(reference, data) {
  trackedRecords.set(reference, data);
  const { shipment, events } = data;
  const latestEvent = events[events.length - 1];
  const estimate = shipment.estimated_delivery
    ? new Date(`${shipment.estimated_delivery}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "Contact support for an estimated delivery date";
  const currentStatus = statusLabels[shipment.status] || "Shipment update";
  const mode = getShipmentMode(shipment.shipment_type);
  const isActive = activeMovingStatuses.has(shipment.status);
  return `<div class="tracking-result-card" data-shipment-card="${escapeHtml(reference)}">
    <div class="result-topline"><span class="result-label">TRACKING · ${escapeHtml(reference)}</span><span class="status-pill">${escapeHtml(currentStatus)}</span></div>
    <h3>${escapeHtml(latestEvent?.remark || currentStatus)}</h3>
    <p>${escapeHtml(latestEvent?.location || shipment.origin)} <span class="result-separator">/</span> ${shipment.status === "delivered" ? "Delivery completed" : `Estimated delivery: ${escapeHtml(estimate)}`}</p>
    <div class="live-tracker-box">
      <div class="live-tracker-head">
        <span class="live-badge ${isActive ? "is-moving" : ""}"><span class="live-dot"></span> ${escapeHtml(mode.label)}</span>
        <strong class="live-pct" data-progress-pct>0%</strong>
      </div>
      <div class="live-progress-track"><div class="live-progress-fill" data-progress-fill></div></div>
      <div class="live-telemetry">
        <div><small>SPEED</small><strong data-live-speed>0 km/h</strong></div>
        <div><small>DISTANCE</small><strong data-live-distance>—</strong></div>
        <div><small>ETA</small><strong data-live-eta>—</strong></div>
        <div><small>STATUS</small><strong data-live-note>${escapeHtml(currentStatus)}</strong></div>
      </div>
      <div class="live-map-canvas" data-live-map hidden></div>
      <div class="live-map-fallback" data-map-fallback>
        <div class="radar-route">
          <span class="radar-node radar-origin" title="${escapeHtml(shipment.origin)}"></span>
          <span class="radar-line"></span>
          <span class="radar-pin" data-radar-pin></span>
          <span class="radar-node radar-dest" title="${escapeHtml(shipment.destination)}"></span>
        </div>
        <div class="radar-labels"><span>${escapeHtml(shipment.origin)}</span><span>${escapeHtml(shipment.destination)}</span></div>
      </div>
    </div>
    <ol class="shipment-steps">${events.map((item) => `<li class="step-done"><span class="step-dot"></span><span><strong>${escapeHtml(statusLabels[item.status] || item.status)}</strong><small>${escapeHtml(item.location || "Location pending")} · ${escapeHtml(new Date(item.event_at).toLocaleString())}</small></span></li>`).join("")}</ol>
    <div class="tracking-card-footer">
      <p class="tracking-route">Route: ${escapeHtml(shipment.origin)} → ${escapeHtml(shipment.destination)}</p>
      <button type="button" class="button button-navy button-sm" data-open-receipt="${escapeHtml(reference)}">View receipt / invoice</button>
    </div>
  </div>`;
}

document.querySelectorAll("[data-track-form]").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = form.querySelector('input[name="trackingNumber"]');
    const feedback = form.querySelector("[data-track-feedback]");
    const result = document.querySelector("[data-tracking-result]");
    const refs = input.value.split(",").map((value) => value.trim().toUpperCase()).filter(Boolean);
    if (!refs.length) return;
    if (!result) {
      location.href = `tracking.html?number=${encodeURIComponent(refs.join(","))}`;
      return;
    }
    if (feedback) feedback.textContent = "Looking up your shipment…";
    clearLiveTimers();
    trackedRecords.clear();
    result.innerHTML = "";
    try {
      const outcomes = await Promise.all(refs.map(async (reference) => {
        try {
          const data = await findShipment(reference);
          return { reference, data, html: renderShipmentResult(reference, data) };
        } catch (error) {
          return {
            reference,
            data: null,
            html: `<div class="tracking-result-card tracking-not-found"><div><span class="result-label">REFERENCE ${escapeHtml(reference)}</span><h3>Shipment not found</h3><p>${escapeHtml(error.message)}</p><a class="text-link" href="contact.html">Ask us to trace it ${icon("arrow")}</a></div></div>`
          };
        }
      }));
      result.innerHTML = outcomes.map((item) => item.html).join("");
      outcomes.forEach((item) => {
        if (!item.data) return;
        const card = result.querySelector(`[data-shipment-card="${CSS.escape(item.reference)}"]`);
        if (card) mountLiveMap(card, item.data.shipment, item.data.events);
      });
      result.querySelectorAll("[data-open-receipt]").forEach((button) => {
        button.addEventListener("click", () => openReceiptModal(button.dataset.openReceipt));
      });
      if (feedback) feedback.textContent = "";
      result.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
      if (feedback) feedback.textContent = `Tracking service could not be reached: ${error.message}`;
    }
  });
});

const pendingRefs = new URLSearchParams(location.search).get("number");
if (pendingRefs && currentPage === "tracking.html") {
  const trackingInput = document.querySelector("#tracking-number");
  if (trackingInput) {
    trackingInput.value = pendingRefs;
    document.querySelector("[data-track-form]")?.requestSubmit();
  }
}

document.querySelectorAll("[data-demo-form]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const feedback = form.querySelector("[data-form-feedback]");
    if (feedback) {
      feedback.textContent = form.dataset.success || "Thanks — this demo form is ready to connect to your support inbox.";
      feedback.classList.add("is-success");
    }
    form.reset();
  });
});

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

const revealObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 })
  : null;

if (revealObserver) {
  document.querySelectorAll(".service-card, .service-detail, .cargo-card, .journey-layout, .split-feature, .about-home, .about-story, .about-value-card, .membership-tier, .policy-layout, .contact-layout, .help-card, .tracking-panel, .join-panel, .faq-layout").forEach((element) => {
    element.classList.add("reveal");
    revealObserver.observe(element);
  });
}
