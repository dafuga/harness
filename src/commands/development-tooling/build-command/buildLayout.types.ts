// @harness-uid u_kw7hf3onif
import type { BuildPart, PlanPart, TaskBuild } from './buildTask.types';
import type { DesignBox, DesignElement } from './designElement.types';

/** Where a layout part shows what a page passes it, in artboard pixels: `page-content` or `dialog-body`. */
export interface LayoutSlot extends DesignBox {
	name: string;
}

/** The size a part is drawn and judged at. */
export interface LayoutView {
	width: number;
	height: number;
}

/** The plan's design tree and the size it was measured at: what a slot is derived from. */
export interface LayoutGeometry {
	elements: Pick<DesignElement, 'id' | 'parent' | 'rect'>[];
	viewport?: LayoutView;
}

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
	/** Its content slot; `null` is the plan's word for none. Absent, it is derived from the tree. */
	slot?: LayoutSlot | null;
	/** Whether the slot is the plan's own or derived from its design tree; set when the plan is read. */
	slotFrom?: 'plan' | 'derived';
	/** The size its artboard is measured at: the desktop's, or a phone's for a phone tab bar. */
	viewport?: LayoutView;
	/** Its element's box on that artboard, in the artboard's own pixels. */
	rect?: DesignBox;
	/** The artboard it is drawn on, and its place among the design's: 0 is the desktop one. */
	artboard?: string;
	artboardIndex?: number;
}

/** A plan's own list of shared layout parts; absent in a plan from before layout parts. */
export interface PlanLayouts {
	layout?: PlanPart[];
	/** The layout rows no build makes: a top bar, dropped by decision on 3 Dec 2026. */
	dropped?: PlanPart[];
}

/** A layout part of the plan that the build leaves out, said once in its output. */
export interface DroppedPart {
	part: string;
	reason: string;
	/** Where it would have stood: no part is told to import it. */
	target: string;
}

/** What a build records of the parts it dropped. */
export interface Dropped {
	dropped?: DroppedPart[];
}

/**
 * An existing layout component, judged as it is before any task: one that matches the page's
 * design is used as it is, one that differs is extended for the page (`extended`).
 */
export interface PartExisting {
	/** The earlier page's layout the plan matched it to, as `Page/Id`. */
	match?: string;
}

/** What a part of the layout kind adds to a build's part. */
export interface PartLayout {
	existing?: PartExisting;
	/**
	 * The page this build extends an existing layout component for. It differed from the page's
	 * design as it was, so one edit task adds the page's own example and variant to it.
	 */
	extended?: string;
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
	/** The test files that name a source file: read-only for the edit that extends it. */
	testsOf?(source: string): Promise<string[]>;
}
