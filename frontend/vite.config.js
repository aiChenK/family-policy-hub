import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'path';
import fs from 'fs';

const PDFJS_ASSET_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs'];
const PDFJS_MIME_MAP = {
  '.wasm': 'application/wasm',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.icc': 'application/vnd.iccprofile'
};

/**
 * 在开发期直接代理并打包期复制 pdfjs-dist 的 CMap / 字体 / WASM 资源，
 * 确保中文电子保单 PDF 在离线与移动端均可完整渲染
 */
function pdfjsAssetsPlugin() {
  const pdfjsRoot = path.resolve(import.meta.dirname, 'node_modules/pdfjs-dist');
  let isBuild = false;
  let resolvedOutDir = path.resolve(import.meta.dirname, 'dist');

  return {
    name: 'pdfjs-assets',
    configResolved(config) {
      isBuild = config.command === 'build';
      resolvedOutDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const reqPath = (req.url || '').split('?')[0].replace(/^\/+/, '');
        const topDir = reqPath.split('/')[0];
        if (!PDFJS_ASSET_DIRS.includes(topDir)) {
          return next();
        }
        const targetFile = path.resolve(pdfjsRoot, reqPath);
        if (!targetFile.startsWith(pdfjsRoot + path.sep) || !fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
          return next();
        }
        const ext = path.extname(targetFile).toLowerCase();
        res.setHeader('Content-Type', PDFJS_MIME_MAP[ext] || 'application/octet-stream');
        fs.createReadStream(targetFile).pipe(res);
      });
    },
    closeBundle() {
      if (!isBuild || !fs.existsSync(resolvedOutDir)) return;
      for (const dirName of PDFJS_ASSET_DIRS) {
        const srcDir = path.join(pdfjsRoot, dirName);
        const destDir = path.join(resolvedOutDir, 'pdfjs', dirName);
        if (fs.existsSync(srcDir)) {
          fs.cpSync(srcDir, destDir, { recursive: true });
        }
      }
    }
  };
}

const { PORT = '8088' } = loadEnv('development', path.resolve(import.meta.dirname, '..'), 'PORT');

export default defineConfig({
  plugins: [vue(), pdfjsAssetsPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src')
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${PORT}`,
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules\/(@vue|vue)\//.test(id)) return 'vue-vendor';
          if (id.includes('/node_modules/chart.js/')) return 'chart-vendor';
        }
      }
    }
  }
});
