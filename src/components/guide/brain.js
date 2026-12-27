/*
 * Vishu's mind: a small search engine that runs in the visitor's browser. A question is compared with every way of asking
 * the notes know (TF-IDF over words, plus letter triples so typing mistakes still match); projects and skills are
 * recognised by name; and the last project stays in mind for "what is it built with?". No service, no key, no cost.
 */
import { NOTES, OTHER_TECH, POPULAR, PROJECT_FACTS, UNOFFERED, USED_TECH, projectNotes, skillNotes } from './knowledge';

const clean = (text) => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, '')
    .replace(/\b(next|three|node)[. ]?js\b/g, '$1js').replace(/[^\p{L}\p{M}\p{N}+#]+/gu, ' ').trim();
const words = (text) => clean(text).split(' ').filter(Boolean);

// Words that mean the same here; the first of each row stands for all of them
const SAME = [
    'project projects projekt projct prject proyect प्रोजेक्ट', 'skill skills skil skils स्किल', 'make made built build building create created developed banaya banaye banayi banate banata bana banai banaai',
    'who kaun kon koun कौन', 'which kaunse kaunsa kaunsi konse konsa konsi', 'how kaise kese', 'you your yourself yours tum tumhara tumhare aap aapka aapke he his him she her they their vishvajeet vishus isne isko iska iske uska uske usne',
    'contact kontact sampark संपर्क', 'email mail gmail e-mail', 'show dikhao dikha dikhana', 'tell batao bata btao bataiye bolo', 'work kaam kam काम', 'experience experiance exp anubhav',
    'certificate certificates certification certifications certs', 'year years saal', 'good acha achha accha badhiya bdiya', 'best sabse top', 'website site web webpage', 'resume cv biodata', 'learn study padhai education',
    'where kahan kaha kidhar', 'much many kitna kitne kitni', 'hire hiring', 'know aata aati aate jaante jante knows', 'mobile phone number', 'favourite favorite', 'have has got', 'technology technologies tech stack',
    'hello hi hey hii hiii helo namaste namaskar नमस्ते', 'thanks thank thanku thankyou shukriya dhanyavad dhanyawad',
];
const ROOT = new Map(SAME.flatMap((row) => { const all = row.split(' '); return all.map((word) => [word, all[0]]); }));
const EMPTY = new Set('a an the is are am was were be to of in on at for and or do does did can could would will please me my i im it its this that with about any some also wat ur r u hai hain ho hu hun ka ki ke ko se mein me main par pe kya bhi to toh aur na yeh ye wo woh ek koi kuch mujhe mera mere yaar bhai bro sir there here just really also'.split(' '));

// They shape a question but do not say what it is about
const GENERIC = new Set('what whats which how who when why where you tell show give get got gave done doing go going way ways thing things like really work works karte karta karti karo kar know explain simple simply word words your have has had there then than so more much many should make need want use used using offer possible currently ever every one other from kind someone something anything see read let lets account live prefer won win before after chahiye hota hote hoti baare apne apna apni kitna kitne kitni good best right look looking find check where got take run runs'.split(' '));

const stem = (word) => (word.length > 6 && word.endsWith('ing') ? word.slice(0, -3) : word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word);
const root = (word) => ROOT.get(word) ?? ROOT.get(stem(word)) ?? stem(word);
const triples = (word) => { const w = ` ${word} `; return word.length < 4 ? [] : Array.from({ length: w.length - 2 }, (_, i) => `~${w.slice(i, i + 3)}`); };
const features = (text) => {
    const all = words(text), kept = all.filter((word) => !EMPTY.has(word)), bag = new Map();
    const add = (key, weight) => bag.set(key, (bag.get(key) ?? 0) + weight);
    (kept.length ? kept : all).forEach((word) => { const weight = GENERIC.has(word) || GENERIC.has(root(word)) ? 0.3 : 1; add(root(word), weight); triples(root(word)).forEach((t) => add(t, 0.16 * weight)); });
    return bag;
};

const listed = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** Number of letters to change to turn one word into the other, counted up to 3. */
const distance = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        row = next;
    }
    return row[b.length];
};
// "open the contact room", "gallery mein le chalo": the visitor names a door
const DOORS = [
    { room: 'gallery', name: 'Gallery', said: /\b(gallery|galery|galary)\b/ },
    { room: 'contact', name: 'Contact', said: /\b(contact|kontact|harbou?r)\b/ },
    { room: 'studio', name: 'Animation', said: /\b(animation|studio)\b/ },
    { room: 'about', name: 'About', said: /\babout (me )?(room|section|page|door|gate|wala|kholo|khol|mein|me|pe|par|chalo|jao)\b|\b(to|open|visit|enter) (the )?about$/ },
];
const GOING = /\b(open|go|take|enter|visit|walk|room|section|page|door|gate|kholo|khol|chalo|jao|jana|jaana|kamra|darwaza)\b/;
const findDoor = (text) => (GOING.test(text) ? DOORS.find(({ said }) => said.test(text)) : undefined);

