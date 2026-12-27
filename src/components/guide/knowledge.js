/*
 * Everything Vishu, the portfolio's assistant, can talk about. Each note is a question with its answer:
 *   { id, q, a, asks, to, next, card }
 *   q     the question as it is suggested to the visitor
 *   a     the answer, or a function of the facts { projects, skills, certificates, tech } read from the portfolio's own data
 *   asks  other ways to ask it (Hinglish is understood too; answers are always English)
 *   to    buttons: { label, room } walks there, { label, contact } opens a link, { label, quick } opens the quick view
 *   next  notes to suggest afterwards
 * Only facts found in the portfolio, the linked sites or the public repositories. What is not known is said openly.
 */
const room = (label, id) => ({ label, room: id });
const link = (label, id) => ({ label, contact: id });
const email = link('Write an email', 'message'), linkedin = link('LinkedIn', 'linkedin'), github = link('GitHub', 'github');
const quick = { label: 'Open quick view', quick: true };
const gallery = room('Visit the Gallery', 'gallery'), about = room('Visit About', 'about');
const note = (id, q, a, asks = [], { to = [], next = [], card } = {}) => ({ id, q, a, asks, to, next, card });
const listed = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const from = (certificates, pattern) => listed(certificates.filter(({ label }) => pattern.test(label)).map(({ label }) => label.replace(' - ', ': ')));

/** What there is to say about each project beyond its card. */
export const PROJECT_FACTS = {
    neurobase: {
        what: 'Neurobase is an AI assistant for crypto on the Base network. You chat with it to explore tokens, simulate swaps and check contracts for risk.',
        problem: 'Blockchain apps expect you to understand wallets, gas fees and exchanges. Neurobase lets you say what you want in plain language and does the translation.',
        features: 'It has an AI chat agent, swap simulation with price impact and gas estimates, an NFT explorer, contract risk analysis and a whale alert feed. On-chain actions run in a simulation-first mode.',
        how: 'The chat agent runs on Google Gemini. Coinbase AgentKit connects it to on-chain actions, Wagmi and RainbowKit handle the wallet, and Supabase stores the data.',
        next: ['what-agent', 'rag:what', 'projects-ai'],
    },
    rag: {
        what: 'The RAG System answers questions using only the documents you give it, and names its sources with every answer.',
        problem: 'A general language model does not know your private documents and may invent an answer. This system looks up the matching passages first and answers only from those.',
        features: 'It takes in PDFs and web pages, splits them into chunks, stores them as embeddings and answers through a REST API, with references to the source.',
        how: 'Documents are split into chunks and turned into embeddings, which are stored in Supabase with pgvector. A question is embedded the same way, the closest passages are retrieved, and the language model may answer only from them.',
        next: ['what-rag', 'what-embeddings', 'rag-vs-tuning'],
    },
    vshu: {
        what: 'Vshu is a Windows workspace for running coding agents in parallel. Every task gets its own Git worktree, terminal and browser.',
        problem: 'Two agents editing the same checkout can overwrite each other’s work and leave a tangled diff. Vshu keeps every task separate until you decide to merge it.',
        features: 'It runs Claude Code, Codex, OpenCode and more than 35 other command line agents side by side. Each task has a terminal, a browser the agent can drive, and a diff to review before merging.',
        how: 'Each task is a separate Git worktree, so agents never share files. The agent’s terminal and browser sit next to the code, and a diff shows exactly what changed.',
        next: ['what-worktree', 'codey:what', 'what-multi-agent'],
    },
    zyra: {
        what: 'Zyra is an animated desktop companion. It talks with you in real time, remembers your preferences and carries out everyday tasks.',
        problem: 'Most assistants forget you after each session. Zyra follows a conversation, remembers earlier requests and responds with voice and expression.',
        features: 'You talk to it by voice. It can search the web, find videos and control desktop apps, and its avatar reacts while it speaks.',
        how: 'Voice is streamed in both directions, Gemini handles the conversation, ChromaDB keeps the long-term memory, and Live2D and VRM bring the avatar to life.',
        next: ['what-vector', 'what-agent', 'codey:what'],
    },
    codey: {
        what: 'Codey is a local-first AI coding studio: an editor, a terminal and agent chat in one workspace for each repository.',
        problem: 'Switching between models and tools makes it easy to lose the reasoning behind a change. Codey keeps the whole history in one searchable place.',
        features: 'You can switch between AI models in one session, search every past conversation, run builds in a built-in terminal and review changes side by side. It is open source under the MIT licence.',
        how: 'It is written mainly in TypeScript. Project history is stored in a SQLite database on your own machine, and agent tasks run in isolated Git worktrees.',
        next: ['vshu:what', 'open-source', 'what-worktree'],
    },
    'team-task-manager': {
        what: 'Team Task Manager is a full-stack web app where teams plan projects, assign tasks and follow their progress.',
        problem: 'Work gets lost when nobody can see who is doing what. This app gives a team one shared view of every task, with a clear owner and status.',
        features: 'Admins create projects and assign members. Tasks move from to-do to completed, and a dashboard shows what is pending, finished or overdue.',
        how: 'The front end is React with Tailwind CSS. The back end is Node.js and Express with a MongoDB database, and sign-in uses JSON Web Tokens with admin and member roles.',
        next: ['projects-web', 'build-website', 'full-stack'],
    },
};

/** Every project gets the same set of questions. */
export const projectNotes = (project) => {
    const { id, url, code, techStack } = project, title = id === 'rag' ? 'the RAG System' : project.title, facts = PROJECT_FACTS[id];
    if (!facts) return [];
    const open = [...(url && url !== code ? [{ label: `Open ${project.title}`, url }] : []), ...(code ? [{ label: 'View the code', url: code }] : [])], more = { to: open, card: id };
    const say = (part, q, a, extra) => ({ ...note(`${id}:${part}`, q, a, [], { ...more, ...extra }), project: id, part });
    return [
        say('what', `What is ${title}?`, facts.what, { next: [`${id}:features`, `${id}:tech`, `${id}:problem`] }),
        say('features', `What can ${title} do?`, facts.features, { next: [`${id}:how`, `${id}:tech`, ...facts.next] }),
        say('problem', `What problem does ${title} solve?`, facts.problem, { next: [`${id}:how`, `${id}:features`, ...facts.next] }),
        say('how', `How does ${title} work?`, facts.how, { next: [...facts.next, `${id}:tech`] }),
        say('tech', `What is ${title} built with?`, `It is built with ${listed(techStack)}.`, { next: [`${id}:how`, ...facts.next] }),
        say('link', `Where can I see ${title}?`, code && url !== code ? `${title} is live, and its code is on GitHub.` : code ? `There is no public demo yet, but the code of ${title} is on GitHub.` : `${title} has its own website. Here is the link.`, { next: [`${id}:features`, ...facts.next] }),
    ];
};

