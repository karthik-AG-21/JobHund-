export const IT_CATEGORIES = [
  "Software Development",
  "Web Development",
  "Mobile",
  "Data & AI",
  "DevOps & Cloud",
  "Cybersecurity",
  "QA & Testing",
  "UI/UX Design",
  "IT Support & Networking",
] as const;

export type ITCategory = (typeof IT_CATEGORIES)[number];

export interface JobClassificationInput {
  title: string;
  sourceCategory?: string | null;
  tags?: Array<string | null | undefined>;
  skills?: Array<string | null | undefined>;
}

export interface JobClassificationResult {
  accepted: boolean;
  category: ITCategory | null;
  reason: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches a term or phrase as a whole token using custom non-alphanumeric boundaries
 * so short terms like "IT", "QA", "UI", "UX", "AI", "ML", "C#", "C++", ".NET"
 * do not match substrings inside unrelated words.
 */
function buildWholeTermRegex(term: string): RegExp {
  const escaped = escapeRegExp(term.trim()).replace(/\s+/g, "\\s+");
  return new RegExp(`(?:^|[^a-z0-9+#.])${escaped}(?=$|[^a-z0-9+#.])`, "i");
}

function compilePatterns(terms: string[]): Array<{ term: string; regex: RegExp }> {
  return terms.map((term) => ({ term, regex: buildWholeTermRegex(term) }));
}

function findMatchingTerm(
  text: string,
  patterns: Array<{ term: string; regex: RegExp }>
): string | null {
  if (!text) return null;
  for (const { term, regex } of patterns) {
    if (regex.test(text)) {
      return term;
    }
  }
  return null;
}

// Explicit non-IT roles that must be rejected in titles even at software/tech companies
const TITLE_REJECT_PATTERNS = compilePatterns([
  // Sales & Business Development
  "sales",
  "pre-sales",
  "presales",
  "account executive",
  "account manager",
  "account director",
  "account coordinator",
  "business development",
  "bdr",
  "sdr",
  "revenue operations",
  "revops",
  "partnerships",
  "alliances",
  "channel manager",
  "deal desk",
  // Marketing & Communications
  "marketing",
  "marketer",
  "brand manager",
  "brand strategist",
  "growth manager",
  "content writer",
  "copywriter",
  "technical writer",
  "content strategist",
  "content manager",
  "social media",
  "seo",
  "sem",
  "public relations",
  "pr manager",
  "communications manager",
  "event manager",
  "events coordinator",
  "community manager",
  "field marketing",
  "product marketing",
  "demand generation",
  // HR & Recruiting
  "recruiter",
  "recruiting",
  "talent acquisition",
  "human resources",
  "hr",
  "people partner",
  "people operations",
  "people & culture",
  "payroll",
  "compensation",
  "benefits specialist",
  "sourcer",
  // Finance, Accounting & Legal
  "finance",
  "financial",
  "accountant",
  "accounting",
  "auditor",
  "bookkeeper",
  "controller",
  "cfo",
  "tax",
  "treasury",
  "billing",
  "collections",
  "procurement",
  "purchasing",
  "buyer",
  "legal",
  "counsel",
  "attorney",
  "lawyer",
  "paralegal",
  "contract manager",
  "contracts manager",
  "compliance officer",
  "risk analyst",
  "underwriter",
  "actuary",
  "claims",
  "investor relations",
  // Customer Service & Success (distinguished from IT/Technical Support)
  "customer service",
  "customer support",
  "customer success",
  "customer care",
  "customer experience",
  "client success",
  "client services",
  "client relations",
  "call center",
  "contact center",
  "telecaller",
  "telesales",
  // Education & Training (non-IT)
  "teacher",
  "professor",
  "lecturer",
  "tutor",
  "academic",
  "curriculum",
  "school principal",
  // Healthcare & Medical
  "healthcare",
  "nurse",
  "doctor",
  "physician",
  "surgeon",
  "pharmacist",
  "clinical",
  "medical",
  "therapist",
  "dentist",
  "radiologist",
  "paramedic",
  "veterinary",
  // Mechanical, Civil & Traditional Engineering / Trades
  "mechanical",
  "civil",
  "structural",
  "chemical engineer",
  "aerospace",
  "metallurgical",
  "petroleum",
  "mining",
  "architectural",
  "interior designer",
  "fashion designer",
  "graphic designer",
  "motion designer",
  "video editor",
  "animator",
  "photographer",
  "hvac",
  "electrician",
  "plumber",
  "welder",
  "machinist",
  "cnc",
  "cad drafter",
  "autocad",
  "quantity surveyor",
  "site engineer",
  "construction",
  "manufacturing",
  "production supervisor",
  "plant manager",
  // Operations, Logistics, Admin & Hospitality
  "supply chain",
  "logistics",
  "warehouse",
  "inventory",
  "fleet",
  "driver",
  "courier",
  "delivery",
  "real estate",
  "property manager",
  "office manager",
  "executive assistant",
  "administrative assistant",
  "admin assistant",
  "receptionist",
  "front desk",
  "data entry",
  "hospitality",
  "chef",
  "cook",
  "housekeeping",
  "janitor",
  "retail",
  "store manager",
  "cashier",
  "merchandising",
  "security guard",
  "policy",
  "government affairs",
  "public policy",
  "lobbyist",
]);

// Positive IT classification rules ordered from most specific to broadest
const CATEGORY_RULES: Array<{
  category: ITCategory;
  patterns: Array<{ term: string; regex: RegExp }>;
}> = [
  {
    category: "Cybersecurity",
    patterns: compilePatterns([
      "cybersecurity",
      "cyber security",
      "infosec",
      "information security",
      "application security",
      "appsec",
      "cloud security",
      "network security",
      "security engineer",
      "security analyst",
      "security architect",
      "security operations",
      "soc analyst",
      "penetration tester",
      "pentester",
      "ethical hacker",
      "devsecops",
      "threat intelligence",
      "vulnerability",
      "siem",
      "iam engineer",
      "identity and access",
      "incident response",
      "cryptography",
    ]),
  },
  {
    category: "QA & Testing",
    patterns: compilePatterns([
      "qa",
      "quality assurance",
      "sdet",
      "qa engineer",
      "qa analyst",
      "qa lead",
      "qa tester",
      "qa automation",
      "software tester",
      "automation tester",
      "manual tester",
      "manual testing",
      "automation testing",
      "test engineer",
      "test analyst",
      "test lead",
      "test automation",
      "software quality",
      "selenium",
      "cypress",
      "playwright",
      "appium",
      "performance testing",
      "load testing",
    ]),
  },
  {
    category: "UI/UX Design",
    patterns: compilePatterns([
      "ui/ux",
      "ux/ui",
      "ui ux",
      "ux designer",
      "ui designer",
      "ux researcher",
      "ux writer",
      "ux architect",
      "product designer",
      "interaction designer",
      "web designer",
      "figma",
      "design system",
      "user experience",
      "user interface",
    ]),
  },
  {
    category: "Data & AI",
    patterns: compilePatterns([
      "data scientist",
      "data science",
      "data engineer",
      "data analyst",
      "data architect",
      "data platform",
      "analytics engineer",
      "machine learning",
      "ml engineer",
      "mlops",
      "ai engineer",
      "artificial intelligence",
      "deep learning",
      "computer vision",
      "nlp",
      "natural language processing",
      "llm",
      "generative ai",
      "genai",
      "ai & data",
      "ai/ml",
      "big data",
      "business intelligence",
      "bi developer",
      "bi analyst",
      "power bi",
      "tableau",
      "snowflake",
      "databricks",
      "spark",
      "hadoop",
      "etl",
      "dbt",
      "data warehouse",
    ]),
  },
  {
    category: "DevOps & Cloud",
    patterns: compilePatterns([
      "devops",
      "dev ops",
      "sre",
      "site reliability",
      "cloud engineer",
      "cloud architect",
      "cloud infrastructure",
      "cloud developer",
      "platform engineer",
      "infrastructure engineer",
      "kubernetes",
      "k8s",
      "docker",
      "terraform",
      "ansible",
      "ci/cd",
      "aws",
      "azure",
      "gcp",
      "google cloud",
      "release engineer",
      "build engineer",
      "linux administrator",
      "linux engineer",
      "openshift",
    ]),
  },
  {
    category: "Mobile",
    patterns: compilePatterns([
      "mobile developer",
      "mobile engineer",
      "mobile app",
      "mobile application",
      "android",
      "ios",
      "swift",
      "kotlin",
      "flutter",
      "react native",
      "xamarin",
      "ionic",
    ]),
  },
  {
    category: "Web Development",
    patterns: compilePatterns([
      "web developer",
      "web engineer",
      "web application",
      "frontend",
      "front-end",
      "front end",
      "react",
      "reactjs",
      "react.js",
      "next.js",
      "nextjs",
      "angular",
      "vue",
      "vuejs",
      "vue.js",
      "svelte",
      "typescript",
      "javascript",
      "html",
      "css",
      "tailwind",
      "node.js",
      "nodejs",
      "mern",
      "mean",
      "php",
      "laravel",
      "symfony",
      "wordpress",
      "shopify developer",
      "webflow",
      "ruby on rails",
      "rails",
    ]),
  },
  {
    category: "IT Support & Networking",
    patterns: compilePatterns([
      "it support",
      "technical support",
      "tech support",
      "application support",
      "production support",
      "l1 support",
      "l2 support",
      "l3 support",
      "desktop support",
      "helpdesk",
      "help desk",
      "service desk",
      "system administrator",
      "systems administrator",
      "sysadmin",
      "it administrator",
      "it technician",
      "it specialist",
      "it coordinator",
      "it engineer",
      "it analyst",
      "it operations",
      "it infrastructure",
      "network engineer",
      "network administrator",
      "network architect",
      "network support",
      "noc engineer",
      "noc analyst",
      "cisco",
      "ccna",
      "ccnp",
      "active directory",
      "windows administrator",
    ]),
  },
  {
    category: "Software Development",
    patterns: compilePatterns([
      "software engineer",
      "software developer",
      "software development",
      "software architect",
      "software engineering",
      "swe",
      "sde",
      "sde i",
      "sde ii",
      "sde iii",
      "full stack",
      "full-stack",
      "fullstack",
      "backend",
      "back-end",
      "back end",
      "programmer",
      "application developer",
      "applications developer",
      "systems engineer",
      "systems developer",
      "embedded engineer",
      "embedded software",
      "firmware",
      "api developer",
      "microservices",
      "java",
      "python",
      "golang",
      "go developer",
      "rust",
      "c++",
      "c#",
      ".net",
      "asp.net",
      "dotnet",
      "scala",
      "ruby",
      "kotlin",
      "erp developer",
      "sap abap",
      "sap developer",
      "salesforce developer",
      "servicenow developer",
      "blockchain",
      "smart contract",
      "database administrator",
      "dba",
      "sql developer",
      "pl/sql",
      "oracle developer",
      "game developer",
      "unity",
      "unreal",
      "django",
      "flask",
      "fastapi",
      "spring boot",
    ]),
  },
];

// Non-IT source categories that should block weak fallback matches
const SOURCE_CATEGORY_REJECT_PATTERNS = compilePatterns([
  "sales",
  "marketing",
  "human resources",
  "hr",
  "recruiting",
  "finance",
  "accounting",
  "legal",
  "customer service",
  "customer support",
  "customer success",
  "healthcare",
  "medical",
  "education",
  "teaching",
  "logistics",
  "supply chain",
  "operations",
  "real estate",
  "hospitality",
  "manufacturing",
  "construction",
]);

// Generic titles that may rely on source category + tags when not rejected above
const GENERIC_TECH_TITLE_SIGNALS = compilePatterns([
  "developer",
  "engineer",
  "architect",
  "programmer",
  "analyst",
  "administrator",
  "admin",
  "consultant",
  "specialist",
  "technician",
  "intern",
  "trainee",
  "associate",
  "lead",
  "manager",
  "it",
]);

const CLEAR_IT_SOURCE_CATEGORIES = compilePatterns([
  "software development",
  "software engineering",
  "web development",
  "mobile development",
  "data",
  "ai & data",
  "devops",
  "cybersecurity",
  "qa",
  "quality assurance",
  "testing",
  "ui/ux",
  "it services / technology",
  "it & networking",
  "information technology",
  "engineering",
]);

function classifyTextAgainstCategories(text: string): ITCategory | null {
  if (!text) return null;
  for (const rule of CATEGORY_RULES) {
    if (findMatchingTerm(text, rule.patterns)) {
      return rule.category;
    }
  }
  return null;
}

/**
 * Classifies a job strictly from title, source category, and tags/skills (never description).
 * Returns null category if the job is non-IT or does not fit any of the 9 IT categories.
 */
export function classifyItJob(
  input: JobClassificationInput
): JobClassificationResult {
  const title = (input.title ?? "").trim();
  const sourceCategory = (input.sourceCategory ?? "").trim();
  const tagsText = [...(input.tags ?? []), ...(input.skills ?? [])]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");

  if (!title) {
    return { accepted: false, category: null, reason: "Missing job title" };
  }

  // 1. Always reject explicit non-IT roles in the title (e.g., Sales Executive at a software company)
  const titleReject = findMatchingTerm(title, TITLE_REJECT_PATTERNS);
  if (titleReject) {
    return {
      accepted: false,
      category: null,
      reason: `Rejected non-IT role in title ("${titleReject}")`,
    };
  }

  // 2. Judge mainly by job title
  const titleCategory = classifyTextAgainstCategories(title);
  if (titleCategory) {
    return {
      accepted: true,
      category: titleCategory,
      reason: `Matched IT category "${titleCategory}" from title`,
    };
  }

  // 3. Check if sourceCategory itself is clearly non-IT when title had no IT signal
  const sourceReject = findMatchingTerm(
    sourceCategory,
    SOURCE_CATEGORY_REJECT_PATTERNS
  );
  if (sourceReject) {
    return {
      accepted: false,
      category: null,
      reason: `Rejected non-IT source category ("${sourceReject}")`,
    };
  }

  // 4. Only consult sourceCategory + tags if the title has a generic technical/role noun
  const hasGenericRole = Boolean(
    findMatchingTerm(title, GENERIC_TECH_TITLE_SIGNALS)
  );
  if (!hasGenericRole) {
    return {
      accepted: false,
      category: null,
      reason: "Title does not match any IT category",
    };
  }

  const combinedMeta = `${sourceCategory} ${tagsText}`.trim();
  const metaCategory = classifyTextAgainstCategories(combinedMeta);
  if (metaCategory) {
    return {
      accepted: true,
      category: metaCategory,
      reason: `Matched IT category "${metaCategory}" from source category/tags`,
    };
  }

  if (findMatchingTerm(sourceCategory, CLEAR_IT_SOURCE_CATEGORIES)) {
    return {
      accepted: true,
      category: "Software Development",
      reason: "Matched IT source category with technical title",
    };
  }

  return {
    accepted: false,
    category: null,
    reason: "Fits no IT category",
  };
}
