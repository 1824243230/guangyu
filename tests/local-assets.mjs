import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const web = fileURLToPath(new URL('../web/', import.meta.url));
export const origin = 'https://appassets.androidplatform.net';
const types = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png'
};

export async function interceptAssets(page, errors) {
  // Match LocalAssets in the APK. Reject any attempted request outside the bundle.
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') return req.continue();
    if (url.origin !== origin || req.method() !== 'GET') {
      errors.push(req.url());
      return req.abort();
    }
    const file = join(web, url.pathname);
    const body = await readFile(file).catch(() => null);
    if (!body) errors.push(url.pathname);
    return req.respond({ status: body ? 200 : 404, contentType: types[extname(file)], body: body || '' });
  });
}
