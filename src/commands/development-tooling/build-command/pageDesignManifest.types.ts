import type { approvedBuildDesign } from './approvedBuildDesign';

export type Approved = NonNullable<Awaited<ReturnType<typeof approvedBuildDesign>>>['design'];
