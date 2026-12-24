const assert = require("assert");
const { handler } = require("./proxy");

const SHEET =
  "https://docs.google.com/spreadsheets/d/e/abc/pub?gid=0&single=true&output=csv";
const CONTENT = "https://doc-0s-1c-sheets.googleusercontent.com/pub/abc?output=csv";

const call = (target, origin = "https://geolonia.com") =>
  handler({ queryStringParameters: { target }, headers: { origin } });
const redirect = (location) =>
  new Response(null, { status: 307, headers: { location } });

describe("proxy", () => {
  const originalFetch = global.fetch;
  const originalError = console.error;
  let requested;
  let responses;

  beforeEach(() => {
    requested = [];
    responses = { [SHEET]: () => new Response("a,b\n1,2\n") };
    global.fetch = async (url) => {
      requested.push(String(url));
      return responses[String(url)]();
    };
    console.error = () => {};
  });

  afterEach(() => {
    global.fetch = originalFetch;
    console.error = originalError;
  });

  for (const origin of [
    "https://geolonia.com",
    "https://hoge.geolonia.com",
    "https://iemeshi.jp",
    "https://hikone.iemeshi.jp",
    "http://localhost:12345",
  ]) {
    it(`should return the CSV with a CORS header for ${origin}`, async () => {
      const { statusCode, headers, body } = await call(SHEET, origin);
      assert.equal(statusCode, 200);
      assert.equal(headers["access-control-allow-origin"], "*");
      assert.equal(body, "a,b\n1,2\n");
    });
  }

  for (const origin of [
    "https://evil.example.com",
    "https://geolonia.com.example.com",
    "https://xgeolonia.com",
    "https://a.geoloniaxcom",
    "https://evil.example.com/https://geolonia.com",
  ]) {
    it(`should refuse the origin ${origin}`, async () => {
      assert.equal((await call(SHEET, origin)).statusCode, 403);
      assert.deepEqual(requested, []);
    });
  }

  for (const target of [
    "https://example.com",
    "http://docs.google.com/spreadsheets/d/abc/export",
    "https://docs.google.com/document/d/abc",
    "https://docs.google.com/spreadsheets/../document/d/abc",
    "https://docs.google.com.example.com/spreadsheets/d/abc",
    "https://docs.google.com@example.com/spreadsheets/d/abc",
    "https://user:pass@docs.google.com/spreadsheets/d/abc",
    "https://docs.google.com:8443/spreadsheets/d/abc",
    CONTENT,
    "http://169.254.169.254/latest/meta-data/",
    "file:///etc/passwd",
    "nonsense",
    "%",
  ]) {
    it(`should refuse the target ${target}`, async () => {
      assert.equal((await call(target)).statusCode, 403);
      assert.deepEqual(requested, []);
    });
  }

  it("should fail without target or origin", async () => {
    assert.equal((await call(undefined)).statusCode, 400);
    assert.equal((await call(SHEET, null)).statusCode, 400);
    assert.equal((await handler({})).statusCode, 400);
  });

  it("should follow Google's redirect to the content", async () => {
    responses[SHEET] = () => redirect(CONTENT);
    responses[CONTENT] = () => new Response("a,b\n");
    const { statusCode, body } = await call(SHEET);
    assert.equal(statusCode, 200);
    assert.equal(body, "a,b\n");
    assert.deepEqual(requested, [SHEET, CONTENT]);
  });

  for (const location of [
    "https://example.com/",
    "https://1.2.3.4.bc.googleusercontent.com/",
    "http://doc-0s-1c-sheets.googleusercontent.com/",
  ]) {
    it(`should not follow a redirect to ${location}`, async () => {
      responses[SHEET] = () => redirect(location);
      assert.equal((await call(SHEET)).statusCode, 502);
      assert.deepEqual(requested, [SHEET]);
    });
  }

  for (const [name, status, headers] of [
    ["a redirect", 307, { location: CONTENT }],
    ["a refused redirect", 307, { location: "https://evil.example.com/" }],
    ["an error", 500, {}],
  ]) {
    it(`should cancel the unread body of ${name}`, async () => {
      let cancelled = false;
      const body = new ReadableStream({ cancel: () => (cancelled = true) });
      responses[SHEET] = () => new Response(body, { status, headers });
      responses[CONTENT] = () => new Response("a,b\n");
      await call(SHEET);
      assert.equal(cancelled, true);
    });
  }

  it("should stop after too many redirects", async () => {
    responses[SHEET] = () => redirect(SHEET);
    assert.equal((await call(SHEET)).statusCode, 502);
    assert.equal(requested.length, 6);
  });

  it("should answer 502 when the target fails", async () => {
    responses[SHEET] = () => new Response("not found", { status: 404 });
    assert.equal((await call(SHEET)).statusCode, 502);
    responses[SHEET] = () => {
      throw new Error("network");
    };
    assert.equal((await call(SHEET)).statusCode, 502);
  });
});
