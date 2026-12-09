/**
 * Srinest Site & Affiliate Configuration
 * ---------------------------------------------------------------------------
 * Update these values before deploying or applying to affiliate networks.
 */
window.SRINEST_CONFIG = {
  brandName: "Srinest",
  tagline: "Curated Daily Deals, Verified Discounts & Smart Buying Guides",
  // Automatically uses your current GitHub Pages or custom domain URL; override once you connect your custom domain (e.g., "https://srinest.com")
  siteUrl: (typeof window !== "undefined" && window.location && window.location.origin && window.location.origin !== "null") ? window.location.origin : "https://srinest.com",
  contactEmail: "deals@srinest.com",
  lastUpdated: "December 2026",

  /**
   * Optional One-Line Auto-Monetization (recommended when starting out)
   * Once approved by Skimlinks or Sovrn Commerce, paste your script URL or key below
   * to automatically convert outbound merchant links into tracked affiliate links.
   */
  monetization: {
    skimlinksScriptUrl: "", // e.g., "https://s.skimresources.com/js/YOUR_SITE_ID.skimlinks.js"
    sovrnApiKey: "",        // e.g., "YOUR_SOVRN_API_KEY"
  },

  /**
   * Optional Free Form Endpoint (e.g., Formspree or Web3Forms)
   * Leave empty to use built-in local confirmation + mailto fallback.
   */
  forms: {
    newsletterEndpoint: "", // e.g., "https://formspree.io/f/your-id"
    contactEndpoint: "",    // e.g., "https://formspree.io/f/your-id"
  }
};
