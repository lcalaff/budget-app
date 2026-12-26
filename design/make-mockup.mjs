// Builds icon-mockup.html from the SVGs in ./icons
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('.', import.meta.url);
const opts = [
  ['A', 'a-slice', 'Slice', 'A spending chart with one share set aside', 'linear-gradient(160deg,#fde7d3,#e9c6d8 55%,#b9c4ea)', '#1c1c22'],
  ['B', 'b-bars', 'Budget bars', "The app's own category progress bars", 'linear-gradient(160deg,#dcefe8,#b5d6d6 55%,#8fb4cf)', '#1c1c22'],
  ['C', 'c-wallet', 'Wallet', 'The most literal: says money straight away', 'linear-gradient(160deg,#20263c,#2f3a55 55%,#55536f)', '#fff'],
  ['D', 'd-letter', 'Letter B', 'Two stacked bars that read as a B', 'linear-gradient(160deg,#f3efe6,#dcd3c2 55%,#c0b8ad)', '#1c1c22'],
];
const uri = (f) => 'data:image/svg+xml;base64,' + readFileSync(new URL(`icons/${f}.svg`, dir)).toString('base64');
const names = ['Calendar', 'Photos', 'Maps', 'Weather', 'Notes', 'Clock', 'Music'];
const greys = ['#f8fafc', '#94a3b8', '#86a68d', '#7fa3c7', '#e5d9a8', '#3f3f46', '#c58f97'];
const phone = ([, f, , , wall, ink]) => {
  const apps = names.map((n, i) => `<div class="app"><i style="background:${greys[i]}"></i><span>${n}</span></div>`);
  apps.splice(5, 0, `<div class="app"><img src="${uri(f)}" alt=""><span>Budget</span></div>`);
  return `<div class="phone"><div class="screen" style="background:${wall};color:${ink}"><div class="bar"><b>9:41</b><u></u><b>100%</b></div><div class="grid">${apps.join('')}</div></div></div>`;
};
const html = `<!doctype html><meta charset="utf-8"><title>Budget icon options</title><style>
*{box-sizing:border-box}body{margin:0;padding:44px 48px;background:#fff;color:#18181b;font:16px "Segoe UI",system-ui,sans-serif;width:1400px}
h1{margin:0 0 28px;font-size:28px}.row{display:grid;grid-template-columns:repeat(4,1fr);gap:28px}
.phone{height:350px;overflow:hidden}.screen{height:420px;border:9px solid #111114;border-radius:46px;padding:12px 16px}
.bar{display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:0 8px}.bar u{width:74px;height:20px;border-radius:12px;background:#111114}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px 10px;margin-top:22px}.app{text-align:center;font-size:12px}.app i,.app img{display:block;width:60px;height:60px;border-radius:14px;margin:0 auto 5px}
.meta{display:flex;gap:16px;align-items:center;margin-top:24px}.meta .l{width:104px;border-radius:24px}.s{display:flex;gap:10px;align-items:center;margin-top:14px;color:#71717a;font-size:13px}.s img:nth-child(1){width:40px;border-radius:9px}.s img:nth-child(2){width:40px;border-radius:50%}.s img:nth-child(3){width:24px;border-radius:5px}
h2{margin:0;font-size:20px}p{margin:4px 0 0;color:#52525b;font-size:14px;line-height:1.35}</style>
<h1>Budget: home screen icon options</h1><div class="row">${opts.map((o) => `<div>${phone(o)}<div class="meta"><img class="l" src="${uri(o[1])}" alt=""><div><h2>${o[0]}. ${o[2]}</h2><p>${o[3]}</p></div></div><div class="s"><img src="${uri(o[1])}" alt=""><img src="${uri(o[1])}" alt=""><img src="${uri(o[1])}" alt="">small, round (Android), tiny</div></div>`).join('')}</div>`;
writeFileSync(new URL('icon-mockup.html', dir), html);
