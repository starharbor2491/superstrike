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
  const srcGlslangDir = path.resolve(
    rootDir,
    'node_modules/@babylonjs/core/assets/glslang',
  );
  const srcTwgslDir = path.resolve(
    rootDir,
    'node_modules/@babylonjs/core/assets/twgsl',
  );
  const destDir = path.resolve(rootDir, 'public/wasm');
  const destWasm = path.join(destDir, 'HavokPhysics.wasm');
  const destMeshopt = path.join(destDir, 'meshopt_decoder.js');

  const copyIfChanged = (src: string, dst: string) => {
    if (!fs.existsSync(src)) return;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (!fs.existsSync(dst) || fs.statSync(src).size !== fs.statSync(dst).size) {
      fs.copyFileSync(src, dst);
    }
  };

  const syncWasm = () => {
    fs.mkdirSync(destDir, { recursive: true });
    copyIfChanged(srcWasm, destWasm);
    copyIfChanged(path.join(srcGlslangDir, 'glslang.js'), path.join(destDir, 'glslang/glslang.js'));
    copyIfChanged(path.join(srcGlslangDir, 'glslang.wasm'), path.join(destDir, 'glslang/glslang.wasm'));
    copyIfChanged(path.join(srcTwgslDir, 'twgsl.js'), path.join(destDir, 'twgsl/twgsl.js'));
    copyIfChanged(path.join(srcTwgslDir, 'twgsl.wasm'), path.join(destDir, 'twgsl/twgsl.wasm'));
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
