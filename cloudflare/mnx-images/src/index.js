/**
 * MNX image CDN — a Cloudflare Worker sitting in front of the public
 * Supabase Storage bucket.
 *
 * Why: Supabase Storage answers public objects with
 * `Cache-Control: private, no-cache` and does not cache them on its own
 * CDN (CF-Cache-Status: DYNAMIC), so every single page view pulls the
 * bytes from Supabase again and counts against the project's egress quota.
 *
 * This worker caches each object at the Cloudflare edge on first request
 * and serves every later request from cache — Supabase is only hit on a
 * cache miss (roughly once per object, per Cloudflare data centre).
 *
 * URL shape (worker):
 *   https://<worker-host>/products/<product-id>/<file>
 * Upstream (Supabase):
 *   https://<project>.supabase.co/storage/v1/object/public/product-images/products/<product-id>/<file>
 *
 * Only /products/ is proxied — nothing else in the Supabase project is
 * reachable through this worker.
 */

const SUPABASE_ORIGIN = "https://dqzesapzqvouodrggjja.supabase.co";
const BUCKET_PATH = "/storage/v1/object/public/product-images";

// Uploads get unique, never-overwritten filenames (stamp + random id) and
// are never edited in place, so a year / immutable is safe.
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

export default {
    async fetch(request, env, ctx) {
        if (request.method !== "GET" && request.method !== "HEAD") {
            return new Response("Method Not Allowed", {
                status: 405,
                headers: { Allow: "GET, HEAD" },
            });
        }

        const url = new URL(request.url);
        let path;
        try {
            path = decodeURIComponent(url.pathname);
        } catch {
            return new Response("Bad Request", { status: 400 });
        }

        // Expose only the product-photo folder, and never allow path traversal.
        if (!path.startsWith("/products/") ||
            path.includes("..") ||
            path.includes("\\")
        ) {
            return new Response("Not Found", { status: 404 });
        }

        const cache = caches.default;
        // Canonical cache key: origin + decoded path, no query string.
        const cacheKey = new Request(`${url.origin}${path}`, { method: "GET" });

        const hit = await cache.match(cacheKey);
        if (hit) {
            const cached = new Response(hit.body, hit);
            cached.headers.set("X-Cache", "HIT");
            return cached;
        }
        let upstream;
        try {
            upstream = await fetch(`${SUPABASE_ORIGIN}${BUCKET_PATH}${path}`, {
                method: "GET",
                headers: { Accept: "image/*,*/*;q=0.8" },
            });
        } catch {
            return new Response("Upstream unavailable", { status: 502 });
        }

        if (!upstream.ok) {
            // Don't let a missing file or a transient failure poison the cache.
            return new Response(upstream.body, {
                status: upstream.status,
                headers: { "Cache-Control": "no-store" },
            });
        }

        const headers = new Headers();
        for (const name of[
                "content-type",
                "content-length",
                "etag",
                "last-modified",
            ]) {
            const value = upstream.headers.get(name);
            if (value) headers.set(name, value);
        }
        headers.set("Cache-Control", IMMUTABLE_CACHE);
        headers.set("Access-Control-Allow-Origin", "*");
        headers.set("X-Cache", "MISS");
        const response = new Response(upstream.body, {
            status: upstream.status,
            headers,
        });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
    },
};