import { GOOGLE_VERIFICATION, SITE, UPDATED } from '../data/profile.js';
import { PAGES, pageBody, pageData } from './pages.js';

const attr = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const owner = GOOGLE_VERIFICATION && `<meta name="google-site-verification" content="${attr(GOOGLE_VERIFICATION)}" />\n  `;
const set = (html, pattern, value) => {
    if (!pattern.test(html)) throw new Error(`index.html: ${pattern} is missing`);
    return html.replace(pattern, (_, before, after) => `${before}${value}${after}`);
};

/** The page of one address: its title, its description, its text and what it says about whom. */
const fill = (html, id) => {
    const { path, title, description } = PAGES[id];
    let page = set(html, /(<title>)[^<]*(<\/title>)/, attr(title));
    for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) page = set(page, new RegExp(`(<meta ${name}\\s+content=")[^"]*(")`), attr(description));
    for (const name of ['property="og:title"', 'name="twitter:title"']) page = set(page, new RegExp(`(<meta ${name}\\s+content=")[^"]*(")`), attr(title));
    page = set(page, /(<meta property="og:url"\s+content=")[^"]*(")/, SITE + path);
    page = set(page, /(<link rel="canonical"\s+href=")[^"]*(")/, SITE + path);
    page = set(page, /(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/, JSON.stringify(pageData(id)).replace(/</g, '\\u003c'));
    return set(page, /(<div id="root">)[\s\S]*?(<\/div>\s*<!-- \/root -->)/, pageBody(id));
};

/** Gives every address a page of its own that can be read without running the site, and writes the sitemap. */
export const seo = () => ({
    name: 'portfolio-seo',
    transformIndexHtml: { order: 'pre', handler: (html) => fill(set(html, /()(<meta name="robots")/, owner), 'home') },
    generateBundle: { order: 'post', handler(_, bundle) {
        const home = bundle['index.html'];
        if (!home) return;
        for (const [id, { path }] of Object.entries(PAGES)) if (id !== 'home') this.emitFile({ type: 'asset', fileName: `${path.slice(1)}/index.html`, source: fill(String(home.source), id) });
        const urls = Object.values(PAGES).map(({ path }) => `  <url><loc>${SITE}${path}</loc><lastmod>${UPDATED}</lastmod></url>`);
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n` });
    } },
});
