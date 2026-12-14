/**
 * DealsNest Automated Daily Deal Updater (Node 20+, Zero External Dependencies)
 * ---------------------------------------------------------------------------
 * Fetches active promotions & deals from configured sources:
 *   1. Google Sheet CSV (`DEALS_SHEET_CSV_URL`)
 *   2. RSS / Atom deal feeds (`DEALS_RSS_URLS`, defaults to public Slickdeals FP + DealNews RSS)
 *   3. Impact Publisher Promotions API (`IMPACT_ACCOUNT_SID`, `IMPACT_AUTH_TOKEN`)
 *   4. Awin Publisher Promotions API (`AWIN_PUBLISHER_ID`, `AWIN_API_TOKEN`)
 *
 * Preserves regional deals (`US`, `IN`, `UK`, `CA`, `EU`, `AU`, `GLOBAL`) and
 * merges fresh daily deals into `assets/js/deals-data.js`.
 */

import fs from "node:fs";
import path from "node:path";

const DEALS_FILE = path.resolve(process.cwd(), "assets/js/deals-data.js");
const SITEMAP_FILE = path.resolve(process.cwd(), "sitemap.xml");
const FEED_FILE = path.resolve(process.cwd(), "feed.xml");
const SITE_ORIGIN = "https://dealbasket.cv";
const MAX_TOTAL_DEALS = 32;
const MAX_AUTO_RSS_DEALS = 10;
const DEFAULT_RSS_FEEDS =
  "https://feeds.feedburner.com/SlickdealsnetFP,https://dealnews.com/?rss=1";

const VALID_CATEGORIES = [
  "Tech & Electronics",
  "Software & SaaS",
  "Home & Kitchen",
  "Fashion & Beauty",
  "Travel",
  "Gaming"
];

const KNOWN_MERCHANT_DOMAINS = [
  { match: "bestbuy.com", name: "Best Buy", regions: ["US"], currency: "$" },
  { match: "walmart.com", name: "Walmart", regions: ["US"], currency: "$" },
  { match: "target.com", name: "Target", regions: ["US"], currency: "$" },
  { match: "ebay.com", name: "eBay", regions: ["US", "UK", "CA"], currency: "$" },
  { match: "amazon.in", name: "Amazon India", regions: ["IN"], currency: "₹" },
  { match: "flipkart.com", name: "Flipkart", regions: ["IN"], currency: "₹" },
  { match: "croma.com", name: "Croma", regions: ["IN"], currency: "₹" },
  { match: "amazon.co.uk", name: "Amazon UK", regions: ["UK"], currency: "£" },
  { match: "currys.co.uk", name: "Currys", regions: ["UK"], currency: "£" },
  { match: "amazon.ca", name: "Amazon Canada", regions: ["CA"], currency: "CA$" },
  { match: "bestbuy.ca", name: "Best Buy Canada", regions: ["CA"], currency: "CA$" },
  { match: "amazon.com", name: "Amazon", regions: ["US"], currency: "$" },
  { match: "lenovo.com", name: "Lenovo", regions: ["US"], currency: "$" },
  { match: "newegg.com", name: "Newegg", regions: ["US"], currency: "$" },
  { match: "homedepot.com", name: "Home Depot", regions: ["US"], currency: "$" },
  { match: "lowes.com", name: "Lowe's", regions: ["US"], currency: "$" },
  { match: "bhphotovideo.com", name: "B&H Photo", regions: ["US"], currency: "$" },
  { match: "nike.com", name: "Nike", regions: ["US", "UK", "EU", "CA"], currency: "$" },
  { match: "sephora.com", name: "Sephora", regions: ["US", "CA"], currency: "$" },
  { match: "expedia.com", name: "Expedia", regions: ["GLOBAL"], currency: "$" },
  { match: "nordvpn.com", name: "NordVPN", regions: ["GLOBAL"], currency: "$" },
  { match: "protonvpn.com", name: "Proton", regions: ["GLOBAL"], currency: "$" },
  { match: "surfshark.com", name: "Surfshark", regions: ["GLOBAL"], currency: "$" },
  { match: "hostinger.com", name: "Hostinger", regions: ["GLOBAL"], currency: "$" },
  { match: "fanatical.com", name: "Fanatical", regions: ["GLOBAL"], currency: "$" }
];

