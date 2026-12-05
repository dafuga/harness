// @harness-uid u_kw7hf3onif
/** A planned part as the splitter reads it: the elements its picture was cut from, and who composes it. */
export type PlannedPiece = { name: string; ids: string[]; usedBy: string[] };
/** One child an oversized part needs: what it is, and the elements that can picture it, best first. */
export type ChildNeed = { kind: string; instances: string[] };
export type Oversize = { reason: string; needs: ChildNeed[] };
