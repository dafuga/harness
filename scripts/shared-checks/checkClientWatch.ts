// @harness-uid u_sbz3zzk4fx
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { CheckClientStop } from './sharedCheck.types';

const runRow = z.object({
	id: z.number().int().positive(),
	item_id: z.string(),
	node: z.string(),
	state: z.string(),
	ended_at: z.number().int().positive().nullable()
});

export function verifiedEndedCheckRun(
	output: readonly object[],
	item: string,
	run: number,
	node: string
): boolean {
	const rows = z.array(runRow).safeParse(output);
	if (!rows.success) return false;
	const matches = rows.data.filter((row) => row.item_id === item);
	return (
		matches.some((row) => row.id === run && row.node === node) &&
		matches.every((row) => row.state === 'finished' && row.ended_at !== null)
	);
}

export function watchCheckClient(item: string | undefined, stop: CheckClientStop): CheckClientStop {
	const run = Number(process.env.TRACKER_RUN_ID);
	const node = trackerNode();
	const managedItem = process.env.TRACKER_ITEM_ID;
	if (!node || !item || !managedItem?.startsWith(item) || !Number.isSafeInteger(run) || run < 1)
		return () => {};
	const inspect = () => {
		if (!adoptedCheckClient() || !trackerRunEnded(managedItem, run, node) || !adoptedCheckClient())
			return;
		console.error(
			`Exiting orphaned shared check client for Tracker run ${run}. Its request remains queued.`
		);
		stop();
	};
	const timer = setInterval(inspect, 15_000);
	return () => clearInterval(timer);
}

function trackerNode(): string | undefined {
	try {
		const { node } = JSON.parse(
			readFileSync(join(homedir(), '.config', 'harness', 'tracker.json'), 'utf8')
		);
		return typeof node === 'string' && node ? node : undefined;
	} catch {
		return;
	}
}

function adoptedCheckClient(): boolean {
	let parent = process.ppid;
	// A managed client may still be under its Bun or shell wrapper when init adopts it.
	for (let depth = 0; parent > 1 && depth < 3; depth++) {
		const result = spawnSync(
			'/bin/ps',
			['-p', String(parent), '-o', 'ppid=', '-o', 'uid=', '-o', 'comm='],
			{ encoding: 'utf8', timeout: 1_000, maxBuffer: 4_096 }
		);
		const wrapper = /^\s*(\d+)\s+(\d+)\s+(?:[^\n]*\/)?(bun|bash|sh|zsh|systemd)\s*$/.exec(
			result.stdout ?? ''
		);
		if (result.status !== 0 || !wrapper) return false;
		parent = Number(wrapper[1]);
		if (wrapper[3] === 'systemd')
			return (
				process.platform === 'linux' && parent === 1 && Number(wrapper[2]) === process.getuid?.()
			);
	}
	return parent === 1;
}

function trackerRunEnded(item: string, run: number, node: string): boolean {
	const local = join(homedir(), '.local', 'bin', 'tracker');
	const result = spawnSync(
		existsSync(local) ? local : 'tracker',
		['runs', '--item', item, '--json'],
		{
			encoding: 'utf8',
			timeout: 3_000,
			maxBuffer: 512 * 1024
		}
	);
	if (result.status !== 0) return false;
	try {
		const rows: unknown = JSON.parse(result.stdout);
		return Array.isArray(rows) && verifiedEndedCheckRun(rows, item, run, node);
	} catch {
		return false;
	}
}
