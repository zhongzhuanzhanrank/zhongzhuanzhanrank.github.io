// Reuse the published card pages. No ranking data is requested until a filter changes.
const tools = document.querySelector("#ranking-tools");
const search = document.querySelector("#search-input");
const vendor = document.querySelector("#vendor-filter");
const service = document.querySelector("#service-filter");
const sort = document.querySelector("#sort-select");
const summary = document.querySelector("#result-summary");
const list = document.querySelector("#ranking .station-list");
const pager = document.querySelector("#ranking .pagination");
const original = { cards: [...list.children], summary: [...summary.childNodes], pager: [...pager.children] };
const size = Number(tools.dataset.size);
const root = new URL(".", document.currentScript.src);
let directory;
let revision = 0;

function readCard(card) {
  const d = card.dataset;
  const vendors = d.vendors ? d.vendors.split("|").map(decodeURIComponent) : [];
  const text = [card.querySelector("h3").textContent,
    (card.querySelector(".site-intro p") || card.querySelector(".site-summary")).textContent,
    d.date, ...vendors, ...Array.from(card.querySelectorAll(".station-meta > div:last-child .tag"), (tag) => tag.textContent),
  ].join(" ").toLocaleLowerCase("zh-CN");
  return { card, rank: Number(card.id.slice(5)), text, vendors, refund: d.refund === "true", invoice: d.invoice === "true",
    uptime: Number(d.uptime || -1), latency: Number(d.latency || Infinity), models: Number(d.models),
    rating: Number(d.rating || -1), established: d.date || "9999" };
}

async function loadDirectory() {
  const pages = Array.from({ length: Number(tools.dataset.pages) }, async (_, index) => {
    const page = index + 1;
    if (page === Number(tools.dataset.page)) return original.cards;
    const response = await fetch(new URL(page === 1 ? "./" : `page/${page}/`, root));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    if (doc.querySelector("#ranking-tools")?.dataset.updated !== tools.dataset.updated) throw new Error("榜单更新中");
    return [...doc.querySelectorAll("#ranking .station-card")];
  });
  const cards = (await Promise.all(pages)).flat();
  if (cards.length !== Number(tools.dataset.total)) throw new Error("榜单不完整");
  return cards.map(readCard);
}

function compare(a, b) {
  const key = sort.value;
  if (key === "established") return a.established.localeCompare(b.established) || a.rank - b.rank;
  const direction = key === "rank" || key === "latency" ? 1 : -1;
  return direction * (a[key] - b[key]) || a.rank - b.rank;
}

function showResults(matches, page) {
  const start = (page - 1) * size;
  const pages = Math.ceil(matches.length / size);
  list.replaceChildren(...matches.slice(start, start + size).map((site) => site.card));
  summary.textContent = matches.length
    ? `匹配 ${matches.length} 家，显示第 ${start + 1}–${Math.min(start + size, matches.length)} 家`
    : "没有匹配的站点，请调整搜索或筛选条件。";
  pager.hidden = pages <= 1;
  function step(label, target) {
    const button = document.createElement("button");
    button.className = "page-step";
    button.textContent = label;
    button.disabled = target < 1 || target > pages;
    button.onclick = () => { showResults(matches, target); tools.scrollIntoView(); };
    return button;
  }
  pager.replaceChildren(step("← 上一页", page - 1), `${page} / ${pages}`, step("下一页 →", page + 1));
}

async function update() {
  const current = ++revision;
  const query = search.value.trim().toLocaleLowerCase("zh-CN");
  if (!query && vendor.value === "all" && service.value === "all" && sort.value === "rank") {
    list.replaceChildren(...original.cards);
    summary.replaceChildren(...original.summary);
    pager.hidden = false;
    pager.replaceChildren(...original.pager);
    return;
  }
  summary.textContent = "正在搜索全部站点…";
  try {
    directory ??= loadDirectory().catch((error) => { directory = null; throw error; });
    const sites = await directory;
    if (revision !== current) return;
    const matches = sites.filter((site) => site.text.includes(query)
      && (vendor.value === "all" || site.vendors.includes(vendor.value))
      && (service.value === "all" || (service.value === "both" ? site.refund && site.invoice : site[service.value])));
    showResults(matches.sort(compare), 1);
  } catch (error) {
    if (revision !== current) return;
    console.error(error);
    summary.textContent = "暂时无法搜索全部站点，请刷新重试或使用下方分页。";
  }
}

search.addEventListener("input", update);
for (const select of [vendor, service, sort]) select.addEventListener("change", update);
document.querySelector("#reset-button").addEventListener("click", () => {
  search.value = "";
  vendor.value = service.value = "all";
  sort.value = "rank";
  update();
});
tools.hidden = false;
