import { defineConfig, type Plugin } from 'vite';
import { transformAsync } from '@babel/core';
import { minify } from 'terser';
import pkg from './package.json' with { type: 'json' };

/**
 * Turns the finished bundle into one plain ES5 script, for the WebKit 601 browser
 * reported on MCU1. Vite's own target stops at ES2015, and @vitejs/plugin-legacy
 * emits a loader that contains arrow functions, which that browser cannot parse.
 * No polyfills are added, so the app must keep to browser features of that era.
 */
function es5(): Plugin {
  return {
    name: 'es5',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk') {
          const lowered = await transformAsync(file.code, {
            configFile: false,
            babelrc: false,
            sourceType: 'script',
            presets: [['@babel/preset-env', { targets: 'ie 11', modules: false }]],
          });
          const small = await minify(lowered!.code!, { ecma: 5, safari10: true });
          file.code = small.code!;
        } else if (file.fileName.endsWith('.html')) {
          file.source = String(file.source).replace(/<script type="module" crossorigin/g, '<script defer');
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    minify: false, // done by es5() above
    modulePreload: false,
    rollupOptions: { output: { format: 'iife' } },
  },
  plugins: [es5()],
});
