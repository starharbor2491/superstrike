#!/usr/bin/env node
/**
 * SUPERSTRIKE — Automated Sketchfab Map Props Downloader & License Gate
 * Downloads 6 curated CC0/CC-BY/CC-BY-SA Sketchfab GLB map props into
 * gitignored `assets_raw/new_props/` and verifies exact license compliance.
 * Never prints or leaks Sketchfab API tokens.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const RAW_DIR = path.join(ROOT, 'assets_raw', 'new_props');
const ALLOWED_LICENSES = new Set(['cc0', 'by', 'by-sa']);

export const NEW_MAP_PROPS = [
  {
    id: 'prop_cargo_container',
    uid: '979114d6e1754f5591735ef3e5e203d4',
    expectedDimensionsM: { width: 4.8, height: 2.55, depth: 2.4 },
    maxTris: 8000,
    note: 'Corrugated steel maritime shipping container (closed doors, weathered CARGO stencil)',
  },
  {
    id: 'prop_server_rack',
    uid: '01b49d9d1f694ba5b41e4b2b0e10d16e',
    expectedDimensionsM: { width: 0.85, height: 2.15, depth: 1.05 },
    maxTris: 4000,
    note: 'Detailed datacenter server rack cabinet with switches, patch panels & status LEDs',
  },
  {
    id: 'prop_oil_drum',
    uid: '1114e94c3d2b4b41b2568a7d5c18b941',
    expectedDimensionsM: { width: 0.6, height: 0.9, depth: 0.6 },
    maxTris: 4000,
    note: 'Ribbed industrial steel 55-gallon hazard barrel',
  },
  {
    id: 'prop_pallet_crates',
    uid: '2a4411c6956f4adeb7877f03436bb742',
    expectedDimensionsM: { width: 1.25, height: 0.95, depth: 1.15 },
    maxTris: 4000,
    note: 'Wooden cargo pallet with heavy slatted supply crate & steel strapping',
  },
  {
    id: 'prop_sandbags',
    uid: '593800671c8e45eca93b8b7c765c0f77',
    expectedDimensionsM: { width: 2.1, height: 1.02, depth: 0.72 },
    maxTris: 8000,
    note: 'Stacked military burlap sandbag bunker barrier',
  },
  {
    id: 'prop_security_terminal',
    uid: '28c67457f2ef4973a0bbc8b667bb183f',
    expectedDimensionsM: { width: 1.35, height: 1.3, depth: 0.85 },
    maxTris: 8000,
    note: 'High-tech dual-display tactical security console / desk terminal',
  },
];

const TOKEN =
  process.env.SKETCHFAB_API_TOKEN_RAW ||
  process.env.SKETCHFAB_API_TOKEN_REAL ||
  process.env.SKETCHFAB_API_TOKEN ||
  '';

if (!TOKEN) {
  console.error('ERROR: Missing Sketchfab API token in environment.');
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
  fs.mkdirSync(RAW_DIR, { recursive: true });

  const me = await fetchJson('https://api.sketchfab.com/v3/me');
  console.log(`Authenticated Sketchfab user: ${me.username} (${me.account})`);

  const results = [];
  for (const prop of NEW_MAP_PROPS) {
    if (onlyFilter && !onlyFilter.has(prop.id)) continue;

    const outDir = path.join(RAW_DIR, prop.id);
    const glbPath = path.join(outDir, 'raw.glb');
    const metaPath = path.join(outDir, 'meta.json');

    if (fs.existsSync(glbPath) && fs.existsSync(metaPath) && fs.statSync(glbPath).size > 1024) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (meta.uid === prop.uid) {
        console.log(
          `[CACHED] ${prop.id.padEnd(24)} (${(fs.statSync(glbPath).size / 1024).toFixed(0)} KB) — ${meta.licenseLabel} | ${meta.title}`,
        );
        results.push({ id: prop.id, status: 'cached', glbPath });
        continue;
      }
    }

    const detail = await fetchJson(`https://api.sketchfab.com/v3/models/${prop.uid}`);
    const licSlug = detail.license?.slug;
    if (!detail.isDownloadable) {
      throw new Error(`Prop ${prop.id} (${prop.uid}) is NOT downloadable!`);
    }
    if (!ALLOWED_LICENSES.has(licSlug)) {
      throw new Error(`License policy violation on ${prop.id}: got '${licSlug}', allowed: cc0, by, by-sa`);
    }

    const dl = await fetchJson(`https://api.sketchfab.com/v3/models/${prop.uid}/download`);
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
      throw new Error(`No glb or gltf download URL available for ${prop.id}`);
    }

    const meta = {
      id: prop.id,
      uid: prop.uid,
      title: detail.name,
      author: detail.user?.displayName || detail.user?.username || 'Unknown',
      authorUsername: detail.user?.username || 'Unknown',
      url: detail.viewerUrl || `https://sketchfab.com/3d-models/${prop.uid}`,
      license: licSlug === 'cc0' ? 'CC0' : licSlug === 'by-sa' ? 'CC-BY-SA' : 'CC-BY',
      licenseSlug: licSlug,
      licenseLabel: detail.license?.label || licSlug,
      faceCount: detail.faceCount,
      vertexCount: detail.vertexCount,
      sourceFormat,
      rawBytes: savedBytes,
      downloadedAt: new Date().toISOString(),
    };
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    console.log(
      `[OK] ${prop.id.padEnd(24)} | ${meta.license.padEnd(8)} | ${(savedBytes / 1024 / 1024).toFixed(2)} MB | faces=${detail.faceCount} | ${detail.name} (by ${meta.author})`,
    );
    results.push({ id: prop.id, status: 'downloaded', glbPath, bytes: savedBytes });
    await sleep(1800);
  }

  console.log(`\nDownload complete: ${results.length} map props staged in assets_raw/new_props/.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
