import { PromptNode, MODULE_CATEGORY_MAP } from "@/data/prompt-model";
import { resolveConflicts , PromptCategory} from "@/data/prompt-model";

export function compilePrompt(nodes: PromptNode[]): string {
  const resolvedNodes = resolveConflicts(nodes);

  const ORDER: PromptCategory[] = [
    "character",
    "object",
    "environment",
    "background",
    "style",
    "lighting",
    "emotion",
    "composition",
    "camera",
    "era",
    "color",
    "quality",
    "constraint",
  ];

  return ORDER.flatMap(cat =>
    resolvedNodes
      .filter(n => n.category === cat && n.enabled)
      .sort((a, b) => b.weight - a.weight)
      .map(n => n.value)
  ).join(", ");
}


export function buildPromptNodes(
  activeModules: string[],
  moduleValues: Record<string, string[]>
): PromptNode[] {
  const nodes: PromptNode[] = [];

  activeModules.forEach((moduleId) => {
    const values = moduleValues[moduleId] || [];
    const category = MODULE_CATEGORY_MAP[moduleId];

    values.forEach((value, index) => {
      if (!value?.trim()) return;

      nodes.push({
        id: `${moduleId}-${index}`,
        // --- AJOUTS CRUCIAUX ---
        moduleId: moduleId, // Pour savoir si c'est 'character', 'subject', etc.
        index: index,       // Pour différencier Character 0 de Character 1
        // -----------------------
        category,
        value: value.trim(),
        enabled: true,
        weight: 1,
        source: "user",
      });
    });
  });

  return nodes;
}


