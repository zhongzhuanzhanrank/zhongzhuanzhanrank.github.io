import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { changedUrls, submitIndexNow } from "./indexnow.mjs";

const host = "zhongzhuanzhanrank.github.io";
const origin = `https://${host}`;
const key = "d3800422c24f40198ef8529da8c314be";
const keyLocation = `${origin}/${key}.txt`;
const keyFile = await readFile(new URL(`../${key}.txt`, import.meta.url), "utf8");
const sitemap = (...paths) => `<urlset>${paths.map(path => `<url><loc>${origin}${path}</loc></url>`).join("")}</urlset>`;

test("timestamps and ordering do not trigger IndexNow, including the first deployment of this policy", async () => {
  const xml = await readFile(new URL("../sitemap.xml", import.meta.url), "utf8");
  assert.deepEqual(changedUrls(xml, xml.replaceAll(/<lastmod>.*?<\/lastmod>/g, "")), []);
  const urls = changedUrls(sitemap("/", "/a/"), sitemap("/a/", "/"));
  assert.deepEqual(urls, []);
  await submitIndexNow(urls, () => assert.fail("no request expected"));
});

test("refuse missing baseline, external URLs and unknown manual paths", async () => {
  const xml = sitemap("/");
  assert.throws(() => changedUrls("", xml));
  assert.throws(() => changedUrls(xml, xml.replace(host, "example.org")));
  assert.throws(() => changedUrls(xml, xml, "/unknown/"));
  await assert.rejects(submitIndexNow(["https://example.org/"], () => assert.fail()), /Invalid IndexNow URL/);
});

for (const status of [200, 202, 429]) {
  test(`added, deleted and explicitly updated URLs use one POST, HTTP ${status}`, async () => {
    const urls = changedUrls(sitemap("/", "/old/", "/keep/"), sitemap("/", "/new/", "/keep/"), "/, /new/ /");
    const calls = [];
    const result = submitIndexNow(urls, async (url, options) => {
      calls.push(url);
      if (url === keyLocation) return new Response(keyFile);
      assert.equal(options.method, "POST");
      const urlList = ["/", "/new/", "/old/"].map(path => origin + path);
      assert.deepEqual(JSON.parse(options.body), { host, key, keyLocation, urlList });
      return new Response(null, { status });
    });
    if (status === 429) await assert.rejects(result, /HTTP 429/);
    else assert.match(await result, /submitted 3 URLs/);
    assert.deepEqual(calls, [keyLocation, "https://api.indexnow.org/indexnow"]);
  });
}

test("an unavailable or incorrect live key prevents submission", async () => {
  for (const response of [new Response(keyFile, { status: 404 }), new Response("wrong key")]) {
    const calls = [];
    await assert.rejects(submitIndexNow([`${origin}/`], async (url) => { calls.push(url); return response; }), /no URLs submitted/);
    assert.deepEqual(calls, [keyLocation]);
  }
});
