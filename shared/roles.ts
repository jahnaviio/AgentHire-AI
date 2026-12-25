import type { Competency, FamilyId, RoleProfile } from "./types";

interface FamilyDef {
  id: FamilyId;
  label: string;
  keywords: string[]; // matched as whole words / phrases against the lowercase title
  competencies: Competency[];
  focus: string[];
}

const c = (id: string, label: string, weight: number): Competency => ({ id, label, weight });

/**
 * Order matters: more specific families come first so that, e.g.,
 * "Machine Learning Engineer" is not captured by the generic "engineer" rule.
 */
export const FAMILIES: FamilyDef[] = [
  {
    id: "ml", label: "AI, machine learning & data science",
    keywords: ["machine learning", "ml engineer", "ai engineer", "artificial intelligence", "data scientist", "deep learning", "nlp", "computer vision", "mlops", "ai researcher", "llm", "generative ai", "prompt engineer"],
    competencies: [c("concepts", "Core ML concepts", 25), c("modeling", "Modeling & evaluation", 25), c("data", "Data handling", 15), c("production", "Putting models into production", 15), c("reasoning", "Problem solving", 10), c("comm", "Communication", 10)],
    focus: ["model fundamentals", "evaluation metrics", "data quality", "deployment trade-offs"],
  },
  {
    id: "data", label: "Data & analytics",
    keywords: ["data analyst", "business intelligence", "bi developer", "bi analyst", "analytics", "data engineer", "database", "dba", "sql", "reporting analyst", "insights", "data visualization", "power bi", "tableau"],
    competencies: [c("sql", "SQL & data handling", 25), c("stats", "Statistics & analysis", 20), c("insight", "Business insight", 25), c("viz", "Data storytelling", 15), c("reasoning", "Analytical reasoning", 10), c("comm", "Communication", 5)],
    focus: ["SQL", "statistics", "interpreting data", "business impact"],
  },
  {
    id: "infra", label: "Cloud, DevOps & security",
    keywords: ["devops", "cloud", "sre", "site reliability", "cyber", "security", "network engineer", "systems administrator", "sysadmin", "infrastructure", "platform engineer", "solutions architect", "it support engineer", "kubernetes"],
    competencies: [c("fundamentals", "Infrastructure fundamentals", 25), c("automation", "Automation & tooling", 20), c("reliability", "Reliability & incident response", 20), c("security", "Security thinking", 20), c("reasoning", "Troubleshooting", 10), c("comm", "Communication", 5)],
    focus: ["automation", "reliability", "security basics", "troubleshooting"],
  },
  {
    id: "embedded", label: "Embedded & hardware",
    keywords: ["embedded", "firmware", "hardware", "vlsi", "iot", "electronics", "pcb", "robotics", "microcontroller", "fpga"],
    competencies: [c("fundamentals", "Electronics & embedded fundamentals", 30), c("programming", "Low-level programming", 25), c("debugging", "Debugging & testing", 20), c("design", "System design", 15), c("comm", "Communication", 10)],
    focus: ["microcontrollers", "protocols", "debugging", "constraints"],
  },
  {
    id: "qa", label: "Quality & testing",
    keywords: ["qa", "quality assurance", "tester", "test engineer", "automation tester", "sdet", "quality engineer", "testing"],
    competencies: [c("testing", "Testing fundamentals", 30), c("automation", "Test automation", 25), c("bugs", "Bug analysis & reporting", 20), c("process", "Process & collaboration", 15), c("comm", "Communication", 10)],
    focus: ["test design", "automation", "bug reporting", "risk-based testing"],
  },
  {
    id: "design", label: "Design & creative",
    keywords: ["ux", "ui designer", "ui/ux", "product designer", "graphic designer", "visual designer", "interaction designer", "designer", "illustrator", "animator", "video editor", "creative director", "art director"],
    competencies: [c("process", "Design process", 25), c("research", "User research & usability", 20), c("craft", "Craft & visual judgement", 20), c("decisions", "Reasoning behind decisions", 20), c("collab", "Collaboration & feedback", 10), c("comm", "Communication", 5)],
    focus: ["design process", "user research", "portfolio reasoning", "handling feedback"],
  },
  {
    id: "product", label: "Product & business analysis",
    keywords: ["product manager", "product owner", "business analyst", "product analyst", "program manager", "strategy", "scrum master", "business systems"],
    competencies: [c("product", "Product thinking", 25), c("metrics", "Metrics & prioritisation", 25), c("stakeholders", "Stakeholder management", 20), c("decisions", "Decision-making", 20), c("comm", "Communication", 10)],
    focus: ["prioritisation", "metrics", "stakeholders", "trade-offs"],
  },
  {
    id: "software", label: "Software engineering",
    keywords: ["software", "developer", "programmer", "frontend", "front-end", "front end", "backend", "back-end", "back end", "full stack", "fullstack", "full-stack", "java", "python", "javascript", "react", "node", "mobile app", "android", "ios", "web developer", "engineer", "sde", "tech lead", ".net", "golang", "php", "ruby", "c++", "flutter"],
    competencies: [c("fundamentals", "CS & language fundamentals", 25), c("problem", "Problem solving", 25), c("design", "Design & architecture", 20), c("quality", "Code quality & testing", 15), c("collab", "Collaboration", 10), c("comm", "Communication", 5)],
    focus: ["fundamentals", "problem solving", "design trade-offs", "code quality"],
  },
  {
    id: "sales", label: "Sales & business development",
    keywords: ["sales", "business development", "account executive", "account manager", "bdm", "bde", "inside sales", "customer acquisition", "relationship manager", "pre-sales", "presales"],
    competencies: [c("discovery", "Customer discovery", 25), c("pitch", "Pitching & persuasion", 20), c("objections", "Objection handling & negotiation", 25), c("pipeline", "Pipeline & targets", 15), c("comm", "Communication", 15)],
    focus: ["discovery", "objection handling", "negotiation", "targets"],
  },
  {
    id: "marketing", label: "Marketing & content",
    keywords: ["marketing", "seo", "content writer", "copywriter", "social media", "brand", "growth", "digital marketing", "content strategist", "community manager", "pr executive", "communications"],
    competencies: [c("strategy", "Marketing strategy", 25), c("channels", "Channels & execution", 20), c("analytics", "Metrics & analytics", 25), c("creative", "Creativity & messaging", 20), c("comm", "Communication", 10)],
    focus: ["campaign thinking", "metrics", "audience", "messaging"],
  },
  {
    id: "hr", label: "HR & recruitment",
    keywords: ["hr ", " hr", "human resource", "recruiter", "talent acquisition", "people operations", "payroll", "l&d", "learning and development", "hrbp"],
    competencies: [c("people", "People practices", 25), c("judgement", "Judgement & ethics", 25), c("process", "Process knowledge", 20), c("conflict", "Conflict handling", 20), c("comm", "Communication", 10)],
    focus: ["people judgement", "conflict handling", "hiring process", "policy & fairness"],
  },
  {
    id: "finance", label: "Finance & accounting",
    keywords: ["finance", "financial", "accountant", "accounting", "auditor", "audit", "tax", "treasury", "investment", "banker", "banking", "credit analyst", "equity research", "fp&a", "bookkeeper"],
    competencies: [c("fundamentals", "Accounting & finance fundamentals", 30), c("analysis", "Analysis & modelling", 25), c("accuracy", "Accuracy & controls", 20), c("judgement", "Business judgement", 15), c("comm", "Communication", 10)],
    focus: ["fundamentals", "financial statements", "accuracy", "business judgement"],
  },
  {
    id: "operations", label: "Operations & management",
    keywords: ["operations", "project manager", "manager", "team lead", "management trainee", "administrative", "admin", "office", "executive assistant", "consultant", "supply chain", "logistics", "coordinator", "procurement", "general manager", "associate", "category management", "merchandis"],
    competencies: [c("planning", "Planning & execution", 25), c("problem", "Problem solving", 20), c("people", "Leadership & people", 20), c("process", "Process improvement", 20), c("comm", "Communication", 15)],
    focus: ["planning", "prioritising", "leading people", "improving processes"],
  },
  {
    id: "support", label: "Customer support & success",
    keywords: ["customer support", "customer service", "customer success", "support executive", "technical support", "helpdesk", "help desk", "service desk", "client services", "call center", "bpo", "support engineer"],
    competencies: [c("empathy", "Empathy & tone", 25), c("resolution", "Problem resolution", 25), c("product", "Product knowledge", 15), c("pressure", "Handling difficult situations", 20), c("comm", "Communication", 15)],
    focus: ["empathy", "resolution", "difficult customers", "clear communication"],
  },
  {
    id: "education", label: "Teaching & training",
    keywords: ["teacher", "lecturer", "professor", "tutor", "trainer", "instructor", "faculty", "educator", "academic"],
    competencies: [c("pedagogy", "Teaching approach", 30), c("classroom", "Classroom management", 20), c("assessment", "Assessment & feedback", 20), c("subject", "Subject knowledge", 20), c("comm", "Communication", 10)],
    focus: ["teaching methods", "engagement", "assessment", "inclusion"],
  },
];

