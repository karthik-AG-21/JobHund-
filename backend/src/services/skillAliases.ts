export const aliasesBySkill: Record<string, string[]> = {
  React: ["reactjs", "react.js"],
  "Node.js": ["node", "nodejs"],
  JavaScript: ["js"],
  TypeScript: ["ts"],
  MongoDB: ["mongo"],
  PostgreSQL: ["postgres", "postgresdb"],
  "Power BI": ["powerbi"],
  "Tailwind CSS": ["tailwind"],
};

function aliasKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s._-]/g, "");
}

const aliasToSkill = new Map(
  Object.entries(aliasesBySkill).flatMap(([skill, aliases]) =>
    aliases.map((alias) => [aliasKey(alias), skill] as const),
  ),
);

export function canonicalSkillAlias(value: string): string | undefined {
  return aliasToSkill.get(aliasKey(value));
}
