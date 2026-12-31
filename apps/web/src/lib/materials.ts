/** Where in production a material is used, in the order the work happens. The prefix starts its ID. */
export const materialStages = {
  raw: { label: "Raw material", prefix: "RM" }, machining: { label: "Machining", prefix: "MC" }, semi: { label: "Semi-finished", prefix: "SF" },
  colour: { label: "Colour", prefix: "CL" }, packing: { label: "Packing", prefix: "PK" }, accessories: { label: "Accessories", prefix: "AC" },
} as const;
export type MaterialStage = keyof typeof materialStages;
export const stageKeys = Object.keys(materialStages) as [MaterialStage, ...MaterialStage[]];
