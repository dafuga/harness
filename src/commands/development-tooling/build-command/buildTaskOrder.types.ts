// @harness-uid u_kw7hf3onif
import type { PublishedPlan } from './buildTask.types';

export interface Place {
	item: string;
	plan: PublishedPlan;
	target: string;
	exists: (path: string) => boolean;
}
