import type { modelStatusEfforts, modelStatusTaskTypes } from './modelStatusConstants';
import type { ModelPolicyReceiptStore } from './ModelPolicyReceiptStore';
import type { ModelStatusSqlStore } from './ModelStatusSqlStore';

export type ModelStatusEffort = (typeof modelStatusEfforts)[number];
export type ModelStatusTaskType = (typeof modelStatusTaskTypes)[number];

/** Normalized model-status table matching native TrackerTaskTable. */
export interface ModelStatusTaskTable {
	defaultAstra?: true;
	defaultEmber?: true;
	mapEmberEscapes?: readonly string[];
	defaultAntigravity?: true;
	defaultGemini?: 'neon';
	coordinator?: string;
	design?: string;
	deployBuildflexity?: string;
	deploy?: string;
}

export interface ModelStatusLadderEntry {
	id: 'haiku' | 'terra' | 'sol';
	model: string;
	effort?: ModelStatusEffort;
}

export interface ModelStatusRoutingConfig {
	/** Model IDs unavailable across all efforts for this published version. */
	exhaustedModels?: readonly string[];
	ladder?: readonly ModelStatusLadderEntry[];
	learning?: { minSamples?: number; upBelow?: number };
	claudeOnlyUntil?: string;
	taskRoutes?: Partial<Record<ModelStatusTaskType, readonly string[]>>;
	gemini?: { enabled?: boolean; model?: string };
}

export interface ModelStatusRecord {
	version: number;
	set_at: number;
	updated_by: string;
	hash: string;
	operation: string;
	table: ModelStatusTaskTable;
	routing?: ModelStatusRoutingConfig;
}

export interface ModelStatusPublishInput {
	table: ModelStatusTaskTable;
	routing?: ModelStatusRoutingConfig;
	set_at: number;
	version?: number;
	expected_version?: number;
	operation: string;
	generation?: number;
	holder?: string;
	actor_owner?: 'mac' | 'worker';
}

export interface ModelStatusPublishResult {
	ok: true;
	replayed: boolean;
	record: ModelStatusRecord;
}

export interface ModelRouteQuery {
	task_type?: ModelStatusTaskType;
	title?: string;
	project?: string;
	live_deploy?: boolean;
	map_work?: boolean;
}

export interface ModelRouteDecision {
	model: string;
	effort: ModelStatusEffort;
	reason: string;
	version: number;
	set_at: number;
	hash: string;
}

export type JobFenceOwner = 'mac' | 'worker' | 'off';
export type JobFenceAction = 'acquire' | 'renew' | 'release' | 'record';

export interface JobFenceRequest {
	job: string;
	action: JobFenceAction;
	generation: number;
	holder: string;
	operation: string;
	db_id?: string;
	cursor?: number;
	result?: string;
}

export interface JobFenceReply {
	allowed: boolean;
	owner: JobFenceOwner;
	generation: number;
	expiresAt: number;
	holder?: string;
	result?: string;
	reason?: string;
}

export interface JobOwnerSwitchRequest {
	job: string;
	owner: JobFenceOwner;
	generation: number;
}

export interface JobOwnerSwitchReply {
	ok: boolean;
	job: string;
	owner: JobFenceOwner;
	generation: number;
	reason?: string;
}

/** Per-job fencing interface aligned with Branch B1 (/sync/job-fence and /admin/job-owner). */
export interface ModelStatusFencePort {
	fence(
		request: JobFenceRequest,
		actor: { owner: 'mac' | 'worker'; dbId: string; maxSeq: number }
	): JobFenceReply;
	switchOwner(request: JobOwnerSwitchRequest): JobOwnerSwitchReply;
	stateOf(job: string): {
		owner: JobFenceOwner;
		generation: number;
		holder: string | null;
		expiresAt: number;
	};
}

export interface VersionRow extends Record<string, SqlStorageValue> {
	version: number;
	set_at: number;
	updated_by: string;
	hash: string;
	operation: string;
	table_json: string;
	routing_json: string | null;
}

export interface FenceRow extends Record<string, SqlStorageValue> {
	job: string;
	owner: string;
	generation: number;
	holder: string | null;
	expires_at: number;
}

export interface ModelStatusRouteDeps {
	store: ModelStatusSqlStore;
	fence: ModelStatusFencePort;
	dbId: string;
	maxSeq: () => number;
	now: () => number;
	macNode?: string;
	ingestNodes?: readonly string[];
	onPublished?: () => void;
	/** Where receipts are reported. Without it the receipt route does not exist. */
	receipts?: ModelPolicyReceiptStore;
}

export interface ModelStatusCaller {
	peer: string;
	admin: boolean;
	scoped: boolean;
}
