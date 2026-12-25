export const additionalProjects = [
  {
    id: "vshu",
    title: "Vshu",
    category: "Developer workspace",
    url: "https://www.vshu.dev/",
    shortDescription: "Windows workspace for running coding agents in parallel, each with its own Git worktree, terminal and browser.",
    tags: ["Git", "CLI", "Codex", "Claude Code"],
    caseStudy: {
      overview: "Vshu brings parallel coding sessions into one window on Windows.",
      challenge: "Two agents editing the same checkout can overwrite each other’s work and leave a tangled diff.",
      approach: "Give each task a separate Git worktree and keep its tools alongside the code.",
      solution: "Each agent gets a terminal and browser for testing. A dedicated diff shows what changed before a merge.",
      technologies: ["Git worktrees", "CLI", "Codex", "Claude Code"],
      outcome: "Developers can test a fix while another agent builds a feature, then review each change independently."
    }
  },
  {
    id: "zyra",
    title: "Zyra",
    category: "AI desktop companion",
    url: "https://zyra-website-orcin.vercel.app/",
    shortDescription: "An animated desktop companion that talks in real time, remembers preferences and automates everyday tasks.",
    tags: ["Live2D", "VRM", "ChromaDB", "Gemini"],
    caseStudy: {
      overview: "Zyra pairs an expressive desktop avatar with a voice assistant that can act on requests.",
      challenge: "A desktop companion needs to follow a conversation, remember earlier requests and respond naturally.",
      approach: "Combine two-way voice streaming with persistent memory and animated expressions.",
      solution: "Zyra recalls preferences from ChromaDB and can search the web, find videos and control desktop apps.",
      technologies: ["Live2D", "VRM", "ChromaDB", "Gemini", "Cloudflare Workers"],
      outcome: "Users can pick up an earlier conversation and ask Zyra to carry out tasks by voice."
    }
  },
  {
    id: "codey",
    title: "Codey",
    category: "AI coding studio",
    url: "https://vishu6213.github.io/codey-website/",
    shortDescription: "A local-first coding studio with an editor, terminal and agent chat for writing, building and reviewing code.",
    tags: ["SQLite", "Git", "Claude", "Gemini"],
    caseStudy: {
      overview: "Codey puts the editor, shell and AI conversations in a shared workspace for each repository.",
      challenge: "Switching between models and tools makes it easy to lose the context behind a code change.",
      approach: "Keep project history on disk and make past conversations, commands and snippets searchable.",
      solution: "A SQLite vault stores project memory while coding agents refactor files, run builds and present side-by-side diffs.",
      technologies: ["SQLite", "Git worktrees", "Claude", "Codex", "Gemini"],
      outcome: "Developers can switch models, revisit earlier decisions and review changes without leaving the studio."
    }
  }
].map(project => ({
  ...project,
  image: `/textures/gallery/evening/project_${project.id}.webp`
}));

export const projects = [
  {
    id: "neurobase",
    title: "Neurobase",
    category: "Web3 AI Agent",
    shortDescription: "An agentic AI crypto companion that lets you swap, analyze, and send tokens securely via simple chat conversations.",
    tags: ["React", "AI Agents", "Solidity", "Web3"],
    image: "/images/neurobase.png",
    caseStudy: {
      overview: "Neurobase is an advanced AI agentic crypto assistant designed to simplify decentralized finance interactions. By integrating natural language processing with Web3 protocols, it allows users to execute complex blockchain actions—like token swaps, asset transfers, and real-time market analysis—directly through a conversational chat interface.",
      challenge: "Blockchain interfaces are notoriously complex, requiring users to navigate multiple wallets, gas fees, and DEX aggregators. For beginners, sending or swapping tokens carries high anxiety and risks of manual error.",
      approach: "We developed an LLM-powered agentic system that translates conversational prompts into secure, verified Web3 transactions. Built on top of robust smart contract routers, the system performs pre-flight simulation and safety checks before asking the user for final signature confirmation.",
      solution: "An interactive React frontend backed by an AI coordination layer that parses user intents. If a user chats 'Swap 0.1 ETH to USDC', the agent fetches optimal routes via DEX APIs, builds the transaction payload, and prompts the wallet for approval.",
      technologies: ["React", "AI Agents", "Solidity", "Ethers.js", "Node.js"],
      outcome: "A frictionless Web3 onboarding experience that reduces swap times by 60% and eliminates transaction configuration errors, making crypto accessible via everyday language."
    }
  },
  {
    id: "rag",
    title: "RAG System",
    category: "AI Engine",
    shortDescription: "A highly optimized Retrieval-Augmented Generation system for querying complex private documents with zero hallucination.",
    tags: ["Python", "LangChain", "Vector DB", "LLM"],
    image: "/images/rag.png",
    caseStudy: {
      overview: "A state-of-the-art Retrieval-Augmented Generation (RAG) system engineered to ingest, embed, and query massive corporate knowledge bases. It combines advanced semantic search with LLMs to provide context-aware, fully cited answers to user questions while eliminating hallucinated facts.",
      challenge: "Standard LLMs suffer from knowledge cutoff dates and frequently hallucinate incorrect answers when asked about specific, private corporate documents, proprietary codebases, or complex user manuals.",
      approach: "Implemented a multi-stage chunking and indexing pipeline using state-of-the-art text embedding models. Queries are pre-processed to retrieve the most relevant document chunks from a vector database before synthesizing the final response using a context-constrained LLM.",
      solution: "Built a Python-based query middleware leveraging LangChain and Pinecone. The system incorporates hybrid search (combining dense vector embeddings with sparse keyword search) and cross-encoder re-ranking to achieve 95% accuracy in retrieving relevant contexts.",
      technologies: ["Python", "LangChain", "Pinecone", "OpenAI API", "React"],
      outcome: "Reduced document search time for support agents by 80% and successfully deployed a secure, hallucination-free QA system over thousands of internal PDF manuals and guidelines."
    }
  },
  {
    id: "team-task-manager",
    title: "Team Task Manager",
    category: "Web Application",
    shortDescription: "A collaborative real-time project management dashboard featuring Kanban boards, live chat, and workload analytics.",
    tags: ["React", "Next.js", "Firebase", "Realtime"],
    image: "/images/task-manager.png",
    caseStudy: {
      overview: "Team Task Manager is a sleek, real-time project management workspace built to help modern squads collaborate seamlessly. It integrates kanban boards, live chat rooms, calendar views, and automatic workload distribution analysis in a cohesive dashboard.",
      challenge: "Many task managers are cluttered, slow, and lack instant sync. Teams are forced to bounce between separate tools for communication (Slack) and task tracking (Jira), leading to misalignment.",
      approach: "Focused on an ultra-responsive, real-time architecture utilizing reactive data listeners. We designed a clean, grid-based dashboard with drag-and-drop mechanics and embedded instant chat directly inside task cards.",
      solution: "Developed a modular React app powered by Firestore listener pipelines. Included interactive analytics charts showcasing task progress, sprint velocities, and individual team member bandwidth to prevent burnout.",
      technologies: ["React", "Next.js", "Firebase", "Tailwind CSS", "Recharts"],
      outcome: "A beautiful, premium productivity app that boosts team coordination speed, reduces meeting overhead, and provides project managers with instant visibility into sprint status."
    }
  },
  ...additionalProjects
];
