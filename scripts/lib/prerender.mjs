/**
 * Writes each page's content into its HTML at build time.
 *
 * The list pages, the home page and the shared header and footer are drawn by
 * scripts in the browser. A crawler that does not run scripts would see an empty
 * page, and one that does run them indexes it later and less reliably. So the
 * build runs the same controllers (see prerender-worker.mjs) and stores their
 * output in the page. On load the browser draws the same markup over it.
 *
 * Courses, services and open source projects also get a page each, at
 * /courses/<slug>/, /services/<slug>/ and /open-source/<slug>/.
 */
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml as esc } from './markdown.mjs';

const worker = join(dirname(fileURLToPath(import.meta.url)), 'prerender-worker.mjs');

/** Pages drawn by a controller. The home page and links page are the same kind. */
const LIST_PAGES = [
  'index.html',
  'pages/about.html',
  'pages/services.html',
  'pages/blogs.html',
  'pages/courses.html',
  'pages/open-source.html',
  'pages/contact.html',
  'pages/videos.html',
  'links/index.html'
];

const DETAILS = [
  {
    section: 'services',
    page: 'service-detail',
    template: 'pages/service-detail.html',
    file: 'data/services.json',
    list: (json) => json.services,
    describe: (item) => ({ title: item.title, description: item.shortDescription, image: item.image })
  },
  {
    section: 'courses',
    page: 'course-detail',
    template: 'pages/course-detail.html',
    file: 'data/courses/courses-index.json',
    list: (json) => json.courses,
    describe: (item) => ({ title: item.title, description: item.summary, image: item.coverImage })
  },
  {
    section: 'open-source',
    page: 'open-source-detail',
    template: 'pages/open-source-detail.html',
    file: 'data/open-source/open-source-index.json',
    list: (json) => json.repositories,
    describe: (item) => ({ title: item.title, description: item.summary, image: item.coverImage })
  }
];

