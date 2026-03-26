export type PromptCategory =
  | "character"
  | "object"
  | "environment"
  | "background"
  | "style"
  | "camera"
  | "lighting"
  | "emotion"
  | "composition"
  | "era"
  | "color"
  | "quality"
  | "constraint";

export type DisabledReason = {
  by: PromptCategory;
  rule: string;
};

export type PromptNode = {
  id: string;
  category: PromptCategory;
  value: string;
  enabled: boolean;
  weight: number;
  source: "user";

   // NOUVEAU
  disabledReason?: DisabledReason;
};

export const MODULE_CATEGORY_MAP: Record<string, PromptCategory> = {
  character: "character",
  objects: "object",
  environment: "environment",
  background: "background",
  style: "style",
  camera: "camera",
  lighting: "lighting",
  emotion: "emotion",
  composition: "composition",
  era: "era",
  colorPalette: "color",
  renderQuality: "quality",
};

export const CATEGORY_CONFLICTS: Record<PromptCategory, PromptCategory[]> = {
  style: ["render", "quality"],
  lighting: ["mood"],
  camera: ["composition"],
  color: ["mood"],
  emotion: ["lighting"],
  character: [],
  object: [],
  environment: [],
  background: [],
  composition: [],
  era: [],
  quality: [],
  constraint: [],
};

export const CATEGORY_PRIORITY: Record<PromptCategory, number> = {
  character: 100,
  object: 90,
  environment: 80,
  background: 70,
  style: 60,
  lighting: 55,
  emotion: 50,
  composition: 45,
  camera: 40,
  color: 35,
  era: 30,
  quality: 25,
  constraint: 10,
};

export function resolveConflicts(nodes: PromptNode[]): PromptNode[] {
  const resolved = nodes.map(n => ({ ...n }));

  resolved.forEach(node => {
    if (!node.enabled) return;

    const conflicts = CATEGORY_CONFLICTS[node.category] || [];

    conflicts.forEach(conflictingCategory => {
      const conflictingNodes = resolved.filter(
        n => n.category === conflictingCategory && n.enabled
      );

      conflictingNodes.forEach(conflictNode => {
        const nodePriority = CATEGORY_PRIORITY[node.category];
        const conflictPriority = CATEGORY_PRIORITY[conflictNode.category];

        if (nodePriority >= conflictPriority) {
          conflictNode.enabled = false;
          conflictNode.disabledReason = {
            by: node.category,
            rule: `${node.category} a une priorité supérieure à ${conflictNode.category}`,
          };
        }
      });
    });
  });

  return resolved;
}







