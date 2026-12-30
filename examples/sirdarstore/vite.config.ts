import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

/** The strictest policy the package works under. */
const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

/** Adds the policy to each built page; the development server needs inline scripts. */
function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // A policy covers only what follows it, so it comes before everything
        // that loads. Vite's own "head-prepend" would put it before the charset.
        const charset = /<meta charset="utf-8"\s*\/?>/;
        if (!charset.test(html)) {
          throw new Error('a page has no <meta charset="utf-8" />');
        }
        return html.replace(
          charset,
          (element) =>
            `${element}\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}" />`,
        );
      },
    },
  };
}

const file = (path: string) =>
  fileURLToPath(new URL(`../../${path}`, import.meta.url));

export default defineConfig(({ mode }) => {
  // The source, so that development needs no build of the package. With
  // `--mode package` the page is drawn by what `npm run build` has made.
  const [folder, ending] = mode === 'package' ? ['dist', 'js'] : ['src', 'ts'];
  const entry = (name: string) => file(`${folder}/${name}/index.${ending}`);
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: './',
    plugins: [csp()],
    resolve: {
      alias: [
        { find: /^sirdar-force-graph$/, replacement: entry('core') },
        { find: /^sirdar-force-graph\/react$/, replacement: entry('react') },
        { find: /^sirdar-force-graph\/3d$/, replacement: entry('3d') },
        {
          find: /^sirdar-force-graph\/style\.css$/,
          replacement: file(`${folder}/style.css`),
        },
      ],
    },
    server: { port: 5180, strictPort: true, fs: { allow: [file('')] } },
    preview: { port: 4180, strictPort: true },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      sourcemap: true,
      rollupOptions: {
        input: ['index.html', 'additions.html'].map((page) =>
          file(`examples/sirdarstore/${page}`),
        ),
      },
    },
  };
});
