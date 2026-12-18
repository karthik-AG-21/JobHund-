import { stacks } from "./profile.js";
import { aliasesBySkill } from "./skillAliases.js";

const skillNames = `
HTML|CSS|JavaScript|TypeScript|React|React Native|Next.js|Vue.js|Nuxt.js|Angular|Svelte|SvelteKit|Astro|Remix|Redux|Redux Toolkit|Zustand|Recoil|Pinia|Vuex|Webpack|Vite|Parcel|Rollup|Babel|ESLint|Prettier|Tailwind CSS|Bootstrap|Material UI|Chakra UI|shadcn/ui|Storybook|HTML5|CSS3|Sass|Less|Responsive Design|Web Accessibility|Web Components|REST API|GraphQL|WebSockets|Progressive Web Apps|Web Performance|Search Engine Optimization|React Query|TanStack Query|NextAuth|Framer Motion|Three.js|D3.js|jQuery|Lit|Stencil|Alpine.js|HTMX|PostCSS|CSS Modules|CSS Grid|Flexbox
Node.js|Express|NestJS|Fastify|Koa|Hono|Bun|Deno|Java|Spring Boot|Spring Framework|Spring MVC|Hibernate|JPA|Maven|Gradle|Micronaut|Quarkus|Python|Django|Flask|FastAPI|Pydantic|Ruby|Ruby on Rails|PHP|Laravel|Symfony|C#|.NET|ASP.NET Core|Go|Gin|Fiber|Rust|Actix|Kotlin|Ktor|Scala|Play Framework|Elixir|Phoenix|Erlang|C++|C|CMake|Java EE|Jakarta EE|gRPC|OpenAPI|Swagger|Microservices|Serverless|API Design|OAuth 2.0|JWT|Webhooks|SOAP|XML|JSON|YAML|GraphQL Federation|API Gateway|Web Security
MongoDB|Mongoose|PostgreSQL|MySQL|MariaDB|SQLite|Microsoft SQL Server|Oracle Database|Redis|Elasticsearch|OpenSearch|DynamoDB|Apache Cassandra|Couchbase|Neo4j|Firebase|Cloud Firestore|Supabase|Prisma|Drizzle ORM|Sequelize|TypeORM|SQL|NoSQL|PL/SQL|T-SQL|Database Design|Database Indexing|Database Transactions|Apache Kafka|RabbitMQ|NATS|ClickHouse|Snowflake|Google BigQuery|Amazon Redshift|DuckDB|HBase|InfluxDB|TimescaleDB|Data Modeling|ETL|Data Warehousing|OLAP|OLTP|Apache Hive|Apache Druid|Vector Databases|Pinecone|Weaviate|Qdrant
AWS|Microsoft Azure|Google Cloud Platform|Amazon EC2|Amazon S3|AWS Lambda|Cloudflare|Vercel|Netlify|Kubernetes|Docker|Docker Compose|Podman|Helm|Terraform|Ansible|Pulumi|AWS CloudFormation|Jenkins|GitHub Actions|GitLab CI/CD|CI/CD|CircleCI|Argo CD|Prometheus|Grafana|Datadog|New Relic|Linux|Bash|PowerShell|Nginx|Apache HTTP Server|Computer Networking|DNS|TCP/IP|Linux Administration|System Design|Load Balancing|Site Reliability Engineering|Azure DevOps|GitOps|ELK Stack|OpenTelemetry|Cloud Security|Infrastructure as Code|Configuration Management|AWS IAM|Azure Kubernetes Service|Amazon EKS|Google Kubernetes Engine|Amazon RDS|AWS API Gateway|Azure Functions|Google Cloud Run|Cloud Monitoring|Virtualization|VMware|Vagrant|Packer|Consul|Vault|Nomad
Selenium|Playwright|Cypress|Jest|Vitest|Mocha|Chai|Testing Library|React Testing Library|Pytest|JUnit|TestNG|NUnit|xUnit|Postman|Insomnia|REST Assured|Appium|Cucumber|Behavior-Driven Development|Test-Driven Development|Unit Testing|Integration Testing|End-to-End Testing|Manual Testing|QA Automation|Quality Assurance|API Testing|Performance Testing|k6|Apache JMeter|OWASP|Web Application Security|Penetration Testing|Burp Suite|SIEM|Security Operations Center|Vulnerability Management|SAST|DAST|SonarQube|Checkmarx|Snyk|Trivy|Identity and Access Management|OpenID Connect|Cybersecurity|Threat Modeling|Incident Response|Security Testing|Fuzz Testing|Contract Testing|Load Testing|Accessibility Testing|Static Analysis
R|Pandas|NumPy|Jupyter|Matplotlib|Seaborn|Plotly|scikit-learn|TensorFlow|PyTorch|Keras|XGBoost|LightGBM|Machine Learning|Deep Learning|Natural Language Processing|Large Language Models|Generative AI|Prompt Engineering|Hugging Face|LangChain|LlamaIndex|Retrieval-Augmented Generation|Computer Vision|Data Analysis|Data Science|Data Engineering|Apache Airflow|dbt|Apache Spark|PySpark|Hadoop|Tableau|Power BI|Looker|Microsoft Excel|Statistics|Data Visualization|Feature Engineering|MLOps|MLflow|Vertex AI|Azure Machine Learning|Amazon SageMaker|Reinforcement Learning|Forecasting|Time Series Analysis|Data Cleaning|Data Pipelines|Model Evaluation|Neural Networks|Apache Flink|Apache Beam|Mathematics|A/B Testing|Business Intelligence|Data Governance|Data Quality|Natural Language Generation|Generative Adversarial Networks
Git|GitHub|GitLab|Bitbucket|Jira|Confluence|Figma|Adobe XD|Agile|Scrum|Kanban|Software Development Life Cycle|Object-Oriented Programming|Functional Programming|Data Structures|Algorithms|Design Patterns|Clean Architecture|Domain-Driven Design|SOLID Principles|Markdown|Technical Writing|Pair Programming|Code Review|Open Source|Monorepo|Package Management|npm|pnpm|Yarn|Gradle Kotlin DSL|Make|GNU Make|Bazel|Nx|Turborepo|Visual Studio Code|IntelliJ IDEA|Eclipse IDE|Vim|Neovim|Emacs|Windows|macOS|Android|iOS|Flutter|Dart|Swift|Objective-C|Unity|Unreal Engine|Game Development|Computer Science|Distributed Systems|Concurrency|Parallel Computing|Compiler Design|Operating Systems|Embedded Systems|Internet of Things|Blockchain|Solidity|Web3|UX Research|User Interface Design|Product Design|Prototyping|Accessibility|Technical Support|IT Support|Help Desk|ITIL|Active Directory|Microsoft 365|Google Workspace|ServiceNow|Networking|Routing and Switching
`.trim().split(/[|\r\n]+/).map((name) => name.trim());

