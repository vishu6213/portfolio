// The ServiceNow ones are on LinkedIn; their pictures are plain title cards, not the certificates themselves.
const CREDENTIALS = 'https://www.linkedin.com/in/vishvajeet-kumar6213/details/certifications/';

// Certificates behind each kite, used until the CMS sends its own list
export const CERTIFICATES = {
    featured: {
        id: 'award-featured',
        layout: 'certificate_grid',
        title: 'Core Expertise & Highlights',
        items: [
            { label: 'WordPress Core Development', date: 'Active', image: '/textures/about/button.webp', url: '#' },
            { label: 'Technical SEO Strategies', date: 'Active', image: '/textures/about/button.webp', url: '#' },
            { label: 'Video Editing & Production', date: 'Active', image: '/textures/about/button.webp', url: '#' },
            { label: 'Google AdSense Monetization', date: 'Active', image: '/textures/about/button.webp', url: '#' },
        ],
        platformConfig: {
            label: 'EXPERTISE',
            color: '#311059',
            icon: '⭐'
        }
    },
    sotd: {
        id: 'award-sotd',
        layout: 'certificate_grid',
        title: 'Web Development Capabilities',
        items: [
            { label: 'JPMorgan Chase & Co. - Software Engineering', date: 'Nov 2023', image: '/textures/certificates/cert_jpmorgan_software.jpg', url: '/textures/certificates/cert_jpmorgan_software.jpg' },
            { label: 'AWS Academy - Cloud Architecting', date: 'Mar 2025', image: '/textures/certificates/cert_aws_academy.png', url: 'https://www.credly.com/go/H0dGDvC6' },
            { label: 'Infosys Springboard - Internet of Things', date: 'Apr 2025', image: '/textures/certificates/cert_infosys_iot.png', url: 'https://verify.onwingspan.com' },
            { label: 'Deloitte - Technology Job Simulation', date: 'Jun 2025', image: '/textures/certificates/cert_deloitte_tech_job.png', url: '/textures/certificates/cert_deloitte_tech_job.png' },
            { label: 'IBM SkillsBuild - Getting Started with AI', date: 'Jul 2025', image: '/textures/certificates/cert_ibm_getting_started_ai.png', url: 'https://www.credly.com/badges/1b9af278-8ff8-45ad-9ffd-7206a92fea99' }
        ],
        platformConfig: {
            label: 'DEVELOPER',
            color: '#311059',
            icon: '💻'
        }
    },
    sotm: {
        id: 'award-all-rounder',
        layout: 'certificate_grid',
        title: 'Versatile Development & AI Certifications',
        items: [
            { label: 'Naukri Campus - AINCAT 2026', date: 'Jun 2026', image: '/textures/certificates/cert_naukri_aincat.png', url: '/textures/certificates/cert_naukri_aincat.png' },
            { label: 'CodSoft - Android App Development', date: 'Nov 2023', image: '/textures/certificates/cert_codsoft_android.jpg', url: '/textures/certificates/cert_codsoft_android.jpg' },
            { label: 'Edunet Foundation - AI & Data Analytics', date: 'Aug 2025', image: '/textures/certificates/cert_edunet_ai.png', url: '/textures/certificates/cert_edunet_ai.png' },
            { label: 'A.N.D Intern - Web Development & Designing', date: 'Aug 2024', image: '/textures/certificates/cert_and_intern_web.png', url: '/textures/certificates/cert_and_intern_web.png' },
            { label: 'PetriDish Media - AI Development Trainee', date: 'Jun 2026', image: '/textures/certificates/cert_petridish_ai.png', url: '/textures/certificates/cert_petridish_ai.png' },
            { label: 'Flipkart S.C.O.A - Warehouse Training Program', date: 'Mar 2025', image: '/textures/certificates/cert_flipkart_scoa.png', url: '/textures/certificates/cert_flipkart_scoa.png' },
            { label: 'The Hub Bengaluru - Cutie Award', date: '2026', image: '/textures/certificates/cert_hub_bengaluru_cutie.jpg', url: '/textures/certificates/cert_hub_bengaluru_cutie.jpg' }
        ],
        platformConfig: {
            label: 'ALL ROUNDER',
            color: '#311059',
            icon: '🌟'
        }
    },
    other: {
        id: 'award-ai-engineer',
        layout: 'certificate_grid',
        title: 'ServiceNow, AI & Data Certifications',
        items: [
            { label: 'ServiceNow - Certified Application Developer (CAD)', date: 'Aug 2026', image: '/textures/certificates/title_servicenow_cad.webp', url: CREDENTIALS },
            { label: 'ServiceNow - Certified System Administrator (CSA)', date: 'Jul 2026', image: '/textures/certificates/title_servicenow_csa.webp', url: CREDENTIALS },
            { label: 'ServiceNow - CIS-DF (CMDB and CSDM)', date: '', image: '/textures/certificates/title_servicenow_cisdf.webp', url: CREDENTIALS },
            {
                label: 'Deloitte - Data Analytics Job Simulation',
                date: 'Jun 2025',
                image: '/textures/certificates/cert_ibm_cloud_solution.png',
                url: '/textures/certificates/cert_ibm_cloud_solution.png'
            },
            {
                label: 'IBM SkillsBuild - Journey to Cloud',
                date: 'Jul 2025',
                image: '/textures/certificates/cert_deloitte_data_analytics.png',
                url: 'https://www.credly.com/badges/4c060896-ec12-4ae9-8983-59ed49c69caf'
            },
            { label: 'Forage - GenAI Powered Data Analytics', date: 'Nov 2025', image: '/textures/certificates/cert_forage_genai.png', url: '/textures/certificates/cert_forage_genai.png' },
            { label: 'Intel - AI Appreciate Stage', date: 'Sep 2025', image: '/textures/certificates/cert_intel_ai_aware.png', url: '/textures/certificates/cert_intel_ai_aware.png' },
            { label: 'Intel - AI Aware Stage', date: 'Sep 2025', image: '/textures/certificates/cert_intel_ai_appreciate.png', url: '/textures/certificates/cert_intel_ai_appreciate.png' },
            { label: 'Physics Wallah - Generative AI for All', date: 'Jan 2026', image: '/textures/certificates/cert_pw_genai.png', url: '/textures/certificates/cert_pw_genai.png' },
            { label: 'Nasscom - Yuva AI for All', date: 'Dec 2025', image: '/textures/certificates/cert_nasscom_yuva_ai.png', url: '/textures/certificates/cert_nasscom_yuva_ai.png' }
        ],
        platformConfig: {
            label: 'AI ENGINEER',
            color: '#311059',
            icon: '🤖'
        }
    }
};