function loadExistingDeals() {
  const raw = fs.readFileSync(DEALS_FILE, "utf8");
  const win = {};
  const fn = new Function("window", raw);
  fn(win);
  if (Array.isArray(win.DEALSNEST_DEALS)) return win.DEALSNEST_DEALS;
  return Array.isArray(win.SRINEST_DEALS) ? win.SRINEST_DEALS : [];
}

function slugify(str) {
  return String(str || "deal")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
}

function inferCategory(text) {
  const t = String(text || "").toLowerCase();
  if (/(vpn|hosting|software|saas|adobe|cloud|antivirus|app|domain)/.test(t)) return "Software & SaaS";
  if (/(steam|game|gaming|xbox|playstation|nintendo|switch|console|rpg|ps5)/.test(t)) return "Gaming";
  if (/(hotel|flight|travel|resort|tour|cruise|expedia|viator|vacation)/.test(t)) return "Travel";
  if (/(vacuum|kitchen|air fryer|coffee|mattress|chair|bedding|ninja|dyson|home|furniture)/.test(t)) return "Home & Kitchen";
  if (/(shoe|sneaker|nike|adidas|apparel|jacket|skincare|beauty|sephora|watch|bag)/.test(t)) return "Fashion & Beauty";
  return "Tech & Electronics";
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && inQuotes && line[i + 1] === '"') {
      cur += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectMerchantFromUrls(urls, fallbackText) {
  for (const u of urls) {
    const lower = u.toLowerCase();
    for (const m of KNOWN_MERCHANT_DOMAINS) {
      if (lower.includes(m.match)) {
        return { url: u, store: m.name, regions: m.regions, currency: m.currency };
      }
    }
  }
  const textLower = String(fallbackText || "").toLowerCase();
  for (const m of KNOWN_MERCHANT_DOMAINS) {
    if (textLower.includes(m.name.toLowerCase())) {
      return { url: urls[0] || "", store: m.name, regions: m.regions, currency: m.currency };
    }
  }
  return null;
}

function parseRegions(rawRegions) {
  if (Array.isArray(rawRegions) && rawRegions.length) return rawRegions.map((r) => String(r).trim().toUpperCase());
  if (typeof rawRegions === "string" && rawRegions.trim()) {
    return rawRegions.split(/[,;|]/).map((r) => r.trim().toUpperCase()).filter(Boolean);
  }
  return ["US"];
}

function getActiveSeasonKey() {
  const m = new Date().getUTCMonth() + 1;
  if (m === 1 || m === 2) return "winter";
  if (m >= 3 && m <= 5) return "spring";
  if (m === 6 || m === 7) return "summer";
  if (m === 8 || m === 9) return "school";
  if (m === 10 || m === 11) return "blackfriday";
  return "holiday";
}

function inferSeasons(text, rawSeasons) {
  if (Array.isArray(rawSeasons) && rawSeasons.length) return rawSeasons;
  if (typeof rawSeasons === "string" && rawSeasons.trim()) {
    return rawSeasons.split(/[,;|]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  }
  const seasons = new Set([getActiveSeasonKey()]);
  const t = String(text || "").toLowerCase();
  if (/black friday|cyber/.test(t)) seasons.add("blackfriday");
  if (/holiday|christmas|gift|year-end|winter/.test(t)) seasons.add("holiday");
  if (/back to school|student|college|dorm/.test(t)) seasons.add("school");
  if (/summer|prime/.test(t)) seasons.add("summer");
  if (/spring|easter|memorial/.test(t)) seasons.add("spring");
  if (/new year|winter/.test(t)) seasons.add("winter");
  return Array.from(seasons);
}

function normalizeDeal(raw) {
  const title = stripHtml(raw.title || "");
  const affiliateUrl = String(raw.affiliateUrl || "").trim();
  if (!title || !affiliateUrl.startsWith("http")) return null;

  const priceNow = Number(raw.priceNow) > 0 ? Number(raw.priceNow) : 0;
  const priceOld = Number(raw.priceOld) > priceNow ? Number(raw.priceOld) : 0;
  let discountPct = Number(raw.discountPct) > 0 ? Math.round(Number(raw.discountPct)) : 0;
  if (!discountPct && priceNow > 0 && priceOld > priceNow) {
    discountPct = Math.round(((priceOld - priceNow) / priceOld) * 100);
  }

  const category = VALID_CATEGORIES.includes(raw.category)
    ? raw.category
    : inferCategory(`${title} ${raw.summary || ""} ${raw.store || ""}`);

  return {
    id: raw.id ? slugify(raw.id) : slugify(`${raw.store || "deal"}-${title}`),
    title,
    store: stripHtml(raw.store || "Partner Store"),
    network: stripHtml(raw.network || "Affiliate Feed"),
    category,
    regions: parseRegions(raw.regions),
    seasons: inferSeasons(`${title} ${raw.summary || ""}`, raw.seasons),
    currency: String(raw.currency || "$").trim() || "$",
    image: String(raw.image || "").trim(),
    priceNow,
    priceOld,
    discountPct,
    badge: stripHtml(raw.badge || (discountPct >= 40 ? `${discountPct}% Off` : "Daily Drop")),
    isSpotlight: Boolean(raw.isSpotlight),
    verifiedDate: raw.verifiedDate || new Date().toISOString().slice(0, 10),
    expiresText: stripHtml(raw.expiresText || "Today's deal"),
    promoCode: stripHtml(raw.promoCode || ""),
    affiliateUrl,
    summary: stripHtml(raw.summary || title).slice(0, 220),
    editorialNote: stripHtml(
      raw.editorialNote || raw.summary || `Updated deal from ${raw.store || "our partner feed"}.`
    ).slice(0, 420),
    highlights:
      Array.isArray(raw.highlights) && raw.highlights.length
        ? raw.highlights.map(stripHtml).filter(Boolean).slice(0, 4)
        : ["Synced via daily deal feed", "Verify live stock and final price on merchant checkout"]
  };
}

/** 1. Google Sheet CSV Adapter */
async function fetchSheetDeals(csvUrl) {
  if (!csvUrl) return [];
  const res = await fetch(csvUrl, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Google Sheet CSV HTTP ${res.status}`);
  const text = await res.text();
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]);
  const deals = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? "";
    });
    const normalized = normalizeDeal(row);
    if (normalized) deals.push(normalized);
  }
  return deals;
}

/** 2. RSS / Atom Feed Adapter */
async function fetchRssDeals(urlsCsv) {
  const effectiveCsv = urlsCsv === undefined ? DEFAULT_RSS_FEEDS : urlsCsv;
  if (!effectiveCsv) return [];
  const urls = effectiveCsv
    .split(",")
    .map((u) => u.trim())
    .filter((u) => u.startsWith("http"));
  const deals = [];

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "DealsNestBot/1.0 (+https://dealbasket.cv)"
        },
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) {
        console.warn(`RSS feed skipped (${res.status}): ${url}`);
        continue;
      }
      const xml = await res.text();
      const itemBlocks = [
        ...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
        ...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)
      ];

      for (const m of itemBlocks.slice(0, 8)) {
        const block = m[1];
        const title = stripHtml((block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
        const linkMatch =
          block.match(/<link\b[^>]*href=["']([^"']+)["']/i) ||
          block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
        const feedLink = stripHtml((linkMatch || [])[1] || "");
        const descRaw =
          (block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i) ||
            block.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i) ||
            block.match(/<content\b[^>]*>([\s\S]*?)<\/content>/i) ||
            [])[1] || "";

        const embeddedLinks = [...descRaw.matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)].map((x) => x[1]);
        const merchant = detectMerchantFromUrls(embeddedLinks, `${title} ${descRaw}`);
        const targetUrl = (merchant && merchant.url) || feedLink;

        const imgMatch =
          block.match(/<media:(?:content|thumbnail)\b[^>]*url=["']([^"']+)["']/i) ||
          block.match(/<enclosure\b[^>]*url=["']([^"']+)["'][^>]*type=["']image\//i) ||
          descRaw.match(/<img\b[^>]*src=["']([^"']+)["']/i);
        const priceMatch = `${title} ${descRaw}`.match(/\$\s?(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/);
        const pctMatch = `${title} ${descRaw}`.match(/(\d{1,2})%\s*(?:off|discount)/i);

        let storeName = merchant ? merchant.store : "";
        if (!storeName && targetUrl) {
          try {
            const host = new URL(targetUrl).hostname.replace(/^www\./, "").split(".")[0];
            storeName = host.charAt(0).toUpperCase() + host.slice(1);
          } catch {
            storeName = "Partner Store";
          }
        }

        const deal = normalizeDeal({
          title,
          store: storeName,
          network: "Daily Deal Feed",
          regions: merchant ? merchant.regions : ["US"],
          currency: merchant ? merchant.currency : "$",
          priceNow: priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : 0,
          discountPct: pctMatch ? Number(pctMatch[1]) : 0,
          image: imgMatch ? imgMatch[1] : "",
          affiliateUrl: targetUrl,
          summary: stripHtml(descRaw) || title,
          verifiedDate: "Today"
        });
        if (deal) deals.push(deal);
        if (deals.length >= MAX_AUTO_RSS_DEALS) break;
      }
    } catch (err) {
      console.warn(`RSS feed error (${url}): ${err.message}`);
    }
    if (deals.length >= MAX_AUTO_RSS_DEALS) break;
  }
  return deals;
}

/** 3. Impact Publisher Promotions API Adapter */
async function fetchImpactDeals(accountSid, authToken) {
  if (!accountSid || !authToken) return [];
  const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  const res = await fetch(
    `https://api.impact.com/Mediapartners/${encodeURIComponent(accountSid)}/Promotions`,
    {
      headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15000)
    }
  );
  if (!res.ok) throw new Error(`Impact API HTTP ${res.status}`);
  const data = await res.json();
  const promos = Array.isArray(data.Promotions) ? data.Promotions : [];

  return promos
    .map((p) =>
      normalizeDeal({
        id: `impact-${p.Id}`,
        title: p.Headline || p.Description,
        store: p.CampaignName || "Impact Partner",
        network: "Impact",
        regions: ["US", "GLOBAL"],
        promoCode: p.PromoCode || "",
        affiliateUrl: p.TrackingLink || p.Url || "",
        expiresText: p.EndDate ? `Ends ${String(p.EndDate).slice(0, 10)}` : "Active promo",
        summary: p.Description || p.Headline,
        discountPct: Number(p.DiscountPercent) || 0,
        verifiedDate: "Today"
      })
    )
    .filter(Boolean);
}

/** 4. Awin Publisher Promotions API Adapter */
async function fetchAwinDeals(publisherId, apiToken) {
  if (!publisherId || !apiToken) return [];
  const res = await fetch(
    `https://api.awin.com/publisher/${encodeURIComponent(publisherId)}/promotions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        filters: { membership: "joined", regionCodes: ["US", "GB", "CA"], status: "active" },
        pagination: { page: 1, pageSize: 25 }
      }),
      signal: AbortSignal.timeout(15000)
    }
  );
  if (!res.ok) throw new Error(`Awin API HTTP ${res.status}`);
  const data = await res.json();
  const items = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [];

  return items
    .map((p) =>
      normalizeDeal({
        id: `awin-${p.promotionId || slugify(p.title)}`,
        title: p.title || p.description,
        store: (p.advertiser && p.advertiser.name) || "Awin Partner",
        network: "Awin",
        regions: Array.isArray(p.regions && p.regions.list) && p.regions.list.length ? p.regions.list : ["US", "UK"],
        promoCode: (p.voucher && p.voucher.code) || "",
        affiliateUrl: p.urlTracking || p.url || "",
        expiresText: p.endDate ? `Ends ${String(p.endDate).slice(0, 10)}` : "Active offer",
        summary: p.description || p.title,
        verifiedDate: "Today"
      })
    )
    .filter(Boolean);
}

function mergeDeals(incoming, existing) {
  const seenIds = new Set();
  const seenTitles = new Set();
  const merged = [];

  // Preserve curated regional & image-backed deals alongside fresh daily arrivals
  const curatedWithImages = existing.filter((d) => d.image && d.image.startsWith("assets/"));
  const orderedPool = [...incoming, ...curatedWithImages, ...existing];

  for (const d of orderedPool) {
    const normTitle = d.title.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (seenIds.has(d.id) || seenTitles.has(normTitle)) continue;
    seenIds.add(d.id);
    seenTitles.add(normTitle);
    merged.push(d);
    if (merged.length >= MAX_TOTAL_DEALS) break;
  }

  return merged;
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildSitemapXml(deals) {
  const today = new Date().toISOString().slice(0, 10);
  const staticUrls = [
    { loc: `${SITE_ORIGIN}/`, freq: "daily", prio: "1.0" },
    { loc: `${SITE_ORIGIN}/guides.html`, freq: "weekly", prio: "0.9" },
    { loc: `${SITE_ORIGIN}/submit-deal.html`, freq: "monthly", prio: "0.6" },
    { loc: `${SITE_ORIGIN}/about.html`, freq: "monthly", prio: "0.6" },
    { loc: `${SITE_ORIGIN}/affiliate-disclosure.html`, freq: "monthly", prio: "0.5" },
    { loc: `${SITE_ORIGIN}/privacy-policy.html`, freq: "monthly", prio: "0.5" },
    { loc: `${SITE_ORIGIN}/contact.html`, freq: "monthly", prio: "0.5" }
  ];
  const dealUrls = deals.map((d) => ({
    loc: `${SITE_ORIGIN}/deal.html?id=${encodeURIComponent(d.id)}`,
    freq: "daily",
    prio: "0.8"
  }));
  const entries = [...staticUrls, ...dealUrls]
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.freq}</changefreq>
    <priority>${u.prio}</priority>
  </url>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

function resolveFeedImage(imgPath) {
  const fallback = `${SITE_ORIGIN}/assets/img/deals/sony-wh1000xm5-anc.jpg`;
  const raw = String(imgPath || "").trim();
  if (!raw || raw.endsWith(".svg")) return fallback;
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  return `${SITE_ORIGIN}/${raw.replace(/^\/+/, "")}`;
}

function buildRssFeedXml(deals) {
  const pubDate = new Date().toUTCString();
  const items = deals
    .slice(0, 20)
    .map((d) => {
      const link = `${SITE_ORIGIN}/deal.html?id=${encodeURIComponent(d.id)}`;
      const priceText = d.priceNow > 0 ? `${d.currency || "$"}${d.priceNow}` : `${d.discountPct || ""}% Off`;
      const imgUrl = resolveFeedImage(d.image);
      const mimeType = imgUrl.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
      return `    <item>
      <title>${escapeXml(`${d.store}: ${d.title} (${priceText})`)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <category>${escapeXml(d.category)}</category>
      <description>${escapeXml(d.summary)}</description>
      <enclosure url="${escapeXml(imgUrl)}" length="0" type="${mimeType}" />
      <media:content url="${escapeXml(imgUrl)}" medium="image" type="${mimeType}" />
      <pubDate>${pubDate}</pubDate>
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>DealsNest — Daily Curated Deals</title>
    <link>${SITE_ORIGIN}/</link>
    <description>Hand-verified daily price drops, software promos, and retail offers matched by region.</description>
    <language>en-us</language>
    <lastBuildDate>${pubDate}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

async function main() {
  const existing = loadExistingDeals();
  const incoming = [];

  const tasks = [
    ["Google Sheet", () => fetchSheetDeals(process.env.DEALS_SHEET_CSV_URL)],
    ["RSS Feeds", () => fetchRssDeals(process.env.DEALS_RSS_URLS)],
    ["Impact API", () => fetchImpactDeals(process.env.IMPACT_ACCOUNT_SID, process.env.IMPACT_AUTH_TOKEN)],
    ["Awin API", () => fetchAwinDeals(process.env.AWIN_PUBLISHER_ID, process.env.AWIN_API_TOKEN)]
  ];

  for (const [label, runner] of tasks) {
    try {
      const batch = await runner();
      if (batch.length) {
        console.log(`[${label}] fetched ${batch.length} deal(s)`);
        incoming.push(...batch);
      } else {
        console.log(`[${label}] 0 new deals (skipped or not configured)`);
      }
    } catch (err) {
      console.warn(`[${label}] failed non-fatally: ${err.message}`);
    }
  }

  if (!incoming.length) {
    console.log("No new external deals fetched; keeping existing curated deals unchanged.");
    return;
  }

  const finalDeals = mergeDeals(incoming, existing);
  const header = `/**
 * DealsNest Curated Deals Catalog (Auto-synced ${new Date().toISOString().slice(0, 10)})
 * ---------------------------------------------------------------------------
 * Managed via scripts/update-deals.mjs and .github/workflows/update-deals.yml
 */
window.DEALSNEST_DEALS = ${JSON.stringify(finalDeals, null, 2)};
`;
  fs.writeFileSync(DEALS_FILE, header, "utf8");
  fs.writeFileSync(SITEMAP_FILE, buildSitemapXml(finalDeals), "utf8");
  fs.writeFileSync(FEED_FILE, buildRssFeedXml(finalDeals), "utf8");
  console.log(`Updated deals-data.js, sitemap.xml, and feed.xml (${finalDeals.length} total deals).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
