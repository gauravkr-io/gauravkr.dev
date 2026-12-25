/**
 * Open source list and the shared repository template.
 *
 * Every repository links out to GitHub. The detail page explains what the
 * project is for, so a visitor can decide before leaving the site.
 */

import {
  html,
  mapTo,
  raw,
  mount,
  $,
  $$,
  getSlugParam,
  forwardLegacyDetail,
  setDocumentMeta
} from './utils.js';
import { iconRaw } from './icons.js';
import { pageHead, emptyState, tagRow } from './components.js';
import { getOpenSourceIndex, getRepository } from './data-loader.js';
import { refreshScrollReveal } from './scroll-animations.js';

const EXTERNAL = 'target="_blank" rel="noopener noreferrer"';

/** Icons cycle across the capability cards, so a new card never needs a code change. */
const CAPABILITY_ICONS = ['layers', 'integrations', 'architecture', 'link', 'check', 'shield'];

function githubLink(url, label, variant = 'link-underline') {
  return html`
    <a class="${variant}" href="${url}" ${raw(EXTERNAL)}>
      <span>${label}</span>
      ${iconRaw('arrowUpRight', { size: 15 })}
    </a>
  `;
}

/* -------------------------------------------------------------------------
   Card
   ------------------------------------------------------------------------- */

function badgeRow(badges = []) {
  if (!Array.isArray(badges) || badges.length === 0) return raw('');
  return raw(html`
    <ul class="repo-badges" aria-label="Highlights">
      ${mapTo(
        badges,
        (badge) => html`<li class="repo-badge">${iconRaw('check', { size: 13 })}<span>${badge}</span></li>`
      )}
    </ul>
  `);
}

export function renderRepositoryCard(repository) {
  return html`
    <li class="entry-card entry-card--repo bracketed" data-reveal data-category="${repository.topic}">
      <div class="entry-card__media">
        <img
          src="${repository.coverImage}"
          alt="Overview of ${repository.title}"
          loading="lazy"
          decoding="async"
          width="1800"
          height="1200"
        />
      </div>

      <div class="entry-card__body">
        <div class="entry-card__meta entry-card__label"><span>${repository.status}</span></div>
        <div class="entry-card__meta">
          <span>${repository.topic}</span>
          ${repository.version ? raw(html`<span>v${repository.version}</span>`) : ''}
        </div>

        <h3 class="entry-card__title">${repository.title}</h3>
        <p class="entry-card__text">${repository.summary}</p>
        ${badgeRow(repository.badges)}
        ${tagRow(repository.technologies, { limit: 4 })}

        <div class="entry-card__foot">
          <a class="link-underline stretched-link" href="/open-source/${repository.slug}/">
            <span>Read the details</span>
            ${iconRaw('arrowRight', { size: 15 })}
          </a>
          <a class="repo-card__github" href="${repository.repoUrl}" ${raw(EXTERNAL)}>
            ${iconRaw('branch', { size: 15 })}
            <span>View on GitHub</span>
          </a>
        </div>
      </div>
    </li>
  `;
}

/* -------------------------------------------------------------------------
   List page
   ------------------------------------------------------------------------- */

function filterBar(topics) {
  if (topics.length === 0) return raw('');
  return raw(html`
    <div class="filter-bar" role="group" aria-label="Filter repositories by topic">
      ${mapTo(
        topics,
        (topic, index) => html`
          <button
            class="filter-chip"
            type="button"
            data-filter="${topic}"
            aria-pressed="${index === 0 ? 'true' : 'false'}"
          >${topic}</button>
        `
      )}
    </div>
  `);
}

function initFilters(listSelector, emptySelector) {
  const list = $(listSelector);
  const emptyNotice = $(emptySelector);
  if (!list) return;

  document.addEventListener('click', (event) => {
    const chip = event.target.closest('.filter-chip');
    if (!chip) return;

    const selected = chip.dataset.filter;
    $$('.filter-chip').forEach((button) => {
      button.setAttribute('aria-pressed', String(button === chip));
    });

    let visible = 0;
    $$('[data-category]', list).forEach((card) => {
      const matches = selected === 'All' || card.dataset.category === selected;
      card.hidden = !matches;
      if (matches) visible += 1;
    });

    if (emptyNotice) emptyNotice.hidden = visible > 0;
  });
}

