#!/usr/bin/env node
/**
 * SUPERSTRIKE — Sketchfab Optics Search & Curated Downloader
 * Searches Sketchfab Data API v3 for downloadable CC0 / CC-BY / CC-BY-SA tactical optics,
 * verifies live licenses, and stages raw GLBs into gitignored `assets_raw/optics/<id>/`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const RAW_OPTICS_DIR = path.join(ROOT, 'assets_raw', 'optics');
const ALLOWED_LICENSES = new Set(['cc0', 'by', 'by-sa']);

const TOKEN =
  process.env.SKETCHFAB_API_TOKEN_RAW ||
  process.env.SKETCHFAB_API_TOKEN_REAL ||
  process.env.SKETCHFAB_API_TOKEN ||
  '';

if (!TOKEN) {
  console.error('ERROR: Missing SKETCHFAB_API_TOKEN_RAW / SKETCHFAB_API_TOKEN_REAL in environment.');
  process.exit(1);
}

const headers = { Authorization: `Token ${TOKEN}` };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Curated target optic slots — verified CC-BY Sketchfab models with authentic rail mounts & PBR textures
export const CURATED_OPTICS = [
  {
    id: 'optic_holo',
    uid: '85bafd78f4ca4b8c85d8cc63637cd37d',
    targetLengthM: 0.095,
    note: 'EOTech XPS2-1 holographic scope (by 3DGunsmith)',
  },
  {
    id: 'optic_red_dot',
    uid: 'ba4d5b384e3a4f7f9706fe23e727282d',
    targetLengthM: 0.078,
    note: 'Aim Point Pro Red Dot Sight (by Armored Wave)',
  },
  {
    id: 'optic_reflex',
    uid: 'a099c1db8ceb457aa5d1a44e967cb941',
    targetLengthM: 0.056,
    note: 'Sig Sauer Romeo3 Reflex Sight (by eNse7en)',
  },
  {
    id: 'optic_acog',
    uid: '4675fc83ccc54c018d4d03ee1709e8f5',
    targetLengthM: 0.148,
    note: 'Advanced Combat Optical Gunsight / Trijicon ACOG (by Argentavisss)',
  },
  {
    id: 'optic_lpvo',
    uid: '26e4c0fa752b4f3c9d6db7e78f01d343',
    targetLengthM: 0.265,
    note: 'Sight Vortex Crossfire II 1-4x24 LPVO w/ cantilever mount (by 3dYaroslav)',
  },
  {
    id: 'optic_sniper',
    uid: '7c5b53c1964343bdb25c26c6c00a57fd',
    targetLengthM: 0.315,
    note: 'Tactical Sniper Scope w/ turrets, rings & angled sunshade (by Arbuzz747)',
  },
];

const SEARCH_QUERIES = {
  optic_holo: [
    'eotech holographic sight',
    'eotech exps3',
    'holographic sight weapon',
    'eotech 552',
    'holo sight picatinny',
  ],
  optic_red_dot: [
    'aimpoint t1 red dot',
    'aimpoint micro red dot',
    'aimpoint compm4',
    'red dot sight scope',
    'micro red dot picatinny',
  ],
  optic_reflex: [
    'trijicon rmr reflex sight',
    'reflex sight red dot',
    'coyote sight reflex',
    'kobra reflex sight',
    'open reflex sight optic',
  ],
  optic_acog: [
    'trijicon acog scope',
    'acog sight weapon',
    'elcan specter scope',
    'acog 4x32',
    'tactical compact scope acog',
  ],
  optic_lpvo: [
    'lpvo scope rifle',
    'vortex razor scope',
    'variable rifle scope mount',
    'tactical rifle scope mount',
    '1-6x scope',
  ],
  optic_sniper: [
    'sniper scope rifle',
    'sniper rifle scope',
    'leupold sniper scope',
    'tactical scope rings',
    'nightforce scope',
  ],
};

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

function normalizeLicenseSlug(licenseObj) {
  if (!licenseObj) return '';
  if (licenseObj.slug) return String(licenseObj.slug).toLowerCase();
  const label = String(licenseObj.label || '').toLowerCase();
  if (label.includes('cc0') || label.includes('public domain')) return 'cc0';
  if (label.includes('noncommercial') || label.includes('noderiv')) return 'disallowed';
  if (label.includes('attribution-sharealike') || label.includes('sharealike')) return 'by-sa';
  if (label === 'cc attribution' || label === 'attribution') return 'by';
  return '';
}

async function runSearch(slotFilter = null) {
  const me = await fetchJson('https://api.sketchfab.com/v3/me');
  console.log(`Authenticated Sketchfab user: ${me.username} (${me.account})`);

  const allResults = {};
  for (const [slot, queries] of Object.entries(SEARCH_QUERIES)) {
    if (slotFilter && !slotFilter.has(slot)) continue;
    const byUid = new Map();
    console.log(`\n=== Searching ${slot} ===`);
    for (const q of queries) {
      const params = new URLSearchParams({
        type: 'models',
        downloadable: 'true',
        archives_flavours: 'false',
        q,
        count: '24',
      });
      const url = `https://api.sketchfab.com/v3/search?${params.toString()}`;
      const data = await fetchJson(url);
      for (const m of data.results || []) {
        const licSlug = normalizeLicenseSlug(m.license);
        if (!ALLOWED_LICENSES.has(licSlug)) continue;
        if (!m.isDownloadable) continue;
        const faces = Number(m.faceCount || 0);
        if (faces < 200 || faces > 250000) continue;
        if (!byUid.has(m.uid)) {
          byUid.set(m.uid, {
            uid: m.uid,
            name: m.name,
            author: m.user?.displayName || m.user?.username || 'unknown',
            username: m.user?.username || 'unknown',
            licenseSlug: licSlug,
            licenseLabel: m.license?.label || licSlug,
            faceCount: faces,
            vertexCount: Number(m.vertexCount || 0),
            likeCount: Number(m.likeCount || 0),
            viewCount: Number(m.viewCount || 0),
            isAgeRestricted: Boolean(m.isAgeRestricted),
            viewerUrl: m.viewerUrl,
            matchedQuery: q,
            tags: (m.tags || []).map((t) => t.name).slice(0, 8),
          });
        }
      }
      await sleep(300);
    }

    // Score candidates: prefer cc0/by over by-sa, sweet-spot faceCount (1k..60k), higher likes
    const ranked = Array.from(byUid.values()).sort((a, b) => {
      const licScore = (s) => (s === 'cc0' ? 30 : s === 'by' ? 25 : 10);
      const faceScore = (f) => (f >= 1000 && f <= 60000 ? 20 : f >= 500 && f <= 120000 ? 10 : 0);
      const sa = licScore(a.licenseSlug) + faceScore(a.faceCount) + Math.min(30, a.likeCount * 0.5);
      const sb = licScore(b.licenseSlug) + faceScore(b.faceCount) + Math.min(30, b.likeCount * 0.5);
      return sb - sa;
    });

    allResults[slot] = ranked;
    for (const c of ranked.slice(0, 12)) {
      console.log(
        `  [${c.licenseSlug.padEnd(5)}] ${c.uid} | faces=${String(c.faceCount).padStart(6)} | likes=${String(c.likeCount).padStart(3)} | ${c.name} (by ${c.author})`,
      );
    }
  }

  fs.mkdirSync(RAW_OPTICS_DIR, { recursive: true });
  const outPath = path.join(RAW_OPTICS_DIR, 'search_candidates.json');
  fs.writeFileSync(outPath, JSON.stringify(allResults, null, 2));
  console.log(`\nSaved search candidates to ${outPath}`);
}

async function downloadSingle(id, uid, targetLengthM = null, subdir = '') {
  const outDir = subdir
    ? path.join(RAW_OPTICS_DIR, subdir, id)
    : path.join(RAW_OPTICS_DIR, id);
  const glbPath = path.join(outDir, 'raw.glb');
  const metaPath = path.join(outDir, 'meta.json');

  if (fs.existsSync(glbPath) && fs.existsSync(metaPath) && fs.statSync(glbPath).size > 1024) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.uid === uid) {
      console.log(`[CACHED] ${id} (${uid}, ${(fs.statSync(glbPath).size / 1024).toFixed(0)} KB) — ${meta.licenseLabel}`);
      return { id, status: 'cached', glbPath, meta };
    }
  }

  const detail = await fetchJson(`https://api.sketchfab.com/v3/models/${uid}`);
  const licSlug = detail.license?.slug || '';
  if (!detail.isDownloadable) {
    throw new Error(`Optic ${id} (${uid}) is NOT downloadable!`);
  }
  if (!ALLOWED_LICENSES.has(licSlug)) {
    throw new Error(`License policy violation on ${id}: got '${licSlug}', allowed: cc0, by, by-sa`);
  }

  const dl = await fetchJson(`https://api.sketchfab.com/v3/models/${uid}/download`);
  fs.mkdirSync(outDir, { recursive: true });

  let savedBytes = 0;
  let sourceFormat = 'glb';
  let actualPath = glbPath;

  if (dl.glb?.url) {
    savedBytes = await downloadFile(dl.glb.url, glbPath);
  } else if (dl.gltf?.url) {
    sourceFormat = 'gltf_zip';
    const zipPath = path.join(outDir, 'raw_gltf.zip');
    savedBytes = await downloadFile(dl.gltf.url, zipPath);
    const unpackDir = path.join(outDir, 'gltf_unpacked');
    fs.mkdirSync(unpackDir, { recursive: true });
    execFileSync('unzip', ['-o', '-q', zipPath, '-d', unpackDir]);
    actualPath = path.join(unpackDir, 'scene.gltf');
  } else {
    throw new Error(`No glb or gltf download URL available for ${id} (${uid})`);
  }

  const meta = {
    id,
    uid,
    category: 'optic',
    targetLengthM,
    title: detail.name,
    author: detail.user?.displayName || detail.user?.username || 'unknown',
    authorUsername: detail.user?.username || 'unknown',
    viewerUrl: detail.viewerUrl || `https://sketchfab.com/3d-models/${uid}`,
    licenseSlug: licSlug,
    licenseLabel: detail.license?.label || licSlug.toUpperCase(),
    faceCount: detail.faceCount,
    vertexCount: detail.vertexCount,
    sourceFormat,
    rawFile: path.relative(outDir, actualPath),
    rawBytes: savedBytes,
    downloadedAt: new Date().toISOString(),
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  console.log(
    `[OK] ${id.padEnd(16)} | ${licSlug.toUpperCase().padEnd(5)} | ${(savedBytes / 1024 / 1024).toFixed(2)} MB | faces=${detail.faceCount} | ${detail.name} (by ${meta.author})`,
  );
  return { id, status: 'downloaded', glbPath: actualPath, meta };
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--search') {
    const slots = args.length > 1 ? new Set(args.slice(1)) : null;
    await runSearch(slots);
    return;
  }

  if (args[0] === '--download-candidate') {
    const [, slot, uid] = args;
    if (!slot || !uid) {
      console.error('Usage: --download-candidate <slot_name> <uid>');
      process.exit(1);
    }
    await downloadSingle(`${slot}_${uid.slice(0, 6)}`, uid, null, 'candidates');
    return;
  }

  const onlyFilter = args.length > 0 ? new Set(args) : null;
  if (CURATED_OPTICS.length === 0) {
    console.error('CURATED_OPTICS is empty. Run with --search first, then populate CURATED_OPTICS.');
    process.exit(1);
  }

  const me = await fetchJson('https://api.sketchfab.com/v3/me');
  console.log(`Authenticated Sketchfab user: ${me.username} (${me.account})`);

  for (const optic of CURATED_OPTICS) {
    if (onlyFilter && !onlyFilter.has(optic.id)) continue;
    await downloadSingle(optic.id, optic.uid, optic.targetLengthM);
    await sleep(1800);
  }
  console.log('\nOptics download complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
