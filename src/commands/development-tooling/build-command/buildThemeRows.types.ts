// @harness-uid u_kw7hf3onif
import type { PlanPart, PublishedPlan } from './buildTask.types';
import type { DesignElement, PartRoots } from './designElement.types';

/** What the contract stage reads the rows of one theme from: the plan and what its run kept. */
export interface ThemeInput {
	root: string;
	/** The plan as the build judges it. */
	plan: PublishedPlan;
	/** The crop roots of the plan's run. */
	visual: PartRoots[];
	/** The design tree of the plan's run. */
	elements: DesignElement[];
	/** The parts that are the page itself: it has no crop of its own. */
	pages: PlanPart[];
	/** The project whose theme tokens name the design's colours. */
	target?: string;
}
