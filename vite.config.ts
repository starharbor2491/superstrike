import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Copies HavokPhysics.wasm into public/wasm/ on startup and build so Vite dev
 * and static GitHub Pages deployments resolve `./wasm/HavokPhysics.wasm` cleanly
 * without Vite pre-bundling corrupting the WASM relative URL.
 */
function copyHavokWasmPlugin(): Plugin {
  const rootDir = import.meta.dirname;
  const srcWasm = path.resolve(
    rootDir,
    'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm',
  );
  const destDir = path.resolve(rootDir, 'public/wasm');
  const destWasm = path.join(destDir, 'HavokPhysics.wasm');

  const syncWasm = () => {
    if (!fs.existsSync(srcWasm)) return;
    fs.mkdirSync(destDir, { recursive: true });
    if (
      !fs.existsSync(destWasm) ||
      fs.statSync(srcWasm).size !== fs.statSync(destWasm).size
    ) {
      fs.copyFileSync(srcWasm, destWasm);
    }
  };

  return {
    name: 'copy-havok-wasm',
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
  plugins: [copyHavokWasmPlugin()],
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
