# Cloudflare image CDN (`mnx-images`)

Cloudflare Worker that proxies product photos from Supabase Storage and
caches them at the Cloudflare edge.

## Why

Supabase Storage serves public objects with `Cache-Control: private, no-cache`
and marks them `CF-Cache-Status: DYNAMIC` — nothing is cached. Every product
page view therefore downloads the photos from Supabase again and counts
against the project's monthly egress quota.

With the worker in front:

- The first request for a photo goes Worker → Supabase and gets cached at
  Cloudflare's edge.
- Every later request from that region is served from Cloudflare's cache —
  **zero Supabase egress**.
- Each photo is fetched from Supabase roughly once per edge location, instead
  of once per visitor.
- Photos are cached for 1 year (`immutable`) because uploads get unique
  filenames and are never overwritten.

## One-time deploy

You need a free Cloudflare account.

```powershell
cd cloudflare/mnx-images
npx wrangler login      # opens the browser to authorise
npx wrangler deploy
```

The deploy prints a URL like:

```
https://mnx-images.<your-subdomain>.workers.dev
```

1. **Add it to Vercel** → project `mnx-shop` → Settings → Environment Variables:
   `VITE_IMAGE_CDN` = the URL printed above → Save.
2. **Redeploy the frontend** (push any commit, or Vercel → Deployments → Redeploy).
3. Locally, add the same line to `.env` so `npm run dev` uses it too.

## Testing

After the frontend is redeployed, load the shop and check the Network tab:
photos should load from `mnx-images.<subdomain>.workers.dev`.

Check the worker cache:

```powershell
curl.exe -s -I "https://mnx-images.<your-subdomain>.workers.dev/products/kc-03/mwpk1amg-12a45a37.webp"
```

- First request: `Cf-Cache-Status: MISS`
- Second request: `Cf-Cache-Status: HIT`

## What's proxied

Only `/products/...` paths — i.e. the `product-images/products/` folder in
the Supabase bucket. Everything else returns `404`. Path traversal (`..`) is
rejected. Reads only (`GET`/`HEAD`).

The admin page intentionally keeps using the raw Supabase URLs: it needs the
original `/storage/v1/object/public/product-images/...` shape to recognise
and delete managed uploads. Admin traffic is tiny.

## Without the CDN

If `VITE_IMAGE_CDN` is unset, `productImages()` returns the original Supabase
URLs and the site works exactly as before — the CDN is opt-in and can be
removed by just deleting the env var.

## Optional: custom domain

If you have a domain on Cloudflare, you can attach e.g. `img.yourdomain.com`
instead of the `workers.dev` URL — uncomment the `routes` block in
`wrangler.toml`, then deploy again and use `https://img.yourdomain.com` as
`VITE_IMAGE_CDN`.
