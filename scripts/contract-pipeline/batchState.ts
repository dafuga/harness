// @harness-uid u_h2cj5iwl23
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { contractDraftSchema } from './pipelineSchemas';
import type { Draft, PlannedModule, Shape } from './pipeline.types';

const exec = promisify(execFile);

const runFileSchema = z.object({
	item: z.string(),
	sourceCommit: z.string().regex(/^[0-9a-f]{40,64}$/),
	fromScratch: z.boolean().optional(),
	verificationFiles: z.record(z.string(), z.array(z.string())).optional(),
	units: z.array(z.string()).nonempty()
});

export type BatchRunInfo = z.infer<typeof runFileSchema>;

export interface LoadedDraft {
	id: string;
	round: number;
	path: string;
	hash: string;
	draft: Draft;
}

export interface StoredModuleMap {
	sourceCommit?: string;
	modules: Array<PlannedModule & { files?: string[] }>;
	externals?: Array<{ id: string; responsibility: string; symbols: string[] }>;
}

export async function loadBatchRun(out: string): Promise<BatchRunInfo> {
	return runFileSchema.parse(JSON.parse(await readFile(join(out, 'run.json'), 'utf8')));
}

export async function loadStoredMap(out: string): Promise<StoredModuleMap> {
	const raw = await readFile(join(out, 'module-map.json'), 'utf8').catch(() => '');
	return raw ? (JSON.parse(raw) as StoredModuleMap) : { modules: [] };
}

export async function loadLatestConnections(out: string): Promise<Record<string, Shape[]>> {
	const entries = await readdir(out).catch(() => [] as string[]);
	let bestRound = -1;
	let bestFile = '';
	for (const name of entries) {
		const match = /^connections\.(\d+)\.json$/.exec(name);
		if (!match) continue;
		const round = Number(match[1]);
		if (round > bestRound) {
			bestRound = round;
			bestFile = name;
		}
	}
	if (!bestFile) return {};
	return JSON.parse(await readFile(join(out, bestFile), 'utf8')) as Record<string, Shape[]>;
}

export async function loadLatestDrafts(
	out: string,
	unitIds: readonly string[]
): Promise<Map<string, LoadedDraft>> {
	const draftsDir = join(out, 'drafts');
	const entries = await readdir(draftsDir);
	const best = new Map<string, { round: number; file: string }>();
	for (const file of entries) {
		const match = /^(\d+)\.(.+)\.json$/.exec(file);
		if (!match) continue;
		const round = Number(match[1]);
		const id = match[2];
		const prior = best.get(id);
		if (!prior || round > prior.round) best.set(id, { round, file });
	}
	const loaded = new Map<string, LoadedDraft>();
	for (const id of unitIds) {
		const entry = best.get(id);
		if (!entry) throw new Error('Missing contract draft for unit ' + id);
		const path = join(draftsDir, entry.file);
		const draft = contractDraftSchema.parse(JSON.parse(await readFile(path, 'utf8')));
		loaded.set(id, { id, round: entry.round, path, hash: canonicalDraftHash(draft), draft });
	}
	return loaded;
}

export function canonicalDraftHash(draft: Draft): string {
	return createHash('sha256').update(canonicalJson(draft)).digest('hex');
}

export function batchContractHash(hashes: Record<string, string>): string {
	const lines = Object.keys(hashes)
		.sort()
		.map((id) => `${id}:${hashes[id]}`)
		.join('\n');
	return createHash('sha256').update(lines).digest('hex');
}

function canonicalJson(value: unknown): string {
	if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
	if (value && typeof value === 'object') {
		const entries = Object.entries(value as Record<string, unknown>)
			.filter(([, item]) => item !== undefined)
			.sort(([a], [b]) => a.localeCompare(b));
		return (
			'{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + canonicalJson(v)).join(',') + '}'
		);
	}
	return JSON.stringify(value);
}

export async function syncTaskFile(out: string, unitId: string, draft: Draft): Promise<void> {
	const tasksDir = join(out, 'tasks');
	const entries = await readdir(tasksDir).catch(() => [] as string[]);
	for (const file of entries) {
		if (!file.endsWith('.json')) continue;
		const full = join(tasksDir, file);
		const task = JSON.parse(await readFile(full, 'utf8')) as {
			module?: string;
			wantedContract?: unknown;
			instructions?: string;
		};
		if (task.module !== unitId) continue;
		task.wantedContract = draft.contract;
		if (typeof task.instructions === 'string') {
			const [head] = task.instructions.split('\n');
			const body = {
				behavior: draft.behavior,
				provides: draft.provides,
				uses: draft.uses,
				states: draft.states,
				rules: draft.rules,
				exampleTests: draft.exampleTests
			};
			task.instructions = `${head}\n${JSON.stringify(body)}`;
		}
		await writeFile(full, JSON.stringify(task, null, 2) + '\n', { mode: 0o600 });
	}
}

export async function loadGitSources(
	root: string,
	revision: string,
	unitId: string,
	files: string[]
): Promise<Record<string, string>> {
	let targetFiles = files;
	if (!targetFiles.length) {
		const raw = await exec('git', ['show', `${revision}:specification/units/${unitId}.json`], {
			cwd: root,
			maxBuffer: 1_000_000
		})
			.then((r) => r.stdout)
			.catch(() => '');
		if (raw) targetFiles = (JSON.parse(raw) as { owns?: { source?: string[] } }).owns?.source ?? [];
	}
	const result: Record<string, string> = {};
	for (const file of targetFiles) {
		const content = await exec('git', ['show', `${revision}:${file}`], {
			cwd: root,
			maxBuffer: 2_000_000
		})
			.then((r) => r.stdout)
			.catch(() => '');
		if (content) result[file] = content;
	}
	return result;
}
