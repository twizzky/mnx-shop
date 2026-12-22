const CURRENCY = import.meta.env.VITE_CURRENCY || '$';
// Word-style currency codes (DA, USD, EUR...) read better as a suffix
// with no decimals ("8,500 DA"); symbol currencies ($, €, £) read
// better as a prefix with cents ("$8.50"). Detected automatically so
// this keeps working whatever VITE_CURRENCY is set to.
const IS_WORD_CURRENCY = /^[A-Za-z]+$/.test(CURRENCY);

/** Formats a number as a price string using the configured currency. */
export function fmt(amount) {
  const decimals = IS_WORD_CURRENCY ? 0 : 2;
  const value = Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return IS_WORD_CURRENCY ? `${value} ${CURRENCY}` : `${CURRENCY}${value}`;
}

/** Builds a placeholder product image URL for a given seed/width. */
export function imgUrl(seed, width = 600) {
  return `https://picsum.photos/seed/${seed}/${width}/${width}`;
}

const IMAGE_CDN = (import.meta.env.VITE_IMAGE_CDN || '').replace(/\/+$/, '');
const STORAGE_MARKER = '/storage/v1/object/public/product-images/';

/**
 * Rewrites a Supabase Storage public URL to the Cloudflare image CDN
 * (`VITE_IMAGE_CDN`) when configured, so photos are served from Cloudflare's
 * cache instead of billing Supabase egress. Any other URL (external hosts,
 * placeholders) — and everything when the env var is unset — passes through
 * untouched, so the site works with or without the CDN.
 *
 * Admin-only URLs are deliberately left as Supabase URLs: the admin page
 * needs the original URL to recognise and delete managed uploads.
 */
export function cdnImageUrl(url) {
  if (!IMAGE_CDN || typeof url !== 'string') return url;
  const at = url.indexOf(STORAGE_MARKER);
  if (at === -1) return url;
  return `${IMAGE_CDN}/${url.slice(at + STORAGE_MARKER.length)}`;
}

/**
 * Returns the list of real image URLs for a product (uploaded to Supabase
 * Storage or hosted anywhere else), falling back to placeholder images
 * generated from the product's `seed` if no real images are set yet.
 *
 * Checked in order:
 *   1. product.image_urls — a JSON array of URLs (product gallery)
 *   2. product.image_url  — a single URL (main product photo only)
 *   3. placeholder images generated from product.seed
 */
export function productImages(product, width = 800) {
  if (Array.isArray(product.image_urls) && product.image_urls.length) {
    return product.image_urls.map(cdnImageUrl);
  }
  if (product.image_url) {
    return [cdnImageUrl(product.image_url)];
  }
  return [imgUrl(product.seed, width), imgUrl(`${product.seed}-b`, width), imgUrl(`${product.seed}-c`, width)];
}
