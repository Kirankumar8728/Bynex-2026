import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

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

  const profileEnvLinks = {
    poiUrl: (env.POI_KYC_URL || '').trim() || 'https://home.deriv.com/dashboard/profile/kyc/poi',
    poaUrl: (env.POA_KYC_URL || '').trim() || 'https://home.deriv.com/dashboard/profile/kyc/poa',
    personalDetailsUrl:
      (env.PROFILE_PERSONAL_DETAILS_URL || '').trim() ||
      'https://home.deriv.com/dashboard/profile/personal-details',
    homeAddressUrl:
      (env.HOME_ADDRESS_URL || '').trim() ||
      'https://home.deriv.com/dashboard/profile/home-address',
    additionalInformationUrl:
      (env.ADDITIONAL_INFORMATION_URL || '').trim() ||
      'https://home.deriv.com/dashboard/profile/additional-information',
    taxInformationUrl:
      (env.TAX_INFORMATION_URL || '').trim() ||
      'https://home.deriv.com/dashboard/profile/tax-information',
    financialAssessmentUrl:
      (env.FINANCIAL_ASSESSMENT || '').trim() ||
      'https://home.deriv.com/dashboard/profile/financial-assessment',
    helpCentreUrl:
      (env.HELP_CENTRE || '').trim() ||
      'https://deriv.com/help-centre',
  };

  return {
    define: {
      __PROFILE_ENV_LINKS__: JSON.stringify(profileEnvLinks),
    },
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
      {
        name: 'disable-hmr-client-websocket',
        apply: 'serve',
        transform(code, id) {
          if (id.endsWith('/vite/dist/client/client.mjs') || id.endsWith('\\vite\\dist\\client\\client.mjs')) {
            return code.replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR disabled in iframe preview */'
            );
          }
          return null;
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'app-icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Bynex Trader',
          short_name: 'Bynex',
          description: 'A trading platform for Deriv API.',
          theme_color: '#07090e',
          background_color: '#07090e',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//, /^\/callback/, /^\/admintrader/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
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
      port: 3000,
      hmr: false,
      ws: false,
    }
  };
});