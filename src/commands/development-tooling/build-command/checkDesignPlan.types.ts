// @harness-uid u_kw7hf3onif
import type { DesignPicture } from './designPlanPictures';

export type CheckInput = {
	pictures: Omit<DesignPicture, 'bytes'>[];
	main: { image: string }[];
	shared: { image: string; decision: string; designMatch: string | null }[];
	data: unknown[];
	generation: { steps: { stage: string; costUsd: number }[]; costUsd: number };
};
