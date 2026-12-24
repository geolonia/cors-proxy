const referrers = require("./referrers.json");

const defaultHeaders = {
  "access-control-allow-origin": "*",
};

const MAX_REDIRECTS = 5;
// Shorter than the default Lambda timeout of 6 seconds.
const TIMEOUT_MS = 5000;

const reply = (statusCode, message) => ({
  statusCode,
  headers: { ...defaultHeaders, "content-type": "application/json" },
  body: JSON.stringify({ message }),
});

const originPatterns = referrers.map((referrer) => {
  const pattern = referrer
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[a-zA-Z0-9\\-_]+");
  return new RegExp(`^${pattern}$`, "i");
});

const isAllowedOrigin = (origin) =>
  originPatterns.some((pattern) => pattern.test(origin));

const parseHttpsUrl = (value, base) => {
  try {
    const url = new URL(value, base);
    const isPlain = !url.port && !url.username && !url.password;
    return url.protocol === "https:" && isPlain ? url : null;
  } catch {
    return null;
  }
};

const SPREADSHEETS = "https://docs.google.com/spreadsheets/";

// The Origin header is set by the client, so it cannot keep anyone out.
// The limit on the target is what stops this from being an open proxy.
const isSpreadsheet = (url) => url.href.startsWith(SPREADSHEETS);

// Google answers a CSV export with a redirect to this domain.
const isAllowedRedirect = (url) =>
  isSpreadsheet(url) || url.hostname.endsWith(".googleusercontent.com");

// Follows redirects by hand, so that every hop is checked.
const fetchSpreadsheet = async (target, origin) => {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  // Only the part after the fixed address comes from the client.
  let url = new URL(`${SPREADSHEETS}${target.href.slice(SPREADSHEETS.length)}`);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const res = await fetch(url, {
      headers: { Origin: origin },
      redirect: "manual",
      signal,
    });
    const location = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !location) {
      if (!res.ok) {
        throw new Error(`The target answered with status ${res.status}.`);
      }
      return res.text();
    }
    const next = parseHttpsUrl(location, url);
    if (!next || !isAllowedRedirect(next)) {
      throw new Error("The target redirected to an address that is not allowed.");
    }
    url = next;
  }
  throw new Error("The target redirected too many times.");
};

module.exports.handler = async (event) => {
  const { target } = event.queryStringParameters || {};
  const headers = event.headers || {};
  const origin = headers.Origin || headers.origin;

  if (!target) {
    return reply(400, "The target parameter is required.");
  }
  if (!origin) {
    return reply(400, "An origin header is required.");
  }
  if (!isAllowedOrigin(origin)) {
    return reply(403, "Not allowed.");
  }

  const url = parseHttpsUrl(target);
  if (!url || !isSpreadsheet(url)) {
    return reply(403, "Only Google Sheets addresses are allowed as target.");
  }

  try {
    const body = await fetchSpreadsheet(url, origin);
    return {
      statusCode: 200,
      headers: { ...defaultHeaders, "content-type": "text/plain; charset=UTF-8" },
      body,
    };
  } catch (error) {
    console.error(error);
    return reply(502, "The target could not be fetched.");
  }
};
