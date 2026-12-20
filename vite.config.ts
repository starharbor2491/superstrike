import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Copies HavokPhysics.wasm and generates classic-global meshopt_decoder.js into
 * public/wasm/ on startup and build so Vite dev and static GitHub Pages deployments
 * resolve `./wasm/HavokPhysics.wasm` and `./wasm/meshopt_decoder.js` locally with
 * zero external CDN fetches.
 */
function copyRuntimeWasmPlugin(): Plugin {
  const rootDir = import.meta.dirname;
  const srcWasm = path.resolve(
    rootDir,
    'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm',
  );
  const srcMeshopt = path.resolve(
    rootDir,
    'node_modules/meshoptimizer/meshopt_decoder.mjs',
  );
  const destDir = path.resolve(rootDir, 'public/wasm');
  const destWasm = path.join(destDir, 'HavokPhysics.wasm');
  const destMeshopt = path.join(destDir, 'meshopt_decoder.js');

  const syncWasm = () => {
    fs.mkdirSync(destDir, { recursive: true });
    if (fs.existsSync(srcWasm)) {
      if (
        !fs.existsSync(destWasm) ||
        fs.statSync(srcWasm).size !== fs.statSync(destWasm).size
      ) {
        fs.copyFileSync(srcWasm, destWasm);
      }
    }
    if (fs.existsSync(srcMeshopt)) {
      const esmSrc = fs.readFileSync(srcMeshopt, 'utf8');
      const classicSrc =
        esmSrc.replace(/export\s*\{\s*MeshoptDecoder\s*\}\s*;?\s*$/m, '') +
        '\nglobalThis.MeshoptDecoder = MeshoptDecoder;\n';
      if (!fs.existsSync(destMeshopt) || fs.readFileSync(destMeshopt, 'utf8') !== classicSrc) {
        fs.writeFileSync(destMeshopt, classicSrc, 'utf8');
      }
    }
  };

  return {
    name: 'copy-runtime-wasm',
    buildStart() {
      syncWasm();
    },
    configureServer() {
      syncWasm();
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [copyRuntimeWasmPlugin()],
  optimizeDeps: {
    exclude: [
      '@babylonjs/havok',
      '@recast-navigation/core',
      '@recast-navigation/generators',
    ],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@babylonjs/core')) return 'babylon-core';
          if (id.includes('@babylonjs/loaders') || id.includes('@babylonjs/materials')) {
            return 'babylon-extras';
          }
          if (id.includes('@babylonjs/havok')) return 'havok-physics';
          if (id.includes('@recast-navigation') || id.includes('@babylonjs/addons')) {
            return 'recast-nav';
          }
          if (id.includes('trystero')) return 'netcode';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  },
});
