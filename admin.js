const loginPanel = document.querySelector("[data-login-panel]");
const adminPanel = document.querySelector("[data-admin-panel]");
const loginForm = document.querySelector("[data-login-form]");
const notice = document.querySelector("[data-admin-notice]");
const logoutButton = document.querySelector("[data-logout]");
let shipments = [];
let currentAdminEmail = "";
let activeShipmentDetail = null;

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }
  if (!response.ok) {
    const error = new Error(data.error || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function showNotice(message, isError = false) {
  notice.textContent = message;
  notice.classList.toggle("is-error", isError);
  notice.classList.toggle("is-visible", Boolean(message));
}

function setLoginMessage(message, isError = true) {
  const target = document.querySelector("[data-login-message]");
  target.textContent = message;
  target.classList.toggle("is-error", isError);
}

function showLogin(message = "") {
  loginPanel.hidden = false;
  adminPanel.hidden = true;
  logoutButton.hidden = true;
  document.querySelector("[data-admin-email]").hidden = true;
  if (message) setLoginMessage(message);
}

function showWorkspace(email) {
  currentAdminEmail = email;
  loginPanel.hidden = true;
  adminPanel.hidden = false;
  logoutButton.hidden = false;
  const emailLabel = document.querySelector("[data-admin-email]");
  emailLabel.textContent = email;
  emailLabel.hidden = false;
  const emailInput = document.querySelector("[data-admin-email-input]");
  if (emailInput) emailInput.value = email;
  setLoginMessage("");
  showNotice("");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function titleCase(value) {
  return String(value || "").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? escapeHtml(value) : parsed.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function showView(name) {
  document.querySelectorAll("[data-view-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.viewPanel !== name;
  });
  document.querySelectorAll("[data-admin-view]").forEach((button) => {
    const active = button.dataset.adminView === name;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-current", active ? "page" : "false");
  });
  if (name === "shipments") loadShipments();
  if (name === "dashboard") loadDashboard();
  showNotice("");
}

function renderRows(items, target, emptyColumns, compact = false) {
  if (!items.length) {
    target.innerHTML = `<tr><td colspan="${emptyColumns}">No shipments found yet. Create a booking to get started.</td></tr>`;
    return;
  }
  target.innerHTML = items.map((shipment) => {
    const who = `${escapeHtml(shipment.sender_name)} <span class="admin-arrow">→</span> ${escapeHtml(shipment.receiver_name)}`;
    if (compact) {
      return `<tr><td><strong>${escapeHtml(shipment.tracking_number)}</strong><small>${escapeHtml(shipment.order_reference)}</small></td><td>${who}</td><td>${escapeHtml(shipment.origin)} <span class="admin-arrow">→</span> ${escapeHtml(shipment.destination)}</td><td><span class="admin-status status-${escapeHtml(shipment.status)}">${escapeHtml(titleCase(shipment.status))}</span></td><td>${formatDate(shipment.created_at)}</td></tr>`;
    }
    return `<tr><td><strong>${escapeHtml(shipment.tracking_number)}</strong><small>${escapeHtml(shipment.order_reference)}</small></td><td>${who}</td><td>${escapeHtml(shipment.origin)} <span class="admin-arrow">→</span> ${escapeHtml(shipment.destination)}</td><td>${escapeHtml(titleCase(shipment.shipment_type))}<small>${escapeHtml(shipment.package_description)}</small></td><td><span class="admin-status status-${escapeHtml(shipment.status)}">${escapeHtml(titleCase(shipment.status))}</span></td><td>${escapeHtml(shipment.currency)} ${Number(shipment.shipping_fee).toFixed(2)}<small>${escapeHtml(titleCase(shipment.payment_status))}</small></td><td><button class="admin-row-action" type="button" data-edit-shipment="${Number(shipment.id)}">Manage</button></td></tr>`;
  }).join("");
}

async function loadDashboard() {
  try {
    const data = await api("/api/admin/summary");
    document.querySelector("[data-stat-total]").textContent = data.summary.total;
    document.querySelector("[data-stat-transit]").textContent = data.summary.in_transit;
    document.querySelector("[data-stat-delivered]").textContent = data.summary.delivered;
    document.querySelector("[data-stat-pending]").textContent = data.summary.payment_pending;
    renderRows(data.recent, document.querySelector("[data-recent-rows]"), 5, true);
  } catch (error) {
    showNotice(error.message, true);
    if (error.status === 401) showLogin("Your admin session expired. Please sign in again.");
  }
}

async function loadShipments() {
  try {
    const data = await api("/api/admin/shipments");
    shipments = data.shipments;
    filterShipments();
  } catch (error) {
    showNotice(error.message, true);
    if (error.status === 401) showLogin("Your admin session expired. Please sign in again.");
  }
}

function filterShipments() {
  const query = document.querySelector("#shipment-search").value.trim().toLowerCase();
  const status = document.querySelector("#shipment-status-filter").value;
  const matching = shipments.filter((shipment) => {
    const searchable = [
      shipment.tracking_number, shipment.order_reference, shipment.sender_name, shipment.sender_email,
      shipment.receiver_name, shipment.receiver_email, shipment.origin, shipment.destination, shipment.package_description
    ].join(" ").toLowerCase();
    return (!query || searchable.includes(query)) && (!status || shipment.status === status);
  });
  renderRows(matching, document.querySelector("[data-shipment-rows]"), 7);
}

function renderParty(title, entries) {
  return `<article class="admin-party-card"><h3>${title}</h3><dl>${entries.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value || "—")}</dd></div>`).join("")}</dl></article>`;
}

async function openShipment(id) {
  try {
    const data = await api(`/api/admin/shipments/${id}`);
    const { shipment, events } = data;
    activeShipmentDetail = { shipment, events };
    document.querySelector("[data-detail-title]").textContent = shipment.tracking_number;
    document.querySelector("[data-detail-subtitle]").textContent = `Order ${shipment.order_reference} · Created ${formatDate(shipment.created_at)}`;
    document.querySelector("[data-shipment-parties]").innerHTML = [
      renderParty("Sender", [["Name", shipment.sender_name], ["Email", shipment.sender_email], ["Phone", shipment.sender_phone], ["Pickup address", shipment.sender_address]]),
      renderParty("Receiver", [["Name", shipment.receiver_name], ["Email", shipment.receiver_email], ["Phone", shipment.receiver_phone], ["Delivery address", shipment.receiver_address]]),
      renderParty("Package & order", [["Product", titleCase(shipment.shipment_type)], ["Description", shipment.package_description], ["Weight", shipment.package_weight ? `${shipment.package_weight} kg` : "—"], ["Dimensions", shipment.package_dimensions], ["Quantity", shipment.quantity], ["Order reference", shipment.order_reference], ["Shipping fee", `${shipment.currency} ${Number(shipment.shipping_fee).toFixed(2)}`], ["Payment", titleCase(shipment.payment_status)]]),
      renderParty("Tracking history", events.map((item) => [formatDate(item.event_at), `${titleCase(item.status)}${item.location ? ` · ${item.location}` : ""}${item.remark ? ` — ${item.remark}` : ""}`]))
    ].join("");

    const form = document.querySelector("[data-update-form]");
    form.elements.id.value = shipment.id;
    form.elements.status.value = shipment.status;
    form.elements.location.value = events.at(-1)?.location || "";
    form.elements.estimatedDelivery.value = shipment.estimated_delivery || "";
    form.elements.paymentStatus.value = shipment.payment_status;
    form.elements.trackingRemark.value = "";
    form.elements.remark.value = shipment.remark || "";
    const detail = document.querySelector("[data-shipment-detail]");
    detail.hidden = false;
    detail.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    showNotice(error.message, true);
  }
}

document.querySelectorAll("[data-admin-view]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.adminView));
});
document.querySelector("[data-open-create]").addEventListener("click", () => showView("create"));
document.querySelector("[data-view-shipments]").addEventListener("click", () => showView("shipments"));
document.querySelector("[data-close-detail]").addEventListener("click", () => {
  document.querySelector("[data-shipment-detail]").hidden = true;
  activeShipmentDetail = null;
});

function openAdminInvoice() {
  if (!activeShipmentDetail || !window.CfxInvoice) return;
  const { shipment, events } = activeShipmentDetail;
  window.CfxInvoice.open(shipment, events, {
    statusText: titleCase(shipment.status),
    modeText: titleCase(shipment.shipment_type),
    footNote: "Continental Freight Xpress Operations"
  });
}

document.querySelector("[data-open-invoice]")?.addEventListener("click", openAdminInvoice);
document.querySelector("[data-delete-shipment]")?.addEventListener("click", async () => {
  if (!activeShipmentDetail) return;
  const { shipment } = activeShipmentDetail;
  if (!confirm(`Delete shipment ${shipment.tracking_number}? This action cannot be undone.`)) return;
  try {
    await api(`/api/admin/shipments/${shipment.id}`, { method: "DELETE" });
    document.querySelector("[data-shipment-detail]").hidden = true;
    activeShipmentDetail = null;
    showNotice(`Shipment ${shipment.tracking_number} was deleted.`);
    await loadShipments();
    await loadDashboard();
  } catch (error) {
    showNotice(error.message, true);
  }
});
document.querySelector("#shipment-search").addEventListener("input", filterShipments);
document.querySelector("#shipment-status-filter").addEventListener("change", filterShipments);
document.querySelector("[data-shipment-rows]").addEventListener("click", (event) => {
  const button = event.target.closest("[data-edit-shipment]");
  if (button) openShipment(button.dataset.editShipment);
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = loginForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  setLoginMessage("Signing in…", false);
  try {
    const data = await api("/api/admin/login", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(loginForm))) });
    showWorkspace(data.admin.email);
    await loadDashboard();
  } catch (error) {
    setLoginMessage(error.message);
  } finally {
    submit.disabled = false;
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await api("/api/admin/logout", { method: "POST", body: "{}" });
    currentAdminEmail = "";
    loginForm.reset();
    showLogin("You have signed out.");
  } catch (error) {
    showNotice(error.message, true);
  }
});

document.querySelector("[data-create-form]").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const data = await api("/api/admin/shipments", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    form.reset();
    form.elements.quantity.value = "1";
    form.elements.shippingFee.value = "0";
    const emails = data.emails || {};
    let emailNote = "";
    if (emails.sent?.length) emailNote += ` · Email sent to ${emails.sent.join(" and ")}`;
    if (emails.failed?.length) emailNote += ` · Email FAILED for ${emails.failed.join(" and ")}`;
    if (emails.skipped) emailNote += ` · No email sent: ${emails.skipped}`;
    const successMessage = `Shipment created. Tracking reference: ${data.shipment.tracking_number} · Order: ${data.shipment.order_reference}${emailNote}`;
    showView("shipments");
    showNotice(successMessage);
    await loadShipments();
  } catch (error) {
    const message = document.querySelector("[data-create-message]");
    message.textContent = error.message;
    message.classList.add("is-error");
    if (error.status === 401) showLogin("Your admin session expired. Please sign in again.");
  } finally {
    submit.disabled = false;
  }
});

document.querySelector("[data-update-form]").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  const values = Object.fromEntries(new FormData(form));
  const id = values.id;
  delete values.id;
  try {
    const data = await api(`/api/admin/shipments/${id}`, { method: "PATCH", body: JSON.stringify(values) });
    showNotice(`Shipment ${data.shipment.tracking_number} was updated.`);
    await loadShipments();
    await openShipment(id);
    await loadDashboard();
  } catch (error) {
    showNotice(error.message, true);
    if (error.status === 401) showLogin("Your admin session expired. Please sign in again.");
  } finally {
    submit.disabled = false;
  }
});

document.querySelector("[data-password-form]").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector("[data-password-message]");
  const values = Object.fromEntries(new FormData(form));
  if (values.newPassword !== values.confirmPassword) {
    message.textContent = "The new passwords do not match.";
    message.classList.add("is-error");
    return;
  }
  try {
    const data = await api("/api/admin/password", {
      method: "POST",
      body: JSON.stringify({ currentPassword: values.currentPassword, newPassword: values.newPassword, newEmail: values.newEmail })
    });
    form.reset();
    showLogin(data.message);
  } catch (error) {
    message.textContent = error.message;
    message.classList.add("is-error");
  }
});

document.querySelector("[data-login-message]").classList.remove("is-error");
api("/api/admin/session").then((data) => {
  if (!data.admin) {
    showLogin();
    return;
  }
  showWorkspace(data.admin.email);
  return loadDashboard();
}).catch((error) => {
  showLogin(error.status === 401 ? "" : `Could not connect to the admin service: ${error.message}`);
});
