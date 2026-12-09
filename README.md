# Srinest — Curated Deals & Affiliate Website

Srinest is a zero-build static web application (`HTML5 + CSS3 + Vanilla JS`) built for fast loading, SEO visibility, and affiliate network compliance (**Impact, Awin, CJ Affiliate, Rakuten, eBay Partner Network, Skimlinks, Sovrn Commerce, PartnerStack, and Amazon**).

---

## 1. Host Free on GitHub Pages (And Connect a Custom Domain Later)

All asset and page links in Srinest are relative, so the site works seamlessly both on `https://<your-username>.github.io/srinest/` and when you switch to a custom domain like `https://srinest.com`.

### Step A: Upload to GitHub (No Git CLI Required)
1. Sign in to [https://github.com](https://github.com) and click **New repository** (top-right `+` icon).
2. Name the repository **`srinest`**, keep it **Public** (free GitHub Pages requires a public repo on the free plan), and click **Create repository**.
3. On the new repository page, click **uploading an existing file**.
4. Open `C:\Users\srinu\.gemini\antigravity\scratch\srinest` in File Explorer, select **all files and folders inside it** (`index.html`, `about.html`, `assets/`, `.nojekyll`, etc. — **not** the outer `srinest` folder itself), drag them into GitHub, and click **Commit changes**.
   *(Tip: Check that the `assets` folder and `.nojekyll` file are visible at the top level of the repo.)*

### Step B: Enable GitHub Pages
1. In your repository, go to **Settings** -> **Pages** (in the left sidebar).
2. Under **Build and deployment** -> **Source**, choose **Deploy from a branch**.
3. Select branch **`main`** and folder **`/ (root)`**, then click **Save**.
4. Wait ~1–2 minutes and refresh the **Pages** settings page—your live URL (`https://<your-username>.github.io/srinest/`) will appear at the top.

### Step C: Connect Your Actual Domain Later
1. Buy your domain (from Cloudflare Registrar, Namecheap, Porkbun, etc.).
2. At your domain registrar's DNS settings:
   * Add four **A** records for `@` (apex domain) pointing to GitHub Pages IPs:
     * `185.199.108.153`
     * `185.199.109.153`
     * `185.199.110.153`
     * `185.199.111.153`
   * Add a **CNAME** record for `www` pointing to `<your-username>.github.io`.
3. In your GitHub repo -> **Settings** -> **Pages** -> **Custom domain**, enter your domain (e.g., `srinest.com`) and click **Save**, then check **Enforce HTTPS**.
4. Update your custom domain inside `index.html` (`<link rel="canonical">` and JSON-LD), `sitemap.xml`, and `robots.txt` so Google indexes your new domain.

---

## 2. Monetizing & Applying to Affiliate Programs

1. **Apply in smart order:**
   * **Day 1:** **Skimlinks** or **Sovrn Commerce** (broad aggregator approval across thousands of merchants), **Impact**, **Awin**, and **eBay Partner Network**.
   * **Once you have steady traffic:** **CJ Affiliate** and **Rakuten Advertising**.
2. **One-line auto-monetization:** Once approved by Skimlinks, paste your script URL into `assets/js/site-config.js` (`skimlinksScriptUrl`), or replace individual `affiliateUrl` fields in `assets/js/deals-data.js` with your direct tracking links.
3. **Keep deals fresh:** Update `assets/js/deals-data.js` regularly so visitors and affiliate reviewers always see live pricing.
