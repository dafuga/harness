import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rowFault } from './callRowConsistency';
import { invokeSchema, type CallJob, type CallOutcome, type InvokeSpec } from './callRowSchema';
import type { LockedRow, RowShadowResult } from './shadowTypes';
import { runWorkerProcess, WorkerTimeoutError } from './workerProcess';

const entry = fileURLToPath(new URL('../contract-tester.ts', import.meta.url));
const DEFAULT_TIMEOUT_MS = 10_000;
const verdicts = ['proven', 'refused', 'contract-defect', 'not-expressible'];

type Decision = CallOutcome | Pick<RowShadowResult, 'verdict' | 'stage' | 'reason'>;

const gap = (reason: string): CallOutcome => ({ verdict: 'not-expressible', reason });
const defect = (reason: string): CallOutcome => ({ verdict: 'contract-defect', reason });

interface UnitFiles {
	/** Source files the unit owns, as its registry entry lists them. */
	owned: string[];
	/** Source files of the units it declares as dependencies. */
	reachable: string[];
}

function readUnitFiles(repoRoot: string, unitId: string): UnitFiles | null {
	const read = (id: string): Record<string, unknown> | null => {
		const path = join(repoRoot, 'specification/units', `${id}.json`);
		return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as never) : null;
	};
	const sources = (unit: Record<string, unknown> | null): string[] => {
		const listed = (unit?.owns as { source?: unknown } | undefined)?.source;
		return Array.isArray(listed) ? listed.filter((file) => typeof file === 'string') : [];
	};
	const unit = read(unitId);
	if (!unit) return null;
	const uses = Array.isArray(unit.dependencies) ? (unit.dependencies as { unit?: unknown }[]) : [];
	return {
		owned: sources(unit),
		reachable: uses.flatMap((dependency) => sources(read(String(dependency.unit))))
	};
}

/** Every file the row names besides the target: prepare steps and error classes. */
function helperFiles(spec: InvokeSpec): string[] {
	const replies = Object.values(spec.fakes ?? {}).flatMap((fake) =>
		fake.always ? [fake.always] : (fake.replies ?? [])
	);
	const scripted = replies.map((reply) => {
		if ('throws' in reply) return reply.throws.file;
		return 'rejects' in reply ? reply.rejects.file : undefined;
	});
	const named = [...(spec.prepare ?? []).map((step) => step.file), spec.expect.throws?.file];
	return [...named, ...scripted].filter((file) => file !== undefined);
}

function insideRepo(repoRoot: string, file: string): boolean {
	return realpathSync(resolve(repoRoot, file)) === join(realpathSync(repoRoot), file);
}

function loadable(repoRoot: string, file: string): boolean {
	if (/\.svelte(\.[jt]s)?$|\.d\.ts$/.test(file) || !/\.[cm]?[jt]sx?$/.test(file)) return false;
	return existsSync(resolve(repoRoot, file));
}

function bindFiles(repoRoot: string, spec: InvokeSpec, files: UnitFiles): CallOutcome | CallJob {
	if (!files.owned.includes(spec.file)) {
		return defect(`invoke.file ${spec.file} is not a source file the unit owns.`);
	}
	const outside = helperFiles(spec).find(
		(file) => !files.owned.includes(file) && !files.reachable.includes(file)
	);
	if (outside) return defect(`${outside} belongs neither to the unit nor to a unit it depends on.`);
	if (!existsSync(resolve(repoRoot, spec.file))) {
		return { verdict: 'refused', stage: 'bind/setup', reason: `${spec.file} does not exist.` };
	}
	if (!insideRepo(repoRoot, spec.file))
		return defect(`${spec.file} resolves outside the repository.`);
	if (!loadable(repoRoot, spec.file)) return gap(`The Node call lane cannot load ${spec.file}.`);
	const others = files.owned.filter((file) => file !== spec.file && loadable(repoRoot, file));
	return { token: randomUUID(), spec, classFiles: [spec.file, ...others] };
}

function planCall(repoRoot: string, unitId: string, row: LockedRow): CallOutcome | CallJob {
	if (row.evidence?.lane === 'browser')
		return defect('A browser-lane row cannot carry invoke data.');
	const others = [row.browser, row.ssr, row.fixture, row.typeCheck];
	if (others.some((data) => data !== undefined && data !== null)) {
		return gap('The row carries invoke data next to another kind of check data.');
	}
	const parsed = invokeSchema.safeParse(row.invoke);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		const where = ['invoke', ...issue.path].join('.');
		return gap(`Call data is incomplete or unreadable at ${where}: ${issue.message}`);
	}
	const fault = rowFault(parsed.data, row.evidence);
	if (fault) return 'gap' in fault ? gap(fault.gap) : defect(fault.defect);
	const files = readUnitFiles(repoRoot, unitId);
	if (!files) return gap(`Unit ${unitId} has no specification/units entry to name its files.`);
	return bindFiles(repoRoot, parsed.data, files);
}

/** Says when a failed load may only be import aliases that the package has not generated yet. */
function aliasHint(repoRoot: string, file: string): string {
	for (let dir = dirname(resolve(repoRoot, file)); dir.startsWith(repoRoot); dir = dirname(dir)) {
		const config = join(dir, 'tsconfig.json');
		if (!existsSync(config)) continue;
		const generated = /\.svelte-kit\/tsconfig\.json/.test(readFileSync(config, 'utf8'));
		if (!generated || existsSync(join(dir, '.svelte-kit/tsconfig.json'))) return '';
		return ` Import aliases of this package resolve only after svelte-kit sync has run in it.`;
	}
	return '';
}

async function runJob(repoRoot: string, job: CallJob): Promise<Decision> {
	const timeoutMs = job.spec.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const request = { root: repoRoot, entry, flag: '--internal-call-worker', timeoutMs };
	try {
		const exit = await runWorkerProcess({
			...request,
			input: JSON.stringify(job),
			keepStderr: true
		});
		const at = exit.output.lastIndexOf(job.token);
		const outcome: unknown =
			at === -1 ? null : JSON.parse(exit.output.slice(at + job.token.length).split('\n')[0]);
		const decided = outcome as CallOutcome | null;
		if (!decided || !verdicts.includes(decided.verdict)) {
			const tail = exit.errors.trim().slice(-300);
			return gap(`The call worker ended (exit ${exit.code}) without a verdict. ${tail}`);
		}
		if (decided.reason.startsWith('Cannot load'))
			decided.reason += aliasHint(repoRoot, job.spec.file);
		return decided;
	} catch (error) {
		if (!(error instanceof WorkerTimeoutError)) throw error;
		const reason = `The call did not finish within ${timeoutMs}ms; the worker was stopped.`;
		return { verdict: 'timeout', stage: 'action', reason };
	}
}

/**
 * Node call lane: decides a row from its `invoke` data alone. Returns null for a row without it.
 * The row's free text (`arrange`, `call`, `assert`) is never read.
 */
export async function decideCallRow(
	repoRoot: string,
	unitId: string,
	row: LockedRow
): Promise<RowShadowResult | null> {
	if (row.invoke === undefined || row.invoke === null) return null;
	const plan = planCall(repoRoot, unitId, row);
	const decision = 'verdict' in plan ? plan : await runJob(repoRoot, plan);
	return { unitId, caseId: row.caseId ?? 'unnamed', lane: 'node', ...decision };
}
