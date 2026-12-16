import assert from "node:assert/strict";

async function download(name, key) {
  let status;
  try {
    const response = await fetch(`https://www.hvoyai.com/api/exports/v1/${name}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(90_000),
    });
    status = response.status;
    if (status !== 200 || !response.body) throw new Error();
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 16_000_000) throw new Error();
      chunks.push(chunk);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    if (text.includes(key)) throw new Error();
    return JSON.parse(text);
  } catch {
    // Never log request details, response bodies or JSON parse errors.
    throw new Error(`Export ${name} failed${status ? ` (HTTP ${status})` : ""}`);
  }
}

export async function downloadSources(key) {
  assert(key?.trim(), "Set EXPORT_DATA_API_KEY before syncing");
  const names = ["relay-sites", "model-leaderboards", "relay-site-details"];
  const sources = await Promise.all(names.map((name) => download(name, key.trim())));
  // The server replaces files individually. Reject a batch split across two exports.
  const stamp = sources[0]?.generatedAt;
  assert(Number.isFinite(Date.parse(stamp)) && sources.every((s) => s?.generatedAt === stamp), "Exports out of sync");
  const [directory, boards, details] = sources;
  assert(/^\d{4}-\d{2}-\d{2}$/.test(directory.updatedDate), "Invalid directory date");
  assert(boards.schemaVersion === 1 && details.schemaVersion === 1, "Unexpected price schema");
  assert(boards.measurementWindow?.from && boards.measurementWindow.to, "Missing measurement window");
  assert.deepEqual(boards.measurementWindow, details.measurementWindow, "Different measurement windows");
  const offers = Object.values(boards.models).flatMap((model) => model.offers);
  const rows = Object.values(details.sites).flatMap((site) => site.models);
  assert(offers.length && offers.length === rows.length && offers.every(Boolean) && rows.every(Boolean),
    "Missing or incomplete channel data");
  return sources;
}