export const SKILL_CATALOG = [
  ...new Map(skillNames.map((name) => [name.toLowerCase(), name])).values(),
];

const roleSkills: Record<string, string[]> = {
  "Full-Stack MERN": [
    "React",
    "Node.js",
    "Express",
    "MongoDB",
    "JavaScript",
    "TypeScript",
    "REST API",
    "HTML",
    "CSS",
  ],
  Frontend: [
    "JavaScript",
    "React",
    "TypeScript",
    "HTML",
    "CSS",
    "Next.js",
    "Tailwind CSS",
    "Accessibility",
    "Vite",
  ],
  "Backend Node.js": [
    "Node.js",
    "Express",
    "TypeScript",
    "REST API",
    "MongoDB",
    "PostgreSQL",
    "Redis",
    "Docker",
    "Jest",
  ],
  "Java Backend": [
    "Java",
    "Spring Boot",
    "Hibernate",
    "Maven",
    "PostgreSQL",
    "REST API",
    "JUnit",
    "Docker",
    "Microservices",
  ],
  "Python Backend": [
    "Python",
    "Django",
    "FastAPI",
    "Flask",
    "PostgreSQL",
    "REST API",
    "Pytest",
    "Docker",
    "Redis",
  ],
  Mobile: [
    "Kotlin",
    "Swift",
    "Flutter",
    "Dart",
    "React Native",
    "Android",
    "iOS",
    "Firebase",
  ],
  "Data Analyst": [
    "SQL",
    "Python",
    "Power BI",
    "Tableau",
    "Microsoft Excel",
    "Pandas",
    "Data Analysis",
    "Statistics",
  ],
  "Data Science / ML": [
    "Python",
    "Machine Learning",
    "Pandas",
    "NumPy",
    "scikit-learn",
    "TensorFlow",
    "PyTorch",
    "Statistics",
    "Jupyter",
  ],
  "DevOps and Cloud": [
    "Linux",
    "Docker",
    "Kubernetes",
    "AWS",
    "Terraform",
    "CI/CD",
    "GitHub Actions",
    "Bash",
    "Prometheus",
  ],
  "QA and Testing": [
    "Selenium",
    "Playwright",
    "Cypress",
    "Java",
    "Python",
    "Jest",
    "Postman",
    "API Testing",
    "Test-Driven Development",
  ],
  Cybersecurity: [
    "Cybersecurity",
    "Linux",
    "Networking",
    "OWASP",
    "Burp Suite",
    "SIEM",
    "Penetration Testing",
    "Python",
  ],
  "UI/UX": [
    "Figma",
    "User Interface Design",
    "UX Research",
    "Prototyping",
    "Accessibility",
    "Adobe XD",
    "Product Design",
  ],
  "IT Support and Networking": [
    "Linux",
    "Windows",
    "Computer Networking",
    "TCP/IP",
    "DNS",
    "Active Directory",
    "Microsoft 365",
    "IT Support",
  ],
};

