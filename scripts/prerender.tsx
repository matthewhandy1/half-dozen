/**
 * After `vite build`: writes a static HTML file for each public page, so search engines and AI
 * tools get the page's own title, description, canonical link and readable content without
 * running JavaScript. The app takes over the page once it loads.
 *   dist/nuzlocke/index.html, dist/nuzlocke/<game>/index.html, dist/changelog, terms, privacy
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameGuide, NuzlockeHubIntro } from '../components/GameGuide';
import { GUIDE_GAMES } from '../services/nuzlocke';
import { LEVEL_CAPS } from '../services/nuzlockeCaps';

const SITE = 'https://www.halfdozen.ca';
const dist = path.resolve('dist');
const base = readFileSync(path.join(dist, 'index.html'), 'utf8');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const setMeta = (html: string, attr: string, key: string, value: string) => {
  const re = new RegExp(`(<meta ${attr}="${key.replace(/[.:]/g, '\\$&')}" content=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`meta ${key} not found in index.html`);
  return html.replace(re, `$1${esc(value)}$2`);
};

function page(route: string, title: string, description: string, body?: string) {
  const url = `${SITE}${route}`;
  let html = base.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = setMeta(html, 'name', 'description', description);
  for (const [k, v] of [['og:url', url], ['og:title', title], ['og:description', description], ['twitter:url', url], ['twitter:title', title], ['twitter:description', description]]) {
    html = setMeta(html, 'property', k, v);
  }
  html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
  if (body) {
    // The root holds only the hidden SEO fallback, so it runs to the end of <body>
    const start = html.indexOf('<div id="root">');
    const end = html.lastIndexOf('</body>');
    if (start < 0 || end < start) throw new Error('root not found in index.html');
    html = html.slice(0, start) + `<div id="root">${body}</div>\n` + html.slice(end);
  }
  const dir = path.join(dist, route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), html);
  console.log(`prerendered ${route}`);
}

page('/nuzlocke', 'Free Nuzlocke Tracker: Level Caps, Encounters & Graveyard | Half Dozen',
  'Track Pokémon Nuzlocke runs for free: log encounters by area, follow level caps for every gym, keep a graveyard, share your run or play a Soul Link with a friend.',
  renderToStaticMarkup(<NuzlockeHubIntro />));

for (const g of GUIDE_GAMES) {
  const areas = JSON.parse(readFileSync(path.resolve('data/nuzlocke-areas', `${g.key}.json`), 'utf8'));
  const caps = LEVEL_CAPS[g.key] || [];
  const withPokemon = areas.areas.some((a: any) => a.pokemon?.length);
  const desc = `${g.name}${g.hack ? ` ${g.hack.version}` : ''} Nuzlocke level caps for every gym leader, the Elite Four and the Champion${withPokemon ? `, plus all ${areas.areas.length} areas with their wild Pokémon` : `, plus all ${areas.areas.length} areas`}. Track your run free on Half Dozen.`;
  page(`/nuzlocke/${g.slug}`, `${g.name} Nuzlocke Level Caps & Areas | Half Dozen`, desc,
    renderToStaticMarkup(<GameGuide game={g} caps={caps} areas={areas} />));
}

page('/changelog', "What's New | Half Dozen", 'Every update to Half Dozen, the free Pokémon team builder and Nuzlocke tracker, in plain words.');
page('/terms', 'Premium Terms | Half Dozen', 'Terms for Half Dozen Premium: price, billing, refunds and what Founding Trainers get.');
page('/privacy', 'Privacy | Half Dozen', 'What Half Dozen keeps about you, why, and how to download or delete it.');

// Guide pages not yet in the sitemap (e.g. a new ROM hack) are added to dist/sitemap.xml
const sitemapPath = path.join(dist, 'sitemap.xml');
let sitemap = readFileSync(sitemapPath, 'utf8');
const today = new Date().toISOString().slice(0, 10);
const added = GUIDE_GAMES.map(g => `${SITE}/nuzlocke/${g.slug}`).filter(u => !sitemap.includes(`<loc>${u}</loc>`));
if (added.length) {
  sitemap = sitemap.replace('</urlset>', added.map(u => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${today}</lastmod>\n  </url>\n`).join('') + '</urlset>');
  writeFileSync(sitemapPath, sitemap);
  console.log(`sitemap: added ${added.length} guide pages`);
}
