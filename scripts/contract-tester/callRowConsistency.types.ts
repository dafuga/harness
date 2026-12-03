// @harness-uid u_hmdtkki5uc
import type { MarkerKind } from './callRowValues.types';

export type Marks = { kind: MarkerKind; raw: unknown }[];

/** A row that cannot be read (malformed marker) is a gap; one that contradicts itself is a defect. */
export type RowFault = { gap: string } | { defect: string };
