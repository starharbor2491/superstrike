#!/usr/bin/env node
/**
 * SUPERSTRIKE — Automated Sketchfab Asset Downloader & License Gate
 * Downloads curated CC0/CC-BY GLB models from Sketchfab Data API v3 into
 * gitignored `assets_raw/` and validates exact license compliance before saving.
 * Never commits raw unedited assets to `public/assets/`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CATALOG_PATH = path.join(ROOT, 'scripts/assets/catalog.json');
const RAW_DIR = path.join(ROOT, 'assets_raw');
const ALLOWED_LICENSES = new Set(['cc0', 'by']);

const TOKEN =
  process.env.SKETCHFAB_API_TOKEN_RAW ||
  process.env.SKETCHFAB_API_TOKEN_REAL ||
  process.env.SKETCHFAB_API_TOKEN ||
  '';

if (!TOKEN) {
  console.error('ERROR: Missing SKETCHFAB_API_TOKEN_RAW in environment.');
  process.exit(1);
}

const headers = { Authorization: `Token ${TOKEN}` };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url, attempt = 0) {
  const res = await fetch(url, { headers });
  if (res.status === 429 && attempt < 6) {
    const retryAfter = Number(res.headers.get('retry-after') || '0');
    const waitMs = Math.max(retryAfter * 1000, 12000 * (attempt + 1));
    console.log(`  [429 rate-limit] waiting ${(waitMs / 1000).toFixed(0)}s before retry ${attempt + 1}...`);
    await sleep(waitMs);
    return fetchJson(url, attempt + 1);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} on ${url}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

async function downloadFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Download failed HTTP ${res.status} for ${destPath}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

async function main() {
  const onlyFilter = process.argv[2] ? new Set(process.argv.slice(2)) : null;
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  fs.mkdirSync(RAW_DIR, { recursive: true });

  // Verify token first
  const me = await fetchJson('https://api.sketchfab.com/v3/me');
  console.log(`Authenticated Sketchfab user: ${me.username} (${me.account})`);

  const results = [];
  for (const asset of catalog.assets) {
    if (onlyFilter && !onlyFilter.has(asset.id)) continue;

    const outDir = path.join(RAW_DIR, asset.category, asset.id);
    const glbPath = path.join(outDir, 'raw.glb');
    const metaPath = path.join(outDir, 'meta.json');

    if (fs.existsSync(glbPath) && fs.existsSync(metaPath) && fs.statSync(glbPath).size > 1024) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      console.log(`[CACHED] ${asset.id} (${(fs.statSync(glbPath).size / 1024).toFixed(0)} KB) — ${meta.licenseLabel}`);
      results.push({ id: asset.id, status: 'cached', glbPath });
      continue;
    }

    // 1. Live license verification against Sketchfab API
    const detail = await fetchJson(`https://api.sketchfab.com/v3/models/${asset.uid}`);
    const licSlug = detail.license?.slug;
    if (!detail.isDownloadable) {
      throw new Error(`Asset ${asset.id} (${asset.uid}) is NOT downloadable!`);
    }
    if (!ALLOWED_LICENSES.has(licSlug)) {
      throw new Error(`License policy violation on ${asset.id}: got '${licSlug}', allowed: cc0, by`);
    }

    // 2. Request signed download URLs (prefer GLB, fallback to GLTF zip)
    const dl = await fetchJson(`https://api.sketchfab.com/v3/models/${asset.uid}/download`);
    fs.mkdirSync(outDir, { recursive: true });

    let savedBytes = 0;
    let sourceFormat = 'glb';
    if (dl.glb?.url) {
      savedBytes = await downloadFile(dl.glb.url, glbPath);
    } else if (dl.gltf?.url) {
      sourceFormat = 'gltf_zip';
      const zipPath = path.join(outDir, 'raw_gltf.zip');
      savedBytes = await downloadFile(dl.gltf.url, zipPath);
      execFileSync('unzip', ['-o', '-q', zipPath, '-d', path.join(outDir, 'gltf_unpacked')]);
    } else {
      throw new Error(`No glb or gltf download URL available for ${asset.id}`);
    }

    const meta = {
      id: asset.id,
      uid: asset.uid,
      category: asset.category,
      title: detail.name,
      author: detail.user?.displayName || detail.user?.username || asset.author,
      authorUsername: detail.user?.username || asset.author,
      viewerUrl: detail.viewerUrl || asset.url,
      licenseSlug: licSlug,
      licenseLabel: detail.license?.label || asset.license,
      faceCount: detail.faceCount,
      vertexCount: detail.vertexCount,
      animationCount: detail.animationCount,
      sourceFormat,
      rawBytes: savedBytes,
      downloadedAt: new Date().toISOString(),
    };
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    console.log(
      `[OK] ${asset.id.padEnd(20)} | ${licSlug.toUpperCase()} | ${(savedBytes / 1024 / 1024).toFixed(2)} MB | faces=${detail.faceCount} | ${detail.name}`,
    );
    results.push({ id: asset.id, status: 'downloaded', glbPath, bytes: savedBytes });
    await sleep(2200);
  }

  console.log(`\nDownload complete: ${results.length} assets verified & staged in assets_raw/.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