const ID_SELECTOR = /^#[A-Za-z][\w-]*$/;
const reEscape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function runWorker(payload) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [worker], { stdio: ['pipe', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => (out += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Prerender worker exited with code ${code}`));
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error('Prerender worker returned unreadable output'));
      }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

/** Puts markup into an empty element with the given id. */
function fill(html, selector, markup, where) {
  if (!ID_SELECTOR.test(selector)) {
    throw new Error(`${where}: a controller wrote to "${selector}". Prerender only handles #id mount points`);
  }
  const id = selector.slice(1);
  if (!html.includes(`id="${id}"`)) return html;
  const pattern = new RegExp(`(<([a-zA-Z0-9]+)\\b[^>]*\\sid="${reEscape(id)}"[^>]*>)(\\s*)(</\\2>)`);
  if (!pattern.test(html)) throw new Error(`${where}: #${id} already has content, so the build cannot fill it`);
  return html.replace(pattern, (_all, open, _tag, _space, close) => `${open}${markup}${close}`);
}

function removeById(html, selector) {
  const id = selector.slice(1);
  const pattern = new RegExp(`<section\\b[^>]*\\sid="${reEscape(id)}"[^>]*>[\\s\\S]*?</section>`);
  return html.replace(pattern, '');
}

function setMeta(html, kind, key, value) {
  const pattern = new RegExp(`(<meta\\s+${kind}="${reEscape(key)}"\\s+content=")[^"]*(")`);
  return html.replace(pattern, (_all, open, close) => `${open}${esc(value)}${close}`);
}

function applyResult(html, result, where) {
  let next = html;
  for (const [selector, markup] of Object.entries(result.mounts)) next = fill(next, selector, markup, where);
  for (const selector of result.removed) next = removeById(next, selector);
  if (result.title) next = next.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(result.title)}</title>`);
  for (const { selector, name, value } of result.meta) {
    const match = /^meta\[(property|name)="([^"]+)"\]$/.exec(selector);
    if (match && name === 'content') next = setMeta(next, match[1], match[2], value);
  }
  return next;
}

const jsonLd = (data) => `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, '\\u003c')}\n  </script>`;

function detailSchema(entry, item, url, site) {
  const person = { '@type': 'Person', name: site.name, url: site.url };
  const base = { '@context': 'https://schema.org', name: item.title, description: item.description, url, image: `${site.url}${item.image}` };
  if (entry.section === 'courses') return { ...base, '@type': 'Course', provider: person, author: person };
  if (entry.section === 'services') return { ...base, '@type': 'Service', provider: person };
  return { ...base, '@type': 'SoftwareSourceCode', author: person, ...(item.repoUrl ? { codeRepository: item.repoUrl } : {}) };
}

/** The address, title and summary of every detail page, for the sitemap and the build. */
export async function listDetailPages(root, site) {
  const pages = [];
  for (const entry of DETAILS) {
    const json = JSON.parse(await readFile(join(root, entry.file), 'utf8'));
    for (const item of entry.list(json).filter((value) => value.visible !== false)) {
      pages.push({ entry, item, slug: item.slug, path: `/${entry.section}/${item.slug}/`, url: `${site.url}/${entry.section}/${item.slug}/` });
    }
  }
  return pages;
}

/**
 * Fills the pages already copied into `out` and writes the detail pages.
 * Returns the detail pages so the caller can list them in the sitemap.
 */
export async function prerenderSite({ root, out, site, published }) {
  const details = await listDetailPages(root, site);
  const bodyPage = /<body\b([^>]*?)\sdata-page="([^"]+)"([^>]*)>/;

  const pages = new Map();
  const tasks = [];

  for (const file of LIST_PAGES) {
    const html = await readFile(join(out, file), 'utf8');
    const [, before, page, after] = bodyPage.exec(html);
    const attributes = before + after;
    const path = file === 'index.html' ? '/' : file.endsWith('/index.html') ? `/${file.replace('index.html', '')}` : `/${file}`;
    pages.set(file, { html, where: file });
    tasks.push({ key: file, page, href: site.url + path, chrome: !/data-chrome="none"/.test(attributes), controller: true });
  }

  for (const post of published) {
    const file = `blogs/${post.slug}/index.html`;
    pages.set(file, { html: await readFile(join(out, file), 'utf8'), where: file });
    tasks.push({ key: file, page: 'blog-post', href: `${site.url}/blogs/${post.slug}/`, chrome: true, controller: false });
  }

  for (const detail of details) {
    const { entry } = detail;
    const file = `${entry.section}/${detail.slug}/index.html`;
    let html = await readFile(join(out, entry.template), 'utf8');
    // The template page is kept out of search. Its generated copies are the ones to index.
    html = html.replace(/\s*<meta name="robots" content="noindex,follow" \/>/, '');
    html = html.replace(/<body data-page="([^"]+)"/, (_all, page) => `<body data-page="${page}" data-slug="${detail.slug}"`);
    pages.set(file, { html, where: file, detail });
    tasks.push({ key: file, page: entry.page, href: detail.url, slug: detail.slug, chrome: true, controller: true });
  }

  const results = await runWorker({ root, dataDir: join(out, 'data'), tasks });

  for (const [file, { html, where, detail }] of pages) {
    const result = results[file];
    if (result.error) throw new Error(`Prerender failed for ${where}:\n${result.error}`);
    let next = applyResult(html, result, where);

    if (detail) {
      const described = detail.entry.describe(detail.item);
      next = next.replace(/(<meta name="description"[^>]*>)/, `$1\n  <link rel="canonical" href="${esc(detail.url)}" />`);
      next = next.replace('</head>', () => `  ${jsonLd(detailSchema(detail.entry, described, detail.url, site))}\n</head>`);
    }

    const target = join(out, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, next);
  }

  return details.map(({ path, url }) => ({ path, url }));
}

