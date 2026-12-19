// Business contact details shown across the site. Fill in phone, WhatsApp and address to show them in
// the footer, the top bar and a floating chat button; empty values are simply hidden.
const siteInfo = {
  email: "info@continentalfreightxpress.com",
  phone: "",
  whatsapp: "",
  address: "",
  hours: "Mon–Fri · 08:00–18:00"
};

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
    <div class="topbar"><div class="container topbar-inner"><span>GLOBAL FREIGHT, PERSONAL SERVICE <span class="topbar-hours">· SUPPORT ${siteInfo.hours.toUpperCase()}</span></span><a href="mailto:info@continentalfreightxpress.com">Need a hand? Talk to our team ${icon("arrow")}</a></div></div>
    <header class="site-header"><div class="container nav-wrap">
      <a class="brand" href="index.html" aria-label="Continental Freight Xpress home"><span class="brand-mark">${icon("brandmark")}</span><span class="brand-name">CONTINENTAL<small>FREIGHT XPRESS</small></span></a>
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
      <div class="footer-brand-col"><a class="brand brand-footer" href="index.html"><span class="brand-mark">${icon("brandmark")}</span><span class="brand-name">CONTINENTAL<small>FREIGHT XPRESS</small></span></a><p>Freight for every kind of journey. Thoughtful support from pickup to delivery.</p><a class="footer-contact-link" href="mailto:${siteInfo.email}">${siteInfo.email}</a>
        <div class="footer-info">
          <span>${icon("clock")} Support: ${siteInfo.hours}</span>
          ${siteInfo.phone ? `<span>${icon("headset")} <a href="tel:${siteInfo.phone.replace(/[^+\d]/g, "")}">${siteInfo.phone}</a></span>` : ""}
          ${siteInfo.address ? `<span>${icon("pin")} ${siteInfo.address}</span>` : ""}
          <span>${icon("scan")} <a href="tracking.html">Track a shipment 24/7</a></span>
        </div></div>
      <div class="footer-links"><h2>Services</h2><a href="services.html#air">Air freight</a><a href="services.html#ocean">Ocean & container</a><a href="services.html#ground">Road & rail freight</a><a href="services.html#specialist">Specialist cargo</a></div>
      <div class="footer-links"><h2>Explore</h2><a href="about.html">About Continental Freight Xpress</a><a href="services.html">Shipping services</a><a href="tracking.html">Track a shipment</a><a href="membership.html">Membership</a></div>
      <div class="footer-links"><h2>Here for you</h2><a href="faq.html">Frequently asked questions</a><a href="policies.html">Customer policies</a><a href="contact.html">Contact our team</a><a href="policies.html#claims">Refunds & claims</a></div>
      <div class="footer-news"><p class="eyebrow eyebrow-light"><span class="eyebrow-line"></span> ON YOUR ROUTE</p><p>Better shipping begins with a better conversation.</p><a class="text-link text-link-yellow" href="contact.html">Let’s talk ${icon("arrow")}</a></div>
    </div><div class="container footer-bottom"><span>© <span data-year></span> Continental Freight Xpress. All rights reserved.</span><span>Clear updates. Fair terms. Real people.</span><a href="policies.html">Privacy & service policies</a></div></footer>`;
  if (siteInfo.whatsapp || siteInfo.phone) {
    const chat = document.createElement("a");
    chat.className = "float-contact";
    chat.href = siteInfo.whatsapp ? `https://wa.me/${siteInfo.whatsapp.replace(/\D/g, "")}` : `tel:${siteInfo.phone.replace(/[^+\d]/g, "")}`;
    chat.target = siteInfo.whatsapp ? "_blank" : "";
    chat.rel = "noopener";
    chat.innerHTML = `<i></i> ${siteInfo.whatsapp ? "Chat with us" : "Call us"}`;
    document.body.appendChild(chat);
  }
}

// Home hero slideshow: crossfading background images with a progress indicator per slide.
const hero = document.querySelector("[data-hero]");
if (hero) {
  const slides = [...hero.querySelectorAll(".hero-slide")];
  const dots = [...hero.querySelectorAll(".hero-dot")];
  const indexEl = hero.querySelector("[data-hero-index]");
  const labelEl = hero.querySelector("[data-hero-label]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const intervalMs = reduceMotion ? 10000 : 6500;
  hero.style.setProperty("--hero-interval", `${intervalMs}ms`);
  let current = 0;
  let timer = 0;
  const show = (next) => {
    current = (next + slides.length) % slides.length;
    slides.forEach((slide, i) => slide.classList.toggle("is-active", i === current));
    dots.forEach((dot, i) => {
      dot.classList.remove("is-active");
      dot.classList.toggle("is-done", i < current);
    });
    void dots[current]?.offsetWidth; // restart the progress animation
    dots[current]?.classList.add("is-active");
    if (indexEl) indexEl.textContent = String(current + 1).padStart(2, "0");
    if (labelEl) labelEl.textContent = slides[current].dataset.label || "";
  };
  const start = () => { clearInterval(timer); timer = setInterval(() => show(current + 1), intervalMs); };
  dots.forEach((dot) => dot.addEventListener("click", () => { show(Number(dot.dataset.slide)); start(); }));
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearInterval(timer); else start(); });
  // Warm the cache so each crossfade shows a loaded image.
  slides.slice(1).forEach((slide) => {
    const url = slide.style.getPropertyValue("--hero-img").match(/url\(['"]?(.*?)['"]?\)/)?.[1];
    if (url) new Image().src = url;
  });
  start();
}

// Count-up numbers in the stats band.
const counters = document.querySelectorAll("[data-count]");
if (counters.length) {
  const runCounter = (el) => {
    const target = Number(el.dataset.count);
    const duration = 1400;
    const startTime = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      el.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if ("IntersectionObserver" in window) {
    const counterObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { runCounter(entry.target); counterObserver.unobserve(entry.target); }
      });
    }, { threshold: 0.6 });
    counters.forEach((el) => counterObserver.observe(el));
  } else {
    counters.forEach((el) => { el.textContent = el.dataset.count; });
  }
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
const resetStatuses = new Set(["booked", "pending_pickup", "cancelled", "returned_to_sender"]);