export async function initOpenSourcePage() {
  const { meta, topics, repositories } = await getOpenSourceIndex();

  mount(
    '#page-head',
    pageHead({
      eyebrow: meta.eyebrow,
      title: meta.headline,
      intro: meta.intro,
      trail: [{ label: 'Home', href: '/' }, { label: 'Open Source' }]
    })
  );

  mount('#open-source-filter', filterBar(topics));
  mount('#open-source-list', html`${mapTo(repositories, renderRepositoryCard)}`);
  mount('#open-source-empty', emptyState('No repositories in this topic yet.'));
  const emptyNotice = $('#open-source-empty');
  if (emptyNotice) emptyNotice.hidden = true;

  mount(
    '#open-source-foot',
    html`
      <div class="repo-foot" data-reveal>
        ${githubLink(meta.githubUrl, meta.githubLabel, 'btn btn--secondary')}
      </div>
    `
  );

  initFilters('#open-source-list', '#open-source-empty');
}

/* -------------------------------------------------------------------------
   Detail template
   ------------------------------------------------------------------------- */

function detailBlock(title, body) {
  return html`
    <section class="detail-block" data-reveal>
      <h2 class="detail-block__title">${title}</h2>
      ${body}
    </section>
  `;
}

function problemBlock(problem) {
  if (!problem) return raw('');
  return detailBlock(
    problem.title,
    html`
      <div class="repo-panel">
        ${problem.intro ? raw(html`<p class="repo-panel__intro">${problem.intro}</p>`) : ''}
        <ul class="marker-list repo-problems">
          ${mapTo(problem.items, (item) => html`<li>${item}</li>`)}
        </ul>
      </div>
    `
  );
}

function capabilityBlock(capabilities) {
  if (!capabilities) return raw('');
  return detailBlock(
    capabilities.title,
    html`
      <div class="capability-grid repo-capabilities">
        ${mapTo(
          capabilities.items,
          (item, index) => html`
            <article class="capability">
              <span class="capability__icon" aria-hidden="true">
                ${iconRaw(CAPABILITY_ICONS[index % CAPABILITY_ICONS.length], { size: 20 })}
              </span>
              <h3 class="capability__title">${item.title}</h3>
              <p class="capability__text">${item.description}</p>
            </article>
          `
        )}
      </div>
    `
  );
}

function commandCallout(text) {
  if (!text) return raw('');
  return html`
    <aside class="callout repo-command" data-reveal>
      <span class="repo-command__icon" aria-hidden="true">${iconRaw('terminal', { size: 20 })}</span>
      <div class="repo-command__body">
        <p class="callout__title">One command</p>
        <p class="callout__text">${text}</p>
      </div>
    </aside>
  `;
}

function compatibilityBlock(compatibility) {
  if (!compatibility) return raw('');
  return detailBlock(
    compatibility.title,
    html`
      <ul class="tag-row repo-compat">
        ${mapTo(compatibility.items, (item) => html`<li class="chip chip--accent">${item}</li>`)}
      </ul>
    `
  );
}

function guaranteeBlock(guarantees = []) {
  if (!Array.isArray(guarantees) || guarantees.length === 0) return raw('');
  return detailBlock(
    'Guarantees',
    html`
      <ul class="repo-guarantees">
        ${mapTo(
          guarantees,
          (item) => html`
            <li class="repo-guarantee">
              <span class="repo-guarantee__icon" aria-hidden="true">${iconRaw('check', { size: 16 })}</span>
              <span>${item}</span>
            </li>
          `
        )}
      </ul>
    `
  );
}

