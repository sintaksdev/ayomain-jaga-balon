import { execFile, execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const endpoint = process.env.S3_ENDPOINT ?? "https://is3.cloudhost.id";
const region = process.env.S3_REGION ?? "ap-southeast-3";
const profile = process.env.S3_PROFILE ?? "sintaks";
const bucket = process.env.S3_BUCKET ?? "cdn.sintaks.dev";
const prefix = process.env.S3_PREFIX ?? "play-sintaksdev";
const dryRun = process.env.DEPLOY_DRY_RUN === "1";
// is3 throttles under load, so the concurrency default is deliberately low;
// tune with S3_UPLOAD_CONCURRENCY (a higher value caused hung connections).
const concurrency = Math.max(1, Number(process.env.S3_UPLOAD_CONCURRENCY ?? 4));
const uploadTimeoutMs = Math.max(5_000, Number(process.env.S3_UPLOAD_TIMEOUT_MS ?? 60_000));
const uploadRetries = Math.max(0, Number(process.env.S3_UPLOAD_RETRIES ?? 3));

// is3.cloudhost.id rejects aws-chunked trailer uploads (HTTP 411
// MissingContentLength); without a required checksum the CLI sends plain
// Content-Length requests the endpoint accepts.
process.env.AWS_REQUEST_CHECKSUM_CALCULATION ??= "when_required";

if (!existsSync("dist/index.html")) {
  console.error("dist/index.html is missing. Run `npm run build` before deploying.");
  process.exit(1);
}

// The Cloudflare worker transparently proxies play.sintaks.dev onto the
// bucket prefix, so the game is effectively served from the domain root and
// the build must use the default `/` base — subpath builds would reference
// assets at paths the worker never sees.
const indexHtml = readFileSync("dist/index.html", "utf8");
if (!indexHtml.includes('src="/assets/') || indexHtml.includes("ayomain-jaga-balon")) {
  console.error("dist/index.html was not built with the default `/` base. Rebuild with plain `npm run build` (no VITE_BASE) — npm run deploy does this for you.");
  process.exit(1);
}

const baseArgs = ["--profile", profile, "--endpoint-url", endpoint, "--region", region];

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
};
const contentTypeOf = (file) => contentTypes[file.slice(file.lastIndexOf("."))];

// Vite emits hashed assets flat in dist/assets as `<name>-<hash>.<ext>`; only
// those are safe to cache immutably. Public-dir copies (audio/illustrations)
// are not content-hashed, so they keep the sync defaults.
const hashedAsset = /^[^/]+-[A-Za-z0-9_-]{8}\.(js|css|woff2)$/;
const immutableAssets = readdirSync("dist/assets")
  .filter((entry) => hashedAsset.test(entry) && statSync(join("dist/assets", entry)).isFile())
  .map((entry) => ({ key: `${prefix}/assets/${entry}`, file: join("dist/assets", entry) }));

// Header-sensitive re-upload targets. index.html must never be cached: a stale
// copy would pin returning players to an old release even though every asset
// it references is content-hashed. The REST endpoint has no website-index
// behavior, so the folder path needs explicit alias objects: `prefix/` for the
// trailing-slash URL and `prefix` for the bare one (both are distinct keys and
// can coexist with the prefix).
const html = { file: "dist/index.html", cacheControl: "no-cache, no-store, must-revalidate", contentType: "text/html; charset=utf-8" };
const targets = [
  { key: `${prefix}/index.html`, ...html },
  { key: `${prefix}/`, ...html },
  { key: prefix, ...html },
  ...immutableAssets.map((target) => ({ ...target, cacheControl: "public, max-age=31536000, immutable" })),
];

// Upload one object with explicit cache/content headers, bounded time, and
// backoff retries: is3 can stall connections under concurrency, so a hung
// request must fail (and retry) instead of blocking a worker forever.
const upload = async ({ key, file, cacheControl, contentType }) => {
  const args = [
    "s3api",
    "put-object",
    "--bucket",
    bucket,
    "--key",
    key,
    "--body",
    file,
    ...baseArgs,
    "--cache-control",
    cacheControl,
  ];
  const type = contentType ?? contentTypeOf(file);
  if (type) args.push("--content-type", type);

  let lastError = null;
  for (let attempt = 0; attempt <= uploadRetries; attempt += 1) {
    try {
      await execFileAsync("aws", args, { timeout: uploadTimeoutMs });
      return;
    } catch (err) {
      lastError = err;
      if (attempt < uploadRetries) {
        const backoffMs = 1_000 * 2 ** attempt;
        console.warn(`retry ${attempt + 1}/${uploadRetries} in ${backoffMs / 1000}s: s3://${bucket}/${key}`);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }
  throw lastError;
};

// Parallel put-object worker: each worker claims targets by index stride so no
// two workers ever upload the same key, and failures are collected instead of
// aborting the whole pool.
const failed = [];
let nextIndex = 0;

async function worker() {
  while (true) {
    const index = nextIndex++;
    if (index >= targets.length) return;
    const target = targets[index];
    if (dryRun) {
      console.log(`$ aws s3api put-object --bucket ${bucket} --key ${target.key} --cache-control "${target.cacheControl}" ...`);
      continue;
    }
    try {
      await upload(target);
    } catch {
      failed.push(target.key);
    }
  }
}

const start = Date.now();

// sync is scoped to the prefix, so --delete only ever removes objects under
// `prefix/` — everything else in the shared cdn bucket is untouched.
console.log(`$ aws s3 sync dist s3://${bucket}/${prefix} --delete`);
if (!dryRun) execFileSync("aws", ["s3", "sync", "dist", `s3://${bucket}/${prefix}`, "--delete", ...baseArgs], { stdio: "inherit" });

await Promise.all(Array.from({ length: concurrency }, () => worker()));

if (failed.length > 0) {
  console.error(`Upload failed for ${failed.length} object(s):`);
  for (const key of failed) console.error(`  s3://${bucket}/${key}`);
  process.exit(1);
}

console.log(
  `${dryRun ? "Dry run complete" : "Deployed"}: ${bucket}/${prefix} · ${immutableAssets.length} immutable assets + index.html cache headers in ${Math.round((Date.now() - start) / 1000)}s`,
);
