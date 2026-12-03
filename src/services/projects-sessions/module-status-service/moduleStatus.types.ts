// @harness-uid u_v4tfl3ibac
import type { z } from 'zod';
import type { ModuleTask } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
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

export interface RegisteredContract {
	id: string;
	status?: string;
	contract?: { origin?: string; verified_by?: unknown };
	verified_by?: unknown;
}

export interface Wave {
	contracts?: Array<{ unit: string; review?: unknown; verified_by?: unknown }>;
	skipped?: Array<{ unit: string }>;
}

export interface Queue {
	commit: string;
	at: string;
	device: string | null;
	tasks: ModuleTask[];
}

export type RecentBuilds = Map<string, { device: string | null; at: number }>;

export type ResolvedSource = ModuleSource & { root: string };

export type ModuleSources = Partial<Record<ModuleProject, ModuleSource>>;

export interface StatusFlags {
	json?: boolean;
	harnessRoot?: string;
	harborRoot?: string;
	harnessPlan?: string;
	harborPlan?: string;
	harnessQueue?: string[];
	harborQueue?: string[];
}
