/**
 * Prensa pública (procedencia «prensa», no oficial): captura de las notas con fecha y hash.
 * El HTML original queda fuera de git (.local-data); al repositorio solo van hechos y enlace.
 *   npx tsx collect2026/pressFetch.ts <url> [<url> …]
 *   npx tsx collect2026/pressFetch.ts --search "<términos>"   (buscador de Andina)
 */
import { writeFileSync } from 'fs';
import * as path from 'path';
import { capture, htmlText, RAW_DIR, sha256 } from './lib';

const fileFor = (url: string) => `prensa/${sha256(url).slice(0, 16)}.html`;

export function meta(html: string) {
  const m = (re: RegExp) => re.exec(html)?.[1]?.trim() ?? null;
  return {
    title: m(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i) ?? m(/<title>([^<]+)<\/title>/i),
    published: m(/<meta[^>]+property="article:published_time"[^>]+content="([^"]+)"/i) ?? m(/"datePublished"\s*:\s*"([^"]+)"/i),
    site: m(/<meta[^>]+property="og:site_name"[^>]+content="([^"]+)"/i),
    canonical: m(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i),
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--search') {
    const q = encodeURIComponent(args.slice(1).join(' '));
    const url = `https://andina.pe/agencia/busqueda.aspx?q=${q}`;
    const { cap, body } = await capture(url, `prensa/andina-busqueda-${sha256(q).slice(0, 8)}.html`, { reuse: false });
    console.log(`búsqueda Andina: HTTP ${cap.httpStatus} ${cap.error ?? ''}`);
    if (body) {
      const links = [...new Set([...body.toString('utf8').matchAll(/href="([^"]*noticia-[^"]+\.aspx)"/gi)].map((m) => m[1]))];
      for (const l of links.slice(0, 25)) console.log('  ' + (l.startsWith('http') ? l : `https://andina.pe/agencia/${l.replace(/^\//, '')}`));
    }
    return;
  }
  for (const url of args) {
    const file = fileFor(url);
    const { cap, body } = await capture(url, file);
    console.log(`\n### ${url}\nHTTP ${cap.httpStatus} · ${cap.bytes} bytes · sha256 ${cap.sha256} · ${cap.capturedAt} ${cap.error ?? ''}`);
    if (!body) continue;
    const html = body.toString('utf8');
    console.log(JSON.stringify(meta(html)));
    const text = htmlText(html);
    writeFileSync(path.join(RAW_DIR, `${file}.txt`), text, 'utf8');
    console.log(`texto: ${path.join(RAW_DIR, `${file}.txt`)}`);
  }
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
