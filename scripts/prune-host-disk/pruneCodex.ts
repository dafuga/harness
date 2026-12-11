// @harness-uid u_u4lc655t3z
import { existsSync, statSync } from 'node:fs';
import { openSqlite } from '../../src/adapters/development-tooling/openSqlite';
import { ExpectedCliError } from '../../src/core/errors';
import type {
	CodexPruneReport,
	CommandRunner,
	PruneHostDiskOptions
} from '../prune-host-disk.types';
import { runCommand } from './runCommand';

const dayMs = 86_400_000;

export function isCodexProcessLine(line: string, selfPid: number): boolean {
	const trimmed = line.trim();
	if (!trimmed) return false;
	const match = /^(\d+)\s+(.+)$/.exec(trimmed);
	if (!match) return false;
	const pid = Number(match[1]);
	const cmd = match[2] ?? '';
	if (pid === selfPid || cmd.includes('prune-host-disk')) return false;
	const tokens = cmd.split(/\s+/);
	return tokens.some((token) => /(?:^|\/)codex$/.test(token));
}

export function detectLocalCodexQuiet(
	codexDbPath: string,
	deps?: { run?: CommandRunner; selfPid?: number }
): { quiet: boolean; reason?: string } {
	const run = deps?.run ?? runCommand;
	const selfPid = deps?.selfPid ?? process.pid;
	const lsof = run('lsof', [codexDbPath, `${codexDbPath}-wal`, `${codexDbPath}-shm`]);
	if (lsof.ok && lsof.stdout.trim()) {
		return { quiet: false, reason: 'open file handles exist on Codex thread history DB' };
	}
	const pgrep = run('pgrep', ['-fal', 'codex']);
	const pids = pgrep.stdout
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => isCodexProcessLine(line, selfPid));
	if (pids.length) {
		return { quiet: false, reason: `${pids.length} Codex-related process(es) active` };
	}
	return { quiet: true };
}

function countExpiredCodexRows(codexDbPath: string, cutoffMs: number, cutoffSec: number) {
	const db = openSqlite(codexDbPath, true);
	try {
		const items = (
			db
				.prepare('SELECT count(*) AS n FROM thread_items WHERE created_at_ms < ?')
				.get(cutoffMs) as {
				n: number;
			}
		).n;
		const turns = (
			db.prepare('SELECT count(*) AS n FROM thread_turns WHERE started_at < ?').get(cutoffSec) as {
				n: number;
			}
		).n;
		return { deletedItems: Number(items), deletedTurns: Number(turns) };
	} finally {
		db.close();
	}
}

export function pruneCodexDatabase(options: PruneHostDiskOptions, now: number): CodexPruneReport {
	const { codexDbPath, codexRetentionDays, codexQuiet, apply = false } = options;
	if (
		codexRetentionDays !== undefined &&
		(!Number.isFinite(codexRetentionDays) || codexRetentionDays <= 0)
	) {
		throw new ExpectedCliError('codexRetentionDays must be a positive finite number');
	}
	if (!codexDbPath || codexRetentionDays === undefined) return { status: 'skipped-disabled' };
	if (!existsSync(codexDbPath)) return { status: 'skipped-missing' };
	const quiet = codexQuiet ? codexQuiet() : detectLocalCodexQuiet(codexDbPath);
	if (!quiet.quiet) return { status: 'skipped-busy', reason: quiet.reason };

	const cutoffMs = now - codexRetentionDays * dayMs;
	const cutoffSec = Math.floor(cutoffMs / 1000);
	const beforeBytes = statSync(codexDbPath).size;
	if (!apply) {
		return {
			status: 'dry-run',
			beforeBytes,
			...countExpiredCodexRows(codexDbPath, cutoffMs, cutoffSec)
		};
	}
	const db = openSqlite(codexDbPath, false);
	try {
		db.exec('PRAGMA busy_timeout = 5000;');
		const deletedItems = Number(
			db.prepare('DELETE FROM thread_items WHERE created_at_ms < ?').run(cutoffMs).changes
		);
		const deletedTurns = Number(
			db.prepare('DELETE FROM thread_turns WHERE started_at < ?').run(cutoffSec).changes
		);
		const autoVacuum = (db.prepare('PRAGMA auto_vacuum').get() as { auto_vacuum?: number })
			?.auto_vacuum;
		db.exec(autoVacuum === 2 ? 'PRAGMA incremental_vacuum;' : 'VACUUM;');
		db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
		return {
			status: 'pruned',
			beforeBytes,
			afterBytes: statSync(codexDbPath).size,
			deletedItems,
			deletedTurns
		};
	} finally {
		db.close();
	}
}
