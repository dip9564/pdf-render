import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { handlePlagiarismApiRequest } from './src/server/plagiarismMiddleware';

function plagiarismApiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'plagiarism-api-plugin',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        handlePlagiarismApiRequest(req, res, next, env);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        handlePlagiarismApiRequest(req, res, next, env);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react(), plagiarismApiPlugin(env)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    optimizeDeps: {
      include: ['pdfjs-dist', '@neslinesli93/qpdf-wasm'],
    },
    worker: {
      format: 'es',
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'pdf-lib': ['pdf-lib'],
            'pdfjs': ['pdfjs-dist'],
            'fabric': ['fabric'],
            'tesseract': ['tesseract.js'],
            'docx': ['docx'],
            'xlsx': ['xlsx'],
            'mammoth': ['mammoth'],
          },
        },
      },
    },
  };
});

