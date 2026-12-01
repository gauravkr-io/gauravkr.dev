/**
 * Runs the site's own page controllers in Node and reports what they wrote.
 *
 * The controllers in assets/js draw each page by writing markup into mount
 * points. Here they run against a small stand-in for the document that records
 * those writes instead of showing them. The build then puts the recorded markup
 * into the page's HTML, so a crawler sees the real content without running any
 * script, and the browser still draws the same thing on load.
 *
 * This runs in its own process because the controllers keep a data cache. A
 * fresh process per build means the dev watcher never serves stale content.
 *
 * Input on stdin: { root, dataDir, tasks: [{ key, page, href, slug, chrome, controller }] }
 * Output on stdout: { [key]: { mounts, removed, meta, title } }
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** A stand-in element. Any property or call is accepted and does nothing. */
function inertElement() {
  const state = { dataset: {} };
  return new Proxy(function () {}, {
    get(_target, prop) {
      if (prop === 'then') return undefined;
      if (prop === Symbol.toPrimitive) return () => '';
      if (prop === 'dataset') return state.dataset;
      if (prop === 'querySelectorAll') return () => [];
      if (prop === 'getAttribute') return () => null;
      return inertElement();
    },
    set() {
      return true;
    },
    apply() {
      return inertElement();
    }
  });
}

function installDom({ href, page, slug, dataDir }) {
  const mounts = new Map();
  const removed = new Set();
  const meta = [];
  let title = null;

  const elements = new Map();
  const target = (selector) => {
    if (!elements.has(selector)) {
      let inner = '';
      elements.set(
        selector,
        new Proxy(inertElement(), {
          get(base, prop) {
            if (prop === 'innerHTML') return inner;
            if (prop === 'remove') return () => removed.add(selector);
            return Reflect.get(base, prop);
          },
          set(_base, prop, value) {
            if (prop === 'innerHTML') {
              inner = String(value);
              mounts.set(selector, inner);
            }
            return true;
          }
        })
      );
    }
    return elements.get(selector);
  };

  const body = inertElement();
  body.dataset.page = page;
  if (slug) body.dataset.slug = slug;

  globalThis.document = {
    body,
    documentElement: inertElement(),
    head: {
      querySelector: (selector) => ({
        setAttribute: (name, value) => meta.push({ selector, name, value: String(value) })
      })
    },
    readyState: 'complete',
    querySelector: target,
    getElementById: (id) => target(`#${id}`),
    querySelectorAll: () => [],
    createElement: () => inertElement(),
    addEventListener() {},
    get title() {
      return title ?? '';
    },
    set title(value) {
      title = String(value);
    }
  };

  globalThis.window = {
    location: new URL(href),
    innerHeight: 800,
    setTimeout: () => 0,
    matchMedia: () => inertElement(),
    addEventListener() {},
    requestAnimationFrame: () => 0
  };
  globalThis.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.fetch = async (url) => {
    const path = join(dataDir, String(url).replace(/^\/data\//, ''));
    try {
      const text = await readFile(path, 'utf8');
      return { ok: true, status: 200, json: async () => JSON.parse(text) };
    } catch {
      return { ok: false, status: 404, json: async () => ({}) };
    }
  };

  return { mounts, removed, meta, getTitle: () => title };
}

const input = JSON.parse(await new Promise((resolve) => {
  let data = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (data += chunk));
  process.stdin.on('end', () => resolve(data));
}));

const { root, dataDir, tasks } = input;
const scripts = pathToFileURL(join(root, 'assets/js/')).href;
const output = {};

for (const task of tasks) {
  const dom = installDom({ href: task.href, page: task.page, slug: task.slug, dataDir });
  try {
    if (task.chrome) {
      const { renderChrome } = await import(`${scripts}render-navigation.js`);
      await renderChrome();
    }
    if (task.controller) {
      const { PAGE_CONTROLLERS } = await import(`${scripts}page-controllers.js`);
      const run = PAGE_CONTROLLERS[task.page];
      if (!run) throw new Error(`no controller for data-page="${task.page}"`);
      await run();
    }
  } catch (error) {
    output[task.key] = { error: String(error?.stack ?? error) };
    continue;
  }
  output[task.key] = {
    mounts: Object.fromEntries(dom.mounts),
    removed: [...dom.removed],
    meta: dom.meta,
    title: dom.getTitle()
  };
}

process.stdout.write(JSON.stringify(output));
