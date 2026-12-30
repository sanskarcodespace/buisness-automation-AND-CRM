const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { website } = require("../.test-build/knowledge");

test("Only public HTTPS addresses are fetched, including on redirects", async (t) => {
  const dns = require("node:dns/promises"),
    https = require("node:https");
  t.mock.method(dns, "lookup", async () => {
    throw Error("No system DNS");
  });
  t.mock.method(dns, "resolve4", async (host) => [
    host === "public.example" ? "93.184.216.34" : "127.0.0.1",
  ]);
  t.mock.method(https, "get", (url, options, callback) => {
    assert.equal(url.hostname, "public.example");
    options.lookup(url.hostname, {}, (_, value) =>
      assert.equal(value, "93.184.216.34"),
    );
    const response = Readable.from([
      Buffer.from(
        "<nav>skip</nav><main>Training <b>hours</b></main><script>hidden</script>",
      ),
    ]);
    response.statusCode = url.pathname === "/move" ? 302 : 200;
    response.headers = {
      "content-type": "text/html",
      location: "https://internal.example/",
    };
    callback(response);
    return response;
  });
  assert.equal(
    (await website("https://public.example")).trim(),
    "Training hours",
  );
  await assert.rejects(website("http://public.example"), /public HTTPS/);
  await assert.rejects(website("https://internal.example"), /blocked/);
  await assert.rejects(website("https://public.example/move"), /blocked/);
});
