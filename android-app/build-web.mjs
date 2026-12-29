// Turns the website's app (../app.html) into the files bundled inside the phone apps.
// `node build-web.mjs ios` builds the iPhone version, which leaves room for the notch and home bar.
// There is one app to maintain: edit ../app.html, then run `npm run sync`.
// Every replacement must match exactly once, so a change to app.html that breaks this fails loudly.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ios = process.argv[2] === 'ios';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..'), out = join(here, 'www'), mods = join(here, 'node_modules');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'fonts'), { recursive: true });

let html = readFileSync(join(root, 'app.html'), 'utf8');
function swap(from, to) {
  const n = html.split(from).length - 1;
  if (n !== 1) throw new Error(`Expected exactly one match, found ${n}: ${from.slice(0, 90)}`);
  html = html.replace(from, () => to);
}

// The app must open with no internet, so React comes from inside the app instead of a CDN.
const support = readFileSync(join(root, 'support.js'), 'utf8');
const resources = {};
for (const [name, file] of [['react', 'react.production.min.js'], ['react-dom', 'react-dom.production.min.js']]) {
  const url = support.match(new RegExp(`https://unpkg\\.com/${name}@([\\d.]+)/umd/${file.replaceAll('.', '\\.')}`));
  const have = JSON.parse(readFileSync(join(mods, name, 'package.json'), 'utf8')).version;
  if (!url || url[1] !== have) throw new Error(`support.js wants ${name} ${url?.[1]}, but ${have} is installed`);
  resources[url[0]] = `./${file}`;
  cpSync(join(mods, name, 'umd', file), join(out, file));
}
const scripts = {
  'capacitor.js': '@capacitor/core/dist/capacitor.js',
  'cap-app.js': '@capacitor/app/dist/plugin.js',
  'cap-notifications.js': '@capacitor/local-notifications/dist/plugin.js',
};
for (const [to, from] of Object.entries(scripts)) cpSync(join(mods, from), join(out, to));
for (const f of ['reminders.js', 'reviews.js', 'backup.js', 'summary.js', 'native.js']) cpSync(join(here, 'web', f), join(out, f));
for (const f of ['support.js', 'paywall.js', 'icon-192.png']) cpSync(join(root, f), join(out, f));

swap('<script src="./support.js"></script>',
  [...Object.keys(scripts), 'reminders.js', 'reviews.js', 'backup.js', 'summary.js', 'native.js'].map(f => `<script src="./${f}"></script>`).join('\n') +
  `\n<script>window.__resources = ${JSON.stringify(resources)};</script>\n<script src="./support.js"></script>`);

// Fonts from inside the app. The names stay the same, so no styles change.
const fonts = [['Newsreader', 'newsreader', 'opsz'], ['Newsreader', 'newsreader', 'opsz-italic'], ['Karla', 'karla', 'wght']];
let css = '';
for (const [family, pkg, file] of fonts) {
  const dir = join(mods, '@fontsource-variable', pkg);
  css += readFileSync(join(dir, `${file}.css`), 'utf8').replaceAll(`'${family} Variable'`, `'${family}'`)
    .replace(/url\(\.\/files\/([^)]+)\)/g, (_, f) => { cpSync(join(dir, 'files', f), join(out, 'fonts', f)); return `url(./fonts/${f})`; });
  cpSync(join(dir, 'LICENSE'), join(out, 'fonts', `${pkg}-LICENSE.txt`));
}
writeFileSync(join(out, 'fonts.css'), css);
swap('<link rel="preconnect" href="https://fonts.googleapis.com">\n', '');
html = html.replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, '<link href="./fonts.css" rel="stylesheet">');

// Website-only parts: installing from the browser, offline cache, drawing under the status bar.
swap("<script>if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('./sw.js'));</script>", '');
swap('<link rel="manifest" href="./manifest.webmanifest">', '');
if (ios) {
  swap('padding:28px 22px 100px 22px;', 'padding:calc(28px + env(safe-area-inset-top)) 22px calc(24px + env(safe-area-inset-bottom)) 22px;');
  html = html.replaceAll('padding:26px 22px 34px 22px;', 'padding:26px 22px calc(34px + env(safe-area-inset-bottom)) 22px;');
  // Keeps scrolled text from showing behind the clock, and buttons from being selected like text on a web page.
  swap("  *{box-sizing:border-box;", "  body::before{content:'';position:fixed;top:0;left:0;right:0;height:env(safe-area-inset-top);background:oklch(98.6% 0.007 245);z-index:30;}\n  body{-webkit-user-select:none;-webkit-touch-callout:none;} input,textarea{-webkit-user-select:text;}\n  *{box-sizing:border-box;");
} else swap(', viewport-fit=cover', '');
for (const page of ['blog', 'notify']) swap(`href="./${page}.html"`, `href="https://hrtdaily.com/${page}.html"`); // hidden in the phone apps
// A page with no prices or shop links: the stores don't let an app lead people to another way of paying.
swap('href="./privacy.html"', 'href="https://hrtdaily.com/phone-app.html#privacy"');

const leftover = html.match(/(src|href)="\.\/[^"]+\.html"|fonts\.googleapis|serviceWorker/);
if (leftover) throw new Error(`Website-only code is still in the phone app: ${leftover[0]}`);
// The website's checkout isn't used in the phone apps, and the stores don't want apps leading people to one.
{
  const checkout = /https:\/\/payhip\.com\/[\w/]+/g;
  html = html.replace(checkout, '');
  writeFileSync(join(out, 'paywall.js'), readFileSync(join(out, 'paywall.js'), 'utf8').replace(checkout, ''));
}
writeFileSync(join(out, 'index.html'), html);
console.log('Built www/ from app.html');
