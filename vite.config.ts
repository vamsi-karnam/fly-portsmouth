import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Link previews need full addresses. Render gives its own address of the site to each build. SITE_URL is for a domain of your own.
 * Builds without an address leave the tags out.
 */
const preview = (site = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL): Plugin => ({
  name: 'link-preview',
  transformIndexHtml() {
    if (!site || !/^https:\/\/[\w.-]+\/?$/.test(site)) return [];
    const root = site.replace(/\/$/, '');
    const tag = (key: 'property' | 'name', name: string, content: string) => ({ tag: 'meta', attrs: { [key]: name, content }, injectTo: 'head' as const });
    return [
      { tag: 'link', attrs: { rel: 'canonical', href: `${root}/` }, injectTo: 'head' },
      tag('property', 'og:url', `${root}/`),
      tag('property', 'og:image', `${root}/share.jpg`),
      tag('property', 'og:image:width', '1200'),
      tag('property', 'og:image:height', '630'),
      tag('property', 'og:image:alt', 'A herring gull flies past the Spinnaker Tower at sunset'),
      tag('name', 'twitter:card', 'summary_large_image'),
    ];
  },
});

/** The minifier leaves strings alone, so the comments and the indents of the shaders would go to every visitor: some 29 KB. */
const slimShaders = (): Plugin => ({
  name: 'slim-shaders',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('.ts') || !code.includes('/* glsl */')) return null;
    const slim = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\s*\n\s*/g, '\n');
    return { code: code.replace(/(\/\* glsl \*\/ `)([^`]*)/g, (_, mark: string, text: string) => mark + slim(text)), map: null };
  },
});

export default defineConfig({
  base: './',
  plugins: [preview(), slimShaders()],
  build: {
    // Safari 16.0 to 16.3 cannot read the static blocks of the 3D library, and the whole page would stop.
    target: ['es2022', 'safari16'],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    // The minified code has no licence comments, so the full texts go into a file of their own.
    license: { fileName: 'third-party-licences.md' },
  },
  worker: { format: 'es', plugins: () => [slimShaders()] },
  // The ignored folder data/ can hold old experiments.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 },
  server: {
    host: '127.0.0.1',
    watch: {
      // The Python environments and raw data hold tens of thousands of files. Watching them starves the server.
      ignored: ['**/.venv*/**', '**/data/**', '**/test-output/**', '**/tools/**', '**/city/*.tmp'],
    },
  },
});