const shipmentModes = {
  air_freight: { label: "Air freight", speedKmh: 850, movingLabel: "In flight", vehicle: "plane" },
  ocean_freight: { label: "Ocean freight", speedKmh: 35, movingLabel: "At sea", vehicle: "ship" },
  container: { label: "Container ship", speedKmh: 35, movingLabel: "At sea", vehicle: "ship" },
  rail_freight: { label: "Rail freight", speedKmh: 90, movingLabel: "By rail", vehicle: "train" },
  road_freight: { label: "Road freight", speedKmh: 60, movingLabel: "On the road", vehicle: "truck" },
  parcel: { label: "Road courier", speedKmh: 60, movingLabel: "On the road", vehicle: "truck" },
  pallet: { label: "Road freight", speedKmh: 60, movingLabel: "On the road", vehicle: "truck" },
  specialist: { label: "Specialist transport", speedKmh: 60, movingLabel: "In transit", vehicle: "truck" }
};

const vehicleSvgs = {
  plane: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z"/></svg>',
  truck: '<svg viewBox="0 0 32 24" aria-hidden="true"><rect x="1" y="4" width="18" height="12" rx="1.5" fill="currentColor"/><path fill="currentColor" d="M20 8h6l4 4.5V16H20Z"/><path fill="rgba(0,0,0,.25)" d="M22 9.5h3.4l2.4 3H22Z"/><circle cx="7" cy="18" r="2.6" fill="#0b1b33" stroke="currentColor" stroke-width="1.4"/><circle cx="24" cy="18" r="2.6" fill="#0b1b33" stroke="currentColor" stroke-width="1.4"/></svg>',
  ship: '<svg viewBox="0 0 32 24" aria-hidden="true"><path fill="currentColor" d="M2 14h28l-3.5 6.5H6Z"/><rect x="6" y="8" width="5" height="5" fill="currentColor"/><rect x="12" y="8" width="5" height="5" fill="currentColor" opacity=".8"/><rect x="18" y="8" width="5" height="5" fill="currentColor"/><rect x="9" y="3" width="5" height="4.5" fill="currentColor" opacity=".8"/><rect x="24" y="5" width="3" height="8" fill="currentColor"/></svg>',
  train: '<svg viewBox="0 0 32 24" aria-hidden="true"><rect x="2" y="5" width="12" height="11" rx="2" fill="currentColor"/><rect x="16" y="5" width="14" height="11" rx="2" fill="currentColor"/><rect x="4" y="7.5" width="8" height="3.5" fill="rgba(0,0,0,.25)"/><circle cx="6" cy="18.5" r="2" fill="currentColor"/><circle cx="11" cy="18.5" r="2" fill="currentColor"/><circle cx="20" cy="18.5" r="2" fill="currentColor"/><circle cx="26" cy="18.5" r="2" fill="currentColor"/></svg>'
};

const pinSvgs = {
  origin: '<svg viewBox="0 0 40 52" aria-hidden="true"><path d="M20 51C20 51 38 31 38 19A18 18 0 0 0 2 19c0 12 18 32 18 32Z" fill="#14234f" stroke="#fff" stroke-width="2"/><circle cx="20" cy="19" r="11" fill="#fff"/><path d="M13.5 18.5 20 14l6.5 4.5V25h-13Z" fill="none" stroke="#14234f" stroke-width="1.8" stroke-linejoin="round"/><path d="M16.5 25v-4h7v4M16.5 22.5h7" stroke="#14234f" stroke-width="1.4"/></svg>',
  destination: '<svg viewBox="0 0 40 52" aria-hidden="true"><path d="M20 51C20 51 38 31 38 19A18 18 0 0 0 2 19c0 12 18 32 18 32Z" fill="#e3001b" stroke="#fff" stroke-width="2"/><path d="M15 28V11M15 12h10l-2.5 3.5L25 19H15" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>'
};

let mapsPromise = null;
const liveCleanups = [];
const trackedRecords = new Map();

function clearLiveTimers() {
  while (liveCleanups.length) {
    try { liveCleanups.pop()(); } catch { /* ignore */ }
  }
}

