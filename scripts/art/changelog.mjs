// Rebuilds the art section of docs/changelog.html from assets-src/art/manifest.json.
// Every image request is listed (also the failed or repeated ones), newest first.
// Usage: node scripts/art/changelog.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../..', import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(`${root}assets-src/art/manifest.json`, 'utf8'));
const page = `${root}docs/changelog.html`;
const html = readFileSync(page, 'utf8');

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

// The last successful request of each file is the one in use; earlier ones were replaced.
const lastOk = new Map();
manifest.forEach((e, i) => {
  if (e.status === 'ok') lastOk.set(e.file, i);
});

const rows = manifest
  .map((e, i) => ({ ...e, i }))
  .reverse()
  .map((e) => {
    const inUse = lastOk.get(e.file) === e.i;
    const live = existsSync(`${root}apps/web/public/art/${e.file}`);
    const state =
      e.status !== 'ok'
        ? `<span class="tag mal">${esc(e.status)}</span>`
        : inUse
          ? `<span class="tag ok">${live ? 'En uso' : 'Generada'}</span>`
          : '<span class="tag">Reemplazada</span>';
    const thumb =
      e.status === 'ok' && inUse && live
        ? `<img src="../apps/web/public/art/${esc(e.file)}" alt="" loading="lazy">`
        : '<span class="sin">—</span>';
    const prompt = String(e.prompt).split('\n\nSubject: ').pop();
    return `<tr>
  <td class="mini">${thumb}</td>
  <td><b>${esc(e.name)}</b><br><code>${esc(e.file)}</code><br><span class="uso">${esc(e.use)}</span></td>
  <td>${state}<br><span class="eti">${esc(e.at.replace('T', ' ').replace('+00:00', ' UTC'))}</span><br><code>${esc(e.model)}</code> · ${esc(e.aspect)}${e.ref ? '<br>con referencia de estilo' : ''}</td>
  <td><details><summary>Ver prompt</summary><pre>${esc(prompt)}</pre></details>${e.error ? `<p class="nota">${esc(e.error)}</p>` : ''}</td>
</tr>`;
  })
  .join('\n');

const ok = manifest.filter((e) => e.status === 'ok').length;
const section = `<!-- art:start -->
<p class="nota">${manifest.length} peticiones a Gemini (${ok} con imagen). Se regenera con <code>node scripts/art/changelog.mjs</code>.</p>
<div class="tabla"><table>
<thead><tr><th>Imagen</th><th>Pieza</th><th>Estado</th><th>Prompt</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<!-- art:end -->`;

writeFileSync(page, html.replace(/<!-- art:start -->[\s\S]*<!-- art:end -->/, section));
console.log(`changelog: ${manifest.length} peticiones`);
