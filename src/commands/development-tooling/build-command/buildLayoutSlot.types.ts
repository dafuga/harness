// @harness-uid u_kw7hf3onif
import type { LayoutGeometry } from './buildLayout.types';
import type { PlanPart } from './buildTask.types';
import type { DesignBox } from './designElement.types';

/** What a role's slot is derived from: the part's element, its row, the plan's other rows, the tree. */
export type DeriveSlot = (
	own: LayoutGeometry['elements'][number],
	row: PlanPart,
	rects: (role: string) => DesignBox[],
	geometry: LayoutGeometry
) => DesignBox | undefined;
