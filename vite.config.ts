import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const DEFAULT_DERIV_SITE_VERIFY = '30eabb032cf3bc9293c1d39581b4a2582258dca090443764821a0d7f7a3bafa3';

const escapeHtmlAttr = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const siteVerifyCode = (
    env.VITE_DERIV_SITE_VERIFY ||
    env.VITE_DERIV_SITE_VERIFICATION ||
    env.DERIV_SITE_VERIFY ||
    DEFAULT_DERIV_SITE_VERIFY
  ).trim();

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-deriv-site-verify',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            return html.replace(/%VITE_DERIV_SITE_VERIFY%/g, escapeHtmlAttr(siteVerifyCode));
          },
        },
      },
    ],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      minify: 'esbuild',
      rollupOptions: {
        input: {
          main: './index.html'
        },
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-charts': ['klinecharts'],
            'vendor-ui': ['lucide-react', 'framer-motion', 'clsx', 'tailwind-merge']
          }
        }
      }
    },
    server: {
      port: 3000
    }
  };
});