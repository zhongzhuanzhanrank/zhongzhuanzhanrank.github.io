// 把 sitemap.xml 里的全部 URL 提交给 IndexNow（Bing / Yandex / Seznam 等共享接口）。
// 用法：node scripts/indexnow.mjs            → 提交
//       node scripts/indexnow.mjs --dry-run  → 只打印，不发请求
import { readFile } from "node:fs/promises";

const KEY = "d3800422c24f40198ef8529da8c314be";
const ORIGIN = "https://zhongzhuanzhanrank.github.io";
const HOST = new URL(ORIGIN).host;
const KEY_LOCATION = `${ORIGIN}/${KEY}.txt`;
const ENDPOINT = "https://api.indexnow.org/indexnow";
const SHOULD_SUBMIT = !process.argv.includes("--dry-run");

const sitemap = await readFile(new URL("../sitemap.xml", import.meta.url), "utf8");
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).filter((url) => url.startsWith(`${ORIGIN}/`));
if (!urlList.length) throw new Error("sitemap.xml 中没有可提交的 URL");
if (urlList.length > 10000) throw new Error(`单次最多提交 10000 条，当前 ${urlList.length}`);

// 提交前确认 key 文件真的能访问到，否则接口会返回 403。
if (SHOULD_SUBMIT) {
  const keyResponse = await fetch(KEY_LOCATION);
  const keyBody = (await keyResponse.text()).trim();
  if (!keyResponse.ok || !keyBody.includes(KEY)) {
    throw new Error(`key 文件不可用：${keyResponse.status} ${KEY_LOCATION}（内容是否包含 key：${keyBody.includes(KEY)}）`);
  }
}

console.log(`准备提交 ${urlList.length} 个 URL 到 ${ENDPOINT}`);
if (!SHOULD_SUBMIT) {
  urlList.forEach((url) => console.log(`  ${url}`));
  process.exit(0);
}

const response = await fetch(ENDPOINT, {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList }),
});
const text = (await response.text()).trim();
console.log(`IndexNow 响应：${response.status} ${response.statusText}${text ? `\n${text}` : ""}`);
if (response.status === 429) {
  // 提交过于频繁：不重试，避免加重限流。
  console.warn("被限流（429），本次跳过，明天再提交。");
} else if (!response.ok) {
  process.exitCode = 1;
}
