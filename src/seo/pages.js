/* What search engines, link previews and screen readers read: the 3D world has no words of its own. Everything here
   comes from the portfolio's own data. vite.config.js writes it into a page for every address; the running site uses
   the same titles (useDocumentMeta.js) and the same text (ScreenReaderOverlay.jsx). Plain JavaScript, no React. */
import { CONTACTS, EXPERIENCE, FULL_NAME, NAME, ROLE, SHORT_NAME, SITE, UPDATED } from '../data/profile.js';
import { PROJECT_FACTS } from '../components/guide/knowledge.js';
import { GALLERY_PROJECTS } from '../data/galleryProjects.js';
import { CERTIFICATES } from '../components/canvas/rooms/About/story/certificates.js';

const SUMMARY = `${NAME} (full name ${FULL_NAME}) is a ServiceNow and AI engineer who builds AI agents, retrieval systems and modern web apps, from the first idea to the finished product.`;
const SKILLS = {
    'AI and agents': ['AI agents', 'LLMs', 'RAG', 'Generative AI', 'LangChain', 'Machine Learning', 'Python'],
    ServiceNow: ['Administration', 'App Engine', 'Flow Designer', 'Service Catalog', 'Scripting', 'CMDB and CSDM'],
    'Web and 3D': ['React', 'Next.js', 'TypeScript', 'JavaScript', 'Three.js', 'GSAP', 'Tailwind CSS'],
    'Backend and data': ['Node.js', 'FastAPI', 'SQL', 'pgvector', 'MongoDB', 'Firebase', 'Git'],
};

export const PAGES = {
    home: { path: '/', title: `${NAME} — ${ROLE}`, description: `Portfolio of ${FULL_NAME}, ${ROLE}: AI agents, RAG systems and modern web apps, shown in an interactive 3D Japanese garden.` },
    quick: { path: '/quick', title: `${NAME}: experience, skills and projects at a glance`, description: `${NAME} on one page: ${ROLE}, work experience, ServiceNow certifications, AI projects and contact.` },
    about: { path: '/about', title: `About ${NAME} — ${ROLE}`, description: `Who ${FULL_NAME} is: a ServiceNow and AI engineer. Work experience, skills and certificates.` },
    gallery: { path: '/gallery', title: `Projects by ${NAME} — AI agents, RAG and web apps`, description: `Projects by ${NAME}: ${GALLERY_PROJECTS.map(({ title }) => title).join(', ')}.` },
    studio: { path: '/studio', title: `Animation Studio — ${NAME}`, description: `The animation room in the interactive 3D portfolio of ${NAME}, ${ROLE}.` },
    contact: { path: '/contact', title: `Contact ${NAME} — ${ROLE}`, description: `Get in touch with ${NAME}: LinkedIn, GitHub, email, Telegram and Instagram.` },
};

const safe = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
const away = (url, label) => `<a href="${safe(url)}">${safe(label)}</a>`;
const certificates = Object.values(CERTIFICATES).flatMap(({ items }) => items).filter(({ url }) => url !== '#');

const PARTS = {
    about: () => `<h2>About ${safe(NAME)}</h2><p>${safe(SUMMARY)} Some profiles, such as LinkedIn, show the shorter name ${safe(SHORT_NAME)}.</p>`,
    experience: () => `<h2>Experience</h2>${list(EXPERIENCE.flatMap(({ jobs }) => jobs).map(({ role, at, period, about }) => `<strong>${safe(role)}, ${safe(at)}</strong> (${safe(period)}). ${safe(about)}`))}`,
    projects: () => `<h2>Projects</h2>${list(GALLERY_PROJECTS.map(({ id, title, url, code, shortDescription, description }) => {
        const address = url || code, name = address ? away(address, title) : safe(title);
        return `<h3>${name}</h3><p>${safe(PROJECT_FACTS[id]?.what ?? shortDescription ?? description)}</p>`;
    }))}`,
    skills: () => `<h2>Skills</h2>${list(Object.entries(SKILLS).map(([group, names]) => `<strong>${safe(group)}:</strong> ${safe(names.join(', '))}`))}`,
    certificates: () => `<h2>Certificates</h2>${list(certificates.map(({ label, date }) => safe(date ? `${label} (${date})` : label)))}`,
    contact: () => `<h2>Contact</h2>${list(CONTACTS.map(({ label, url }) => away(url, url.startsWith('mailto:') ? `Email ${NAME}` : `${NAME} on ${label}`)))}`,
};
const SHOWN = { home: Object.keys(PARTS), quick: Object.keys(PARTS), about: ['about', 'experience', 'skills', 'certificates'], gallery: ['projects'], studio: ['about'], contact: ['about', 'contact'] };

/** The text of a page as HTML. */
export const pageText = (page) => SHOWN[page].map((part) => PARTS[part]()).join('');
const links = (page) => `<nav aria-label="Pages">${list(Object.entries(PAGES).filter(([id]) => id !== page).map(([, { path, title }]) => away(path, title)))}</nav>`;

/** What stands in the page before the site has started, and for readers that never start it. */
export const pageBody = (page) => `<main class="page-text"><h1>${safe(page === 'home' ? `${NAME}, ${ROLE}` : PAGES[page].title)}</h1>${pageText(page)}${links(page)}</main>`;

// What kind of page each one is; the profile pages are the ones about the person as a whole
const KINDS = { gallery: 'CollectionPage', studio: 'WebPage', contact: 'ContactPage' };

/** Who this site is about, in the words of schema.org. */
export const pageData = (page) => {
    const { path, title, description } = PAGES[page], person = `${SITE}/#person`, job = EXPERIENCE[0].jobs[0], kind = KINDS[page] ?? 'ProfilePage';
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Person', '@id': person, name: NAME, givenName: 'Vishvajeet', additionalName: 'Kumar', familyName: 'Tiwari', alternateName: [FULL_NAME, SHORT_NAME, 'Vishu'], jobTitle: ROLE, description: SUMMARY, url: `${SITE}/`,
                image: { '@type': 'ImageObject', url: `${SITE}/images/hero-bust.webp`, width: 866, height: 720, caption: NAME }, worksFor: { '@type': 'Organization', name: job.at }, knowsAbout: Object.values(SKILLS).flat(),
                sameAs: CONTACTS.filter(({ url }) => url.startsWith('http')).map(({ url }) => url),
            },
            { '@type': 'WebSite', '@id': `${SITE}/#website`, url: `${SITE}/`, name: NAME, alternateName: [`${NAME} Portfolio`, FULL_NAME], publisher: { '@id': person }, inLanguage: 'en' },
            { '@type': kind, '@id': `${SITE}${path}#page`, url: `${SITE}${path}`, name: title, description, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': person }, dateModified: `${UPDATED}T00:00:00+00:00`, inLanguage: 'en', ...(kind === 'ProfilePage' && { mainEntity: { '@id': person } }) },
        ],
    };
};
