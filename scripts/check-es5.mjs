// Fails the build if anything newer than ES5 reaches the browser.
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'acorn';

const files = readdirSync('dist/assets').filter((f) => f.endsWith('.js')).map((f) => 'dist/assets/' + f);
if (files.length === 0) throw new Error('No scripts found in dist/assets');
const check = (name, code) => {
  try {
    parse(code, { ecmaVersion: 5 });
  } catch (e) {
    throw new Error(name + ' is not ES5: ' + e.message + ' near ' + code.slice(Math.max(0, e.pos - 40), e.pos + 40));
  }
};
for (const f of files) check(f, readFileSync(f, 'utf8'));
for (const page of ['dist/index.html', 'dist/cartest.html']) {
  const html = readFileSync(page, 'utf8');
  if (html.includes('type="module"')) throw new Error(page + ' loads a module script');
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) check(page, m[1]);
}
console.log('ES5 check passed');
