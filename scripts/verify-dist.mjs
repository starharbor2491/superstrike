import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const MAX_TOTAL_BYTES = 500 * 1024 * 1024;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

if (!fs.existsSync(DIST_DIR)) {
  console.error(`dist directory not found at ${DIST_DIR}`);
  process.exit(1);
}

let totalBytes = 0;
let fileCount = 0;
const oversized = [];
const externalRefs = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.isFile()) {
      const size = fs.statSync(fullPath).size;
      totalBytes += size;
      fileCount += 1;
      const rel = path.relative(DIST_DIR, fullPath);
      if (size >= MAX_FILE_BYTES) {
        oversized.push({ rel, mb: (size / (1024 * 1024)).toFixed(2) });
      }
      if (rel.endsWith('.js') || rel.endsWith('.html') || rel.endsWith('.css')) {
        const text = fs.readFileSync(fullPath, 'utf8');
        if (text.includes('sketchfab.com/models/') || text.includes('sketchfab-prod-media')) {
          externalRefs.push(rel);
        }
      }
    }
  }
}

walk(DIST_DIR);

const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
console.log(`dist/ audit: ${fileCount} files, ${totalMb} MB total`);

if (totalBytes >= MAX_TOTAL_BYTES) {
  console.error(`FAIL: dist/ size ${totalMb} MB exceeds 500 MB GitHub Pages budget`);
  process.exit(1);
}
if (oversized.length > 0) {
  console.error('FAIL: Files exceeding 50 MB limit:', oversized);
  process.exit(1);
}
if (externalRefs.length > 0) {
  console.error('FAIL: Runtime Sketchfab hotlinks detected in:', externalRefs);
  process.exit(1);
}
if (!fs.existsSync(path.join(DIST_DIR, 'wasm/HavokPhysics.wasm'))) {
  console.error('FAIL: dist/wasm/HavokPhysics.wasm missing from static bundle');
  process.exit(1);
}
if (!fs.existsSync(path.join(DIST_DIR, 'wasm/meshopt_decoder.js'))) {
  console.error('FAIL: dist/wasm/meshopt_decoder.js missing from static bundle');
  process.exit(1);
}
if (!fs.existsSync(path.join(DIST_DIR, 'assets/weapons/m4_cqb.glb'))) {
  console.error('FAIL: edited GLB assets missing from dist/assets/');
  process.exit(1);
}

console.log('PASS: GitHub Pages bundle limits, static WASM decoders, and self-hosted GLB assets verified.');