function getShipmentMode(type) {
  return shipmentModes[type] || shipmentModes.road_freight;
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

function formatDuration(hours) {
  if (!Number.isFinite(hours) || hours <= 0) return "Arriving now";
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const days = Math.floor(totalMinutes / (60 * 24));
  const remHours = Math.floor((totalMinutes % (60 * 24)) / 60);
  if (days > 0) return `${days}d ${remHours}h`;
  return `${remHours}h ${totalMinutes % 60}m`;
}

function fallbackDistanceKm(type) {
  if (type === "air_freight") return 1800;
  if (type === "ocean_freight" || type === "container") return 2600;
  return 420;
}

const pausedNotes = {
  at_origin_hub: "Processed at origin hub",
  arrived_at_hub: "Stopped at transit hub",
  customs: "Paused at customs clearance",
  on_hold: "On hold · paused until released",
  awaiting_payment: "Paused · awaiting payment",
  delivery_attempted: "Delivery attempted · awaiting redelivery",
  ready_for_pickup: "Ready for pickup",
  delayed: "Delayed · held in transit",
  exception: "Exception · paused pending review",
  booked: "Booked at origin · awaiting pickup",
  pending_pickup: "Pending pickup at origin",
  returned_to_sender: "Returned to sender",
  cancelled: "Shipment cancelled",
  delivered: "Delivered at destination"
};

// Progress is time-based: the server records how long the shipment has been moving in total (transit_ms)
// plus when the current moving stretch began (moving_since). Distance covered = constant speed × moving time,
// so a pause freezes the package exactly where it is and resuming continues from that point.
function computeProgressState(record, distanceKm, nowMs = Date.now()) {
  const { shipment } = record;
  const mode = getShipmentMode(shipment.shipment_type);
  const distance = distanceKm && distanceKm > 1 ? distanceKm : fallbackDistanceKm(shipment.shipment_type);
  const serverNow = nowMs + (record.clockOffsetMs || 0);
  let movingMs = Number(shipment.transit_ms || 0);
  if (shipment.moving_since) {
    const since = Date.parse(shipment.moving_since);
    if (Number.isFinite(since)) movingMs += Math.max(0, serverNow - since);
  }

  let fraction;
  if (shipment.status === "delivered") fraction = 1;
  else if (resetStatuses.has(shipment.status)) fraction = 0;
  else fraction = Math.min(1, (movingMs / 3600000) * mode.speedKmh / distance);

  const moving = activeMovingStatuses.has(shipment.status) && fraction < 1;
  const coveredKm = distance * fraction;
  const remainingKm = Math.max(0, distance - coveredKm);
  let stateNote = pausedNotes[shipment.status] || "Paused";
  if (moving) stateNote = `${mode.movingLabel} · ${mode.speedKmh} km/h`;
  else if (activeMovingStatuses.has(shipment.status)) stateNote = "Arriving at destination";

  let etaText = "Paused";
  if (shipment.status === "delivered") etaText = "Delivered";
  else if (moving) etaText = formatDuration(remainingKm / mode.speedKmh);
  else if (activeMovingStatuses.has(shipment.status)) etaText = "Arriving now";
  else if (resetStatuses.has(shipment.status)) etaText = "Not started";

  let phase = "paused";
  if (moving) phase = "moving";
  else if (shipment.status === "delivered") phase = "delivered";
  else if (resetStatuses.has(shipment.status)) phase = "idle";
  else if (activeMovingStatuses.has(shipment.status)) phase = "arrived";

  return {
    fraction,
    percent: fraction * 100,
    speedKmh: moving ? mode.speedKmh : 0,
    modeLabel: mode.label,
    vehicle: mode.vehicle,
    moving,
    phase,
    stateNote,
    distanceKm: distance,
    coveredKm,
    remainingKm,
    etaText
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

let HtmlOverlayClass = null;
function makeHtmlOverlay(maps, position, element) {
  if (!HtmlOverlayClass) {
    HtmlOverlayClass = class extends maps.OverlayView {
      constructor(pos, el) {
        super();
        this.pos = pos;
        this.el = el;
        this.el.style.position = "absolute";
      }
      onAdd() { this.getPanes().floatPane.appendChild(this.el); }
      draw() {
        const projection = this.getProjection();
        if (!projection) return;
        const point = projection.fromLatLngToDivPixel(this.pos);
        if (point) this.el.style.transform = `translate(${point.x}px, ${point.y}px)`;
      }
      onRemove() { this.el.remove(); }
      setPosition(pos) { this.pos = pos; this.draw(); }
    };
  }
  return new HtmlOverlayClass(new maps.LatLng(position), element);
}

function buildPinElement(kind, label, text) {
  const el = document.createElement("div");
  el.className = `map-pin map-pin-${kind}`;
  el.innerHTML = `<div class="map-pin-label"><small>${label}</small><strong title="${escapeHtml(text)}">${escapeHtml(text)}</strong></div><div class="map-pin-icon">${pinSvgs[kind]}</div>`;
  return el;
}

function buildVehicleElement(vehicle) {
  const el = document.createElement("div");
  el.className = `map-vehicle vehicle-${vehicle}`;
  el.innerHTML = `<span class="map-vehicle-ring"></span><span class="map-vehicle-badge"><span class="map-vehicle-icon">${vehicleSvgs[vehicle] || vehicleSvgs.truck}</span></span><span class="map-vehicle-tag"></span>`;
  return el;
}

function applyStatusChrome(card, record, state) {
  const { shipment, events } = record;
  const statusText = statusLabels[shipment.status] || "Shipment update";
  const latestEvent = events[events.length - 1];
  const pill = card.querySelector(".status-pill");
  if (pill) pill.textContent = statusText;
  const heading = card.querySelector("[data-result-heading]");
  if (heading) heading.textContent = latestEvent?.remark || statusText;
  const badge = card.querySelector(".live-badge");
  if (badge) badge.classList.toggle("is-moving", state.moving);
  const summary = card.querySelector("[data-shipment-summary]");
  if (summary) summary.innerHTML = renderShipmentSummary(shipment);
  const steps = card.querySelector(".shipment-steps");
  if (steps) steps.innerHTML = renderSteps(events);
}

function updateLiveTelemetryUI(card, state) {
  const pct = Math.max(0, Math.min(100, state.percent));
  const pctLabel = pct > 0 && pct < 100 ? pct.toFixed(1) : pct.toFixed(0);
  const set = (selector, value) => {
    const el = card.querySelector(selector);
    if (el && el.textContent !== value) el.textContent = value;
  };
  const fill = card.querySelector("[data-progress-fill]");
  if (fill) fill.style.width = `${pct}%`;
  const pin = card.querySelector("[data-radar-pin]");
  if (pin) pin.style.left = `${pct}%`;
  const phaseEl = card.querySelector("[data-live-phase]");
  if (phaseEl) phaseEl.dataset.phase = state.phase;
  const phaseText = { moving: "On the move", paused: "Paused", delivered: "Delivered", arrived: "Arrived at destination", idle: "Awaiting departure" }[state.phase];
  set("[data-live-phase-text]", state.phase === "paused" ? `Paused · ${state.stateNote.split(" · ")[0]}` : phaseText);
  set("[data-progress-pct]", `${pctLabel}% of the journey`);
  set("[data-live-covered]", `${state.coveredKm.toLocaleString(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`);
  set("[data-live-remaining]", `${state.remainingKm.toLocaleString(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`);
  set("[data-live-speed]", `${state.speedKmh} km/h`);
  set("[data-live-eta]", state.etaText);
  set("[data-live-note]", state.stateNote);
}

async function mountLiveMap(card, record) {
  const mapEl = card.querySelector("[data-live-map]");
  const fallbackEl = card.querySelector("[data-map-fallback]");
  const { shipment } = record;
  let distanceKm = null;
  let disposed = false;
  let frame = 0;
  let pollTimer = 0;
  let followTimer = 0;

  liveCleanups.push(() => {
    disposed = true;
    cancelAnimationFrame(frame);
    clearInterval(pollTimer);
    clearInterval(followTimer);
  });

  updateLiveTelemetryUI(card, computeProgressState(record, distanceKm));

  let maps = null;
  let map = null;
  let originPos = null;
  let destPos = null;
  let vehicleOverlay = null;
  let vehicleEl = null;
  let traveledLine = null;
  let remainingLine = null;
  let following = false;
  let lastPos = null;

  maps = await loadGoogleMaps();
  if (maps && mapEl && !disposed) {
    const geocoder = new maps.Geocoder();
    const [o, d] = await Promise.all([
      geocodeAddress(geocoder, shipment.origin),
      geocodeAddress(geocoder, shipment.destination)
    ]);
    if (o && d && !disposed) {
      originPos = new maps.LatLng(o);
      destPos = new maps.LatLng(d);
      distanceKm = Math.max(1, haversineKm(o, d));
      const state = computeProgressState(record, distanceKm);

      if (fallbackEl) fallbackEl.hidden = true;
      mapEl.hidden = false;

      map = new maps.Map(mapEl, {
        center: originPos,
        zoom: 4,
        disableDefaultUI: true,
        fullscreenControl: true,
        gestureHandling: "cooperative",
        clickableIcons: false
      });
      const fitRoute = () => {
        const bounds = new maps.LatLngBounds();
        bounds.extend(originPos);
        bounds.extend(destPos);
        map.fitBounds(bounds, { top: 90, right: 60, bottom: 60, left: 60 });
      };
      fitRoute();

      traveledLine = new maps.Polyline({
        path: [originPos, originPos],
        geodesic: true,
        strokeColor: "#14234f",
        strokeOpacity: 1,
        strokeWeight: 4,
        zIndex: 2,
        map
      });
      remainingLine = new maps.Polyline({
        path: [originPos, destPos],
        geodesic: true,
        strokeOpacity: 0,
        zIndex: 1,
        icons: [{ icon: { path: "M 0,-1 0,1", strokeColor: "#6b7a90", strokeOpacity: 0.85, strokeWeight: 3, scale: 2.5 }, offset: "0", repeat: "12px" }],
        map
      });

      makeHtmlOverlay(maps, o, buildPinElement("origin", "ORIGIN", shipment.origin)).setMap(map);
      makeHtmlOverlay(maps, d, buildPinElement("destination", "DESTINATION", shipment.destination)).setMap(map);
      vehicleEl = buildVehicleElement(state.vehicle);
      vehicleOverlay = makeHtmlOverlay(maps, o, vehicleEl);
      vehicleOverlay.setMap(map);

      const followBtn = document.createElement("button");
      followBtn.type = "button";
      followBtn.className = "map-control map-follow";
      followBtn.textContent = "Follow package";
      followBtn.setAttribute("aria-pressed", "false");
      const setFollowing = (value) => {
        following = value;
        followBtn.classList.toggle("is-active", value);
        followBtn.setAttribute("aria-pressed", String(value));
        if (value && lastPos) {
          if (map.getZoom() < 6) map.setZoom(6);
          map.panTo(lastPos);
        }
      };
      followBtn.addEventListener("click", () => setFollowing(!following));
      map.addListener("dragstart", () => { if (following) setFollowing(false); });
      map.controls[maps.ControlPosition.LEFT_BOTTOM].push(followBtn);

      const fitBtn = document.createElement("button");
      fitBtn.type = "button";
      fitBtn.className = "map-control map-fit";
      fitBtn.title = "Show whole route";
      fitBtn.setAttribute("aria-label", "Show whole route");
      fitBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v5M12 17v5M2 12h5M17 12h5M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      fitBtn.addEventListener("click", () => { setFollowing(false); fitRoute(); });
      map.controls[maps.ControlPosition.RIGHT_BOTTOM].push(fitBtn);

      followTimer = setInterval(() => {
        if (following && lastPos && !document.hidden) map.panTo(lastPos);
      }, 1000);
    }
  }

  const spherical = maps?.geometry?.spherical;
  const pointAt = (f) => {
    if (spherical) return spherical.interpolate(originPos, destPos, f);
    return new maps.LatLng(
      originPos.lat() + (destPos.lat() - originPos.lat()) * f,
      originPos.lng() + (destPos.lng() - originPos.lng()) * f
    );
  };
  const headingAt = (f) => {
    const start = Math.max(0, Math.min(f, 0.999));
    const a = pointAt(start);
    const b = pointAt(start + 0.001);
    if (spherical) return spherical.computeHeading(a, b);
    return (Math.atan2(b.lng() - a.lng(), b.lat() - a.lat()) * 180) / Math.PI;
  };

  let lastUiUpdate = 0;
  let lastLineUpdate = 0;
  let lastPhase = "";
  if (disposed) return;
  const render = (now) => {
    if (disposed) return;
    const state = computeProgressState(record, distanceKm);
    if (now - lastUiUpdate > 250) {
      updateLiveTelemetryUI(card, state);
      lastUiUpdate = now;
    }
    if (vehicleOverlay && originPos && destPos) {
      const pos = pointAt(state.fraction);
      lastPos = pos;
      vehicleOverlay.setPosition(pos);
      if (lastPhase !== state.phase) {
        vehicleEl.dataset.phase = state.phase;
        const tag = vehicleEl.querySelector(".map-vehicle-tag");
        tag.textContent = state.phase === "paused" ? (statusLabels[record.shipment.status] || "Paused") : "";
        lastPhase = state.phase;
      }
      const heading = headingAt(state.fraction);
      const icon = vehicleEl.querySelector(".map-vehicle-icon");
      // Planes rotate to the flight heading; land and sea vehicles face left or right so they never drive upside down.
      icon.style.transform = state.vehicle === "plane" ? `rotate(${heading}deg)` : (heading < 0 ? "scaleX(-1)" : "none");
      if (now - lastLineUpdate > 120 || !state.moving) {
        traveledLine.setPath([originPos, pos]);
        remainingLine.setPath([pos, destPos]);
        lastLineUpdate = now;
      }
    }
    frame = requestAnimationFrame(render);
  };
  frame = requestAnimationFrame(render);

  // Pick up status changes made in the admin dashboard while the page is open.
  pollTimer = setInterval(async () => {
    if (document.hidden) return;
    try {
      const data = await findShipment(shipment.tracking_number);
      const prev = record.shipment;
      const changed = prev.status !== data.shipment.status
        || prev.moving_since !== data.shipment.moving_since
        || Number(prev.transit_ms) !== Number(data.shipment.transit_ms)
        || record.events.length !== data.events.length;
      record.shipment = data.shipment;
      record.events = data.events;
      record.clockOffsetMs = clockOffsetFrom(data);
      if (changed) applyStatusChrome(card, record, computeProgressState(record, distanceKm));
    } catch { /* keep animating on the last known state */ }
  }, 15000);
}

function clockOffsetFrom(data) {
  const serverMs = Date.parse(data?.server_time || "");
  return Number.isFinite(serverMs) ? serverMs - Date.now() : 0;
}

function renderSteps(events) {
  return events.map((item) => `<li class="step-done"><span class="step-dot"></span><span><strong>${escapeHtml(statusLabels[item.status] || item.status)}</strong><small>${escapeHtml(item.location || "Location pending")} · ${escapeHtml(new Date(item.event_at).toLocaleString())}</small></span></li>`).join("");
}

function openReceiptModal(reference) {
  const record = trackedRecords.get(reference);
  if (!record || !window.CfxInvoice) return;
  const { shipment, events } = record;
  window.CfxInvoice.open(shipment, events, {
    statusText: statusLabels[shipment.status] || shipment.status,
    modeText: getShipmentMode(shipment.shipment_type).label,
    footNote: "Thank you for shipping with Continental Freight Xpress."
  });
}

async function findShipment(reference) {
  const response = await fetch(`/api/track?number=${encodeURIComponent(reference)}`, { headers: { Accept: "application/json" } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not find that shipment.");
  return data;
}

const milestoneSteps = ["Picked up", "In transit", "Customs", "Out for delivery", "Delivered"];
const milestoneIndex = {
  booked: -1, pending_pickup: -1, cancelled: -1, returned_to_sender: -1,
  picked_up: 0, at_origin_hub: 0, departed_facility: 0,
  in_transit: 1, arrived_at_hub: 1, on_hold: 1, awaiting_payment: 1, delayed: 1, exception: 1,
  customs: 2, customs_cleared: 2,
  out_for_delivery: 3, delivery_attempted: 3, ready_for_pickup: 3,
  delivered: 4
};
const attentionStatuses = new Set(["on_hold", "awaiting_payment", "delayed", "exception", "delivery_attempted", "cancelled", "returned_to_sender"]);

const trackingDistanceLabels = { local: "Local · under 50 km", regional: "Regional · 50–500 km", national: "National · 500–1,500 km", international: "International · 1,500 km+" };

function renderPackageDetails(shipment) {
  const num = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));
  const dims = [num(shipment.package_length), num(shipment.package_width), num(shipment.package_height)];
  let size = shipment.package_dimensions || "";
  if (dims.some(Boolean)) {
    const parts = [];
    if (dims[0]) parts.push(`L ${dims[0]}`);
    if (dims[1]) parts.push(`W ${dims[1]}`);
    if (dims[2]) parts.push(`H ${dims[2]}`);
    size = `${parts.join(" × ")} cm`;
  }
  const items = [
    ["Distance", trackingDistanceLabels[shipment.distance_band] || "—"],
    ["Weight", num(shipment.package_weight) ? `${num(shipment.package_weight)} kg` : "—"],
    ["Size", size || "—"],
    ["Pieces", String(shipment.quantity || 1)]
  ];
  const fragile = Number(shipment.fragile) === 1;
  const services = [
    ["Express delivery", Number(shipment.express_delivery) === 1],
    ["Insurance", Number(shipment.insurance) === 1],
    ["Packaging", Number(shipment.packaging) === 1]
  ];
  const fee = Number(shipment.shipping_fee || 0);
  return `
    <p class="summary-section-label">Package & services</p>
    <div class="summary-package">
      ${items.map(([label, value]) => `<div><small>${label}</small><strong>${escapeHtml(value)}</strong></div>`).join("")}
    </div>
    <div class="summary-flags">
      <span class="summary-flag ${fragile ? "is-warning" : "is-off"}">${fragile ? "⚠ Fragile — handle with care" : "Not fragile"}</span>
      ${services.map(([label, on]) => `<span class="summary-flag ${on ? "is-on" : "is-off"}">${on ? "✓" : "–"} ${label}</span>`).join("")}
    </div>
    ${fee > 0 ? `<div class="summary-cost"><small>Shipping cost</small><strong>${escapeHtml(shipment.currency || "USD")} ${fee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong><span>${escapeHtml(String(shipment.payment_status || "pending").replaceAll("_", " "))}</span></div>` : ""}`;
}

function renderShipmentSummary(shipment) {
  const status = statusLabels[shipment.status] || shipment.status;
  const mode = getShipmentMode(shipment.shipment_type);
  const step = milestoneIndex[shipment.status] ?? 1;
  const fill = shipment.status === "delivered" ? 100 : Math.max(0, ((step + 1) / milestoneSteps.length) * 100);
  const tone = shipment.status === "delivered" ? "done" : attentionStatuses.has(shipment.status) ? "attention" : step < 0 ? "idle" : "active";
  const estimate = shipment.status === "delivered"
    ? "Delivered"
    : shipment.estimated_delivery
      ? new Date(`${shipment.estimated_delivery}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
      : "To be confirmed";
  return `
    <div class="summary-headline">
      <div class="summary-ref">
        <strong>${escapeHtml(shipment.tracking_number)}</strong>
        <span class="summary-status" data-tone="${tone}"><span class="summary-status-dot"></span>${escapeHtml(status)}</span>
      </div>
      <div class="summary-route" title="${escapeHtml(shipment.origin)} → ${escapeHtml(shipment.destination)}">
        <span>${escapeHtml(shipment.origin)}</span><b aria-hidden="true">→</b><span>${escapeHtml(shipment.destination)}</span>
      </div>
    </div>
    <p class="summary-section-label">Delivery progress</p>
    <div class="milestone-track"><div class="milestone-fill" style="width:${fill}%"></div></div>
    <ol class="milestone-steps">${milestoneSteps.map((label, i) => `<li class="${i < step ? "is-done" : i === step ? "is-current" : ""}">${label}</li>`).join("")}</ol>
    <div class="summary-parties">
      <div><small>Sender</small><strong>${escapeHtml(shipment.sender_name || "—")}</strong></div>
      <div><small>Receiver</small><strong>${escapeHtml(shipment.receiver_name || "—")}</strong></div>
    </div>
    ${renderPackageDetails(shipment)}
    <div class="summary-eta">
      <div><small>${shipment.status === "delivered" ? "Status" : "Estimated delivery"}</small><strong>${escapeHtml(estimate)}</strong></div>
      <span class="summary-mode">→ ${escapeHtml(mode.label)}</span>
    </div>`;
}

function renderShipmentResult(reference, data) {
  trackedRecords.set(reference, { shipment: data.shipment, events: data.events, clockOffsetMs: clockOffsetFrom(data) });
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
    <div class="shipment-summary" data-shipment-summary>${renderShipmentSummary(shipment)}</div>
    <h3 data-result-heading>${escapeHtml(latestEvent?.remark || currentStatus)}</h3>
    <p>${escapeHtml(latestEvent?.location || shipment.origin)} <span class="result-separator">/</span> ${shipment.status === "delivered" ? "Delivery completed" : `Estimated delivery: ${escapeHtml(estimate)}`}</p>
    <div class="live-tracker-box">
      <div class="live-tracker-head">
        <span class="live-badge ${isActive ? "is-moving" : ""}"><span class="live-dot"></span> ${escapeHtml(mode.label)}</span>
        <span class="live-note" data-live-note>${escapeHtml(currentStatus)}</span>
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
      <div class="live-progress-row">
        <span class="live-phase" data-live-phase data-phase="idle"><span class="live-phase-dot"></span><strong data-live-phase-text>—</strong></span>
        <span class="live-pct" data-progress-pct>0% of the journey</span>
      </div>
      <div class="live-progress-track"><div class="live-progress-fill" data-progress-fill></div></div>
      <div class="live-telemetry">
        <div><small>COVERED</small><strong data-live-covered>—</strong></div>
        <div><small>REMAINING</small><strong data-live-remaining>—</strong></div>
        <div><small>SPEED</small><strong data-live-speed>0 km/h</strong></div>
        <div><small>ARRIVES IN</small><strong data-live-eta>—</strong></div>
      </div>
    </div>
    <ol class="shipment-steps">${renderSteps(events)}</ol>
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
    // Keep the reference in the address bar so the link can be copied and shared.
    try {
      const shareUrl = new URL(location.href);
      shareUrl.searchParams.set("number", refs.join(","));
      shareUrl.hash = "";
      history.replaceState(null, "", shareUrl);
    } catch { /* address bar update is optional */ }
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
        if (card) mountLiveMap(card, trackedRecords.get(item.reference));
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
if (pendingRefs && document.querySelector("[data-tracking-result]")) {
  const trackingInput = document.querySelector("#tracking-number");
  if (trackingInput) {
    trackingInput.value = pendingRefs;
    document.querySelector("[data-track-form]")?.requestSubmit();
  }
}

document.querySelectorAll("[data-contact-form]").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const feedback = form.querySelector("[data-form-feedback]");
    const submit = form.querySelector('button[type="submit"]');
    const payload = Object.fromEntries(new FormData(form));
    payload.page = form.dataset.page || document.title;
    if (feedback) {
      feedback.textContent = "Sending your message…";
      feedback.classList.remove("is-success", "is-error");
    }
    if (submit) submit.disabled = true;
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Your message could not be sent. Please try again.");
      if (feedback) {
        feedback.textContent = form.dataset.success || "Thank you — your message has been sent.";
        feedback.classList.add("is-success");
      }
      form.reset();
    } catch (error) {
      if (feedback) {
        feedback.textContent = `${error.message} You can also email ${siteInfo.email}.`;
        feedback.classList.add("is-error");
      }
    } finally {
      if (submit) submit.disabled = false;
    }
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

// About page: founder's message and team, from assets/team.js. Hidden until real details are filled in.
function initialsOf(name) {
  return String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function teamPhoto(person, className) {
  const alt = `${person.name}, ${person.role || "team member"}`;
  return person.photo
    ? `<img class="${className}" src="${escapeHtml(person.photo)}" alt="${escapeHtml(alt)}" loading="lazy">`
    : `<span class="${className} team-initials" role="img" aria-label="${escapeHtml(alt)}">${escapeHtml(initialsOf(person.name))}</span>`;
}

const teamData = window.CFX_TEAM;
if (teamData) {
  const founder = teamData.founder || {};
  const founderRoot = document.querySelector("[data-founder-root]");
  if (founderRoot && founder.name && founder.message) {
    const paragraphs = String(founder.message).split(/\n{2,}/).map((p) => `<p>${escapeHtml(p.trim())}</p>`).join("");
    founderRoot.innerHTML = `<div class="founder-layout">
      <div class="founder-photo-wrap">${teamPhoto({ ...founder, role: founder.role || "Founder" }, "founder-photo")}<span class="founder-badge">${escapeHtml(founder.role || "Founder")}</span></div>
      <div class="founder-copy">
        <p class="eyebrow"><span class="eyebrow-line"></span> A MESSAGE FROM OUR FOUNDER</p>
        <svg class="founder-quote-mark" viewBox="0 0 48 36" aria-hidden="true"><path d="M0 36V22C0 9.6 6.4 2.3 19.2 0l2 5.2C14 7.4 10.6 11.6 10.4 18H20v18Zm27 0V22C27 9.6 33.4 2.3 46.2 0l1.8 5.2C41 7.4 37.6 11.6 37.4 18H47v18Z" fill="currentColor"/></svg>
        <div class="founder-message">${paragraphs}</div>
        <p class="founder-signature"><strong>${escapeHtml(founder.name)}</strong><span>${escapeHtml(founder.role || "Founder")}, Continental Freight Xpress</span></p>
      </div>
    </div>`;
    document.querySelector("[data-founder-section]").hidden = false;
  }

  const members = (teamData.members || []).filter((person) => person && String(person.name || "").trim());
  const teamRoot = document.querySelector("[data-team-root]");
  if (teamRoot && members.length) {
    teamRoot.innerHTML = members.map((person) => {
      const links = [
        person.email ? `<a href="mailto:${escapeHtml(person.email)}" aria-label="Email ${escapeHtml(person.name)}">${icon("mail")}</a>` : "",
        person.linkedin ? `<a href="${escapeHtml(person.linkedin)}" target="_blank" rel="noopener" aria-label="${escapeHtml(person.name)} on LinkedIn"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.75h4V21H3Zm7 0h3.8v1.6h.06c.53-1 1.84-2.06 3.8-2.06 4.06 0 4.8 2.6 4.8 6V21h-4v-5c0-1.2-.02-2.73-1.66-2.73-1.66 0-1.92 1.3-1.92 2.64V21H10Z"/></svg></a>` : ""
      ].join("");
      return `<article class="team-card">
        <div class="team-photo-wrap">${teamPhoto(person, "team-photo")}</div>
        <div class="team-card-body">
          <span class="team-role">${escapeHtml(person.role || "")}</span>
          <h3>${escapeHtml(person.name)}</h3>
          ${person.bio ? `<p>${escapeHtml(person.bio)}</p>` : ""}
          ${links ? `<div class="team-links">${links}</div>` : ""}
        </div>
      </article>`;
    }).join("");
    teamRoot.dataset.count = String(members.length);
    document.querySelector("[data-team-section]").hidden = false;
  }
}

// Brand watermark badge on every content photo (vehicles, packages, warehouses, team, etc.)
function applyImageBrandWatermarks() {
  document.querySelectorAll("main img").forEach((img) => {
    const src = img.getAttribute("src") || "";
    if (
      img.dataset.cfxBranded === "1" ||
      img.classList.contains("invoice-logo") ||
      /logo|favicon|icons\.svg|share-card/i.test(src) ||
      img.closest(".live-map-canvas, .mock-map-canvas, .invoice-modal, .brand, .brand-mark")
    ) {
      return;
    }
    img.dataset.cfxBranded = "1";
    const parent = img.parentElement;
    if (!parent) return;

    const tagName = parent.tagName.toLowerCase();
    let container = parent;
    if (["section", "main", "body"].includes(tagName)) {
      const wrap = document.createElement("div");
      wrap.className = "cfx-photo-wrap";
      parent.insertBefore(wrap, img);
      wrap.appendChild(img);
      container = wrap;
    } else if (!parent.querySelector(":scope > .cfx-watermark")) {
      const computedPos = window.getComputedStyle(parent).position;
      if (computedPos === "static") parent.classList.add("cfx-photo-host");
    }

    if (container.querySelector(":scope > .cfx-watermark")) return;
    const badge = document.createElement("span");
    badge.className = "cfx-watermark";
    badge.setAttribute("aria-hidden", "true");
    badge.innerHTML = `<svg class="cfx-watermark-mark" viewBox="0 0 48 48" aria-hidden="true"><use href="assets/icons.svg#brandmark"></use></svg><span>CONTINENTAL <b>FREIGHT XPRESS</b></span>`;
    container.appendChild(badge);
  });
}

// Background photos (home slideshow, page headers, call-to-action band) get the badge in their top-right corner.
function applyBackgroundBrandWatermarks() {
  document.querySelectorAll(".hero, .page-hero, .bottom-cta").forEach((section) => {
    if (section.querySelector(":scope > .cfx-watermark")) return;
    const badge = document.createElement("span");
    badge.className = "cfx-watermark cfx-watermark--corner";
    badge.setAttribute("aria-hidden", "true");
    badge.innerHTML = `<svg class="cfx-watermark-mark" viewBox="0 0 48 48" aria-hidden="true"><use href="assets/icons.svg#brandmark"></use></svg><span>CONTINENTAL <b>FREIGHT XPRESS</b></span>`;
    section.appendChild(badge);
  });
}

applyImageBrandWatermarks();
applyBackgroundBrandWatermarks();
window.addEventListener("load", applyImageBrandWatermarks);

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
  document.querySelectorAll(".service-card, .service-detail, .cargo-card, .journey-layout, .split-feature, .about-home, .about-story, .about-value-card, .membership-tier, .policy-layout, .contact-layout, .help-card, .tracking-panel, .join-panel, .faq-layout, .stats-grid > div, .showcase-copy, .showcase-visual, .industry-card, .region-card, .prep-card, .team-card, .founder-layout").forEach((element) => {
    element.classList.add("reveal");
    revealObserver.observe(element);
  });
}