/** Which side of a project a question is about; the first match counts. */
const PARTS = [
    ['link', /\b(link|url|live|demo|open|website|kholo|try|download|(?<!vs )code|github|repo|source code|dikhao)\b|\bwhere\b|\b(see|show me) (it|the)\b/],
    ['tech', /\b(tech|technology|technologies|stack|language|languages|framework|tools|built with|made with|build with|kis mein|kisme)\b|\b(what|which)\b.*\b(use|uses|used|using)\b|^(?!who).*\buses\b/],
    ['problem', /\b(different|better than|compared?|problem|why|purpose|need|solve|solves|challenge|kyu|kyun|point of)\b/],
    ['how', /\b(which models?|what models?|remember|how|work|works|architecture|kaise|inside|pipeline|under the hood)\b/],
    ['features', /\b(sources?|cite|support|safe|can|do|does|feature|features|function|functions|capabilities|offer|kya karta)\b/],
];
const DEFINE = /\b(what is|what are|whats|what does|explain|meaning|define|definition|difference|kya hai|kya hota|kya hote|matlab|mean)\b/;
const ABOUT_PERSON = /\b(you|your|he|his|she|her|they|their|vishvajeet|vishvajeets|experience|know|knows|aata|aati|skill|skills)\b/;
const MEMORY = 'vishu-asked';

