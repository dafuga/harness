// @harness-uid u_46eur7qage
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { openSqlite } from '../../../adapters/development-tooling/openSqlite';
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { promisify } from 'node:util';
import type { DetachedCheckRecord } from '../tracker-native-runtime-service/trackerDetachedChecks.types';
import type {
	DetachedCheckInspection,
	DetachedCheckPort,
	DetachedGitHubInspection
} from './detachedCheck.types';
import type { RollupEntry } from './detachedCheckPort.types';

const exec = promisify(execFile);
const gh = ['/opt/homebrew/bin/gh', '/usr/local/bin/gh', '/usr/bin/gh', 'gh'].find(
	(candidate) => candidate === 'gh' || existsSync(candidate)
);

export function defaultSharedCheckHome(): string {
	return join(homedir(), '.local', 'state', 'harness', 'shared-checks');
}

/** Default monitor: read this host's shared queue DB and the PR's GitHub checks via gh. */
export function defaultDetachedCheckPort(node: string): DetachedCheckPort {
	const github = recentGitHub();
	return {
		inspectPull: github,
		async inspect(record) {
			const shared = inspectSharedQueue(node, record);
			const pull =
				record.pr && record.repo ? await github(record).catch(() => undefined) : undefined;
			return { shared, ...(pull && { github: pull }) };
		}
	};
}

/** The monitor ticks every few seconds, so each PR is read from GitHub at most every two minutes. */
function recentGitHub(): typeof inspectGitHub {
	const reads = new Map<string, { at: number; result: ReturnType<typeof inspectGitHub> }>();
	return (record) => {
		const key = `${record.repo}#${record.pr}`;
		const recent = reads.get(key);
		if (recent && Date.now() - recent.at < 120_000) return recent.result;
		const result = inspectGitHub(record);
		reads.set(key, { at: Date.now(), result });
		return result;
	};
}

export function inspectSharedQueue(
	node: string,
	record: Pick<DetachedCheckRecord, 'request_id' | 'queue_host' | 'queue_home'>
): DetachedCheckInspection['shared'] {
	if (record.queue_host && record.queue_host !== node) return 'pending';
	const home = record.queue_home ?? defaultSharedCheckHome();
	const path = join(home, 'queue.sqlite');
	if (!existsSync(path)) return 'missing';
	return queueStatus(path, record.request_id);
}

function queueStatus(path: string, requestId: string): DetachedCheckInspection['shared'] {
	let database: SqliteDatabase | undefined;
	try {
		database = openSqlite(path, true);
		const row = database.prepare('SELECT result FROM requests WHERE id = ?').get(requestId) as
			| { result: string | null }
			| undefined;
		if (!row) return 'missing';
		return resultStatus(row.result);
	} catch {
		return 'pending';
	} finally {
		database?.close();
	}
}

function resultStatus(result: string | null): DetachedCheckInspection['shared'] {
	if (!result) return 'pending';
	const status = (JSON.parse(result) as { status?: unknown }).status;
	return status === 'passed' || status === 'failed' || status === 'cancelled' ? status : 'pending';
}

async function inspectGitHub(
	record: Pick<DetachedCheckRecord, 'repo' | 'pr'>
): Promise<DetachedGitHubInspection> {
	if (!gh || !record.repo || !record.pr) throw new Error('GitHub inspection unavailable');
	const { stdout } = await exec(
		gh,
		[
			'pr',
			'view',
			String(record.pr),
			'--repo',
			record.repo,
			'--json',
			'state,headRefOid,statusCheckRollup,url,reviewDecision'
		],
		{ timeout: 15_000, maxBuffer: 256_000, env: { ...process.env, GH_PROMPT_DISABLED: '1' } }
	);
	return parseDetachedGitHubChecks(stdout);
}

function nonEmpty(value: string | undefined): string | undefined {
	if (value) return value;
	return undefined;
}

export function parseDetachedGitHubChecks(output: string): DetachedGitHubInspection {
	const parsed = JSON.parse(output) as {
		reviewDecision?: string;
		state?: string;
		headRefOid?: string;
		statusCheckRollup?: RollupEntry[];
		url?: string;
	};
	const review = parsed.reviewDecision ? { review: parsed.reviewDecision } : {};
	const head = nonEmpty(parsed.headRefOid?.toLowerCase());
	const run = nonEmpty(parsed.url);
	if (parsed.state === 'MERGED') return { state: 'passed', head, run, ...review };
	if (parsed.state === 'CLOSED') return { state: 'failed', head, run, ...review };
	const rollup = parsed.statusCheckRollup ?? [];
	if (!rollup.length) return { state: 'pending', head, run, ...review };
	const failed = rollup.some((entry) =>
		['FAILURE', 'TIMED_OUT', 'CANCELLED', 'STARTUP_FAILURE'].includes(
			(entry.conclusion ?? '').toUpperCase()
		)
	);
	if (failed) return { state: 'failed', head, run, ...review };
	const done = rollup.every((entry) => {
		const conclusion = (entry.conclusion ?? '').toUpperCase();
		const status = (entry.status ?? '').toUpperCase();
		return status === 'COMPLETED' || ['SUCCESS', 'SKIPPED', 'NEUTRAL'].includes(conclusion);
	});
	return { state: done ? 'passed' : 'pending', head, run, ...review };
}
