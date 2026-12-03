// @harness-uid u_kw7hf3onif
import type { approvedBuildDesign } from './approvedBuildDesign';

export type Approved = NonNullable<Awaited<ReturnType<typeof approvedBuildDesign>>>['design'];

/** What a save needs of an approval: the reviewed canvas, its commit and the pinned artboards. */
export type ApprovedPins = Pick<
	Approved,
	'item' | 'canvas' | 'artboards' | 'decision' | 'reviewedRevision'
>;
