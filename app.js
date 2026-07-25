let trains = [
  {
    id: "12951",
    name: "Mumbai Rajdhani",
    type: "SF",
    route: "Mumbai Central → New Delhi",
    shortRoute: "BCT → NDLS",
    status: "ontime",
    statusText: "On time",
    delay: "On time",
    time: "15:42",
    lat: 25.25,
    lng: 77.86,
    last: "Kota Jn · 13:56",
    next: "Mathura Jn · 15:42",
    progress: 68,
  },
  {
    id: "12010",
    name: "Shatabdi Express",
    type: "EX",
    route: "Ahmedabad → Mumbai Central",
    shortRoute: "ADI → BCT",
    status: "ontime",
    statusText: "On time",
    delay: "On time",
    time: "16:30",
    lat: 21.5,
    lng: 72.7,
    last: "Vadodara Jn · 14:54",
    next: "Surat · 16:30",
    progress: 54,
  },
  {
    id: "12302",
    name: "Kolkata Rajdhani",
    type: "SF",
    route: "New Delhi → Howrah",
    shortRoute: "NDLS → HWH",
    status: "delayed",
    statusText: "18 min late",
    delay: "+18 min",
    time: "18:08",
    lat: 25.25,
    lng: 84.35,
    last: "Gaya Jn · 16:42",
    next: "Dhanbad Jn · 18:08",
    progress: 58,
  },
  {
    id: "12627",
    name: "Karnataka Express",
    type: "EX",
    route: "Bengaluru → New Delhi",
    shortRoute: "SBC → NDLS",
    status: "ontime",
    statusText: "On time",
    delay: "On time",
    time: "20:15",
    lat: 18.71,
    lng: 77.67,
    last: "Solapur Jn · 17:21",
    next: "Pune Jn · 20:15",
    progress: 34,
  },
  {
    id: "12431",
    name: "Trivandrum Rajdhani",
    type: "SF",
    route: "Thiruvananthapuram → New Delhi",
    shortRoute: "TVC → NDLS",
    status: "upcoming",
    statusText: "Starts 18:50",
    delay: "Upcoming",
    time: "18:50",
    lat: 12.96,
    lng: 77.55,
    last: "Origin · 18:50",
    next: "Palakkad Jn · 21:04",
    progress: 4,
  },
];

const trainList = document.getElementById("train-list");
const searchInput = document.getElementById("train-search");
const searchResults = document.getElementById("search-results");
const popover = document.getElementById("train-popover");
const markers = new Map();
let activeTrain = trains[0];
let activeFilter = "all";
let map = null;
let feedMode = "demo";

function initializeMap() {
  const mapElement = document.getElementById("map");
  if (!window.L) {
    mapElement.innerHTML = '<div class="map-fallback" role="status">The map engine could not load. Check your connection and refresh.</div>';
    return;
  }

  map = L.map("map", { zoomControl: false, attributionControl: false, preferCanvas: true }).setView([22.7, 79.3], 5);
  const voyager = L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    maxZoom: 19,
    minZoom: 4,
    subdomains: "abcd",
    attribution: "© OpenStreetMap contributors © CARTO",
  });
  const openStreetMapFallback = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    minZoom: 4,
    attribution: "© OpenStreetMap contributors",
  });
  let fallbackEnabled = false;

  voyager.on("tileerror", () => {
    if (!fallbackEnabled) {
      fallbackEnabled = true;
      openStreetMapFallback.addTo(map);
    }
  });
  voyager.addTo(map);
}

function markerIcon(train, selected = false) {
  const statusClass = train.status === "ontime" ? "" : train.status;
  const selectedClass = selected ? "selected" : "";
  return L.divIcon({
    className: "rail-marker-wrapper",
    html: `<div class="train-marker ${statusClass} ${selectedClass}" aria-label="${train.name}, ${train.statusText}"><span>⟟</span></div><div class="train-label">${train.id}</div>`,
    iconSize: [44, 47],
    iconAnchor: [15, 28],
  });
}

function initMarkers() {
  if (!map) return;
  trains.forEach((train) => {
    const marker = L.marker([train.lat, train.lng], { icon: markerIcon(train, train.id === activeTrain.id), keyboard: true });
    marker.on("click", () => selectTrain(train));
    marker.addTo(map);
    markers.set(train.id, marker);
  });
}

function clearMarkers() {
  markers.forEach((marker) => {
    if (map) map.removeLayer(marker);
  });
  markers.clear();
}

function renderTrainList() {
  const allowed = trains.filter((train) => activeFilter === "all" || train.status === activeFilter);
  trainList.innerHTML = allowed
    .slice(0, 4)
    .map(
      (train) => `
      <button class="train-row ${train.status} ${train.id === activeTrain.id ? "selected" : ""}" data-train="${train.id}" type="button">
        <span class="train-logo">⟟</span>
        <span class="train-copy"><strong>${train.id} ${train.name}</strong><span>${train.shortRoute}</span></span>
        <span class="train-time"><strong>${train.time}</strong><span class="${train.status === "delayed" ? "late" : train.status === "upcoming" ? "soon" : "on"}">${train.delay}</span></span>
      </button>`
    )
    .join("");

  trainList.querySelectorAll("[data-train]").forEach((button) => {
    button.addEventListener("click", () => selectTrain(trains.find((train) => train.id === button.dataset.train)));
  });
}

function updatePopover(train) {
  document.getElementById("popover-name").textContent = `${train.id} ${train.name}`;
  document.getElementById("popover-route").innerHTML = train.route.replace("→", "<span>→</span>");
  const status = document.getElementById("popover-status");
  status.className = `status-chip ${train.status}`;
  status.textContent = train.statusText;
  document.getElementById("popover-last").textContent = train.last;
  document.getElementById("popover-next").textContent = train.next;
  document.getElementById("progress-bar").style.width = `${train.progress}%`;
}