export const NOTES = [
    // ---- the person ----------------------------------------------------------------------------------------------
    note('who', 'Who is Vishvajeet?', 'Vishvajeet Tiwari is a ServiceNow and AI engineer who builds AI agents, retrieval systems and modern web apps, from the first idea to the finished product.',
        ['tell me about vishvajeet', 'tell me about yourself', 'introduce yourself', 'about vishvajeet', 'background', 'summary', 'yeh kaun hai', 'vishvajeet kaun hai', 'iske baare mein batao', 'apne baare mein batao', 'owner of this portfolio', 'bio', 'profile', 'describe yourself'], { to: [about, linkedin], next: ['projects', 'experience', 'skills'] }),
    note('role', 'What does Vishvajeet do?', 'Vishvajeet works as a ServiceNow and AI engineer. The focus is software that acts on its own: AI agents, assistants that answer from documents, and the interfaces around them.',
        ['what do you do', 'job role', 'designation', 'profession', 'current role', 'current job', 'job title', 'kya karte ho', 'kya kaam karta hai', 'occupation', 'specialization', 'what kind of engineer', 'do for a living', 'what does he do', 'what does she do', 'what do they do'], { to: [about], next: ['servicenow', 'projects-ai', 'experience'] }),
    note('experience', 'How much experience does Vishvajeet have?', 'AI engineering and web design since 2024, and ServiceNow since 2026. The current role is Jr AI Engineer at Invariz, since September 2026.',
        ['experience', 'work experience', 'real world experience', 'practical experience', 'how many years of experience', 'career', 'job history', 'journey', 'timeline', 'employment history', 'career summary', 'background and experience', 'kitne saal ka experience hai', 'kab se kaam kar rahe ho', 'senior or junior', 'when did you start', 'first job'], { to: [linkedin, about], next: ['servicenow', 'projects', 'certificates'] }),
    note('company', 'Where has Vishvajeet worked?', 'At Invariz since September 2026. Before that at Texmaco Rail & Engineering and PetriDish Media in 2026, and as an intern at Edunet Foundation (2025), CodSoft and AND Intern (2024).',
        ['where have you worked', 'invariz', 'texmaco', 'petridish', 'edunet', 'codsoft', 'and intern', 'which company', 'employer', 'current company', 'previous companies', 'kahan kaam kiya hai', 'internship', 'clients', 'who have you worked for'], { to: [linkedin], next: ['experience', 'certificates', 'references'] }),
    note('servicenow', 'What is Vishvajeet’s ServiceNow experience?', 'Vishvajeet has worked with ServiceNow since 2026, first at Texmaco Rail & Engineering and now at Invariz, and holds three ServiceNow certifications: Certified System Administrator (CSA), Certified Application Developer (CAD) and CIS-DF, which covers the CMDB and CSDM.',
        ['servicenow', 'service now', 'do you know servicenow', 'servicenow developer', 'servicenow engineer', 'servicenow aata hai', 'now platform experience', 'servicenow work', 'role in servicenow', 'servicenow projects', 'servicenow certified', 'servicenow certificates', 'servicenow certification', 'csa', 'cad', 'cis df', 'cmdb', 'csdm'], { to: [linkedin, email], next: ['what-servicenow', 'servicenow-ai', 'certificates'] }),
    note('servicenow-ai', 'How do ServiceNow and AI fit together?', 'ServiceNow holds a company’s requests, incidents and knowledge articles. AI can summarise them, answer common questions and handle routine steps, so people spend their time on the difficult cases.',
        ['ai in servicenow', 'servicenow ai use cases', 'why servicenow and ai', 'servicenow ai engineer meaning', 'now assist', 'servicenow automation', 'how can ai help servicenow', 'use of ai in servicenow'], { next: ['what-itsm', 'what-agent', 'servicenow'] }),
    note('strengths', 'What are Vishvajeet’s strengths?', 'Judging by the work here: taking AI from an idea to something people can use, covering both the engineering and the interface, and finishing products with real polish.',
        ['what are you good at', 'strong points', 'expertise', 'best at', 'superpower', 'kis cheez mein ache ho', 'usp', 'what makes you different', 'unique'], { to: [gallery], next: ['why-hire', 'projects-best', 'skills'] }),
    note('why-hire', 'Why should I hire Vishvajeet?', 'Six projects here show the range: agents, retrieval, desktop tools and full-stack web apps, each designed as well as engineered. This portfolio is itself one of the samples.',
        ['why should we hire you', 'why hire', 'why you', 'convince me', 'value', 'what do you bring', 'good fit', 'good candidate', 'right person for the job', 'kyu hire kare', 'reason to hire'], { to: [quick, email], next: ['projects-best', 'hire', 'strengths'] }),
    note('weakness', 'What are Vishvajeet’s weaknesses?', 'That is a fair interview question, and one for Vishvajeet to answer in person. I can only speak for what is in the portfolio.',
        ['weakness', 'weak points', 'what are you bad at', 'areas of improvement', 'kamzori'], { to: [email], next: ['strengths', 'learning', 'projects-best'] }),
    note('process', 'How does Vishvajeet approach a project?', 'The projects here follow one pattern: start from a concrete problem, choose the simplest approach that solves it, build it end to end, then refine how it feels to use.',
        ['how do you work', 'work process', 'workflow', 'approach', 'methodology', 'agile', 'how do you solve problems', 'kaise kaam karte ho', 'development process', 'approach a problem'], { to: [gallery], next: ['vshu:problem', 'rag:problem', 'hire'] }),
    note('learning', 'How does Vishvajeet keep learning?', ({ certificates }) => `Through steady certification and by building. There are ${certificates.length} certificates here, and the newest are the ServiceNow ones from summer 2026.`,
        ['keep up to date', 'latest certificate', 'newest certificate', 'self taught', 'how did you learn', 'continuous learning', 'learn new technology', 'kaise seekha', 'upskilling'], { to: [about], next: ['certificates-ai', 'certificates-cloud', 'open-source'] }),
    note('team', 'Does Vishvajeet work well in a team?', 'Several projects are about teamwork, such as Team Task Manager and Vshu, which keeps parallel work from colliding. For references, LinkedIn or a direct conversation is best.',
        ['teamwork', 'team player', 'collaboration skills', 'soft skills', 'communication skills', 'leadership', 'team mein kaam'], { to: [linkedin], next: ['team-task-manager:what', 'process', 'references'] }),
    note('references', 'Are there references or testimonials?', 'Not in this portfolio. Please ask by email or look at the LinkedIn profile.',
        ['testimonials', 'reviews', 'recommendations', 'feedback from clients', 'reference check'], { to: [linkedin, email], next: ['certificates', 'projects-best', 'github'] }),
    note('education', 'What is Vishvajeet’s education?', 'The degree is not listed here, so I would rather not guess. LinkedIn has it, and the certificates are in the About room.',
        ['education', 'college', 'university', 'degree', 'school', 'graduation', 'btech', 'qualification', 'padhai kahan se ki', 'study computer science', 'what did you study', 'academic'], { to: [linkedin, about], next: ['certificates', 'learning', 'experience'] }),
    note('location', 'Where is Vishvajeet based?', 'The location is not published here. Please ask directly, especially if time zones or office days matter for your role.',
        ['where are you from', 'location', 'which city', 'which country', 'abroad', 'where do you live', 'address', 'time zone', 'timezone', 'kahan rehte ho', 'kahan se ho', 'nationality'], { to: [email, linkedin], next: ['remote', 'hire', 'contact'] }),
    note('personal', 'Can you share personal details?', 'I keep to professional topics. For anything personal, please ask Vishvajeet directly.',
        ['age', 'how old are you', 'umar kya hai', 'birthday', 'married', 'shaadi', 'girlfriend', 'boyfriend', 'family', 'religion', 'caste', 'hobbies', 'favourite food', 'favourite movie', 'height', 'politics'], { to: [email], next: ['who', 'projects', 'experience'] }),
    note('languages', 'Which languages does Vishvajeet speak?', 'This portfolio is in English, and I also understand questions in Hinglish. For anything more, please ask directly.',
        ['spoken languages', 'speak hindi', 'speak english', 'hindi aati hai', 'english fluency', 'mother tongue'], { to: [email], next: ['programming', 'contact', 'who'] }),

    // ---- hiring -------------------------------------------------------------------------------------------------------
    note('hire', 'Is Vishvajeet available for work?', 'The best way to find out is a short message with the role or project, the timeline and what you need. LinkedIn or email both work.',
        ['can i hire you', 'hire you', 'are you available', 'open to work', 'looking for a job', 'job offer', 'job opportunity', 'vacancy', 'we are hiring', 'kaam karoge', 'hire karna hai', 'available ho', 'interested in a role', 'recruiter', 'interview', 'discuss a project with you', 'offer you a job', 'new opportunities', 'work with you', 'collaborate', 'work together', 'lets work together', 'we have an opening', 'opening for an engineer', 'we have a position', 'join our team'], { to: [linkedin, email], next: ['freelance', 'hire-message', 'remote'] }),
    note('hire-message', 'What should I include in my message?', 'Three things are enough: what you want to build or fill, when you need it, and how to reach you. A link to your company or product helps.',
        ['what should i write', 'what to write in the email', 'how to approach you', 'message template', 'what information do you need'], { to: [email, linkedin], next: ['reply', 'rates', 'freelance'] }),
    note('freelance', 'Does Vishvajeet take freelance projects?', 'That depends on the project and the timing, so please describe it in a short message.',
        ['freelance', 'freelancer', 'accept contract jobs', 'maintenance and support', 'contract work', 'part time', 'side project', 'project karwana hai', 'consulting', 'full time or freelance', 'gig'], { to: [email, linkedin], next: ['build-chatbot', 'build-website', 'rates'] }),
    note('remote', 'Can Vishvajeet work remotely?', 'Remote work, office days and relocation are not covered here. Please mention your setup in a message and you will get a clear answer.',
        ['remote', 'work from home', 'hybrid', 'onsite', 'relocate', 'relocation', 'willing to travel', 'visa', 'office'], { to: [email, linkedin], next: ['hire', 'location', 'notice'] }),
    note('notice', 'What is the notice period?', 'It is not published here. Please ask by email or on LinkedIn.',
        ['notice period', 'joining date', 'when can you start', 'immediate joiner', 'how soon can you join', 'kab join karoge', 'start date', 'when can you join'], { to: [email, linkedin], next: ['hire', 'remote', 'salary'] }),
    note('salary', 'What are the salary expectations?', 'That is best discussed directly, once the role is clear.',
        ['expected salary', 'salary', 'ctc', 'current ctc', 'package', 'compensation', 'pay', 'kitni salary'], { to: [email, linkedin], next: ['hire', 'notice', 'remote'] }),
    note('rates', 'How much does a project cost?', 'It depends on scope and timeline. Send a short description and you can discuss a price from there.',
        ['how much do you charge', 'price', 'rate', 'hourly rate', 'rate per hour', 'cost', 'budget', 'quote', 'fees', 'charges kya hain', 'kitna paisa loge', 'kitne paise', 'estimate', 'pricing', 'how much for a website', 'how much does a website cost'], { to: [email], next: ['hire-message', 'duration', 'freelance'] }),
    note('duration', 'How long does a project take?', 'It depends on scope: a small website and an AI assistant with your own data are very different jobs. Describe yours and ask for an estimate.',
        ['how long will it take', 'timeline', 'delivery time', 'deadline', 'turnaround', 'kitna time lagega', 'how fast can you build'], { to: [email], next: ['rates', 'process', 'hire-message'] }),
    note('resume', 'Where can I find the resume?', 'There is no resume to download here yet. The quick view has the essentials on one page, and LinkedIn has the rest.',
        ['resume', 'cv', 'download resume', 'curriculum vitae', 'biodata', 'resume dikhao', 'resume pdf', 'portfolio pdf'], { to: [quick, linkedin], next: ['experience', 'certificates', 'projects'] }),
    note('build-chatbot', 'Can Vishvajeet build an AI assistant for my company?', 'The RAG System is that kind of work: it answers from your own documents and cites its sources. Describe your documents and users in a message to start.',
        ['build a chatbot', 'chatbot for my website', 'ai for my business', 'ai assistant for my company', 'customer support bot', 'make a bot for me', 'custom gpt', 'mere business ke liye ai', 'rag for my company', 'automate my business', 'build an ai agent for me'], { to: [email, { label: 'See the RAG System', ask: 'rag:what' }], next: ['rag:how', 'what-rag', 'rates'] }),
    note('build-website', 'Can Vishvajeet build a website for me?', 'Web apps are part of the work here, from a full-stack task manager to this 3D portfolio. Send a short description of what you have in mind.',
        ['build a website', 'make a website for me', 'website banwana hai', 'mere liye website bana doge', 'landing page', 'ecommerce site', 'redesign my website', 'web app for my business', '3d website for me', 'i need a website', 'i want a website'], { to: [email, gallery], next: ['site', 'projects-web', 'rates'] }),
    note('build-app', 'Can Vishvajeet build desktop or mobile apps?', 'Desktop, yes: Vshu, Codey and Zyra are all desktop software. For mobile there is an Android development certificate, but no mobile app in this portfolio.',
        ['mobile app', 'android app', 'ios app', 'desktop app', 'app development', 'app banwana hai', 'windows app', 'build an app for me'], { to: [gallery, email], next: ['vshu:what', 'codey:what', 'zyra:what'] }),

    // ---- work ----------------------------------------------------------------------------------------------------------
    note('projects', 'What has Vishvajeet built?', ({ projects }) => `${projects.length === 6 ? 'Six' : projects.length} projects are on show, from AI agents to full-stack web apps. Choose one to hear more.`,
        ['projects', 'what projects have you built', 'what kind of apps do you build', 'how many projects have you done', 'walk me through your work', 'show me your work', 'portfolio', 'kaunse projects banaye', 'kya kya banaya hai', 'project dikhao', 'what have you made', 'examples of work', 'list of projects', 'how many projects', 'all projects', 'products', 'work samples', 'kaam dikhao', 'past work', 'previous work', 'live demos', 'live projects', 'projects ke baare mein batao', 'shipped a product'], { to: [gallery, quick], next: ['projects-best', 'projects-ai', 'github'], card: 'all' }),
    note('projects-best', 'Which project should I look at first?', 'Start with Vshu: it is live, it is a complete product, and it solves a problem developers have today. For conversational AI, look at Zyra next.',
        ['best project', 'favourite project', 'most impressive project', 'top project', 'proud of', 'biggest project', 'sabse acha project', 'flagship', 'most complex project', 'most advanced project', 'most advanced thing you have built', 'most difficult project', 'challenging project', 'where should i start'], { next: ['vshu:problem', 'vshu:features', 'zyra:what'], card: 'vshu' }),
    note('projects-new', 'What is Vishvajeet working on now?', 'Vshu is the most recently updated project on GitHub, and it continues to get new releases.',
        ['latest project', 'newest project', 'recent work', 'currently building', 'working on now', 'abhi kya bana rahe ho', 'current project', 'upcoming projects', 'future plans', 'roadmap'], { to: [github], next: ['vshu:what', 'vshu:how', 'open-source'], card: 'vshu' }),
    note('projects-ai', 'What AI projects has Vishvajeet done?', 'Five of the six: Neurobase is a crypto agent, the RAG System answers from documents, Zyra is a voice companion, and Vshu and Codey are workspaces for coding agents.',
        ['ai projects', 'ai experience', 'have you worked with ai', 'ai work', 'ai mein kya kiya hai', 'ai wale projects', 'llm projects', 'generative ai projects', 'machine learning projects', 'ai ka kaam', 'agentic projects', 'ai engineer work', 'what have you done with ai', 'chatbot projects'], { to: [gallery], next: ['neurobase:what', 'rag:what', 'zyra:what'] }),
    note('projects-web', 'What web projects has Vishvajeet done?', 'Team Task Manager is a full-stack web app, Neurobase runs on Next.js, and this portfolio is a real-time 3D site.',
        ['web projects', 'website projects', 'frontend projects', 'web development work', 'websites you made', 'react projects', 'web design work'], { to: [gallery], next: ['site', 'team-task-manager:tech', 'full-stack'] }),
    note('open-source', 'Is any of the work open source?', 'Yes. Codey is open source under the MIT licence, and the code of Neurobase, the RAG System and Team Task Manager is public on GitHub.',
        ['open source', 'source code', 'public repositories', 'can i see the code', 'code dikhao', 'repos', 'repository', 'contributions'], { to: [github], next: ['codey:what', 'rag:how', 'github'] }),
    note('github', 'Where is Vishvajeet’s GitHub?', 'The profile is github.com/vishu6213. It has the code of several projects shown here, plus smaller tools such as a web scraper.',
        ['github', 'git hub', 'github profile', 'github link', 'github do', 'github id'], { to: [github], next: ['open-source', 'projects-new', 'codey:tech'] }),
    note('full-stack', 'Is Vishvajeet a full-stack developer?', 'The projects cover both sides: React and Next.js in front, with Node.js, Express, Python and FastAPI behind them, and databases from MongoDB to Supabase.',
        ['full stack', 'fullstack', 'frontend or backend', 'backend experience', 'backend developer', 'frontend developer', 'server side', 'api development'], { to: [gallery], next: ['databases', 'team-task-manager:how', 'rag:tech'] }),
    note('design', 'Does Vishvajeet also do design?', 'Yes, web design has been part of the work since 2024, with Figma among the tools. This portfolio’s interface and 3D scenes are a good sample.',
        ['ui ux', 'design skills', 'designer', 'web designer', 'ui design', 'ux design', 'graphic design', 'design aata hai', 'do you design'], { to: [about], next: ['site', 'skill:Figma', 'projects-web'] }),

    // ---- skills -----------------------------------------------------------------------------------------------------------
    note('skills', 'What are Vishvajeet’s main skills?', `In AI: LLMs, RAG, generative AI, machine learning and Python. On the web: React, Next.js, Three.js and GSAP. There is also certified ServiceNow work, and you can ask about any of them.`,
        ['skills', 'tech stack', 'technologies', 'kya kya aata hai', 'kaunsi skills hain', 'skill batao', 'tools', 'frameworks', 'stack', 'what do you know', 'technical skills', 'core skills', 'abilities', 'what are you skilled in'], { to: [about, quick], next: ['skills-ai', 'programming', 'certificates'] }),
    note('skills-ai', 'Which AI technologies does Vishvajeet use?', 'Language models such as Gemini and Claude, LangChain for retrieval, sentence-transformers for embeddings, vector stores such as pgvector and ChromaDB, and Coinbase AgentKit for agents.',
        ['ai tools', 'ai stack', 'which llm do you use', 'ai frameworks', 'which models', 'langchain experience', 'ai technologies', 'openai', 'gemini', 'claude'], { next: ['what-rag', 'what-vector', 'projects-ai'] }),
    note('programming', 'Which programming languages does Vishvajeet use?', 'JavaScript, TypeScript and Python, with SQL for data and HTML and CSS for the web. All of them appear in the projects here.',
        ['programming languages', 'which languages do you know', 'coding languages', 'coding aati hai', 'can you code', 'primary language', 'typescript', 'favourite programming language'], { to: [github], next: ['skill:Python', 'skill:React', 'full-stack'] }),
    note('databases', 'Which databases has Vishvajeet used?', 'MongoDB in Team Task Manager, Supabase in Neurobase and the RAG System, SQLite in Codey and ChromaDB in Zyra.',
        ['databases', 'database experience', 'mongodb', 'supabase', 'sqlite', 'postgres', 'postgresql', 'chromadb', 'pgvector', 'nosql', 'data storage'], { next: ['what-vector', 'team-task-manager:how', 'skill:SQL'] }),
    note('cloud', 'Does Vishvajeet have cloud experience?', ({ certificates }) => `There are cloud certificates here: ${from(certificates, /AWS|Cloud/)}. The live projects are hosted on Vercel and GitHub Pages.`,
        ['cloud experience', 'aws', 'cloud computing', 'deployment', 'hosting', 'devops', 'vercel', 'ci cd', 'cloud skills'], { to: [about], next: ['certificates-cloud', 'projects', 'full-stack'] }),
    note('web3', 'Does Vishvajeet have Web3 experience?', 'Yes, through Neurobase: an assistant on the Base network that uses Coinbase AgentKit, Wagmi and RainbowKit.',
        ['web3', 'blockchain', 'crypto experience', 'smart contracts', 'solidity', 'defi', 'nft', 'ethereum', 'base network'], { next: ['neurobase:how', 'neurobase:features', 'projects-ai'], card: 'neurobase' }),
    note('3d', 'What 3D and animation work does Vishvajeet do?', 'You are standing in it. The garden, this corridor and the rooms are real-time 3D scenes made with Three.js, custom shaders and GSAP.',
        ['3d work', 'animation skills', 'motion design', 'threejs experience', 'creative coding', '3d experience', 'technology behind the 3d', '3d websites', 'webgl experience', 'interactive websites'], { to: [room('Visit Animation', 'studio')], next: ['site', 'what-shader', 'what-threejs'] }),
    note('certificates', 'What certifications does Vishvajeet have?', ({ certificates }) => `${certificates.length} in total, including ${listed([...new Set(certificates.map(({ label }) => label.split(' - ')[0]))].filter((name) => /ServiceNow|AWS|JPMorgan|Deloitte|IBM|Intel|Infosys/.test(name)))}. All of them are in the About room.`,
        ['certificates', 'certifications', 'courses', 'credentials', 'badges', 'training', 'awards', 'achievements', 'certificate dikhao', 'kaunse certificates hain', 'certified', 'how many certificates'], { to: [about, quick], next: ['certificates-ai', 'certificates-cloud', 'learning'] }),
    note('certificates-ai', 'Which AI certificates does Vishvajeet have?', ({ certificates }) => `${from(certificates, /\bAI\b|GenAI|Generative/)}.`,
        ['ai certificates', 'ai certifications', 'ai courses', 'generative ai certificate', 'machine learning certificate'], { to: [about], next: ['projects-ai', 'skills-ai', 'certificates-cloud'] }),
    note('certificates-cloud', 'Which cloud certificates does Vishvajeet have?', ({ certificates }) => `${from(certificates, /AWS|Cloud/)}.`,
        ['cloud certificates', 'aws certificate', 'aws certified', 'ibm cloud', 'aws certification', 'cloud certification'], { to: [about], next: ['cloud', 'certificates-ai', 'experience'] }),

    // ---- contact --------------------------------------------------------------------------------------------------------
    note('contact', 'How can I contact Vishvajeet?', 'Email hie.vishu@gmail.com or connect on LinkedIn. Telegram and Instagram work too.',
        ['contact', 'get in touch', 'reach you', 'contact details', 'contact kaise kare', 'baat karni hai', 'message bhejna hai', 'talk to you', 'connect', 'social media', 'dm', 'socials', 'kaise milenge', 'best way to reach out', 'talk to a real person', 'talk to someone', 'aapse kaise baat kare', 'send a message'], { to: [email, linkedin, link('Telegram', 'telegram'), link('Instagram', 'instagram')], next: ['hire-message', 'reply', 'github'] }),
    note('email', 'What is the email address?', 'hie.vishu@gmail.com. The button lets you write a message right here.', ['email', 'email address', 'mail id', 'gmail', 'email id do'], { to: [email], next: ['hire-message', 'reply', 'linkedin'] }),
    note('linkedin', 'Where is Vishvajeet’s LinkedIn?', 'Here it is. It is also the best place for roles, dates and recommendations.', ['linkedin', 'linkedin profile', 'linked in', 'linkedin link'], { to: [linkedin], next: ['experience', 'hire', 'github'] }),
    note('phone', 'Is there a phone number?', 'No number is published here. Send an email or a LinkedIn message and you can arrange a call.', ['phone number', 'mobile number', 'number do', 'call you', 'whatsapp', 'whatsapp number', 'schedule a call', 'book a meeting', 'video call', 'calendly'], { to: [email, linkedin], next: ['hire-message', 'contact', 'reply'] }),
    note('reply', 'How quickly will I get a reply?', 'I cannot promise a time on Vishvajeet’s behalf. If it is urgent, say so in the subject line.', ['response time', 'how fast do you reply', 'when will you reply', 'kab reply karoge', 'urgent'], { to: [email, linkedin], next: ['hire-message', 'contact', 'projects'] }),

    // ---- AI explained -------------------------------------------------------------------------------------------------------
    note('what-ai', 'What does an AI engineer do?', 'An AI engineer turns models into working products: choosing the model, connecting it to data and tools, testing its answers and building the app around it.', ['ai engineer meaning', 'ai engineer kya karta hai', 'role of ai engineer', 'what is ai engineering', 'ai engineer vs data scientist'], { next: ['what-llm', 'what-agent', 'projects-ai'] }),
    note('what-artificial', 'What is artificial intelligence?', 'Software that does things we associate with human thinking, such as understanding language, recognising images or making decisions. Most of today’s AI learns from data instead of following fixed rules.', ['what is ai', 'define ai', 'artificial intelligence', 'ai kya hai', 'explain ai'], { next: ['what-ml', 'what-genai', 'what-llm'] }),
    note('what-llm', 'What is a large language model?', 'A model trained on a large amount of text to predict what comes next. That one ability lets it write, summarise, translate and reason in plain language.', ['what is an llm', 'llm meaning', 'llm kya hai', 'explain llm', 'large language model', 'how does chatgpt work'], { next: ['what-hallucination', 'what-rag', 'what-tokens'] }),
    note('what-rag', 'What is RAG?', 'Retrieval-augmented generation. The system first looks up relevant passages in your documents, then the language model answers from those passages, so answers are current and can be checked.', ['rag meaning', 'rag kya hai', 'explain rag', 'why use rag', 'rag instead of a normal chatbot', 'retrieval augmented generation', 'what is retrieval augmented generation', 'rag full form'], { next: ['rag:what', 'rag-vs-tuning', 'what-embeddings'] }),
    note('what-agent', 'What is an AI agent?', 'A language model that can act, not only answer. It plans steps, uses tools such as a browser or an API, checks the result and continues until the task is done.', ['ai agent meaning', 'agent kya hai', 'explain ai agents', 'what is agentic ai', 'agentic ai', 'chatbot vs agent', 'agentic coding', 'difference between chatbot and agent', 'autonomous agent'], { next: ['neurobase:what', 'what-multi-agent', 'what-mcp'] }),
    note('what-multi-agent', 'What are multi-agent systems?', 'Several agents working on parts of one job, either in parallel or as specialists who check each other. The difficult part is keeping them from colliding, which is what Vshu solves for coding.', ['multi agent', 'multiple agents', 'parallel agents', 'agent orchestration'], { next: ['vshu:what', 'what-worktree', 'what-agent'] }),
    note('what-mcp', 'What is the Model Context Protocol?', 'An open standard for connecting AI models to tools and data. A tool is described once, and any compatible assistant can use it.', ['mcp', 'mcp server', 'what is mcp', 'model context protocol', 'tool calling', 'function calling', 'how do agents use tools'], { next: ['what-agent', 'vshu:features', 'what-llm'] }),
    note('what-genai', 'What is generative AI?', 'AI that creates new content, such as text, images, audio or code, instead of only sorting or predicting.', ['generative ai', 'gen ai meaning', 'gen ai kya hai', 'define genai', 'explain generative ai'], { next: ['what-llm', 'projects-ai', 'certificates-ai'] }),
    note('what-ml', 'What is machine learning?', 'Teaching software by example. Instead of writing every rule, you show it data, and it learns the patterns needed to make predictions.', ['machine learning meaning', 'ml kya hai', 'explain machine learning', 'what is ml', 'supervised learning'], { next: ['what-dl', 'what-llm', 'skill:ML'] }),
    note('what-dl', 'What is deep learning?', 'Machine learning with neural networks of many layers. Each layer picks up more complex patterns, which made modern speech, image and language models possible.', ['deep learning meaning', 'explain deep learning', 'neural network', 'neural networks', 'transformer model', 'ml vs dl', 'difference between ml and deep learning'], { next: ['what-ml', 'what-llm', 'skill:Deep Learning'] }),
    note('what-embeddings', 'What are embeddings?', 'Lists of numbers that represent meaning. Texts with similar meaning get similar numbers, so a computer can search by meaning instead of exact words.', ['embedding', 'text embeddings', 'explain embeddings', 'semantic search', 'vector embeddings'], { next: ['what-vector', 'rag:how', 'what-chunking'] }),
    note('what-vector', 'What is a vector database?', 'A database made for embeddings. It quickly finds the entries closest in meaning to a question. The RAG System uses pgvector for this, and Zyra uses ChromaDB.', ['vector db', 'vector store', 'explain vector database', 'vector databases explained', 'pinecone', 'similarity search'], { next: ['rag:how', 'zyra:how', 'what-embeddings'] }),
    note('what-chunking', 'Why are documents split into chunks?', 'Small passages are easier to match to a question, and they fit into the model’s limited input. If they are too small, though, the context is lost, so the size matters.', ['chunking', 'chunk size', 'document chunking', 'text splitting'], { next: ['rag:how', 'what-tokens', 'what-embeddings'] }),
    note('what-tokens', 'What are tokens and context windows?', 'A token is a piece of a word, the unit a language model reads. The context window is how many tokens it can consider at once, including your question and its answer.', ['tokens', 'token meaning', 'context window', 'token limit', 'context length', 'tokens in llms'], { next: ['what-chunking', 'what-llm', 'what-prompt'] }),
    note('what-hallucination', 'What is an AI hallucination?', 'An answer that sounds right but is made up. Giving the model trusted sources, asking it to cite them and letting it say “I don’t know” all reduce it.', ['hallucination', 'hallucinate', 'ai gives wrong answers', 'can ai be wrong', 'is ai reliable', 'reduce hallucinations', 'why do models make things up', 'invented answers', 'made up answers'], { next: ['what-rag', 'rag:problem', 'what-prompt'] }),
    note('what-prompt', 'What is prompt engineering?', 'Writing instructions so that a model reliably does what you need: a clear task, the right context, examples, and the format of the answer.', ['prompt engineering', 'prompts', 'how to write prompts', 'good prompt'], { next: ['what-llm', 'what-agent', 'what-hallucination'] }),
    note('rag-vs-tuning', 'RAG or fine-tuning: which is better?', 'Use RAG when the model needs facts that change or must be cited. Use fine-tuning when it needs a particular style or skill. Many products start with RAG because it is easier to update.', ['fine tuning', 'finetuning', 'fine tune', 'rag vs fine tuning', 'difference between rag and fine tuning', 'train my own model'], { next: ['rag:what', 'what-llm', 'build-chatbot'] }),
    note('what-servicenow', 'What is ServiceNow?', 'A cloud platform that companies use to run internal services such as IT support, HR requests and approvals. Work that used to live in emails becomes tracked, automated workflows.', ['servicenow meaning', 'servicenow kya hai', 'explain servicenow', 'servicenow platform', 'what is service now used for'], { next: ['what-itsm', 'servicenow-ai', 'servicenow'] }),
    note('what-itsm', 'What is ITSM?', 'IT service management: how a company handles incidents, requests and changes in its IT. ServiceNow is one of the best-known tools for it.', ['itsm', 'it service management', 'itil', 'incident management', 'ticketing system'], { next: ['what-servicenow', 'servicenow-ai', 'servicenow'] }),
    note('what-worktree', 'What is a Git worktree?', 'A second working folder of the same repository, on its own branch. You can work on two tasks at once without switching or stashing anything.', ['git worktree', 'worktree', 'worktrees', 'explain worktree', 'what is git'], { next: ['vshu:how', 'codey:how', 'skill:Git'] }),
    note('what-threejs', 'What is Three.js?', 'A JavaScript library for 3D graphics in the browser. It handles cameras, lights and materials on top of WebGL, and everything you see around you uses it.', ['three js meaning', 'explain threejs', 'what is webgl', 'webgl meaning'], { next: ['site', 'what-shader', '3d'] }),
    note('what-shader', 'What is a shader?', 'A small program that runs on the graphics chip and decides the colour of every pixel. The water, the sky and the petals here are drawn by shaders.', ['shader', 'shaders', 'glsl', 'explain shaders'], { next: ['site-fast', 'what-threejs', 'site'] }),

    // ---- this place ---------------------------------------------------------------------------------------------------------
    note('site', 'How was this portfolio built?', 'With React, Three.js and custom shaders. Everything is drawn live in your browser, GSAP guides the camera, and the light in the garden follows your local time.',
        ['how was this website made', 'how did you build this site', 'website kaise banayi', 'what is this site built with', 'is this three js', 'yeh 3d kaise banaya', 'website kisme bani hai', 'who made this site', 'garden kaise bana', 'this website tech', 'how does this site work'], { to: [github], next: ['site-fast', 'site-time', 'what-shader'] }),
    note('site-fast', 'How does this site stay smooth?', 'Shaders and textures are prepared before you need them, work is spread over many frames, and nothing is drawn that you cannot see.', ['performance', 'why is it so smooth', '60 fps', 'optimization', 'fast website', 'how is this page so fast', 'loading speed', 'lag', 'site is slow'], { next: ['site', 'what-shader', '3d'] }),
    note('site-time', 'Why does the garden change during the day?', 'It follows the clock of your device: morning, day, evening and night each have their own light. Come back later and it will look different.', ['time of day', 'night mode', 'dark mode', 'why is it night', 'day and night', 'raat ko kaisa dikhta hai', 'does the garden change'], { next: ['site', 'tour', 'theme'] }),
    note('tour', 'What can I see here?', 'Four rooms open from this corridor: the Gallery with the projects, About with skills and journey, Animation, and Contact. Scroll to walk, or let me take you there.',
        ['give me a tour', 'where should i go', 'guide me', 'what is here', 'rooms', 'doors', 'navigate', 'how to use this site', 'yahan kya hai', 'kya dekhu', 'kahan jaun', 'ghumao', 'kaise use kare', 'sections', 'menu'], { to: [room('Gallery', 'gallery'), room('About', 'about'), room('Animation', 'studio'), room('Contact', 'contact')], next: ['quick', 'projects', 'site'] }),
    note('quick', 'Is there a short version of this portfolio?', 'Yes. The quick view puts the work, skills, certificates and contact details on one page.', ['quick view', 'short version', 'overview', 'simple version', 'i am in a hurry', 'no time', 'one page', 'tldr', '2d version', 'jaldi mein'], { to: [quick], next: ['projects-best', 'resume', 'contact'] }),
    note('theme', 'Why the Japanese theme?', 'It gives the work a calm setting: a sakura garden outside, a wooden corridor inside, and a different scene behind every door.', ['why japanese theme', 'japan', 'anime', 'sakura', 'cherry blossom', 'why do you have a sword', 'sword', 'katana', 'samurai', 'talwar kyu hai', 'who is the character'], { next: ['site', 'site-time', 'tour'] }),
    note('music', 'How do I turn the music on or off?', 'Use the round button with the note, at the top right.', ['music', 'song', 'mute', 'sound off', 'volume', 'music band karo', 'turn off music', 'gaana', 'audio', 'which song is this'], { next: ['tour', 'quick', 'site'] }),
    note('mobile', 'Does this site work on a phone?', 'Yes. Phones get lighter scenes, and the quick view is a good choice on a small screen.', ['mobile version', 'works on phone', 'phone par chalta hai', 'tablet', 'iphone', 'responsive'], { to: [quick], next: ['site-fast', 'site', 'contact'] }),

    // ---- the assistant ------------------------------------------------------------------------------------------------------
    note('vishu', 'Who is Vishu?', 'That’s me, the assistant of this portfolio. I answer questions about Vishvajeet’s work and explain the technology behind it.', ['who are you', 'what are you', 'your name', 'naam kya hai', 'tum kaun ho', 'aap kaun ho', 'who am i talking to', 'are you vishvajeet', 'introduce vishu'], { next: ['vishu-how', 'who', 'projects'] }),
    note('vishu-how', 'How does Vishu answer questions?', 'I search a set of written answers for the one that fits best, right here in your browser. No AI service is called, so I never make things up, but I only know what I was given.',
        ['are you a bot', 'are you ai', 'are you real', 'are you human', 'are you chatgpt', 'which model are you', 'how do you answer', 'kya tum ai ho', 'tum bot ho kya', 'gpt', 'how do you work vishu', 'how were you made', 'who made you', 'real person'], { next: ['vishu-privacy', 'what-rag', 'site'] }),
    note('vishu-privacy', 'Is this chat private?', 'Yes. Your questions stay in this browser. Nothing you type is sent anywhere.', ['privacy', 'is my data safe', 'do you store my messages', 'data collection', 'is this chat recorded', 'gdpr', 'tracking', 'cookies', 'how is my data used', 'are my questions saved'], { next: ['vishu-how', 'contact', 'projects'] }),
    note('help', 'What can I ask?', 'Anything about projects, skills, experience, hiring or this site. I can also explain terms such as RAG, AI agents or ServiceNow.', ['help', 'what can i ask', 'options', 'kya pooch sakta hun', 'madad', 'what do you know vishu', 'topics', 'commands', 'what can you do', 'how can you help me', 'examples of questions'], { next: ['projects', 'what-rag', 'hire'] }),
    note('limits', 'Can Vishu do other tasks?', 'I’m limited to this portfolio and the technology behind it, so I can’t write texts, solve tasks or look things up on the web.', ['write me a poem', 'write code for me', 'tell me a joke', 'do my homework', 'solve this', 'translate this', 'write an essay', 'play a game', 'tell me a story', 'joke sunao', 'latest news', 'weather today', 'what time is it'], { next: ['help', 'projects', 'what-agent'] }),
    note('hello', 'Say hello', 'Hello, and welcome. What would you like to know about Vishvajeet’s work?', ['hi', 'hello', 'hey there', 'good morning', 'good evening', 'good afternoon', 'namaste', 'kaise ho', 'how are you', 'kya haal hai', 'whats up'], { next: ['projects', 'who', 'hire'] }),
    note('thanks', 'Thank you', 'You’re welcome. If something is missing here, an email will get you the answer.', ['thanks', 'thank you', 'great', 'nice', 'cool', 'awesome', 'amazing', 'ok', 'okay', 'good job', 'love this', 'beautiful website', 'acha hai', 'bahut badhiya', 'mast', 'wow', 'impressive', 'perfect', 'helpful'], { to: [email], next: ['contact', 'projects-best', 'github'] }),
    note('bye', 'Goodbye', 'Goodbye, and thank you for visiting.', ['bye', 'goodbye', 'see you', 'alvida', 'chalta hun', 'phir milenge', 'good night', 'talk later'], { to: [linkedin], next: ['contact', 'github', 'quick'] }),
    note('rude', 'Complaint', 'I’m sorry that wasn’t helpful. You can rephrase the question or write to Vishvajeet directly.', ['you are useless', 'stupid', 'bad answer', 'wrong answer', 'not helpful', 'bekar', 'idiot', 'this is bad', 'you suck', 'bakwas'], { to: [email], next: ['help', 'projects', 'contact'] }),
];
/** Small talk: understood, but never offered as a suggestion. */
export const UNOFFERED = ['hello', 'thanks', 'bye', 'rude', 'personal', 'weakness', 'music', 'limits'];
/** What is suggested first, and whenever nothing closer is left. */
export const POPULAR = ['projects', 'projects-ai', 'servicenow', 'experience', 'hire', 'skills', 'projects-best', 'certificates', 'contact', 'why-hire', 'site', 'what-rag', 'what-agent', 'open-source', 'process', 'full-stack', 'build-chatbot', 'resume', 'design', 'tour'];