interface SkillSearchEntry {
  name: string;
  aliases: string[];
}

const searchableSkills: SkillSearchEntry[] = SKILL_CATALOG.map((name) => ({
  name,
  aliases: aliasesBySkill[name] ?? [],
}));

export function getRoleSuggestedSkills(role?: string): string[] {
  if (!role || !stacks.includes(role as (typeof stacks)[number])) return [];
  return roleSkills[role] ?? [];
}

export function suggestSkills(
  query: string,
  role?: string,
  limit = 8,
): string[] {
  const cleanQuery = query.trim().replace(/\s+/g, " ").toLowerCase();
  if (!cleanQuery) return [];

  const roleOrder = new Map(
    getRoleSuggestedSkills(role).map((name, index) => [name, index]),
  );
  const matches = searchableSkills.flatMap((skill) => {
    const variants = [skill.name, ...skill.aliases].map((value) =>
      value.toLowerCase(),
    );
    const startsWith = variants.some((value) => value.startsWith(cleanQuery));
    const contains = !startsWith && variants.some((value) =>
      value.includes(cleanQuery),
    );
    return startsWith || contains
      ? [{ ...skill, startsWith, roleOrder: roleOrder.get(skill.name) ?? Infinity }]
      : [];
  });

  return matches
    .sort(
      (a, b) =>
        Number(b.startsWith) - Number(a.startsWith) ||
        a.roleOrder - b.roleOrder ||
        a.name.localeCompare(b.name),
    )
    .slice(0, Math.min(8, Math.max(0, limit)))
    .map(({ name }) => name);
}

export interface SkillTextMatch {
  start: number;
  end: number;
  canonical: string;
}

export function skillOccurrencesInText(text: string): SkillTextMatch[] {
  const matches: SkillTextMatch[] = [];
  for (const skill of searchableSkills) {
    for (const variant of [skill.name, ...skill.aliases]) {
      if (variant.length < 2) continue;
      const escaped = variant
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\s+/g, "\\s+");
      const pattern = new RegExp(
        `(^|[^\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
        "giu",
      );
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const start = match.index + match[1].length;
        matches.push({
          start,
          end: start + match[0].length - match[1].length,
          canonical: skill.name,
        });
      }
    }
  }

  matches.sort(
    (a, b) =>
      a.start - b.start ||
      b.end - b.start - (a.end - a.start) ||
      a.canonical.localeCompare(b.canonical),
  );

  const resolved: SkillTextMatch[] = [];
  const occupied: Array<{ start: number; end: number }> = [];
  for (const match of matches) {
    if (
      occupied.some(
        (span) => match.start < span.end && match.end > span.start,
      )
    ) {
      continue;
    }
    occupied.push({ start: match.start, end: match.end });
    resolved.push(match);
  }
  return resolved;
}

export function skillsFoundInText(text: string, limit = 30): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const match of skillOccurrencesInText(text)) {
    if (seen.has(match.canonical)) continue;
    seen.add(match.canonical);
    found.push(match.canonical);
    if (found.length >= limit) break;
  }
  return found;
}