// Specific, non-technical families must be tested before the broad "software" and
// "operations" rules, otherwise "Technical Support Engineer" or "Sales Engineer" would
// be captured by the generic word "engineer".
const ORDER: FamilyId[] = ["ml", "data", "infra", "embedded", "qa", "design", "product", "support", "sales", "marketing", "hr", "finance", "education", "software", "operations"];
FAMILIES.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

const GENERAL: FamilyDef = {
  id: "general", label: "General professional role", keywords: [],
  competencies: [c("role", "Role understanding", 25), c("problem", "Problem solving", 25), c("collab", "Teamwork & ownership", 20), c("learning", "Learning & adaptability", 15), c("comm", "Communication", 15)],
  focus: ["understanding of the role", "problem solving", "ownership", "communication"],
};

const ACCURACY_LABEL: Record<FamilyId, string> = {
  ml: "ML concept accuracy", data: "SQL & statistics accuracy", infra: "Infrastructure & security accuracy", embedded: "Embedded fundamentals accuracy",
  qa: "Testing knowledge", design: "Design reasoning", product: "Product reasoning", software: "Technical accuracy", sales: "Sales approach",
  marketing: "Marketing reasoning", hr: "People-practice judgement", finance: "Finance accuracy", operations: "Operational judgement",
  support: "Customer-handling approach", education: "Teaching approach", general: "Accuracy of content",
};

