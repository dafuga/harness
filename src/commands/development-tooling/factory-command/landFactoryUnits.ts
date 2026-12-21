import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { hubUnits } from '../../../../scripts/shared-checks/checkHubUnits';
import { checkGit } from '../../../../scripts/shared-checks/checkGit';
import { dependencies, graph } from '../../../../scripts/shared-checks/checkUnitGraph';
import { unitJobs } from '../../../../scripts/shared-checks/checkUnitJobs';
import type { UnitJob } from '../../../../scripts/shared-checks/checkUnitProtocol.types';
import { scoreHost } from '../../../../scripts/shared-checks/checkUnitScores';
import { phase } from '../../../utils/development-tooling/buildTiming';
import type { FactoryJsonRecord } from './factoryBuild.types';

const exec = promisify(execFile);
const minutes = 60_000;
const typesPrefix = 'types:';

const tracked = (root: string) => checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
const strings = (value: unknown) => z.array(z.string()).parse(value ?? []);

function owners(root: string, files: readonly string[]) {
	const changed = new Set(files);
	return hubUnits(root, tracked(root)).filter((unit) => unit.paths.some((f) => changed.has(f)));
}

/** Components, pages and factories whose own files are in the list. */
export function partsOfFiles(root: string, files: readonly string[]): string[] {
	return [...new Set(owners(root, files).map((unit) => unit.name))];
}

/** A stylesheet or helper no part owns counts for the parts that import it. */
function directParts(root: string, files: string[], imports: Map<string, string[]>) {
	const units = hubUnits(root, tracked(root));
	const owned = new Set(units.flatMap((unit) => unit.paths));
	const loose = new Set(files.filter((file) => !owned.has(file)));
	const uses = (path: string) => (imports.get(path) ?? []).some((child) => loose.has(child));
	const users = units.filter((unit) => unit.paths.some(uses)).map((unit) => unit.name);
	return [...partsOfFiles(root, files), ...users];
}

