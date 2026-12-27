import { additionalProjects } from './projects';

export const projectPicture = (name) => `/textures/gallery/evening/project_${name}.webp`;

// Real screenshots of the live sites. The RAG system has no public demo, so its picture is a designed preview and its link is the code.
// `code` and `techStack` follow the public repositories.
const repo = (name) => `https://github.com/vishu6213/${name}`;
const CODE = { codey: repo('codey') };
export const GALLERY_PROJECTS = [
    {
        id: 'neurobase',
        title: 'Neurobase',
        category: 'Web3 AI agent',
        front: projectPicture('neurobase'),
        detail: projectPicture('neurobase_detail'),
        url: 'https://neurobase-ai-zeta.vercel.app/',
        code: repo('neurobase-ai'),
        description: 'AI agentic crypto companion: swap, analyze, and send tokens securely via conversational chat.',
        techStack: ['Next.js', 'TypeScript', 'Gemini', 'AgentKit'],
    },
    {
        id: 'rag',
        title: 'RAG System',
        category: 'AI engine',
        front: projectPicture('rag'),
        detail: projectPicture('rag_detail'),
        url: repo('ai-rag'),
        code: repo('ai-rag'),
        description: 'Ask your own documents a question and get an answer that names its sources.',
        techStack: ['Python', 'FastAPI', 'LangChain', 'pgvector'],
    },
    ...additionalProjects.map(({ id, title, category, image, url, shortDescription, tags }) => ({
        id, title, category, url,
        code: CODE[id],
        front: image,
        detail: projectPicture(`${id}_detail`),
        description: shortDescription,
        techStack: tags,
    })),
    {
        id: 'team-task-manager',
        title: 'Team Task Manager',
        category: 'Web application',
        front: projectPicture('task-manager'),
        detail: projectPicture('task-manager_detail'),
        url: 'https://team-task-manager-alpha-nine.vercel.app/',
        code: repo('team-task-manager'),
        description: 'Real-time collaborative workspace with Kanban boards, chat, and automated sprint metrics.',
        techStack: ['React', 'Node.js', 'Express', 'MongoDB'],
    },
];
