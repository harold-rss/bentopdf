import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { resolve } from 'path';

// ---------------------------------------------------------------------------
// Offline / privacy hardening
// ---------------------------------------------------------------------------

// The browser enforces this policy: the app may only load scripts, styles,
// fonts and images from itself, and may only connect to itself. Anything that
// tries to reach another website is blocked, including code in third-party
// libraries. `blob:` and `data:` are in-memory URLs, not network addresses.
const cspDirectives = (extraConnectSrc = '') => [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' data: blob:${extraConnectSrc}`,
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export const contentSecurityPolicy = cspDirectives();

// OCR language data is served uncompressed (ocr/lang/<code>.traineddata):
// Android's build tools drop .gz files from an app's assets.
const ocrLanguageDataPlugin = (): Plugin => {
  const load = (lang: string) =>
    gunzipSync(readFileSync(resolve(ocrDataDir, lang, '4.0.0_best_int', `${lang}.traineddata.gz`)));
  return {
    name: 'ocr-language-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/\/ocr\/lang\/([a-z_]+)\.traineddata$/);
        if (!match || !ocrLanguages.includes(match[1])) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(load(match[1]));
      });
    },
    generateBundle() {
      for (const lang of ocrLanguages) {
        this.emitFile({ type: 'asset', fileName: `ocr/lang/${lang}.traineddata`, source: load(lang) });
      }
    },
  };
};

// Vite's dev server needs a websocket for hot reload.
const devContentSecurityPolicy = cspDirectives(' ws://localhost:* ws://127.0.0.1:*');

// Builds get the policy as a <meta> tag so it applies however the files are
// hosted. The dev and preview servers send it as a header instead.
const contentSecurityPolicyPlugin = (): Plugin => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy },
      injectTo: 'head-prepend',
    },
  ],
});

// OCR language data comes from @tesseract.js-data/<code> packages, bundled
// with the app. To add a language: `npm install @tesseract.js-data/<code>`.
const ocrDataDir = resolve(__dirname, 'node_modules/@tesseract.js-data');
const ocrLanguages = existsSync(ocrDataDir)
  ? readdirSync(ocrDataDir).filter((lang) =>
      existsSync(resolve(ocrDataDir, lang, '4.0.0_best_int', `${lang}.traineddata.gz`))
    )
  : [];

// ---------------------------------------------------------------------------
// Editor simplification (Harold's rule: simple and clear)
// ---------------------------------------------------------------------------

// The editor's annotation style panel offers a "Blend mode" menu that most
// people never need. Remove it from the panel (and keep only the colour for
// text markup such as highlights); highlights keep their
// built-in Multiply blend (so text under them stays readable) and everything
// else stays Normal. The build fails if the editor library changes shape, so
// an upgrade can't silently bring the menu back.
function removeBlendModeMenuPlugin(): Plugin {
  const edits: [string, string, number][] = [
    // Highlight, underline, strikethrough and squiggly: colour only.
    ['["strokeColor","opacity","blendMode"]', '["strokeColor"]', 4],
    ['"strokeWidth","blendMode","rotation"]', '"strokeWidth","rotation"]', 1],
  ];
  return {
    name: 'bentopdf-remove-blend-mode-menu',
    enforce: 'pre',
    transform(code, id) {
      if (!/@embedpdf[\\/]snippet[\\/]dist[\\/]embedpdf-[^\\/]*\.js$/.test(id)) return null;
      let out = code;
      for (const [from, to, expected] of edits) {
        const found = out.split(from).length - 1;
        if (found !== expected) {
          throw new Error(`Blend mode removal: expected ${expected} of ${from} in ${id}, found ${found}. Update vite.config.ts for the new editor version.`);
        }
        out = out.split(from).join(to);
      }
      return { code: out, map: null };
    },
  };
}

export default defineConfig({
  define: {
    __OCR_LANGS__: JSON.stringify(ocrLanguages),
  },
  server: {
    headers: { 'Content-Security-Policy': devContentSecurityPolicy },
  },
  preview: {
    headers: { 'Content-Security-Policy': contentSecurityPolicy },
  },
  plugins: [
    removeBlendModeMenuPlugin(),
    contentSecurityPolicyPlugin(),
    ocrLanguageDataPlugin(),
    // Serve the OCR worker, engine and language data from the app itself.
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/tesseract.js/dist/worker.min.js',
          dest: 'ocr',
          rename: { stripBase: true },
        },
        {
          src: 'node_modules/tesseract.js-core/tesseract-core*.wasm.js',
          dest: 'ocr/core',
          rename: { stripBase: true },
        },
      ],
    }),
    tailwindcss(),
    nodePolyfills({
      include: ['buffer', 'stream', 'util', 'zlib', 'process'],
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
  ],
  resolve: {
    alias: {
      stream: 'stream-browserify',
      zlib: 'browserify-zlib',
    },
  },
  optimizeDeps: {
    include: ['pdfkit', 'blob-stream'],
    // Not pre-bundled, so removeBlendModeMenuPlugin also applies in `npm run dev`.
    exclude: ['@embedpdf/snippet'],
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        about: resolve(__dirname, 'about.html'),
        contact: resolve(__dirname, 'contact.html'),
        faq: resolve(__dirname, 'faq.html'),
        privacy: resolve(__dirname, 'privacy.html'),
        terms: resolve(__dirname, 'terms.html'),
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/tests/setup.ts',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'src/tests/',
        '*.config.ts',
        '**/*.d.ts',
        'dist/',
      ],
    },
  },
});