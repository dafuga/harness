// @harness-uid u_v4tfl3ibac
import type { z } from 'zod';
import type { moduleStatusSchema } from './moduleStatusSchema';

export type ModuleProject = 'harness' | 'harbor';
export interface ModuleSource {
	root?: string;
	queues?: string[];
	planRef?: string;
}

export interface ModulePlan {
	total: Set<string>;
	written: Set<string>;
	reviewed: Set<string>;
	landed: Set<string>;
	exempt: Set<string>;
	aliases?: Map<string, string>;
	unscoped: number;
}

export interface ModuleQueueProgress {
	revisions: string[];
	unavailable: number;
	unmatched: number;
	written: Set<string>;
	landed: Set<string>;
	built: Set<string>;
	failed: Set<string>;
	queued: Set<string>;
	running: Set<string>;
	lastHour: Array<{ device: string | null; built: number }>;
}

export type ModuleStatus = z.infer<typeof moduleStatusSchema>;
export type ModuleProjectStatus = ModuleStatus['projects'][number];
