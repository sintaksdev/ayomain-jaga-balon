// Cloudflare Worker for play.sintaks.dev — paste into the Workers dashboard or
// deploy with wrangler. Proxies the game from the shared cdn.sintaks.dev bucket
// on IDCloudHost S3.
//
// Notes:
// - is3.cloudhost.id is Ceph RGW with no wildcard DNS, so virtual-host-style
//   URLs (<bucket>.is3.cloudhost.id) do not resolve. Path-style is required.
// - Cloudflare Workers cannot be relied on to override the Host header, and
//   with path-style URLs no override is needed at all.
// - The bucket grants public read only under the play-sintaksdev/ prefix
//   (scripts/bucket-policy.json).
export default {
  async fetch(request) {
    const url = new URL(request.url);
    let path = url.pathname;
    if (path === "/") {
      path = "/index.html";
    }

    const targetUrl = `https://is3.cloudhost.id/cdn.sintaks.dev/play-sintaksdev${path}${url.search}`;

    return fetch(targetUrl, {
      method: request.method,
      redirect: "follow",
      cf: {
        // Cache at the edge using the origin's cache-control headers: hashed
        // assets are immutable for a year, index.html stays always fresh.
        cacheEverything: true,
      },
    });
  },
};
