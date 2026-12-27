import { SKILLS } from '../canvas/rooms/About/story/skills';

const known = (name, shown = name) => ({ ...SKILLS.find((one) => one.name === name), shown });
const more = (name, logo, colour, ink = '#fff') => ({ name, shown: name, logo, colour, ink });
const now = (name, logo) => more(name, logo, '#1f6b3c', '#c8ffb4');
export const SKILL_GROUPS = [
    { title: 'AI and agents', about: 'Agents that plan, call tools and finish the task, with answers drawn from your own documents.', skills: [known('AI', 'AI agents'), known('LLMs'), known('RAG'), known('Gen AI', 'Generative AI'), more('LangChain', 'langchain', '#1c3c3c'), known('ML', 'Machine Learning'), known('Deep Learning'), known('Python')] },
    { title: 'ServiceNow', about: 'Three times certified: running the platform, building applications on it and keeping its data in order.', skills: [{ ...now('Administration', 'shield'), word: 'Service Now', big: true }, now('App Engine', 'engine'), now('Flow Designer', 'flow'), now('Service Catalog', 'catalog'), now('Scripting', 'script'), now('CMDB and CSDM', 'nodes')] },
    { title: 'Web and 3D', about: 'Interfaces with real depth and motion that stay fast, on a phone as well as on a big screen.', skills: [known('React'), known('Next.js'), more('TypeScript', 'typescript', '#3178c6'), known('JavaScript'), known('Three.js'), known('GSAP'), more('Tailwind CSS', 'tailwind', '#0891b2'), more('Responsive design', 'screens', '#c2410c'), known('HTML'), known('CSS'), known('Figma')] },
    { title: 'Backend and data', about: 'The part nobody sees: APIs, databases and search that hold the product up.', skills: [more('Node.js', 'node', '#3c873a'), more('FastAPI', 'fastapi', '#009688'), known('SQL'), more('pgvector', 'postgres', '#336791'), more('MongoDB', 'mongodb', '#116149'), known('Firebase'), known('Git'), known('Soft Eng', 'Software Engineering')] },
];
export const ALL_SKILLS = SKILL_GROUPS.flatMap(({ skills }) => skills);