/** One type check per workspace that holds a changed source file. */
function typeUnits(files: readonly string[]): string[] {
	const sources = files.filter((file) => /\.(?:[cm]?[jt]sx?|svelte)$/.test(file));
	const names = sources.map((file) => /^packages\/([^/]+)\//.exec(file)?.[1] ?? 'root');
	return [...new Set(names)].map((name) => typesPrefix + name);
}

/** The changed parts' own captures, and tests that import a changed file themselves. */
function directUnits(root: string, files: string[], targets: string[]) {
	const paths = tracked(root);
	const changed = new Set(files);
	const imports = graph(root, paths);
	const parts = new Set([...directParts(root, files, imports), ...targets]);
	const reads = (file: string) =>
		changed.has(file) || (imports.get(file) ?? []).some((child) => changed.has(child));
	const direct = (job: UnitJob) => {
		if (job.testFile) return reads(job.testFile);
		if (job.shot) return parts.has(job.shot.part);
		if (job.factory) return parts.has(job.factory);
		return job.files.some((file) => changed.has(file));
	};
	const units = unitJobs(root, undefined, true)
		.filter(direct)
		.map((job) => job.id);
	return { units: [...units, ...typeUnits(files)], parts: [...parts] };
}

function selectForLanding(root: string, request: FactoryJsonRecord) {
	const files = strings(request.files);
	const targets = strings(request.targets);
	if (request.scope === 'direct') return directUnits(root, files, targets);
	const changed = request.scope === 'full' ? undefined : files;
	const jobs = changed?.length === 0 ? [] : unitJobs(root, changed, true);
	const wanted = new Set(targets);
	const targeted = wanted.size
		? unitJobs(root).filter((job) => job.shot && wanted.has(job.shot.part))
		: [];
	const units = [...new Set([...jobs, ...targeted].map((job) => job.id))];
	return { units, parts: partsOfFiles(root, files) };
}

const pullsSchema = z.array(z.object({ number: z.number(), files: z.array(z.string()) }));

/** Which changed parts and pull requests each unit depends on. */
function reachOf(root: string, request: FactoryJsonRecord) {
	const pulls = pullsSchema.parse(request.pulls);
	const imports = graph(root, tracked(root));
	const jobs = new Map(unitJobs(root, undefined, true).map((job) => [job.id, job]));
	const changed = new Set(pulls.flatMap((pull) => pull.files));
	const entry = (id: string) => {
		const job = jobs.get(id);
		const read = new Set(job ? dependencies(imports, job.files) : []);
		const files = [...changed].filter((file) => read.has(file));
		const hit = new Set(files);
		return {
			parts: files.length ? partsOfFiles(root, files) : [],
			pulls: pulls.filter((pull) => pull.files.some((f) => hit.has(f))).map((pull) => pull.number)
		};
	};
	return { reach: Object.fromEntries(strings(request.units).map((id) => [id, entry(id)])) };
}

/** `dependency-graph:read`: choose the units of a landing, or name what reaches a unit. */
export function landGraphRead(_root: string, request: FactoryJsonRecord) {
	const worktree = z.string().min(1).parse(request.worktree);
	return request.query === 'reach'
		? reachOf(worktree, request)
		: selectForLanding(worktree, request);
}

const rowSchema = z.object({
	id: z.string(),
	host: z.string().optional(),
	match: z.number().optional(),
	designPassed: z.boolean().optional(),
	error: z.string().optional()
});
const engineSchema = z.object({
	head: z.string(),
	elapsedMs: z.number(),
	rows: z.array(rowSchema),
	reused: z.array(rowSchema),
	gate: z.object({ baseline: z.array(rowSchema) })
});

/** The engine exits 1 when a unit fails and still prints its receipt on the last line. */
async function output(bin: string, args: string[], cwd: string, timeout: number) {
	const options = { cwd, timeout, maxBuffer: 64 * 1024 * 1024 };
	try {
		return { ok: true, text: (await exec(bin, args, options)).stdout };
	} catch (error) {
		const failed = error as { stdout?: string; stderr?: string; killed?: boolean };
		if (failed.killed) throw Error('The run was cancelled at its time limit');
		return { ok: false, text: (failed.stdout ?? '') + (failed.stderr ?? '') };
	}
}

async function runEngine(root: string, request: FactoryJsonRecord, units: string[]) {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-units-'));
	const file = join(folder, 'units.json');
	try {
		writeFileSync(file, JSON.stringify(units));
		const peer = join(process.env.HOME ?? '', '.local/state/harness/test-units/unit-peer.json');
		const share = request.share !== 'local' && existsSync(peer) ? ['--share', 'all'] : [];
		const pins = ['--commit', String(request.headCommit), '--against', String(request.baseCommit)];
		const args = ['src/cli/index.ts', 'test', 'units', '--json', '--units-file', file];
		const { text } = await phase('units', () =>
			output('bun', [...args, ...pins, ...share], root, 45 * minutes)
		);
		const last = text
			.trim()
			.split('\n')
			.reverse()
			.find((line) => line.startsWith('{"'));
		if (!last) throw Error('The unit engine returned no receipt');
		return engineSchema.parse(JSON.parse(last));
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

async function checkTypes(root: string, id: string) {
	const name = id.slice(typesPrefix.length);
	const cwd = name === 'root' ? root : join(root, 'packages', name);
	const { ok, text } = await output('bun', ['run', 'typecheck'], cwd, 10 * minutes);
	return { id, kind: 'code', ...(ok ? {} : { error: text.trim().slice(-600) || 'Types failed' }) };
}

type EngineResult = z.infer<typeof engineSchema>;
const notRun = { rows: [], reused: [], gate: { baseline: [] } };

/** Rows carry the computer they ran on, because scores only compare on the same one. */
function describeRows(root: string, result: Pick<EngineResult, 'rows' | 'reused' | 'gate'>) {
	const shots = new Map(unitJobs(root).map((job) => [job.id, job.shot]));
	const describe = (row: z.infer<typeof rowSchema>) => {
		const shot = shots.get(row.id);
		return { ...row, host: scoreHost(row), kind: shot ? 'visual' : 'code', part: shot?.part };
	};
	return {
		rows: [...result.rows, ...result.reused].map(describe),
		baseline: result.gate.baseline.map(describe),
		cached: result.reused.length
	};
}

/** `unit-engine:run`: results for the chosen units, and for the base commit where they matter. */
export async function landRunUnits(_root: string, request: FactoryJsonRecord) {
	const started = performance.now();
	const worktree = z.string().min(1).parse(request.worktree);
	const ids = strings(request.units);
	const units = ids.filter((id) => !id.startsWith(typesPrefix));
	const result = units.length ? await runEngine(worktree, request, units) : undefined;
	const { rows, ...measured } = describeRows(worktree, result ?? notRun);
	const typed = [];
	for (const id of ids) if (id.startsWith(typesPrefix)) typed.push(await checkTypes(worktree, id));
	return {
		...measured,
		headCommit: result?.head ?? request.headCommit,
		rows: [...rows, ...typed],
		elapsedMs: Math.round(performance.now() - started)
	};
}
