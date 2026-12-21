import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { describeCommandFailure } from '../../../commands/projects-sessions/tracker-command/trackerLandingFailure';
import type { LandUnitAdapter, UnitRunReceipt, UnitRunRequest } from './landPullRequest.types';

const exec = promisify(execFile);
const shaPattern = /^[a-f0-9]{40}$/;

const rowSchema = z.object({
	id: z.string(),
	elapsedMs: z.number(),
	host: z.string().optional(),
	match: z.number().optional(),
	designPassed: z.boolean().optional(),
	designError: z.string().optional(),
	error: z.string().optional()
});

const findingSchema = z.object({
	id: z.string(),
	reason: z.string(),
	match: z.number().optional(),
	baseMatch: z.number().optional()
});

const receiptSchema = z.object({
	head: z.string().regex(shaPattern),
	tree: z.string().regex(shaPattern).optional(),
	base: z.string().optional(),
	passed: z.boolean().optional(),
	completed: z.boolean().optional(),
	total: z.number().int().nonnegative().optional(),
	cached: z.number().int().nonnegative().optional(),
	elapsedMs: z.number().nonnegative(),
	rows: z.array(rowSchema),
	gate: z.object({ blocking: z.array(findingSchema), known: z.array(findingSchema) }).optional()
});

export function createLandUnitAdapter(signal?: AbortSignal): LandUnitAdapter {
	return {
		readBranchLastTested,
		recordBranchLastTested,
		runUnits: (request) => executeUnitEngine(request, signal)
	};
}

export function branchHistoryFile(gitCommonDir: string, branch: string): string {
	const key = createHash('sha256').update(branch).digest('hex');
	return join(gitCommonDir, 'harness-unit-results', 'branches', `${key}.json`);
}

export function readBranchLastTested(gitCommonDir: string, branch: string): string | undefined {
	const file = branchHistoryFile(gitCommonDir, branch);
	if (!existsSync(file)) return undefined;
	try {
		const parsed = JSON.parse(readFileSync(file, 'utf8')) as { head?: unknown };
		return typeof parsed.head === 'string' && shaPattern.test(parsed.head)
			? parsed.head
			: undefined;
	} catch {
		return undefined;
	}
}

export function recordBranchLastTested(gitCommonDir: string, branch: string, head: string): void {
	if (!branch || !shaPattern.test(head)) return;
	const file = branchHistoryFile(gitCommonDir, branch);
	mkdirSync(join(gitCommonDir, 'harness-unit-results', 'branches'), { recursive: true });
	const tmp = `${file}.${randomUUID()}`;
	writeFileSync(
		tmp,
		JSON.stringify({ branch, head, host: hostname(), at: new Date().toISOString() })
	);
	renameSync(tmp, file);
}

async function executeUnitEngine(
	request: UnitRunRequest,
	signal?: AbortSignal
): Promise<UnitRunReceipt> {
	const cli = resolveUnitCli(request.worktree);
	const shareAll = await shouldShareWithPeer(cli, request, signal);
	const args = buildUnitArgs(cli.prefix, request, shareAll);
	const outcome = await runUnitCli(cli.bin, args, request.worktree, signal);
	const receipt = parseUnitReceipt(outcome.stdout, request.commit);
	if (!receipt) {
		throw new ExpectedCliError(
			`Unit engine failed without a valid receipt${outcome.reason || ': ' + outcome.stdout.slice(0, 300)}`
		);
	}
	return normalizeReceipt(receipt, request);
}

function resolveUnitCli(worktree: string): { bin: string; prefix: string[] } {
	const localCli = join(worktree, 'src', 'cli', 'index.ts');
	if (existsSync(localCli)) return { bin: 'bun', prefix: ['src/cli/index.ts', 'test', 'units'] };
	return { bin: 'harness', prefix: ['test', 'units'] };
}

async function shouldShareWithPeer(
	cli: { bin: string; prefix: string[] },
	request: UnitRunRequest,
	signal?: AbortSignal
): Promise<boolean> {
	if (request.share === 'local') return false;
	const peerHome =
		process.env.HARNESS_UNIT_PEER_HOME ?? join(homedir(), '.local/state/harness/test-units');
	if (!existsSync(join(peerHome, 'unit-peer.json'))) return false;
	if (request.share === 'all') return true;
	const listArgs = buildListArgs(cli.prefix, request);
	const listed = await runUnitCli(cli.bin, listArgs, request.worktree, signal);
	if (!listed.ok) return false;
	return hasVisualUnit(listed.stdout);
}

function hasVisualUnit(stdout: string): boolean {
	try {
		const ids = JSON.parse(stdout.trim()) as unknown;
		return (
			Array.isArray(ids) &&
			ids.some((id) => typeof id === 'string' && /^(component|page)-/.test(id))
		);
	} catch {
		return false;
	}
}

function buildListArgs(prefix: string[], request: UnitRunRequest): string[] {
	const args = [...prefix, '--list', '--commit', request.commit];
	if (request.full) args.push('--full');
	else if (request.base) args.push('--base', request.base);
	return args;
}

function buildUnitArgs(prefix: string[], request: UnitRunRequest, shareAll: boolean): string[] {
	const args = [...prefix, '--commit', request.commit, '--json'];
	if (request.full) args.push('--full');
	else if (request.base) args.push('--base', request.base);
	args.push('--against', request.against);
	for (const part of request.targets ?? []) args.push('--target', part);
	if (shareAll) args.push('--share', 'all');
	return args;
}

async function runUnitCli(
	bin: string,
	args: string[],
	cwd: string,
	signal?: AbortSignal
): Promise<{ ok: boolean; stdout: string; reason: string }> {
	try {
		const { stdout } = await exec(bin, args, {
			cwd,
			signal,
			timeout: 900_000,
			maxBuffer: 16 * 1024 * 1024,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
		});
		return { ok: true, stdout: stdout.trim(), reason: '' };
	} catch (error) {
		const stdout = readOutputField(error, 'stdout');
		const firstErr = firstErrorLine(readOutputField(error, 'stderr'));
		const detail = describeCommandFailure(error);
		return { ok: false, stdout, reason: firstErr ? `${detail} (${firstErr})` : detail };
	}
}

function readOutputField(error: unknown, key: 'stdout' | 'stderr'): string {
	if (typeof error !== 'object' || !error || !(key in error)) return '';
	return String((error as Record<string, unknown>)[key] ?? '').trim();
}

function firstErrorLine(stderr: string): string | undefined {
	return stderr
		.split('\n')
		.map((line) => line.trim())
		.find((line) => line.startsWith('error:') || line.startsWith('Error:'));
}

export function parseUnitReceipt(
	stdout: string,
	expectedHead: string
): z.infer<typeof receiptSchema> | undefined {
	const lines = stdout
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.reverse();
	for (const line of lines) {
		try {
			const parsed = receiptSchema.safeParse(JSON.parse(line));
			if (parsed.success && parsed.data.head === expectedHead) return parsed.data;
		} catch {
			// Skip non-JSON log lines.
		}
	}
	return undefined;
}

function normalizeReceipt(
	raw: z.infer<typeof receiptSchema>,
	request: UnitRunRequest
): UnitRunReceipt {
	const cached = raw.cached ?? 0;
	const total = raw.total ?? raw.rows.length + cached;
	const passed = raw.passed ?? raw.completed ?? false;
	return {
		head: raw.head,
		tree: raw.tree ?? '',
		base: raw.base ?? request.base,
		passed,
		total,
		cached,
		elapsedMs: raw.elapsedMs,
		rows: raw.rows,
		...(raw.gate ? { gate: raw.gate } : {})
	};
}