function norm(title: string): string {
  return ` ${title.toLowerCase().replace(/[^a-z0-9+#./& -]/g, " ").replace(/\s+/g, " ").trim()} `;
}

/** Classify ANY job title. Never throws; unknown titles fall back to the general family. */
export function classifyRole(title: string): RoleProfile {
  const t = norm(title);
  for (const fam of FAMILIES) {
    if (fam.keywords.some((k) => t.includes(k.length <= 3 ? ` ${k.trim()} ` : k))) {
      return { family: fam.id, familyLabel: fam.label, matchedBy: "keyword", competencies: fam.competencies, focus: fam.focus, accuracyLabel: ACCURACY_LABEL[fam.id] };
    }
  }
  return { family: GENERAL.id, familyLabel: GENERAL.label, matchedBy: "fallback", competencies: GENERAL.competencies, focus: GENERAL.focus, accuracyLabel: ACCURACY_LABEL.general };
}

export function familyLabel(id: FamilyId): string {
  return FAMILIES.find((f) => f.id === id)?.label ?? GENERAL.label;
}

export const SUGGESTED_ROLES: string[] = [
  "AI Engineer", "Machine Learning Engineer", "Data Scientist", "Data Analyst", "Software Engineer",
  "Frontend Developer", "Backend Developer", "Full Stack Developer", "Java Developer", "Python Developer",
  "Mobile App Developer", "DevOps Engineer", "Cloud Engineer", "Cybersecurity Analyst", "Network Engineer",
  "Embedded Systems Engineer", "QA Engineer", "Automation Tester", "Database Administrator", "UI/UX Designer",
  "Technical Support Engineer", "Business Intelligence Developer", "Product Manager", "Business Analyst",
  "HR Executive", "Recruiter", "Sales Executive", "Marketing Executive", "Digital Marketing Specialist",
  "Operations Manager", "Project Manager", "Customer Success Specialist", "Financial Analyst", "Accountant",
  "Management Trainee", "Business Development Executive", "Content Writer", "Graphic Designer", "Teacher",
  "Consultant", "Team Lead", "Customer Support Executive", "Administrative Professional",
  "Associate - Category Management",
];

export const LEVEL_LABELS: Record<string, string> = {
  student: "Student / fresher", entry: "Entry level (0–2 yrs)", mid: "Mid level (2–5 yrs)", senior: "Senior (5+ yrs)",
};
