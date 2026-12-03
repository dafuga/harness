// @harness-uid u_kw7hf3onif
import type { BuildPart, TaskBuild } from './buildTask.types';

/**
 * ASSUMED plan shape (the plan side, peer item bwstjg, has not fixed the names): the existing
 * component a plan part's crop is mapped to, in place of a new one. Read only in
 * `buildLayoutPlan.ts`.
 */
export interface PlanReuse {
	/** The registered unit id of the existing component. */
	unit: string;
	/** Its source file, relative to the repository. */
	source: string;
	/** The plan expects the component to match the design as it is. */
	unchanged: boolean;
}

/** ASSUMED plan shape: what a plan part may say beside its name: its kind, and what it reuses. */
export interface PlanLayout {
	/** `layout` for a shared layout part (sidebar, top bar, page header, dialog frame, tab bar). */
	kind?: string;
	reuse?: PlanReuse | null;
}

/** An existing component the build uses as it is: no task writes it, the tester judges it. */
export interface PartExisting {
	/** Its registered unit; absent when only its file was found in the tree. */
	unit?: string;
	unchanged: boolean;
}

/** What a part of the layout kind or with a reuse record adds to a build's part. */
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
