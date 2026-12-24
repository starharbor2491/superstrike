#!/usr/bin/env node
/**
 * SUPERSTRIKE — Visual Grid Alignment & Optical Calibration Overlay Tool
 *
 * Dual-mode utility (ES module + CLI) with ZERO extra npm dependencies (uses existing `sharp`):
 *   - ES Module:
 *       import { overlayGridOnPng, overlayGridOnBuffer, composeStackedGriddedPng, composeFullWithZoomCropsPng } from './overlay_grid.mjs';
 *   - CLI:
 *       node scripts/assets/overlay_grid.mjs <in.png> <out.png> [label] [--telemetry="..."] [--minor=50] [--major=100]
 *
 * Renders onto a non-destructive copy of the PNG:
 *   1. Subtle 50px minor grid lines (`rgba(56, 189, 248, 0.22)`)
 *   2. Crisp 100px major grid lines (`rgba(244, 185, 66, 0.42)`) + readable top & left coordinate ticks
 *   3. Exact optical center crosshairs (`X = W/2`, `Y = H/2`) in high-contrast magenta/lime dashed lines
 *      with an open ±6px center aperture (never obscures 1px ADS dots!) + 20px and 50px concentric rings
 *   4. Rule-of-thirds guides (`W/3`, `2W/3`, `H/3`, `2H/3`)
 *   5. Compact top-right inspection header badge (shot label, resolution, center coords & telemetry)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

/**
 * Escapes arbitrary strings safely for SVG XML text nodes.
 * @param {string} value
 * @returns {string}
 */
function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Truncates long text safely so badges never overflow narrow crop panels.
 * @param {string} value
 * @param {number} maxChars
 * @returns {string}
 */
