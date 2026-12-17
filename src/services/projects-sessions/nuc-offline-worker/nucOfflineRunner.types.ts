// @harness-uid u_ncoffwrkra
import type {
	NucOfflineDecision,
	NucOfflineStatusSnapshot,
	NucOfflineWorkerConfig
} from './nucOfflinePolicy.types';

export interface RawTrackerItem {
	readonly id: string;
	readonly title: string;
	readonly status: string;
	readonly project?: string | null;
	readonly agent?: string | null;
	readonly computer?: string | null;
	readonly sensitive?: boolean;
	readonly blocked_reason?: string | null;
	readonly needs_daniel?: boolean;
	readonly schedule_off?: boolean;
	readonly schedule_status?: string | null;
	readonly remind_at?: string | null;
	readonly deleted?: boolean;
	readonly priority?: string | null;
	readonly due?: string | null;
	readonly created_at?: string | null;
}

export interface RawTrackerRun {
	readonly id: number;
	readonly item_id: string;
	readonly state?: string | null;
	readonly ended_at?: number | null;
	readonly node?: string | null;
}

export interface RawTrackerMachine {
	readonly node: string;
	readonly status: string;
	readonly age_s?: number | null;
	readonly cores?: number | null;
	readonly load?: readonly number[];
	readonly cpu_busy_pct?: number | null;
	readonly utilization?: {
		readonly actual?: { readonly cpu?: number | null; readonly ram?: number | null };
		readonly target?: { readonly cpu?: number | null; readonly ram?: number | null };
	};
	readonly ram?: { readonly available_pct?: number | null };
}

export interface RawTrackerStatus {
	readonly node: string;
	readonly role: 'hub' | 'spoke';
	readonly db_id: string;
	readonly sync?: { readonly connected?: boolean; readonly lastPullOk?: string | null };
	readonly machines?: readonly RawTrackerMachine[];
	readonly autolaunch?: {
		readonly computers?: readonly {
			readonly computer: string;
			readonly active_runs?: number | null;
		}[];
	};
}

export interface RawTrackerAutolaunch {
	readonly quota_holds?: {
		readonly gemini?: unknown;
		readonly codex?: unknown;
	};
	readonly codex_paused?: boolean;
}

export interface NucOfflineActionResult {
	readonly itemId: string;
	readonly model: string;
	readonly computer: 'dcnuc3';
	readonly placed: boolean;
	readonly launched: boolean;
	readonly error?: string;
}

export interface NucOfflineTickResult {
	readonly at: string;
	readonly enabled: boolean;
	readonly dryRun: boolean;
	readonly enableFlagPath: string;
	readonly logPath: string;
	readonly defaultModel: string;
	readonly selectedModel: string | null;
	readonly status: NucOfflineStatusSnapshot;
	readonly candidateCount: number;
	readonly decision: NucOfflineDecision;
	readonly actions: readonly NucOfflineActionResult[];
}

export interface NucOfflineRunnerDeps {
	readonly readStatus: () => RawTrackerStatus;
	readonly readAutolaunch: () => RawTrackerAutolaunch | null;
	readonly readItems: () => readonly RawTrackerItem[];
	readonly readRuns: () => readonly RawTrackerRun[];
	readonly updateItem: (itemId: string, computer: string, model: string) => void;
	readonly launchItem: (itemId: string) => void;
	readonly appendLog: (line: string) => void;
	readonly now: () => number;
}

export interface NucOfflineTickOptions {
	readonly enabled: boolean;
	readonly dryRun: boolean;
	readonly enableFlagPath: string;
	readonly logPath: string;
	readonly config?: Partial<NucOfflineWorkerConfig>;
}