// Home page tracking showcase: a real map with a sample Madrid → London air shipment on a loop.
const showcaseMap = document.querySelector("[data-showcase-map]");
if (showcaseMap) {
  const startShowcase = async () => {
    const maps = await loadGoogleMaps();
    if (!maps) return; // keep the illustrated fallback
    const origin = { lat: 40.4168, lng: -3.7038 };
    const destination = { lat: 51.5074, lng: -0.1278 };
    const panel = showcaseMap.closest(".showcase-visual");
    const canvas = document.createElement("div");
    canvas.className = "mock-map-canvas";
    showcaseMap.appendChild(canvas);
    showcaseMap.classList.add("is-live");
    panel?.classList.add("is-live");

    const map = new maps.Map(canvas, {
      center: { lat: 46, lng: -2 },
      zoom: 5,
      disableDefaultUI: true,
      gestureHandling: "none",
      keyboardShortcuts: false,
      clickableIcons: false
    });
    const o = new maps.LatLng(origin);
    const d = new maps.LatLng(destination);
    const bounds = new maps.LatLngBounds();
    bounds.extend(o);
    bounds.extend(d);
    map.fitBounds(bounds, { top: 80, right: 70, bottom: 30, left: 70 });

    const traveled = new maps.Polyline({ path: [o, o], geodesic: true, strokeColor: "#14234f", strokeWeight: 4, zIndex: 2, map });
    const remaining = new maps.Polyline({
      path: [o, d], geodesic: true, strokeOpacity: 0, zIndex: 1, map,
      icons: [{ icon: { path: "M 0,-1 0,1", strokeColor: "#6b7a90", strokeOpacity: 0.85, strokeWeight: 3, scale: 2.5 }, offset: "0", repeat: "12px" }]
    });
    makeHtmlOverlay(maps, origin, buildPinElement("origin", "ORIGIN", "Madrid")).setMap(map);
    makeHtmlOverlay(maps, destination, buildPinElement("destination", "DESTINATION", "London")).setMap(map);
    const vehicleEl = buildVehicleElement("plane");
    vehicleEl.dataset.phase = "moving";
    const vehicle = makeHtmlOverlay(maps, origin, vehicleEl);
    vehicle.setMap(map);

    const spherical = maps.geometry?.spherical;
    const at = (f) => (spherical ? spherical.interpolate(o, d, f) : new maps.LatLng(origin.lat + (destination.lat - origin.lat) * f, origin.lng + (destination.lng - origin.lng) * f));
    const distance = haversineKm(origin, destination);
    const speed = 850;
    const cycleMs = 14000;
    const holdMs = 1800;
    const coveredEl = panel?.querySelector("[data-mock-covered]");
    const remainingEl = panel?.querySelector("[data-mock-remaining]");
    const etaEl = panel?.querySelector("[data-mock-eta]");
    const fillEl = panel?.querySelector("[data-mock-fill]");
    const icon = vehicleEl.querySelector(".map-vehicle-icon");
    const started = performance.now();
    let lastText = 0;
    const frame = (now) => {
      const t = (now - started) % (cycleMs + holdMs);
      const f = Math.min(1, t / cycleMs);
      const pos = at(f);
      vehicle.setPosition(pos);
      const ahead = at(Math.min(0.999, f) + 0.001);
      if (spherical) icon.style.transform = `rotate(${spherical.computeHeading(f >= 0.999 ? at(0.998) : pos, ahead)}deg)`;
      traveled.setPath([o, pos]);
      remaining.setPath([pos, d]);
      if (fillEl) fillEl.style.width = `${f * 100}%`;
      if (now - lastText > 200) {
        const covered = distance * f;
        const left = distance - covered;
        if (coveredEl) coveredEl.textContent = `${Math.round(covered).toLocaleString()} km`;
        if (remainingEl) remainingEl.textContent = `${Math.round(left).toLocaleString()} km`;
        if (etaEl) etaEl.textContent = f >= 1 ? "Arrived" : formatDuration(left / speed);
        lastText = now;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  if ("IntersectionObserver" in window) {
    const showcaseObserver = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        showcaseObserver.disconnect();
        startShowcase();
      }
    }, { rootMargin: "200px" });
    showcaseObserver.observe(showcaseMap);
  } else {
    startShowcase();
  }
}
