import { canonicalSkillAlias } from "./skillAliases.js";

const catalogNames = new Map(
  [
    "HTML",
    "CSS",
    "JavaScript",
    "TypeScript",
    "React",
    "Node.js",
    "MongoDB",
    "PostgreSQL",
    "Power BI",
    "Tailwind CSS",
  ].map((name) => [name.toLowerCase(), name]),
);

export function canonicalSkill(value: string): string {
  const clean = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  const alias = canonicalSkillAlias(clean);
  return alias ?? catalogNames.get(clean.toLowerCase()) ?? clean;
}

export function skillIdentity(value: string): string {
  return canonicalSkill(value).toLocaleLowerCase();
}

export function isValidSkill(value: string): boolean {
  const clean = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  return (
    clean.length > 0 &&
    clean.length <= 40 &&
    /[\p{L}\p{N}]/u.test(clean) &&
    /^[\p{L}\p{N}+#./ -]+$/u.test(clean)
  );
}
