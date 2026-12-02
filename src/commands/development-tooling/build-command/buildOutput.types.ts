// @harness-uid u_kw7hf3onif
import type { planBuild } from './planBuild';
import type { approvedBuildDesign } from './approvedBuildDesign';

export type Plan = Awaited<ReturnType<typeof planBuild>> & {
	generation?: {
		model: string;
		effort: string;
		minutes: number;
		costUsd: number;
		steps?: {
			stage: string;
			attempt: number;
			model: string;
			effort: string;
			minutes: number;
			costUsd: number;
		}[];
	};
};

export type Part = Plan['modules'][number];

export type Approved = NonNullable<Awaited<ReturnType<typeof approvedBuildDesign>>>;
