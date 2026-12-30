// Who this portfolio is about. The contact room, the quick view, the guide and the page's titles all read it from here.
export const SITE = 'https://portfolio-umber-three-67.vercel.app';
export const NAME = 'Vishvajeet Tiwari';
export const FULL_NAME = 'Vishvajeet Kumar Tiwari';
export const SHORT_NAME = 'Vishvajeet Kumar';           // as on LinkedIn
export const ROLE = 'ServiceNow & AI Engineer';
/** Google Search Console > Settings > Ownership > "HTML tag": paste only what stands in content="…". Empty: no tag. */
export const GOOGLE_VERIFICATION = '';
/** The day the words of this portfolio last really changed; the sitemap and Google's profile data say so. */
export const UPDATED = '2026-12-30';

export const CONTACTS = [
    { id: 'linkedin', label: 'LinkedIn', name: 'Professional profile', url: 'https://www.linkedin.com/in/vishvajeet-kumar6213/' },
    { id: 'github', label: 'GitHub', name: '@vishu6213', url: 'https://github.com/vishu6213' },
    { id: 'message', label: 'Message', name: 'Write me an email', url: 'mailto:hie.vishu@gmail.com', address: 'hie.vishu@gmail.com' },
    { id: 'telegram', label: 'Telegram', name: '@vishu_069', url: 'https://t.me/vishu_069' },
    { id: 'instagram', label: 'Instagram', name: '@vi5hu', url: 'https://www.instagram.com/vi5hu' },
];
export const contact = (id) => CONTACTS.find((one) => one.id === id);
/** A message is written on the page itself (MailSheet.jsx), everything else opens in a new tab. */
export const openContact = ({ url }) => (url.startsWith('mailto:') ? window.dispatchEvent(new Event('mail-open')) : window.open(url, '_blank', 'noopener'));

// As on LinkedIn, the newest first
export const EXPERIENCE = [
    {
        year: '2026', jobs: [
            { role: 'Jr AI Engineer', at: 'Invariz', kind: 'Full-time', period: 'Sep 2026 – Now', about: 'I build ServiceNow applications with App Engine and bring AI into the platform.', tags: ['ServiceNow', 'App Engine', 'AI'] },
            { role: 'Graduate Engineering Trainee', at: 'Texmaco Rail & Engineering', kind: 'Full-time', period: 'Jun – Sep 2026', about: 'ServiceNow administration in a working company. In these months I also became a Certified System Administrator and a Certified Application Developer.', tags: ['ServiceNow', 'Administration'] },
            { role: 'Artificial Intelligence Engineer', at: 'PetriDish Media', kind: 'Full-time', period: 'Jan – Jun 2026', about: 'Six months of AI engineering on site, with generative AI at the centre.', tags: ['AI', 'Generative AI'] },
        ],
    },
    {
        year: '2025', jobs: [
            { role: 'Web Designer', at: 'Edunet Foundation', kind: 'Internship', period: 'Mar – Jun 2025', about: 'Web interfaces that work on every screen, from the layout to the finished page.', tags: ['Responsive design', 'Interface design'] },
        ],
    },
    {
        year: '2024', jobs: [
            { role: 'Web Developer', at: 'CodSoft', kind: 'Internship', period: 'Nov – Dec 2024', about: 'I built and deployed a tree species classifier, an offer letter generator and a personal portfolio, all responsive and tuned for speed.', tags: ['Web development', 'Responsive design'] },
            { role: 'Application Developer', at: 'AND Intern', kind: 'Internship', period: 'Jul – Sep 2024', about: 'Three months of coding and application development.', tags: ['Application development'] },
        ],
    },
];