function selectTrain(train, pan = true) {
  if (!train) return;
  activeTrain = train;
  updatePopover(train);
  popover.classList.remove("hidden");
  renderTrainList();
  markers.forEach((marker, trainId) => {
    const item = trains.find((candidate) => candidate.id === trainId);
    marker.setIcon(markerIcon(item, trainId === train.id));
  });
  if (pan && map) map.flyTo([train.lat, train.lng], Math.max(map.getZoom(), 6), { duration: 0.65 });
}

function setFilter(filter) {
  activeFilter = filter;
  document.querySelectorAll(".map-filter").forEach((button) => button.classList.toggle("active", button.dataset.filter === filter));
  markers.forEach((marker, trainId) => {
    const train = trains.find((candidate) => candidate.id === trainId);
    const visible = filter === "all" || train.status === filter;
    if (!map) return;
    if (visible) marker.addTo(map);
    else map.removeLayer(marker);
  });
  if (filter !== "all" && activeTrain.status !== filter) {
    selectTrain(trains.find((train) => train.status === filter), false);
  }
  renderTrainList();
}

function showSearchResults(query) {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    searchResults.classList.remove("show");
    searchResults.innerHTML = "";
    return;
  }
  const results = trains.filter((train) => `${train.id} ${train.name} ${train.route}`.toLowerCase().includes(needle));
  searchResults.innerHTML = results.length
    ? results.map((train) => `<button class="search-result" data-search-train="${train.id}" role="option"><b>${train.id} ${train.name}</b><span>${train.route} · ${train.statusText}</span></button>`).join("")
    : `<div class="search-result"><b>No matching service</b><span>Try a train number or station</span></div>`;
  searchResults.classList.add("show");
  searchResults.querySelectorAll("[data-search-train]").forEach((button) => button.addEventListener("click", () => {
    selectTrain(trains.find((train) => train.id === button.dataset.searchTrain));
    searchInput.value = "";
    searchResults.classList.remove("show");
  }));
}

function tickLiveFeed() {
  if (feedMode !== "demo") return;
  const active = trains.filter((train) => train.status !== "upcoming");
  active.forEach((train, index) => {
    const latitudeShift = index % 2 ? 0.012 : -0.009;
    const longitudeShift = index % 2 ? 0.018 : 0.014;
    train.lat += latitudeShift;
    train.lng += longitudeShift;
    markers.get(train.id)?.setLatLng([train.lat, train.lng]);
  });
}

function updateFeedIndicator(mode, updatedAt) {
  const modeLabel = document.getElementById("feed-mode");
  const timestamp = document.getElementById("last-updated");
  const networkLabel = document.getElementById("network-label");
  const networkCount = document.getElementById("network-count");
  const verified = mode === "verified";
  modeLabel.textContent = verified ? "VERIFIED LIVE FEED" : "DEMO TELEMETRY";
  timestamp.textContent = verified && updatedAt ? `Updated ${new Date(updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Sample locations";
  networkLabel.textContent = verified ? "Live network" : "Demo network";
  networkCount.textContent = verified ? `${trains.length.toLocaleString("en-IN")} verified trains` : `${trains.length} sample trains`;
}

function applyVerifiedFeed(payload) {
  if (!Array.isArray(payload.trains) || payload.trains.length === 0) return;
  const activeId = activeTrain?.id;
  trains = payload.trains;
  activeTrain = trains.find((train) => train.id === activeId) || trains[0];
  clearMarkers();
  initMarkers();
  updatePopover(activeTrain);
  renderTrainList();
  setFilter(activeFilter);
  feedMode = "verified";
  updateFeedIndicator(feedMode, payload.updatedAt);
}

async function refreshVerifiedFeed() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch("/api/trains", {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return;
    const payload = await response.json();
    if (payload.mode === "verified") applyVerifiedFeed(payload);
  } catch {
    // The dashboard intentionally retains the most recent verified state during a short outage.
  } finally {
    window.clearTimeout(timeout);
  }
}

document.querySelectorAll(".map-filter").forEach((button) => button.addEventListener("click", () => setFilter(button.dataset.filter)));
document.getElementById("zoom-in").addEventListener("click", () => map?.zoomIn());
document.getElementById("zoom-out").addEventListener("click", () => map?.zoomOut());
document.getElementById("reset-map").addEventListener("click", () => map?.flyTo([22.7, 79.3], 5, { duration: 0.6 }));
document.getElementById("popover-close").addEventListener("click", () => popover.classList.add("hidden"));
document.getElementById("view-journey").addEventListener("click", () => {
  document.querySelector("#trains-section").scrollIntoView({ behavior: "smooth", block: "center" });
});
document.getElementById("view-all").addEventListener("click", () => setFilter("all"));
document.getElementById("locate-me").addEventListener("click", () => {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition((position) => {
    map?.flyTo([position.coords.latitude, position.coords.longitude], 11, { duration: 0.8 });
  });
});
searchInput.addEventListener("input", (event) => showSearchResults(event.target.value));
searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Escape") { searchResults.classList.remove("show"); searchInput.blur(); }
});
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchInput.focus(); }
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".search-wrap")) searchResults.classList.remove("show");
});

initializeMap();
initMarkers();
renderTrainList();
updatePopover(activeTrain);
updateFeedIndicator(feedMode);
refreshVerifiedFeed();
window.setInterval(tickLiveFeed, 10000);
window.setInterval(refreshVerifiedFeed, 15000);