/** `projects`, `skills` (names) and `certificates` ({ label }) come from the portfolio's own data. */
export const createBrain = ({ projects, skills, certificates }) => {
    const facts = { projects, skills, certificates };
    const notes = [...NOTES, ...projects.flatMap(projectNotes), ...skillNotes(skills)];
    const byId = new Map(notes.map((one) => [one.id, one]));

    // ---- the index --------------------------------------------------------------------------------------------------
    const entries = notes.filter(({ project, skill }) => !project && !skill).flatMap((one) => [one.q, ...one.asks].map((ask) => ({ one, bag: features(ask) })));
    const seen = new Map();
    entries.forEach(({ bag }) => bag.forEach((_, key) => seen.set(key, (seen.get(key) ?? 0) + 1)));
    const rare = (key) => Math.log(1 + entries.length / (1 + (seen.get(key) ?? 0)));
    const weigh = (bag) => {
        const vector = new Map([...bag].map(([key, n]) => [key, n * rare(key)]));
        const length = Math.hypot(...vector.values()) || 1;
        vector.forEach((value, key) => vector.set(key, value / length));
        return vector;
    };
    entries.forEach((entry) => { entry.vector = weigh(entry.bag); });
    // besides the closest way of asking, the subject of the whole note counts
    const themes = new Map(notes.filter(({ project, skill }) => !project && !skill).map((one) => [one, weigh(features([one.q, ...one.asks].join(' ')))]));
    const search = (text) => {
        const question = weigh(features(text)), best = new Map(), alike = (vector) => { let score = 0; question.forEach((value, key) => { score += value * (vector.get(key) ?? 0); }); return score; };
        entries.forEach(({ one, vector }) => {
            const score = alike(vector);
            if (score > (best.get(one) ?? 0)) best.set(one, score);
        });
        return [...best].map(([one, score]) => ({ one, score: score + 0.3 * alike(themes.get(one)) })).sort((a, b) => b.score - a.score);
    };

    // ---- spelling: a word nobody knows becomes the known one it is nearest to -------------------------------------------
    const vocabulary = new Set([...ROOT.keys(), ...EMPTY, ...entries.flatMap(({ one }) => [one.q, ...one.asks].flatMap(words)), ...skills.flatMap(words), ...projects.flatMap(({ title }) => words(title)), ...OTHER_TECH.flatMap(words), ...Object.keys(USED_TECH)]);
    const roots = new Set([...vocabulary].map(root));
    const long = [...vocabulary].filter((word) => word.length > 4);
    const spell = (word) => (word.length < 5 || vocabulary.has(word) ? word : long.find((known) => known[0] === word[0] && distance(known, word) === 1) ?? word);
    /** Share of the words that matter which are known at all. */
    const familiar = (text) => { const kept = words(text).filter((word) => !EMPTY.has(word) && !GENERIC.has(word)); return kept.length ? kept.filter((word) => vocabulary.has(word) || roots.has(root(word))).length / kept.length : 1; };

    // ---- names of projects and skills ----------------------------------------------------------------------------------------
    const ALIASES = { rag: ['rag system', 'rag project', 'rag engine', 'rag app', 'ai rag', 'your rag', 'this rag'], 'team-task-manager': ['team task manager', 'task manager', 'taskmanager', 'task app', 'task management app'], neurobase: ['neurobase', 'neuro base', 'crypto agent', 'crypto assistant'], vshu: ['vshu'], zyra: ['zyra', 'zaira', 'zira'], codey: ['codey', 'cody'] };
    const names = projects.flatMap(({ id, title }) => (ALIASES[id] ?? [clean(title)]).map((name) => ({ id, name })));
    const findProject = (text) => {
        const line = ` ${text} `, all = words(text);
        return (names.find(({ name }) => line.includes(` ${name} `))
            ?? names.find(({ name }) => !name.includes(' ') && name.length > 4 && all.some((word) => !vocabulary.has(word) && word[0] === name[0] && distance(word, name) <= (name.length > 6 ? 2 : 1))))?.id;
    };
    const SAID = { ML: ['machine learning', 'ml'], 'Deep Learning': ['deep learning', 'dl'], 'Gen AI': ['generative ai', 'gen ai', 'genai'], LLMs: ['llms', 'llm', 'large language models'], JavaScript: ['javascript', 'js'], 'Soft Eng': ['software engineering'], 'Next.js': ['nextjs'], 'Three.js': ['threejs'], React: ['react', 'reactjs'], AI: [] };
    const known = skills.flatMap((skill) => (SAID[skill] ?? [clean(skill)]).map((name) => ({ skill, name }))).sort((a, b) => b.name.length - a.name.length);
    const givers = [...new Set(certificates.map(({ label }) => label.split(' - ')[0]))].map((full) => ({ name: clean(full).split(' ')[0], labels: certificates.filter(({ label }) => label.startsWith(full)).map(({ label, date }) => `${label.replace(' - ', ': ')} (${date})`) }));
    const named = (list, line) => list.find((name) => line.includes(` ${clean(name)} `));
    const title = (name) => (name.length < 4 || name === 'php' ? name.toUpperCase() : name.replace(/\b\w/g, (letter) => letter.toUpperCase()));

    // ---- what was asked already, so that it is not suggested again ---------------------------------------------------------------
    const asked = new Set();
    try { JSON.parse(localStorage.getItem(MEMORY) ?? '[]').forEach((id) => { if (byId.has(id)) asked.add(id); }); } catch { /* private window: start afresh */ }
    const remember = (id) => {
        asked.add(id);
        try { localStorage.setItem(MEMORY, JSON.stringify([...asked])); } catch { /* it still works for this visit */ }
    };
    const shown = new Map();                                        // how often each suggestion was offered without being taken
    const offerable = notes.filter(({ id }) => !UNOFFERED.includes(id)).map(({ id }) => id);
    /** Three questions that fit after `id` and were not asked yet; what was passed over before comes later. */
    const suggest = (id, count = 3) => {
        const near = byId.get(id)?.next ?? [], further = near.flatMap((one) => byId.get(one)?.next ?? []);
        const pool = [...new Set([...near, ...further, ...POPULAR, ...offerable])].filter((one) => byId.has(one) && one !== id && !UNOFFERED.includes(one));
        let left = pool.filter((one) => !asked.has(one));
        if (left.length < count) { asked.clear(); left = pool; }        // everything was asked: begin again
        const place = new Map(left.map((one, i) => [one, i + (shown.get(one) ?? 0) * 4]));
        const picked = left.sort((a, b) => place.get(a) - place.get(b)).slice(0, count);
        picked.forEach((one) => shown.set(one, (shown.get(one) ?? 0) + 1));
        return picked.map((one) => ({ id: one, q: byId.get(one).q }));
    };

    // ---- answers --------------------------------------------------------------------------------------------------------------------
    let last = null;                                                    // the project the talk is about
    const answer = (one) => {
        remember(one.id);
        last = one.project ?? (one.card && one.card !== 'all' ? one.card : null);
        return { id: one.id, text: typeof one.a === 'function' ? one.a(facts) : one.a, to: one.to, card: one.card, next: suggest(one.id) };
    };
    const free = (id, text, to, near) => ({ id, text, to, next: suggest(near) });
    const partOf = (text, fallback = 'what') => PARTS.find(([, said]) => said.test(text))?.[0] ?? fallback;

    /** The answer to a typed question; `id` names what was understood. */
    const ask = (question) => {
        const text = words(question).map(spell).join(' '), line = ` ${text} `, all = words(text);
        const plain = clean(question), exact = notes.find(({ q, asks }) => clean(q) === plain || asks.some((one) => clean(one) === plain));
        if (exact) return answer(exact);
        const bare = known.find(({ name }) => name === text);
        if (bare) return answer(byId.get(`skill:${bare.skill}`));

        const door = findDoor(text);
        if (door) return free(`room:${door.room}`, `The ${door.name} room is ready when you are.`, [{ label: `Go to ${door.name}`, room: door.room }], 'tour');

        const project = findProject(text);
        if (project && PROJECT_FACTS[project]) return answer(byId.get(`${project}:${DEFINE.test(text) && !/\b(tech|stack|built|use|used)\b/.test(text) ? 'what' : partOf(text)}`));

        const found = search(text), sure = familiar(text), top = sure < 0.5 || (sure < 0.7 && (found[0]?.score ?? 0) < 0.62) ? 0 : found[0]?.score ?? 0, first = found[0]?.one;
        // "what is it built with?", "show me the link": still about the last project
        if (last && all.length < 9 && /\b(it|its|this|that|isme|isne|iska|iski|usme|uska|uski|link|demo|code|tech|stack|features)\b/.test(text) && (top < 1.1 || /\b(it|its)\b/.test(text))) {
            const part = partOf(text, null);
            if (part) return answer(byId.get(`${last}:${part}`));
        }

        const skill = known.find(({ name }) => line.includes(` ${name} `))?.skill;
        const personal = ABOUT_PERSON.test(text) && !DEFINE.test(text), general = /^(what-|rag-vs)/.test(first?.id ?? '');
        const works = /\b(projects?|apps?|websites?|built|made|done)\b/.test(text), certified = /\bcertif/.test(text), coded = /\b(github|repo|repository|source)\b/.test(text);
        if (skill && !works && !certified && !coded && (personal ? top < 1.15 || general : !general && top < 0.9)) return answer(byId.get(`skill:${skill}`));
        const giver = certified && givers.find(({ name }) => line.includes(` ${name} `));
        if (giver) return free(`from:${giver.name}`, `${listed(giver.labels)}.`, [{ label: 'Visit About', room: 'about' }], 'certificates');
        const used = named(Object.keys(USED_TECH), line);
        if (used && top < 1) return answer(byId.get(`${USED_TECH[used]}:how`));
        const other = named(OTHER_TECH, line);
        if (other && top < 1) {
            const course = certificates.find(({ label }) => clean(label).split(' ').includes(other));
            return course
                ? free(`course:${other}`, `There is a certificate for it: ${course.label.replace(' - ', ', ')}.`, [{ label: 'Visit About', room: 'about' }], 'certificates')
                : free(`other:${other}`, `${title(other)} does not appear in this portfolio, so I won’t claim it. Vishvajeet can tell you more directly.`, [{ label: 'Write an email', contact: 'message' }], 'skills');
        }
        if (top >= 0.42) return answer(first);
        const near = found.filter(({ one, score }) => score > 0.3 && sure >= 0.5 && !UNOFFERED.includes(one.id)).slice(0, 3).map(({ one }) => ({ id: one.id, q: one.q }));
        return {
            id: 'unknown',
            text: near.length ? 'I’m not sure I understood. Did you mean one of these?' : 'I don’t have an answer to that. I can help with projects, skills, experience, hiring and the technology behind them.',
            to: near.length ? [] : [{ label: 'Ask by email', contact: 'message' }], next: near.length ? near : suggest('help'),
        };
    };

    /** Questions that fit what is being typed. Every word must begin some word of the question. */
    const complete = (typed, count = 4) => {
        const parts = words(typed);
        if (clean(typed).length < 2) return [];
        return offerable.map((id) => {
            const { q, asks } = byId.get(id), own = words(q), other = asks.flatMap(words);
            let score = asked.has(id) ? -0.5 : 0;
            for (const part of parts) {
                if (own.some((word) => word.startsWith(part))) score += part.length > 2 ? 2 : 1;
                else if (part.length > 2 && other.some((word) => word.startsWith(part))) score += 0.8;
                else if (!EMPTY.has(part)) return null;
            }
            return { id, q, score: score + (POPULAR.includes(id) ? 0.4 : 0) - own.length * 0.02 };
        }).filter((one) => one?.score > 0.5).sort((a, b) => b.score - a.score).slice(0, count).map(({ id, q }) => ({ id, q }));
    };

    return { ask, pick: (id) => answer(byId.get(id)), suggest, complete, forget: () => { last = null; shown.clear(); }, size: notes.length };
};
