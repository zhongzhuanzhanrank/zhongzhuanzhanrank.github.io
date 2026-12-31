import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { changedUrls } from "./indexnow.mjs";
import { previousModels, readModelIndex, retainModels } from "./model-history.mjs";

function legacy(slug) {
  const graph = [{ "@type": "CollectionPage", dateModified: "2026-12-16" }, { "@type": "ItemList", numberOfItems: 1 }];
  return `<html><script type="application/ld+json">${JSON.stringify({ "@graph": graph })}</script>
    <table><tr><th scope="row"><a href="/models/${slug}/">MiniMax H3</a><small>MINIMAX</small></th>
    <td class="price-out">¥55.4</td><td>¥75</td><td>¥75</td><td>3</td><td>—</td></tr></table></html>`;
}

test("bootstrap from public previews only once; reject unavailable or invalid history", async () => {
  const preview = legacy("minimax-h3");
  const live = legacy("new-model");
  const previous = await previousModels("https://example.org", preview, async () => new Response(live));
  assert.deepEqual([...previous.entries.keys()], ["minimax-h3", "new-model"]);
  const migrated = live.replace("<table>", '<table data-archive-count="0">');
  const next = await previousModels("https://example.org", preview, async () => new Response(migrated));
  assert.deepEqual([...next.entries.keys()], ["new-model"]);
  await assert.rejects(previousModels("https://example.org", preview, async () => new Response(null, { status: 503 })), /503/);
  assert.throws(() => readModelIndex(legacy("..")));
  assert.throws(() => readModelIndex(live.replace("¥55.4", "¥99")));
  assert.throws(() => readModelIndex(migrated.replace('count="0"', 'count="1"')));
  assert.throws(() => retainModels([], previous, "2026-12-15"), /旧模型/);
  assert.throws(() => retainModels([], previous, "2026-12-25"), /整站/);
});

function model(slug, count) {
  return { slug, name: slug === "minimax-h3" ? "MiniMax H3" : "Example Model", provider: "minimax", siteCount: count,
    offers: Array.from({ length: count }, (_, i) => ({ site: `site${i}`, name: `站点${i}`, input: 2, output: 8 + i })) };
}

test("fresh builds retain thin and missing model routes without resubmitting them and restore live prices", async t => {
  const root = await mkdtemp(join(tmpdir(), "model-pages-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "scripts"));
  await mkdir(join(root, "models"));
  await mkdir(join(root, "dataset-license"));
  for (const file of ["app.js", "styles.css", "dataset-license/index.html", "scripts/generate-static-page.mjs", "scripts/exports.mjs", "scripts/model-history.mjs"]) {
    await copyFile(new URL(`../${file}`, import.meta.url), join(root, file));
  }
  await writeFile(join(root, "models/index.html"), legacy("minimax-h3"));
  const read = name => readFile(join(root, name), "utf8");
  const build = async (updatedDate, count) => {
    const sites = Array.from({ length: 51 }, (_, i) => ({
      name: `测试站${i}`, url: `https://www.hvoyai.com/sites/example${i}/`, models: ["DeepSeek"], uptime: 99.9, latencyMs: 3450,
    }));
    const models = [model("other", 3), model("never-published", 2)];
    if (count) models.push(model("minimax-h3", count));
    await writeFile(join(root, "data.json"), JSON.stringify({ updatedDate, generatedAt: `${updatedDate}T00:00:00Z`, sites }));
    await writeFile(join(root, "prices.json"), JSON.stringify({ models }));
    const run = (...args) => execFileSync(process.execPath, ["scripts/generate-static-page.mjs", ...args], { cwd: root, stdio: "pipe" });
    run();
    run("--check");
    const sitemap = await read("sitemap.xml");
    assert.doesNotMatch(sitemap, /never-published|\/page\//);
    assert.match(await read("page/2/index.html"), /id="rank-51"/);
    assert.match(sitemap, /\/models\/minimax-h3\//);
    return { html: await read("models/minimax-h3/index.html"), sitemap };
  };
  const thin = await build("2026-12-24", 2);
  assert.match(thin.html, /样本不足/);
  assert.match(thin.html, /÷ 1,000,000。.*¥0\.036/);
  const missing = await build("2026-12-25", 0);
  assert.match(missing.html, /历史报价/);
  assert.match(missing.html, /2026-12-24/);
  assert.match(missing.html, /¥8\.5/);
  assert.doesNotMatch(missing.html, /"Offer"|当前最低输出价|¥55\.4/);
  assert.doesNotMatch(await read("llms.txt"), /minimax-h3/);
  assert.match(await read("deepseek-zhongzhuanzhan/index.html"), /暂无该厂商/);
  const later = await build("2027-01-25", 0);
  assert.equal(later.html, missing.html);
  assert.match(later.sitemap, /minimax-h3\/<\/loc><lastmod>2026-12-25<\/lastmod>/);
  const restored = await build("2027-01-26", 3);
  assert.doesNotMatch(restored.html, /历史报价|样本不足/);
  assert.match(restored.html, /"Offer"/);
  for (const result of [missing, later, restored]) assert.deepEqual(changedUrls(thin.sitemap, result.sitemap), []);
});
