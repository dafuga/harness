// @harness-uid u_kw7hf3onif
import type { BuildPartKind } from './buildTask.types';

/** How a part's seeded file is shaped: with the package's native atom calls, or plain markup. */
export type PartScaffoldShape = 'atomic' | 'plain';

/** The part a scaffold is written for, as the build names it. */
export interface PartScaffoldInput {
	kind: BuildPartKind;
	component: string;
	target: string;
	test: string;
}

/** The files a part task starts from, written by script before any worker. */
export interface PartScaffold {
	shape: PartScaffoldShape;
	/** The generator's template for the part's kind, at the part's target. */
	target: string;
	/** A starting test that fails until the worker asserts the design's text. */
	test: string;
}
