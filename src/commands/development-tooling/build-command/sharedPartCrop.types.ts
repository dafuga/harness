// @harness-uid u_kw7hf3onif
/** The elements picked for a part, and whether each is cut on its own instead of one rectangle around them. */
export type PartPick = { ids: string[]; separate?: boolean; name?: string };
export type Size = { width: number; height: number };
/** The picture cut for a shared part, with the pick it was cut from. */
export type PartCrop = PartPick & Size & { name: string };
