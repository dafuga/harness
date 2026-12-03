// @harness-uid u_kw7hf3onif
import type { BuildPart, PlanPart, TaskBuild } from './buildTask.types';

/**
 * What a plan says of one shared layout part, beside what every plan part has: a row of the
 * plan run's `result.layout` (plan side: peer item bwstjg, PR #829). Read only in
 * `buildLayoutPlan.ts`.
 */
export interface PlanLayout {
	/** The layout component every page shares: Sidebar, TopBar, PageHeader, DialogFrame, AppShell or PhoneTabBar. */
	id?: string;
	/** Its role in the app's shell, such as `sidebar` or `dialog-frame`. */
	layoutRole?: string;
	/** `layout` on a layout part. */
	kind?: string;
	/** The same layout component in an earlier page's plan, as `Page/Id`. */
	designMatch?: string;
	/** The design element the part is cropped at. */
	elementId?: string;
	/** Drawn behind this page only, as the app behind a dialog: a landmark of another page. */
	backdrop?: boolean;
}

/** A plan's own list of shared layout parts; absent in a plan from before layout parts. */
export interface PlanLayouts {
	layout?: PlanPart[];
}

/** An existing layout component the build uses as it is: no task writes it, the tester judges it. */
export interface PartExisting {
	/** The earlier page's layout the plan matched it to, as `Page/Id`. */
	match?: string;
}

/** What a part of the layout kind adds to a build's part. */
export interface PartLayout {
	existing?: PartExisting;
}

/** The shared tester's verdict on an existing component, with every measured difference. */
export interface ExistingVerdict {
	passed: boolean;
	detail: string;
}

/** The effect a build needs to judge an existing component: no worker is called. */
export interface LayoutPort {
	/** Run the shared tester on the part's existing file against its fixed rows and crop. */
	judgeExisting?(build: TaskBuild, part: BuildPart): Promise<ExistingVerdict>;
}
