import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const host = "zhongzhuanzhanrank.github.io";
const origin = `https://${host}`;
const key = "d3800422c24f40198ef8529da8c314be";
const keyLocation = `${origin}/${key}.txt`;

function canonical(url) {
  if (typeof url !== "string" || !url.startsWith(`${origin}/`) || new URL(url).href !== url || /[?#]/.test(url)) {
    throw new Error(`Invalid IndexNow URL: ${url}`);
  }
  return url;
}

function sitemap(xml) {
  const urls = new Set();
  for (const [, entry] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
    urls.add(canonical(loc?.trim()));
  }
  if (!/<urlset\b/.test(xml) || !/<\/urlset>\s*$/.test(xml) || !urls.has(`${origin}/`)
      || urls.size !== (xml.match(/<url\b/g) || []).length
      || urls.size !== (xml.match(/<loc\b/g) || []).length) {
    throw new Error("Incomplete or duplicate sitemap entries");
  }
  return urls;
}

// Compare canonical addresses, not timestamps, positions or changing measurements.
export function changedUrls(beforeXml, afterXml, paths = "") {
  const before = sitemap(beforeXml);
  const after = sitemap(afterXml);
  const changed = new Set([...before, ...after].filter(url => before.has(url) !== after.has(url)));
  for (const path of paths.split(/[\s,]+/).filter(Boolean)) {
    const url = canonical(origin + path);
    if (!after.has(url)) throw new Error(`Not in the new sitemap: ${path}`);
    changed.add(url);
  }
  return [...changed].sort();
}

export async function submitIndexNow(urls, request = fetch) {
  const urlList = [...new Set(urls.map(canonical))];
  if (!urlList.length) return "IndexNow: no URL changes";
  if (urlList.length > 10000) throw new Error("IndexNow batch exceeds 10000 URLs");
  const verification = await request(keyLocation, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (verification.status !== 200 || (await verification.text()).trim() !== key) {
    throw new Error(`Live ownership key did not verify (HTTP ${verification.status}); no URLs submitted`);
  }
  const response = await request("https://api.indexnow.org/indexnow", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key, keyLocation, urlList }),
  });
  if (![200, 202].includes(response.status)) throw new Error(`IndexNow rejected submission: HTTP ${response.status}`);
  return `IndexNow HTTP ${response.status}: submitted ${urlList.length} URLs for ${host}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , mode, file] = process.argv;
  if (mode === "--plan") {
    const live = await fetch(`${origin}/sitemap.xml?before=${process.env.GITHUB_RUN_ID}`, {
      redirect: "error", signal: AbortSignal.timeout(20000),
    });
    if (live.status !== 200) throw new Error(`Live sitemap: HTTP ${live.status}`);
    const urls = changedUrls(await live.text(), await readFile(file, "utf8"), process.env.INDEXNOW_PATHS);
    if (urls.length) console.log(`urls=${JSON.stringify(urls)}`);
  } else if (!mode || mode === "--dry-run") {
    const xml = await readFile(new URL("../sitemap.xml", import.meta.url), "utf8");
    console.log(`Dry run: ${sitemap(xml).size} canonical URLs; no submission`);
  } else if (mode === "--submit") {
    console.log(await submitIndexNow(JSON.parse(process.env.INDEXNOW_URLS || "[]")));
  } else {
    throw new Error("Use --plan <built sitemap> before deployment or --submit with INDEXNOW_URLS after deployment");
  }
}
