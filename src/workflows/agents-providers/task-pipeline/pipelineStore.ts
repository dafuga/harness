// @harness-uid u_qx4gapgbnn
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { openSqlite } from '../../../adapters/development-tooling/openSqlite';
import type { UntrustedValue } from '../../../core/agents-providers/projectAssistant.types';
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type {
	CreateRunInput,
	ModuleStatePatch,
	PipelineAttemptRecord,
	PipelineModuleRecord,
	PipelineRunRecord,
	PipelineRunStatus,
	RecordAttemptInput
} from './taskPipeline.types';
import type { PipelineRow } from './taskPipelineAdapters.types';
import {
	initPipelineSchema,
	insertPipelineAttempt,
	insertPipelineRun,
	mapAttemptRow,
	mapModuleRow,
	mapRunRow
} from './pipelineStoreSchema';

/** Durable SQLite checkpoint store for deterministic task pipeline runs. */
export class PipelineStore {
	private readonly db: SqliteDatabase;

	constructor(dbPath: string) {
		if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
		this.db = openSqlite(dbPath);
		this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
		initPipelineSchema(this.db);
	}

	close(): void {
		this.db.close();
	}

	createRun(input: CreateRunInput): PipelineRunRecord {
		insertPipelineRun(this.db, input);
		return this.getRun(input.id)!;
	}

	getRun(runId: string): PipelineRunRecord | null {
		const row = this.db.prepare('SELECT * FROM pipeline_runs WHERE id = ?').get(runId);
		return row ? mapRunRow(row as PipelineRow) : null;
	}

	listRunIds(): string[] {
		const rows = this.db.prepare('SELECT id FROM pipeline_runs ORDER BY created_at DESC').all() as {
			id: string;
		}[];
		return rows.map((row) => row.id);
	}

	updateRun(
		runId: string,
		status: PipelineRunStatus,
		detail: { holdReason?: string | null; integrationReview?: string | null } = {}
	): void {
		this.db
			.prepare(
				`UPDATE pipeline_runs
				 SET status = ?, hold_reason = COALESCE(?, hold_reason),
				     integration_review = COALESCE(?, integration_review), updated_at = ?
				 WHERE id = ?`
			)
			.run(
				status,
				detail.holdReason ?? null,
				detail.integrationReview ?? null,
				new Date().toISOString(),
				runId
			);
	}

	listModules(runId: string): PipelineModuleRecord[] {
		const rows = this.db
			.prepare('SELECT * FROM pipeline_modules WHERE run_id = ? ORDER BY module_number ASC')
			.all(runId);
		return (rows as PipelineRow[]).map(mapModuleRow);
	}

	updateModule(runId: string, moduleId: string, patch: ModuleStatePatch): void {
		const current = this.listModules(runId).find((item) => item.moduleId === moduleId);
		if (!current) return;
		this.db
			.prepare(
				`UPDATE pipeline_modules
				 SET status = ?, attempts = ?, current_host = ?, current_model = ?,
				     landed_commit = ?, last_error = ?, updated_at = ?
				 WHERE run_id = ? AND module_id = ?`
			)
			.run(
				patch.status,
				patch.attempts ?? current.attempts,
				patch.currentHost !== undefined ? patch.currentHost : current.currentHost,
				patch.currentModel !== undefined ? patch.currentModel : current.currentModel,
				patch.landedCommit !== undefined ? patch.landedCommit : current.landedCommit,
				patch.lastError !== undefined ? patch.lastError : current.lastError,
				new Date().toISOString(),
				runId,
				moduleId
			);
	}

	recordAttempt(input: RecordAttemptInput): void {
		insertPipelineAttempt(this.db, input);
	}

	listAttempts(runId: string): PipelineAttemptRecord[] {
		const rows = this.db
			.prepare('SELECT * FROM pipeline_attempts WHERE run_id = ? ORDER BY id ASC')
			.all(runId);
		return (rows as PipelineRow[]).map(mapAttemptRow);
	}

	recordEvent(runId: string, actionKey: string, kind: string, payload: UntrustedValue): boolean {
		const result = this.db
			.prepare(
				`INSERT OR IGNORE INTO pipeline_events (run_id, action_key, kind, payload, created_at)
				 VALUES (?, ?, ?, ?, ?)`
			)
			.run(runId, actionKey, kind, JSON.stringify(payload), new Date().toISOString());
		return Number(result.changes) > 0;
	}

	resetInterruptedModules(runId: string): number {
		const result = this.db
			.prepare(
				`UPDATE pipeline_modules
				 SET status = 'pending', current_host = NULL, updated_at = ?
				 WHERE run_id = ? AND status IN ('running', 'verifying', 'held')`
			)
			.run(new Date().toISOString(), runId);
		return Number(result.changes);
	}
}
