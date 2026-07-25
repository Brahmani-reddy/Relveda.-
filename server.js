const http = require("http");
const fs = require("fs");
const path = require("path");

const root = __dirname;
const port = Number(process.env.PORT) || 4173;
const feedUrl = process.env.RAIL_DATA_URL || "";
const feedApiKey = process.env.RAIL_DATA_API_KEY || "";
const allowedFeedHosts = new Set(
  (process.env.RAIL_DATA_ALLOWED_HOSTS || "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
);
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};
const securityHeaders = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "connect-src 'self'",
    "font-src 'self' https://fonts.gstatic.com",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "img-src 'self' data: https://*.tile.openstreetmap.org https://*.basemaps.cartocdn.com",
    "object-src 'none'",
    "script-src 'self' https://cdn.jsdelivr.net",
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
  ].join("; "),
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-site",
  "Permissions-Policy": "camera=(), microphone=(), payment=(), geolocation=(self)",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};
const requestBuckets = new Map();
const maxRequestsPerMinute = 60;
let cachedFeed = null;

function setHeaders(response, extra = {}) {
  response.writeHead(200, { ...securityHeaders, ...extra });
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, {
    ...securityHeaders,
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(body));
}

function allowApiRequest(request) {
  const key = request.socket.remoteAddress || "unknown";
  const now = Date.now();
  const bucket = requestBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    requestBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= maxRequestsPerMinute;
}

function cleanText(value, maximum = 80) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F<>]/g, "").trim().slice(0, maximum);
}

function cleanNumber(value, minimum, maximum) {
  const number = Number(value);
  return Number.isFinite(number) && number >= minimum && number <= maximum ? number : null;
}

function cleanStatus(value) {
  return ["ontime", "delayed", "upcoming"].includes(value) ? value : "upcoming";
}

function normalizeTrain(train) {
  if (!train || typeof train !== "object") return null;
  const id = cleanText(String(train.id || ""), 10);
  const name = cleanText(train.name, 70);
  const lat = cleanNumber(train.lat, 6, 38);
  const lng = cleanNumber(train.lng, 68, 98);
  if (!/^\d{4,6}$/.test(id) || !name || lat === null || lng === null) return null;

  const status = cleanStatus(train.status);
  const statusText = cleanText(train.statusText, 24) || (status === "ontime" ? "On time" : status === "delayed" ? "Delayed" : "Upcoming");
  return {
    id,
    name,
    type: cleanText(train.type, 4) || "EX",
    route: cleanText(train.route, 140) || "Route details pending",
    shortRoute: cleanText(train.shortRoute, 40) || "Route pending",
    status,
    statusText,
    delay: cleanText(train.delay, 24) || statusText,
    time: cleanText(train.time, 12) || "--:--",
    lat,
    lng,
    last: cleanText(train.last, 80) || "Last station pending",
    next: cleanText(train.next, 80) || "Next stop pending",
    progress: Math.max(0, Math.min(100, Number(train.progress) || 0)),
  };
}

function feedConfiguration() {
  if (!feedUrl || !feedApiKey) return null;
  let upstream;
  try {
    upstream = new URL(feedUrl);
  } catch {
    return null;
  }
  if (upstream.protocol !== "https:" || !allowedFeedHosts.has(upstream.hostname.toLowerCase())) return null;
  return upstream;
}

async function getVerifiedFeed() {
  const now = Date.now();
  if (cachedFeed && cachedFeed.expiresAt > now) return cachedFeed.payload;

  const upstream = feedConfiguration();
  if (!upstream) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const upstreamResponse = await fetch(upstream, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${feedApiKey}`,
      },
      redirect: "error",
      signal: controller.signal,
    });
    if (!upstreamResponse.ok) throw new Error("Upstream train feed returned an error");

    const contentLength = Number(upstreamResponse.headers.get("content-length"));
    if (contentLength > 1_000_000) throw new Error("Upstream response too large");
    const buffer = Buffer.from(await upstreamResponse.arrayBuffer());
    if (buffer.length > 1_000_000) throw new Error("Upstream response too large");
    const source = JSON.parse(buffer.toString("utf8"));
    const sourceTrains = Array.isArray(source) ? source : source.trains;
    const trains = Array.isArray(sourceTrains) ? sourceTrains.map(normalizeTrain).filter(Boolean) : [];
    if (!trains.length) throw new Error("Upstream response contains no valid train positions");

    const payload = {
      mode: "verified",
      updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : new Date().toISOString(),
      trains,
    };
    cachedFeed = { expiresAt: now + 15_000, payload };
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

async function handleTrainFeed(request, response) {
  if (!allowApiRequest(request)) {
    sendJson(response, 429, { error: "Too many requests. Try again shortly." });
    return;
  }

  try {
    const payload = await getVerifiedFeed();
    if (!payload) {
      sendJson(response, 503, {
        mode: "unconfigured",
        error: "A verified rail-data integration has not been configured.",
      });
      return;
    }
    sendJson(response, 200, payload);
  } catch {
    sendJson(response, 502, { error: "The verified rail-data feed is temporarily unavailable." });
  }
}

function serveStatic(response, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400, securityHeaders);
    response.end("Invalid request path");
    return;
  }

  const relativePath = decodedPath === "/" ? "/index.html" : decodedPath;
  const filePath = path.resolve(root, `.${relativePath}`);
  const extension = path.extname(filePath);
  if (!filePath.startsWith(`${root}${path.sep}`) || !contentTypes[extension]) {
    response.writeHead(404, securityHeaders);
    response.end("Not found");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500, securityHeaders);
      response.end(error.code === "ENOENT" ? "Not found" : "Server error");
      return;
    }
    setHeaders(response, {
      "Cache-Control": "no-store",
      "Content-Type": contentTypes[extension],
    });
    response.end(content);
  });
}

http
  .createServer(async (request, response) => {
    if (!request.url) {
      response.writeHead(400, securityHeaders);
      response.end("Bad request");
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { ...securityHeaders, Allow: "GET, HEAD" });
      response.end("Method not allowed");
      return;
    }

    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (requestUrl.pathname === "/api/trains") {
      if (request.method === "HEAD") {
        response.writeHead(200, securityHeaders);
        response.end();
      } else {
        await handleTrainFeed(request, response);
      }
      return;
    }
    if (request.method === "HEAD") {
      response.writeHead(200, securityHeaders);
      response.end();
      return;
    }
    serveStatic(response, requestUrl.pathname);
  })
  .listen(port, () => {
    console.log(`RelVeda is running at http://localhost:${port}`);
  });