function callToAction(cta) {
  if (!cta) return raw('');
  return html`
    <div class="cta-band bracketed repo-cta" data-reveal>
      <div class="cta-band__bloom accent-bloom" aria-hidden="true"></div>
      <div class="cta-band__inner">
        <h2 class="cta-band__title">${cta.headline}</h2>
        <p class="cta-band__text">${cta.text}</p>
        <div class="cta-band__actions">
          <a class="btn btn--primary" href="${cta.url}" ${raw(EXTERNAL)}>
            <span>${cta.buttonLabel}</span>
            <span class="btn__icon">${iconRaw('arrowUpRight', { size: 16 })}</span>
          </a>
        </div>
      </div>
    </div>
  `;
}

function repositoryAside(repository) {
  return html`
    <div class="aside-card" data-reveal>
      <p class="aside-card__title">At a glance</p>
      <ul class="site-footer__list">
        <li><span class="text-muted">Status</span> &middot; ${repository.status}</li>
        ${repository.version ? raw(html`<li><span class="text-muted">Version</span> &middot; ${repository.version}</li>`) : ''}
        <li><span class="text-muted">Topic</span> &middot; ${repository.topic}</li>
      </ul>
    </div>

    <div class="aside-card" data-reveal>
      <p class="aside-card__title">Technologies</p>
      ${tagRow(repository.technologies)}
    </div>

    <div class="aside-card aside-card--accent" data-reveal>
      <p class="aside-card__title">Source</p>
      <p class="tech-group__text" style="margin-bottom:1rem">
        Free to read, use and fork. Issues and ideas are welcome on GitHub.
      </p>
      <a class="btn btn--primary btn--block" href="${repository.repoUrl}" ${raw(EXTERNAL)}>
        <span>View on GitHub</span>
        <span class="btn__icon">${iconRaw('arrowUpRight', { size: 16 })}</span>
      </a>
    </div>
  `;
}

export async function initRepositoryDetailPage() {
  const slug = getSlugParam();
  const { repositories } = await getOpenSourceIndex();

  let repository = null;
  if (slug && repositories.some((entry) => entry.slug === slug)) {
    try {
      repository = await getRepository(slug);
    } catch {
      repository = null;
    }
  }

  if (!repository) {
    mount(
      '#page-head',
      pageHead({
        eyebrow: 'Open Source',
        title: 'Repository not found',
        intro: 'That link does not match a project on the site.',
        trail: [{ label: 'Home', href: '/' }, { label: 'Open Source', href: '/pages/open-source.html' }]
      })
    );
    mount(
      '#open-source-detail',
      emptyState('This repository is not available.', { label: 'Browse all open source', href: '/pages/open-source.html' })
    );
    return;
  }

  if (forwardLegacyDetail('/open-source/', slug)) return;

  setDocumentMeta({
    title: `${repository.title} | Gaurav Kumar`,
    description: repository.summary,
    image: repository.coverImage
  });

  mount(
    '#page-head',
    pageHead({
      eyebrow: repository.subtitle,
      title: repository.title,
      intro: repository.summary,
      trail: [
        { label: 'Home', href: '/' },
        { label: 'Open Source', href: '/pages/open-source.html' },
        { label: repository.title }
      ]
    })
  );

  mount(
    '#open-source-detail',
    html`
      <div class="detail-layout">
        <div class="detail-main">
          <div class="detail-hero-media repo-hero" data-reveal>
            <img
              src="${repository.coverImage}"
              alt="Overview of ${repository.title}"
              decoding="async"
              width="1800"
              height="1200"
            />
          </div>

          <section class="detail-block" data-reveal>
            <h2 class="detail-block__title">Overview</h2>
            <div class="prose">
              ${mapTo(repository.overview, (paragraph) => html`<p>${paragraph}</p>`)}
            </div>
          </section>

          ${problemBlock(repository.problem)}
          ${capabilityBlock(repository.capabilities)}
          ${commandCallout(repository.commandHighlight)}
          ${compatibilityBlock(repository.compatibility)}
          ${guaranteeBlock(repository.guarantees)}
        </div>

        <aside class="detail-aside">${repositoryAside(repository)}</aside>
      </div>

      ${callToAction(repository.callToAction)}
    `
  );

  refreshScrollReveal();
}