export const SKILL_NAMES = { ML: 'machine learning', 'Soft Eng': 'software engineering', 'Gen AI': 'generative AI', 'Deep Learning': 'deep learning', AI: 'AI' };
const SKILL_USE = {
    React: 'Neurobase, Team Task Manager and this portfolio are all built with it.', 'Next.js': 'Neurobase runs on it.', Python: 'The RAG System is written in Python, with FastAPI and LangChain.',
    RAG: 'The RAG System retrieves passages from documents and answers with sources.', LLMs: 'They power Neurobase, the RAG System and Zyra.', 'Gen AI': 'Neurobase and Zyra use Google Gemini, and there are several certificates in it.',
    AI: 'Five of the six projects here are AI products.', 'Three.js': 'This portfolio is made with it, shaders included.', GSAP: 'It guides the camera and the transitions in this portfolio.', JavaScript: 'It is the main language of this portfolio and of Team Task Manager.',
    HTML: 'It is part of every web project here.', CSS: 'It is part of every web project here, often with Tailwind.', Git: 'Vshu and Codey are both built around Git worktrees.', SQL: 'Neurobase and the RAG System store their data in Supabase, which is PostgreSQL.',
    'Soft Eng': 'The projects range from desktop tools to full-stack apps, and there is a JPMorgan Chase software engineering certificate.', Figma: 'It is the design tool listed next to the web design work.',
};
/** "Does Vishvajeet know React?" for every skill in the portfolio. */
export const skillNotes = (skills) => skills.map((skill) => {
    const name = SKILL_NAMES[skill] ?? skill;
    return { ...note(`skill:${skill}`, `Does Vishvajeet know ${name}?`, `Yes. ${SKILL_USE[skill] ?? `${name[0].toUpperCase()}${name.slice(1)} is one of the skills listed in this portfolio.`}`, [], { to: [about], next: ['skills', /AI|LLM|RAG|ML|Deep|Python/.test(skill) ? 'projects-ai' : 'projects-web', 'certificates'] }), skill };
});

/** Technology people ask about that is not in this portfolio: said openly instead of guessed. */
export const OTHER_TECH = ['java', 'kotlin', 'swift', 'c++', 'c#', 'golang', 'rust', 'ruby', 'django', 'flask', 'spring boot', 'vue', 'svelte', 'angular', 'docker', 'kubernetes', 'azure', 'gcp', 'terraform', 'jenkins', 'mysql', 'redis', 'flutter', 'react native', 'tensorflow', 'pytorch', 'pandas', 'salesforce', 'sap', 'power bi', 'tableau', 'excel', 'blender', 'unity', 'unreal', 'php', 'laravel', 'photoshop', 'oracle', 'hadoop', 'spark', 'kafka', 'elasticsearch', 'graphql', 'perl', 'scala', 'matlab', 'jira'];
/** Technology used in a project but not in the skill list; the answer names the project. */
export const USED_TECH = { fastapi: 'rag', langchain: 'rag', 'node js': 'team-task-manager', nodejs: 'team-task-manager', node: 'team-task-manager', express: 'team-task-manager', wagmi: 'neurobase', live2d: 'zyra', vrm: 'zyra' };
