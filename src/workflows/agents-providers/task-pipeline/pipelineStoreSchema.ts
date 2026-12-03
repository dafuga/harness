// @harness-uid u_tklax4av7x
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type {
	CreateRunInput,
	PipelineAttemptRecord,
	PipelineModuleRecord,
	PipelineModuleStatus,
	PipelineRunRecord,
	PipelineRunStatus,
	RecordAttemptInput
} from './taskPipeline.types';
import type { PipelineRow } from './taskPipelineAdapters.types';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS pipeline_runs (
	id TEXT PRIMARY KEY, feature TEXT NOT NULL, tracker_item TEXT NOT NULL,
	plan_path TEXT NOT NULL, base_branch TEXT NOT NULL, status TEXT NOT NULL,
	mock INTEGER NOT NULL, max_concurrency INTEGER NOT NULL, quota_stop_percent INTEGER NOT NULL,
	hold_reason TEXT, integration_review TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pipeline_modules (
	run_id TEXT NOT NULL, module_id TEXT NOT NULL, module_number INTEGER NOT NULL,
	wave TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
	current_host TEXT, current_model TEXT, landed_commit TEXT, last_error TEXT,
	updated_at TEXT NOT NULL, PRIMARY KEY (run_id, module_id)
);
CREATE TABLE IF NOT EXISTS pipeline_attempts (
	id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, module_id TEXT NOT NULL,
	attempt_number INTEGER NOT NULL, host TEXT NOT NULL, model TEXT NOT NULL,
	status TEXT NOT NULL, commit_sha TEXT, error_tail TEXT,
	input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
	duration_ms INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pipeline_events (
	run_id TEXT NOT NULL, action_key TEXT NOT NULL, kind TEXT NOT NULL,
	payload TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (run_id, action_key)
);`;

export function initPipelineSchema(db: SqliteDatabase): void {
	db.exec(SCHEMA_SQL);
}

export function insertPipelineRun(db: SqliteDatabase, input: CreateRunInput): void {
	const now = new Date().toISOString();
	db.prepare(
		`INSERT INTO pipeline_runs (
			id, feature, tracker_item, plan_path, base_branch, status, mock,
			max_concurrency, quota_stop_percent, hold_reason, integration_review, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, 'running', ?, ?, ?, NULL, NULL, ?, ?)`
	).run(
		input.id,
		input.plan.feature,
		input.trackerItem,
		input.planPath,
		input.baseBranch,
		input.mock ? 1 : 0,
		input.maxConcurrency,
		input.quotaStopPercent,
		now,
		now
	);
	const insertModule = db.prepare(
		`INSERT INTO pipeline_modules (
			run_id, module_id, module_number, wave, status, attempts,
			current_host, current_model, landed_commit, last_error, updated_at
		) VALUES (?, ?, ?, ?, 'pending', 0, NULL, NULL, NULL, NULL, ?)`
	);
	for (const mod of input.plan.modules) {
		insertModule.run(input.id, mod.id, mod.moduleNumber, mod.wave, now);
	}
}

export function insertPipelineAttempt(db: SqliteDatabase, input: RecordAttemptInput): void {
	db.prepare(
		`INSERT INTO pipeline_attempts (
			run_id, module_id, attempt_number, host, model, status,
			commit_sha, error_tail, input_tokens, output_tokens, duration_ms, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	).run(
		input.runId,
		input.moduleId,
		input.attemptNumber,
		input.host,
		input.model,
		input.status,
		input.commitSha,
		input.errorTail,
		input.inputTokens,
		input.outputTokens,
		input.durationMs,
		new Date().toISOString()
	);
}

export function mapRunRow(row: PipelineRow): PipelineRunRecord {
	return {
		id: String(row.id),
		feature: String(row.feature),
		trackerItem: String(row.tracker_item),
		planPath: String(row.plan_path),
		baseBranch: String(row.base_branch),
		status: String(row.status) as PipelineRunStatus,
		mock: Number(row.mock) === 1,
		maxConcurrency: Number(row.max_concurrency),
		quotaStopPercent: Number(row.quota_stop_percent),
		holdReason: row.hold_reason == null ? null : String(row.hold_reason),
		integrationReview: row.integration_review == null ? null : String(row.integration_review),
		createdAt: String(row.created_at),
		updatedAt: String(row.updated_at)
	};
}

export function mapModuleRow(row: PipelineRow): PipelineModuleRecord {
	return {
		runId: String(row.run_id),
		moduleId: String(row.module_id),
		moduleNumber: Number(row.module_number),
		wave: String(row.wave),
		status: String(row.status) as PipelineModuleStatus,
		attempts: Number(row.attempts),
		currentHost: row.current_host == null ? null : String(row.current_host),
		currentModel: row.current_model == null ? null : String(row.current_model),
		landedCommit: row.landed_commit == null ? null : String(row.landed_commit),
		lastError: row.last_error == null ? null : String(row.last_error),
		updatedAt: String(row.updated_at)
	};
}

export function mapAttemptRow(row: PipelineRow): PipelineAttemptRecord {
	return {
		id: Number(row.id),
		runId: String(row.run_id),
		moduleId: String(row.module_id),
		attemptNumber: Number(row.attempt_number),
		host: String(row.host),
		model: String(row.model),
		status: String(row.status) as 'passed' | 'failed',
		commitSha: row.commit_sha == null ? null : String(row.commit_sha),
		errorTail: row.error_tail == null ? null : String(row.error_tail),
		inputTokens: Number(row.input_tokens),
		outputTokens: Number(row.output_tokens),
		durationMs: Number(row.duration_ms),
		createdAt: String(row.created_at)
	};
}
