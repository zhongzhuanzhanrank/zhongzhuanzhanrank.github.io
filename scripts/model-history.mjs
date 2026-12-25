// Pages 每次从干净的 checkout 部署。只沿用上次公开汇总表里的数字，不保存渠道明细或复制旧 HTML。
export const MIN_MODEL_OFFERS = 3;
const slugPattern = /^[a-zA-Z0-9_-]+$/;

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function readModelIndex(html) {
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] ?? '{}')["@graph"];
  const date = graph?.find(node => node["@type"] === "CollectionPage")?.dateModified;
  const count = graph?.find(node => node["@type"] === "ItemList")?.numberOfItems;
  if (!validDate(date) || !Number.isInteger(count) || count < 1 || !html.includes("</html>")) {
    throw new Error("模型索引不完整，拒绝覆盖历史价格页");
  }
  const entries = new Map();
  const archivedCount = html.match(/data-archive-count="(\d+)"/)?.[1];
  for (const [, attrs, row] of html.matchAll(/<tr([^>]*)>([\s\S]*?)<\/tr>/g)) {
    if (!row.includes('<th scope="row">')) continue;
    const [, slug, encoded] = row.match(/<a href="\/models\/([^/]+)\/">([^<]+)<\/a>/) ?? [];
    const name = encoded?.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"')
      .replaceAll("&#039;", "'").replaceAll("&amp;", "&");
    const [min, median, max, siteCount] = [...row.matchAll(/<td[^>]*>¥?([^<]+)<\/td>/g)].map(m => Number(m[1]));
    const archivedOn = attrs.match(/data-archived-on="([^"]+)"/)?.[1];
    const quotedOn = archivedOn ? attrs.match(/data-quoted-on="([^"]+)"/)?.[1] : date;
    if (!slug || !slugPattern.test(slug) || !name || entries.has(slug) || !validDate(quotedOn)
        || (archivedOn && (!validDate(archivedOn) || archivedOn < quotedOn || archivedOn > date))
        || ![min, median, max].every(Number.isFinite) || min < 0 || median < min || max < median
        || !Number.isSafeInteger(siteCount) || siteCount < 1) throw new Error("模型索引含无效记录");
    entries.set(slug, { slug, name, min, median, max, siteCount, quotedOn, archivedOn });
  }
  const archived = [...entries.values()].filter(entry => entry.archivedOn).length;
  if (entries.size - archived !== count || archived !== Number(archivedCount ?? 0)) {
    throw new Error("模型索引行数不符，拒绝覆盖历史价格页");
  }
  return { date, entries, legacy: archivedCount === undefined };
}

export async function previousModels(origin, preview, request = fetch) {
  const response = await request(`${origin}/models/?before=${process.env.GITHUB_RUN_ID || Date.now()}`, {
    redirect: "error", signal: AbortSignal.timeout(20000), cache: "no-store",
  });
  if (response.status !== 200) throw new Error(`无法读取上次发布的模型索引：HTTP ${response.status}`);
  const live = readModelIndex(await response.text());
  // 首次迁移补回旧版已经删除、但仓库公开预览仍有报价的地址。以后只认已发布的索引。
  if (live.legacy) live.entries = new Map([...readModelIndex(preview).entries, ...live.entries]);
  return live;
}

export function retainModels(incoming, previous, updatedDate) {
  if (!validDate(updatedDate) || updatedDate < previous.date) throw new Error("拒绝旧模型价格快照");
  const remaining = new Map(previous.entries);
  const models = [];
  for (const model of incoming) {
    if (!model.slug || !slugPattern.test(model.slug)) throw new Error("无效模型路径");
    if (!model.offers.length || (model.offers.length < MIN_MODEL_OFFERS && !remaining.has(model.slug))) continue;
    remaining.delete(model.slug);
    models.push(model);
  }
  if (!models.length) throw new Error("没有可用模型，拒绝整站转为历史报价");
  const archived = [...remaining.values()].map(entry => ({ ...entry, archivedOn: entry.archivedOn ?? updatedDate }));
  return { models, archived };
}