function clampChars(value, maxChars) {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(4, maxChars - 1))}…`;
}

/**
 * Builds the vector SVG overlay matching the exact target image dimensions.
 * @param {number} width
 * @param {number} height
 * @param {object} [opts]
 * @param {string} [opts.label]
 * @param {string} [opts.telemetry]
 * @param {number} [opts.minorStep=50]
 * @param {number} [opts.majorStep=100]
 * @param {boolean} [opts.showRuleOfThirds=true]
 * @param {boolean} [opts.showCenterCrosshair=true]
 * @param {boolean} [opts.showCenterRings=true]
 * @param {number[]} [opts.ringRadii=[20, 50]]
 * @param {boolean} [opts.compactBadge=false]
 * @param {{ x: number, y: number, width: number, height: number, label?: string }} [opts.highlightRect]
 * @returns {string}
 */
export function buildGridOverlaySvg(width, height, opts = {}) {
  const minorStep = Math.max(10, Math.round(opts.minorStep ?? 50));
  const majorStep = Math.max(minorStep, Math.round(opts.majorStep ?? 100));
  const showRuleOfThirds = opts.showRuleOfThirds !== false;
  const showCenterCrosshair = opts.showCenterCrosshair !== false;
  const showCenterRings = opts.showCenterRings !== false;
  const ringRadii = Array.isArray(opts.ringRadii) && opts.ringRadii.length > 0 ? opts.ringRadii : [20, 50];
  const compactBadge = Boolean(opts.compactBadge);
  const label = (opts.label ?? 'ALIGNMENT GRID').trim();
  const telemetry = (opts.telemetry ?? '').trim();

  const cx = width / 2;
  const cy = height / 2;
  const cxText = Number.isInteger(cx) ? String(cx) : cx.toFixed(1);
  const cyText = Number.isInteger(cy) ? String(cy) : cy.toFixed(1);

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );

  // 1. Minor grid lines (50px default, sky-cyan rgba(56, 189, 248, 0.22))
  parts.push('<g id="minor-grid" stroke="#38bdf8" stroke-opacity="0.22" stroke-width="1">');
  for (let x = minorStep; x < width; x += minorStep) {
    if (x % majorStep === 0) continue;
    parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}"/>`);
  }
  for (let y = minorStep; y < height; y += minorStep) {
    if (y % majorStep === 0) continue;
    parts.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}"/>`);
  }
  parts.push('</g>');

  // Minor edge ticks
  parts.push('<g id="minor-ticks" stroke="#38bdf8" stroke-opacity="0.58" stroke-width="1">');
  for (let x = minorStep; x < width; x += minorStep) {
    if (x % majorStep === 0) continue;
    parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="5"/>`);
  }
  for (let y = minorStep; y < height; y += minorStep) {
    if (y % majorStep === 0) continue;
    parts.push(`<line x1="0" y1="${y}" x2="5" y2="${y}"/>`);
  }
  parts.push('</g>');

  // 2. Major grid lines (100px default, warm amber rgba(244, 185, 66, 0.42))
  parts.push('<g id="major-grid" stroke="#f4b942" stroke-opacity="0.42" stroke-width="1.2">');
  for (let x = 0; x <= width; x += majorStep) {
    parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}"/>`);
  }
  for (let y = 0; y <= height; y += majorStep) {
    parts.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}"/>`);
  }
  parts.push('</g>');

  // 3. Rule-of-thirds guides
  if (showRuleOfThirds) {
    const x1 = Number((width / 3).toFixed(2));
    const x2 = Number(((width * 2) / 3).toFixed(2));
    const y1 = Number((height / 3).toFixed(2));
    const y2 = Number(((height * 2) / 3).toFixed(2));
    parts.push(
      '<g id="rule-of-thirds" stroke="#e2e8f0" stroke-opacity="0.25" stroke-width="1" stroke-dasharray="5 7">',
    );
    parts.push(`<line x1="${x1}" y1="0" x2="${x1}" y2="${height}"/>`);
    parts.push(`<line x1="${x2}" y1="0" x2="${x2}" y2="${height}"/>`);
    parts.push(`<line x1="0" y1="${y1}" x2="${width}" y2="${y1}"/>`);
    parts.push(`<line x1="0" y1="${y2}" x2="${width}" y2="${y2}"/>`);
    parts.push('</g>');

    // Rule-of-thirds intersection power-point markers
    parts.push('<g id="thirds-nodes" stroke="#f8fafc" stroke-opacity="0.48" stroke-width="1.2">');
    for (const px of [x1, x2]) {
      for (const py of [y1, y2]) {
        parts.push(`<line x1="${px - 5}" y1="${py}" x2="${px + 5}" y2="${py}"/>`);
        parts.push(`<line x1="${px}" y1="${py - 5}" x2="${px}" y2="${py + 5}"/>`);
      }
    }
    parts.push('</g>');
  }

  // 4. Optional highlight box (e.g., showing exact HUD zoom-crop region on full frame)
  if (opts.highlightRect) {
    const hr = opts.highlightRect;
    const hx = Math.max(1, Math.round(hr.x));
    const hy = Math.max(1, Math.round(hr.y));
    const hw = Math.max(4, Math.min(width - hx - 1, Math.round(hr.width)));
    const hh = Math.max(4, Math.min(height - hy - 1, Math.round(hr.height)));
    parts.push('<g id="highlight-region">');
    parts.push(
      `<rect x="${hx}" y="${hy}" width="${hw}" height="${hh}" fill="#84ff00" fill-opacity="0.06" stroke="#000000" stroke-opacity="0.65" stroke-width="3.2" stroke-dasharray="8 5"/>`,
    );
    parts.push(
      `<rect x="${hx}" y="${hy}" width="${hw}" height="${hh}" fill="none" stroke="#84ff00" stroke-opacity="0.95" stroke-width="1.6" stroke-dasharray="8 5"/>`,
    );
    if (hr.label) {
      const hTxt = escapeXml(hr.label);
      const pillW = Math.min(hw, Math.max(90, hTxt.length * 6.5 + 14));
      const pillX = Math.max(30, hx + hw - pillW);
      const pillY = Math.max(22, hy - 20);
      parts.push(
        `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="17" rx="3" fill="#090e16" fill-opacity="0.88" stroke="#84ff00" stroke-opacity="0.85" stroke-width="1"/>`,
      );
      parts.push(
        `<text x="${pillX + 7}" y="${pillY + 12}" fill="#b7ff4a" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="10" font-weight="700">${hTxt}</text>`,
      );
    }
    parts.push('</g>');
  }

  // 5. Optical center crosshairs (X = W/2, Y = H/2) + 20px / 50px concentric calibration rings
  if (showCenterCrosshair) {
    const gap = 6; // Open ±6px central aperture so 1px ADS red dots stay 100% unobstructed!

    // Dark contrast halo beneath dashed crosshairs so lines stay readable on bright snow/sky/bloom
    parts.push('<g id="center-crosshair-halo" stroke="#000000" stroke-opacity="0.52" stroke-width="2.6" stroke-dasharray="9 6">');
    parts.push(`<line x1="${cx}" y1="0" x2="${cx}" y2="${Math.max(0, cy - gap)}"/>`);
    parts.push(`<line x1="${cx}" y1="${Math.min(height, cy + gap)}" x2="${cx}" y2="${height}"/>`);
    parts.push(`<line x1="0" y1="${cy}" x2="${Math.max(0, cx - gap)}" y2="${cy}"/>`);
    parts.push(`<line x1="${Math.min(width, cx + gap)}" y1="${cy}" x2="${width}" y2="${cy}"/>`);
    parts.push('</g>');

    // High-contrast vertical optical center line (Magenta dashed)
    parts.push('<g id="center-crosshair-v" stroke="#ff2ef5" stroke-opacity="0.90" stroke-width="1.25" stroke-dasharray="9 6">');
    parts.push(`<line x1="${cx}" y1="0" x2="${cx}" y2="${Math.max(0, cy - gap)}"/>`);
    parts.push(`<line x1="${cx}" y1="${Math.min(height, cy + gap)}" x2="${cx}" y2="${height}"/>`);
    parts.push('</g>');

    // High-contrast horizontal optical center line (Lime dashed)
    parts.push('<g id="center-crosshair-h" stroke="#84ff00" stroke-opacity="0.90" stroke-width="1.25" stroke-dasharray="9 6">');
    parts.push(`<line x1="0" y1="${cy}" x2="${Math.max(0, cx - gap)}" y2="${cy}"/>`);
    parts.push(`<line x1="${Math.min(width, cx + gap)}" y1="${cy}" x2="${width}" y2="${cy}"/>`);
    parts.push('</g>');

    // Fine 10px ruler calibration ticks along center axes out to ±60px
    parts.push('<g id="center-ruler-ticks" stroke-width="1.1">');
    for (let d = 10; d <= 60; d += 10) {
      const tickLen = d === 20 || d === 50 ? 5 : 3;
      parts.push(`<line x1="${cx - d}" y1="${cy - tickLen}" x2="${cx - d}" y2="${cy + tickLen}" stroke="#84ff00" stroke-opacity="0.82"/>`);
      parts.push(`<line x1="${cx + d}" y1="${cy - tickLen}" x2="${cx + d}" y2="${cy + tickLen}" stroke="#84ff00" stroke-opacity="0.82"/>`);
      parts.push(`<line x1="${cx - tickLen}" y1="${cy - d}" x2="${cx + tickLen}" y2="${cy - d}" stroke="#ff2ef5" stroke-opacity="0.82"/>`);
      parts.push(`<line x1="${cx - tickLen}" y1="${cy + d}" x2="${cx + tickLen}" y2="${cy + d}" stroke="#ff2ef5" stroke-opacity="0.82"/>`);
    }
    parts.push('</g>');

    if (showCenterRings) {
      parts.push('<g id="center-rings" fill="none">');
      ringRadii.forEach((radius, idx) => {
        if (radius <= 2 || radius * 2 >= Math.min(width, height)) return;
        const isInner = idx % 2 === 0;
        const stroke = isInner ? '#84ff00' : '#ff2ef5';
        const dash = isInner ? '' : ' stroke-dasharray="6 4"';
        // Subtle dark halo + crisp ring
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${radius}" stroke="#000000" stroke-opacity="0.45" stroke-width="2.4"${dash}/>`,
        );
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${radius}" stroke="${stroke}" stroke-opacity="0.86" stroke-width="1.25"${dash}/>`,
        );
        // Tiny radius readout in NE quadrant of each calibration ring
        const diag = Math.round(radius * 0.72);
        const rx = cx + diag + 2;
        const ry = cy - diag - 2;
        parts.push(
          `<text x="${rx}" y="${ry}" fill="#000000" stroke="#000000" stroke-width="2.4" stroke-opacity="0.72" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="9" font-weight="700">${radius}px</text>`,
        );
        parts.push(
          `<text x="${rx}" y="${ry}" fill="${stroke}" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="9" font-weight="700">${radius}px</text>`,
        );
      });
      parts.push('</g>');
    }

    // Center axis coordinate edge badges (bottom-center for CX, right-center for CY)
    if (width >= 320 && height >= 200) {
      const cxTag = `CX:${cxText}`;
      const cxPillW = cxTag.length * 6.4 + 10;
      parts.push(
        `<rect x="${cx - cxPillW / 2}" y="${height - 19}" width="${cxPillW}" height="15" rx="3" fill="#090e16" fill-opacity="0.84" stroke="#ff2ef5" stroke-opacity="0.78" stroke-width="1"/>`,
      );
      parts.push(
        `<text x="${cx}" y="${height - 8}" text-anchor="middle" fill="#ff73fa" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="9.5" font-weight="700">${cxTag}</text>`,
      );

      const cyTag = `CY:${cyText}`;
      const cyPillW = cyTag.length * 6.4 + 10;
      parts.push(
        `<rect x="${width - cyPillW - 4}" y="${cy - 8}" width="${cyPillW}" height="15" rx="3" fill="#090e16" fill-opacity="0.84" stroke="#84ff00" stroke-opacity="0.78" stroke-width="1"/>`,
      );
      parts.push(
        `<text x="${width - cyPillW / 2 - 4}" y="${cy + 3}" text-anchor="middle" fill="#b7ff4a" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="9.5" font-weight="700">${cyTag}</text>`,
      );
    }
  }

  // 6. Readable coordinate ticks (0, 100, 200...) along top and left edges
  parts.push('<g id="coord-ticks" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="10" font-weight="700">');
  // Origin pill at (0,0)
  parts.push('<rect x="2" y="2" width="24" height="14" rx="2" fill="#090e16" fill-opacity="0.82"/>');
  parts.push('<text x="14" y="12.5" text-anchor="middle" fill="#f7c966">0</text>');

  for (let x = majorStep; x < width - 16; x += majorStep) {
    const t = String(x);
    const pw = Math.max(24, t.length * 6.6 + 8);
    parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="7" stroke="#f4b942" stroke-opacity="0.92" stroke-width="1.3"/>`);
    parts.push(`<rect x="${x - pw / 2}" y="2" width="${pw}" height="14" rx="2" fill="#090e16" fill-opacity="0.80"/>`);
    parts.push(`<text x="${x}" y="12.5" text-anchor="middle" fill="#f7c966">${t}</text>`);
  }
  for (let y = majorStep; y < height - 12; y += majorStep) {
    const t = String(y);
    const pw = Math.max(24, t.length * 6.6 + 8);
    parts.push(`<line x1="0" y1="${y}" x2="7" y2="${y}" stroke="#f4b942" stroke-opacity="0.92" stroke-width="1.3"/>`);
    parts.push(`<rect x="2" y="${y - 7}" width="${pw}" height="14" rx="2" fill="#090e16" fill-opacity="0.80"/>`);
    parts.push(`<text x="${2 + pw / 2}" y="${y + 3.5}" text-anchor="middle" fill="#f7c966">${t}</text>`);
  }
  parts.push('</g>');

  // 7. Compact top-right inspection header badge (shot label, resolution & optional telemetry)
  const maxBadgeW = Math.max(180, width - 48);
  const titleFontSize = compactBadge ? 10 : 11.5;
  const subFontSize = compactBadge ? 9 : 10;
  const charWTitle = titleFontSize * 0.62;
  const charWSub = subFontSize * 0.62;

  const maxTitleChars = Math.floor((maxBadgeW - 22) / charWTitle);
  const maxSubChars = Math.floor((maxBadgeW - 22) / charWSub);

  const rawLine1 = compactBadge
    ? `${label} [${width}x${height}]`
    : `${label}  |  ${width}x${height}  |  CTR ${cxText},${cyText}`;
  const line1 = clampChars(rawLine1, maxTitleChars);
  const line2 = telemetry ? clampChars(telemetry, maxSubChars) : '';

  const estW = Math.max(
    line1.length * charWTitle + 22,
    line2 ? line2.length * charWSub + 22 : 0,
  );
  const badgeW = Math.min(maxBadgeW, Math.max(170, Math.ceil(estW)));
  const badgeH = line2 ? (compactBadge ? 34 : 40) : (compactBadge ? 22 : 26);
  const badgeX = Math.max(12, width - badgeW - 12);
  const badgeY = compactBadge ? 20 : 22;

  parts.push('<g id="inspection-header-badge">');
  parts.push(
    `<rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="4" fill="#090e16" fill-opacity="0.88" stroke="#38bdf8" stroke-opacity="0.62" stroke-width="1"/>`,
  );
  // Crisp top accent bar (zero left-border stripe!)
  parts.push(
    `<rect x="${badgeX + 1}" y="${badgeY + 1}" width="${badgeW - 2}" height="2.5" rx="1" fill="#f4b942" fill-opacity="0.92"/>`,
  );
  parts.push(
    `<text x="${badgeX + 10}" y="${badgeY + (compactBadge ? 15 : 17)}" fill="#f8fafc" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="${titleFontSize}" font-weight="700">${escapeXml(line1)}</text>`,
  );
  if (line2) {
    parts.push(
      `<text x="${badgeX + 10}" y="${badgeY + (compactBadge ? 28 : 32.5)}" fill="#7dd3fc" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="${subFontSize}" font-weight="600">${escapeXml(line2)}</text>`,
    );
  }
  parts.push('</g>');

  parts.push('</svg>');
  return parts.join('\n');
}

/**
 * Overlays the calibration grid onto a PNG Buffer and returns the gridded PNG Buffer + dimensions.
 * @param {Buffer} inputBuffer
 * @param {object} [opts]
 * @returns {Promise<{ buffer: Buffer, width: number, height: number }>}
 */
export async function overlayGridOnBuffer(inputBuffer, opts = {}) {
  let pipeline = sharp(inputBuffer);
  const meta = await pipeline.metadata();
  if (!meta.width || !meta.height) {
    throw new Error('overlayGridOnBuffer: unable to read image dimensions from PNG buffer');
  }

  let width = meta.width;
  let height = meta.height;

  // Optional crop + upscale before applying grid overlay
  if (opts.cropRect) {
    const left = Math.max(0, Math.min(width - 1, Math.round(opts.cropRect.left)));
    const top = Math.max(0, Math.min(height - 1, Math.round(opts.cropRect.top)));
    const cw = Math.max(1, Math.min(width - left, Math.round(opts.cropRect.width)));
    const ch = Math.max(1, Math.min(height - top, Math.round(opts.cropRect.height)));
    const zoom = Number(opts.cropRect.zoom ?? 1);
    pipeline = pipeline.extract({ left, top, width: cw, height: ch });
    width = cw;
    height = ch;
    if (Number.isFinite(zoom) && zoom > 0 && Math.abs(zoom - 1) > 1e-3) {
      width = Math.max(1, Math.round(cw * zoom));
      height = Math.max(1, Math.round(ch * zoom));
      pipeline = pipeline.resize(width, height, { kernel: sharp.kernel.lanczos3 });
    }
    // Materialize intermediate buffer so sharp composite sees exact post-extract/resize dimensions
    const croppedBuf = await pipeline.png().toBuffer();
    pipeline = sharp(croppedBuf);
  }

  const svg = buildGridOverlaySvg(width, height, opts);
  const outBuf = await pipeline
    .composite([{ input: Buffer.from(svg, 'utf8'), top: 0, left: 0 }])
    .png({ compressionLevel: 6 })
    .toBuffer();

  return { buffer: outBuf, width, height };
}

/**
 * Overlays the visual alignment calibration grid onto a copy of `inputPath` and writes to `outputPath`.
 * @param {string} inputPath
 * @param {string} outputPath
 * @param {object} [opts]
 * @returns {Promise<{ outputPath: string, width: number, height: number }>}
 */
export async function overlayGridOnPng(inputPath, outputPath, opts = {}) {
  const inputBuffer = await fs.promises.readFile(inputPath);
  const { buffer, width, height } = await overlayGridOnBuffer(inputBuffer, opts);
  await fs.promises.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
  await fs.promises.writeFile(outputPath, buffer);
  return { outputPath: path.resolve(outputPath), width, height };
}

/**
 * Grids multiple full-resolution PNG panels and stacks them vertically into one inspection PNG
 * (ideal for showing Side Profile + 3/4 Orbit View together at 100% native resolution).
 * @param {Array<{ buffer?: Buffer, inputPath?: string, opts?: object }>} panels
 * @param {string} outputPath
 * @returns {Promise<{ outputPath: string, width: number, height: number }>}
 */
export async function composeStackedGriddedPng(panels, outputPath) {
  if (!Array.isArray(panels) || panels.length === 0) {
    throw new Error('composeStackedGriddedPng: requires at least one panel');
  }
  const dividerPx = 4;
  const rendered = [];
  let maxW = 0;
  let totalH = 0;

  for (let i = 0; i < panels.length; i++) {
    const p = panels[i];
    const raw = p.buffer ?? (p.inputPath ? await fs.promises.readFile(p.inputPath) : null);
    if (!raw) throw new Error(`composeStackedGriddedPng: panel ${i} missing buffer or inputPath`);
    const gridded = await overlayGridOnBuffer(raw, p.opts ?? {});
    rendered.push(gridded);
    if (gridded.width > maxW) maxW = gridded.width;
    totalH += gridded.height + (i > 0 ? dividerPx : 0);
  }

  const composites = [];
  let yCursor = 0;
  for (let i = 0; i < rendered.length; i++) {
    composites.push({ input: rendered[i].buffer, left: 0, top: yCursor });
    yCursor += rendered[i].height + dividerPx;
  }

  const outBuf = await sharp({
    create: {
      width: maxW,
      height: totalH,
      channels: 4,
      background: { r: 10, g: 15, b: 24, alpha: 1 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 6 })
    .toBuffer();

  await fs.promises.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
  await fs.promises.writeFile(outputPath, outBuf);
  return { outputPath: path.resolve(outputPath), width: maxW, height: totalH };
}

/**
 * Composes a full-frame gridded PNG on top with a horizontal inspection strip of zoomed gridded crops below
 * (ideal for inspecting small HUD elements like the 3D corner operator avatar across Standing / Sprint / Crouch!).
 * @param {{ buffer: Buffer, opts?: object }} mainPanel
 * @param {Array<{ buffer: Buffer, cropRect: { left: number, top: number, width: number, height: number }, label: string, telemetry?: string }>} cropPanels
 * @param {string} outputPath
 * @returns {Promise<{ outputPath: string, width: number, height: number }>}
 */
export async function composeFullWithZoomCropsPng(mainPanel, cropPanels, outputPath) {
  const mainRendered = await overlayGridOnBuffer(mainPanel.buffer, mainPanel.opts ?? {});
  const totalW = mainRendered.width;
  const dividerPx = 4;
  const gapPx = 4;
  const count = Math.max(1, cropPanels.length);
  const tileW = Math.floor((totalW - gapPx * (count - 1)) / count);

  const renderedCrops = [];
  let cropRowH = 0;

  for (const cp of cropPanels) {
    const cw = Math.max(1, Math.round(cp.cropRect.width));
    const ch = Math.max(1, Math.round(cp.cropRect.height));
    const targetH = Math.max(120, Math.round((ch / cw) * tileW));

    const extracted = await sharp(cp.buffer)
      .extract({
        left: Math.max(0, Math.round(cp.cropRect.left)),
        top: Math.max(0, Math.round(cp.cropRect.top)),
        width: cw,
        height: ch,
      })
      .resize(tileW, targetH, { kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer();

    const griddedCrop = await overlayGridOnBuffer(extracted, {
      label: cp.label,
      telemetry: cp.telemetry ?? `CROP ${cp.cropRect.left},${cp.cropRect.top} ${cw}x${ch}`,
      minorStep: 25,
      majorStep: 50,
      showRuleOfThirds: false,
      showCenterCrosshair: Boolean(cp.showCenterCrosshair),
      showCenterRings: Boolean(cp.showCenterRings),
      ringRadii: [20, 50],
      compactBadge: true,
    });
    renderedCrops.push(griddedCrop);
    if (griddedCrop.height > cropRowH) cropRowH = griddedCrop.height;
  }

  const totalH = mainRendered.height + dividerPx + cropRowH;
  const composites = [{ input: mainRendered.buffer, left: 0, top: 0 }];
  for (let i = 0; i < renderedCrops.length; i++) {
    composites.push({
      input: renderedCrops[i].buffer,
      left: i * (tileW + gapPx),
      top: mainRendered.height + dividerPx,
    });
  }

  const outBuf = await sharp({
    create: {
      width: totalW,
      height: totalH,
      channels: 4,
      background: { r: 9, g: 14, b: 22, alpha: 1 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 6 })
    .toBuffer();

  await fs.promises.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
  await fs.promises.writeFile(outputPath, outBuf);
  return { outputPath: path.resolve(outputPath), width: totalW, height: totalH };
}

// ============================================================================
// CLI Entrypoint: node scripts/assets/overlay_grid.mjs <in.png> <out.png> [label]
// ============================================================================
function parseCliArgs(argv) {
  const positionals = [];
  const flags = {};
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        flags[arg.slice(2)] = true;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

async function runCli() {
  const { positionals, flags } = parseCliArgs(process.argv.slice(2));
  if (positionals.length < 2 || flags.help) {
    console.error(
      'Usage: node scripts/assets/overlay_grid.mjs <in.png> <out.png> [label] [--telemetry="..."] [--minor=50] [--major=100] [--crop=x,y,w,h] [--zoom=2]',
    );
    process.exit(flags.help ? 0 : 1);
  }

  const [inputPath, outputPath, labelArg, telemetryArg] = positionals;
  const opts = {
    label: labelArg ?? path.basename(outputPath, path.extname(outputPath)),
    telemetry: typeof flags.telemetry === 'string' ? flags.telemetry : (telemetryArg ?? ''),
    minorStep: flags.minor ? Number(flags.minor) : 50,
    majorStep: flags.major ? Number(flags.major) : 100,
    showRuleOfThirds: !flags['no-thirds'],
    showCenterRings: !flags['no-rings'],
  };

  if (typeof flags.crop === 'string') {
    const nums = flags.crop.split(',').map((n) => Number(n.trim()));
    if (nums.length === 4 && nums.every(Number.isFinite)) {
      opts.cropRect = {
        left: nums[0],
        top: nums[1],
        width: nums[2],
        height: nums[3],
        zoom: flags.zoom ? Number(flags.zoom) : 1,
      };
    }
  }

  const res = await overlayGridOnPng(inputPath, outputPath, opts);
  console.log(`[overlay_grid] Wrote ${res.outputPath} (${res.width}x${res.height})`);
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error('[overlay_grid] Failed:', err);
    process.exit(1);
  });
}
