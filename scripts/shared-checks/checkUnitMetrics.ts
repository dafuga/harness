import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { statusFile } from '../../src/services/execution-runtimes/unitPoolStatus';
import { branchState } from './checkUnitHistory';
import { checkGit } from './checkGit';

export function rssMiB(pid: number, text: string) {
	const parent = new Set([pid]);
	const processes = text
		.trim()
		.split('\n')
		.map((line) => line.trim().split(/\s+/).map(Number));
	for (const id of parent)
		for (const [child, owner] of processes) if (owner === id) parent.add(child!);
	return Math.round(
		processes.reduce((n, [child, , rss]) => n + (parent.has(child!) ? rss! : 0), 0) / 1024
	);
}
function branches(root: string, home: string) {
	const directory = join(home, 'branches');
	const states = new Map<string, string>();
	try {
		for (const file of readdirSync(directory)) {
			if (!file.endsWith('.json')) continue;
			const { branch, head } = JSON.parse(readFileSync(join(directory, file), 'utf8'));
			if (/^[a-f0-9]{40}$/.test(head)) states.set(branch, head);
		}
	} catch {
		/* No successful run yet. */
	}
	const list = checkGit(root, [
		'for-each-ref',
		'--sort=-committerdate',
		'--format=%(refname:short) %(objectname)',
		'refs/heads'
	]);
	return list
		.split('\n')
		.slice(0, 18)
		.flatMap((line) => {
			const [branch, head] = line.split(' ');
			if (!branch || !head || !/^[\w.:@/-]{1,80}$/.test(branch)) return [];
			const passed = states.get(branch);
			return [
				{
					id: 'Branch ' + branch,
					role: passed ? 'Passed ' + passed.slice(0, 10) : 'Never tested',
					status: passed === head ? 'Current' : 'Untested ' + head.slice(0, 10)
				}
			];
		});
}
export function publish(root: string, capacity: number, active: number, unitReady: boolean) {
	const { home, head } = branchState(root);
	const rss = rssMiB(
		process.pid,
		execFileSync('ps', ['-axo', 'pid=,ppid=,rss='], { encoding: 'utf8' })
	);
	let last = 'No completed run';
	try {
		const report = JSON.parse(readFileSync(join(home, 'latest.json'), 'utf8'));
		last =
			(report.passed ? 'Pass ' : 'Failed ') + report.at + ' in ' + Math.round(report.ms) + ' ms';
	} catch {
		/* The first run has not completed. */
	}
	const testParts = [
		{
			id: 'Test pool ' + head.slice(0, 10),
			role: '1 browser / ' + Number(unitReady) + ' Vitest / ' + rss + ' MiB RSS',
			status: active + ' active / ' + capacity + ' slots'
		},
		{ id: 'Last run', role: last, status: 'Harness test' },
		...branches(root, home)
	];
	const path = statusFile();
	const tmp = path + '.' + process.pid;
	writeFileSync(tmp, JSON.stringify({ activeTests: active, testSlotLimit: capacity, testParts }), {
		mode: 0o600
	});
	renameSync(tmp, path);
}
