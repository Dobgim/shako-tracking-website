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
      <div class="footer-links"><h2>Here for you</h2><a href="faq.html">Frequently asked questions</a><a href="policies.html">Customer policies</a><a href="contact.html">Contact our team</a><a href="policies.html#claims">Refunds & claims</a><a href="admin.html">Admin sign in</a></div>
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
  picked_up: "Picked up",
  in_transit: "In transit",
  customs: "In customs",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  delayed: "Delayed",
  exception: "Needs attention",
  cancelled: "Cancelled"
};

async function findShipment(reference) {
  const response = await fetch(`/api/track?number=${encodeURIComponent(reference)}`, { headers: { Accept: "application/json" } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not find that shipment.");
  return data;
}

function renderShipmentResult(reference, data) {
  const { shipment, events } = data;
  const latestEvent = events[events.length - 1];
  const estimate = shipment.estimated_delivery
    ? new Date(`${shipment.estimated_delivery}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "Contact support for an estimated delivery date";
  const currentStatus = statusLabels[shipment.status] || "Shipment update";
  return `<div class="tracking-result-card"><div class="result-topline"><span class="result-label">TRACKING · ${escapeHtml(reference)}</span><span class="status-pill">${escapeHtml(currentStatus)}</span></div><h3>${escapeHtml(latestEvent?.remark || currentStatus)}</h3><p>${escapeHtml(latestEvent?.location || shipment.origin)} <span class="result-separator">/</span> ${shipment.status === "delivered" ? "Delivery completed" : `Estimated delivery: ${escapeHtml(estimate)}`}</p><ol class="shipment-steps">${events.map((item) => `<li class="step-done"><span class="step-dot"></span><span><strong>${escapeHtml(statusLabels[item.status] || item.status)}</strong><small>${escapeHtml(item.location || "Location pending")} · ${escapeHtml(new Date(item.event_at).toLocaleString())}</small></span></li>`).join("")}</ol><p class="tracking-route">Route: ${escapeHtml(shipment.origin)} → ${escapeHtml(shipment.destination)}</p></div>`;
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
    result.innerHTML = "";
    try {
      const outcomes = await Promise.all(refs.map(async (reference) => {
        try {
          return renderShipmentResult(reference, await findShipment(reference));
        } catch (error) {
          return `<div class="tracking-result-card tracking-not-found"><div><span class="result-label">REFERENCE ${escapeHtml(reference)}</span><h3>Shipment not found</h3><p>${escapeHtml(error.message)}</p><a class="text-link" href="contact.html">Ask us to trace it ${icon("arrow")}</a></div></div>`;
        }
      }));
      result.innerHTML = outcomes.join("");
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
