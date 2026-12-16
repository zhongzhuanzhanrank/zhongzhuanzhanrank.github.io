import test from "node:test";
import assert from "node:assert/strict";
import { downloadSources } from "./exports.mjs";

const generatedAt = "2026-01-01T00:00:00Z";
const sample = {
  generatedAt, updatedDate: "2026-01-01", schemaVersion: 1,
  measurementWindow: { from: "2025-12-25T00:00:00Z", to: generatedAt },
  models: { model: { offers: [{}] } }, sites: { site: { models: [{}] } },
};

test("only fetch the three fixed exports with a bearer token and no redirects", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async (url) =>
    Response.json({ ...sample, name: url.split("/").at(-1) }),
  );
  await assert.rejects(downloadSources(" "), /EXPORT_DATA_API_KEY/);
  assert.equal(request.mock.callCount(), 0);
  const names = ["relay-sites", "model-leaderboards", "relay-site-details"];
  assert.deepEqual((await downloadSources("test-key")).map((s) => s.name), names);
  assert.equal(request.mock.callCount(), 3);
  for (const [i, call] of request.mock.calls.entries()) {
    const [url, options] = call.arguments;
    assert.equal(url, `https://www.hvoyai.com/api/exports/v1/${names[i]}`);
    assert.equal(options.headers.Authorization, "Bearer test-key");
    assert.equal(options.headers.Accept, "application/json");
    assert.equal(options.redirect, "error");
  }
});

test("reject bad responses without disclosing bodies, and reject mixed batches", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response("private", { status: 401 }));
  await assert.rejects(downloadSources("test-key"), { message: "Export relay-sites failed (HTTP 401)" });
  request.mock.mockImplementation(async () => new Response("private"));
  await assert.rejects(downloadSources("test-key"), { message: "Export relay-sites failed (HTTP 200)" });
  request.mock.mockImplementation(async (url) => Response.json({
    generatedAt: url.endsWith("/relay-sites") ? "2026-01-02T00:00:00Z" : generatedAt,
  }));
  await assert.rejects(downloadSources("test-key"), /out of sync/);
});

test("reject a different measurement window or incomplete channel data", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async (url) => Response.json(
    url.endsWith("/relay-site-details") ? { ...sample, measurementWindow: { ...sample.measurementWindow, from: generatedAt } } : sample,
  ));
  await assert.rejects(downloadSources("test-key"), /Different measurement windows/);
  request.mock.mockImplementation(async (url) => Response.json(
    url.endsWith("/relay-site-details") ? { ...sample, sites: {} } : sample,
  ));
  await assert.rejects(downloadSources("test-key"), /channel data/);
});
