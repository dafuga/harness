import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { Fixture } from './shared-checks.test.types';
import { fixture, git, holdCheckWorker, submit } from './shared-checks.fixture';

test('stopping every waiting client mid-batch leaves the batch running to its results', async () => {
	const inputs = fixture({ pauseCombined: true });
	const release = holdCheckWorker(inputs);
	const submissions = Promise.allSettled([
		submit(inputs, inputs.first, 'first1'),
		submit(inputs, inputs.second, 'second2')
	]);
	try {
		let ids: string[] = [];
		try {
			await expect
				.poll(
					() => (ids = [inputs.first, inputs.second].map((commit) => requestId(inputs, commit))),
					{ timeout: 10_000 }
				)
				.not.toContain('');
		} finally {
			release();
		}
		await expect.poll(() => existsSync(inputs.started), { timeout: 30_000 }).toBe(true);
		const testPid = Number(readFileSync(inputs.started, 'utf8'));
		const clients = processes(inputs).filter((row) => !row.command.includes('--drain'));
		expect(clients.length).toBeGreaterThanOrEqual(2);
		for (const { pid } of clients) process.kill(pid, 'SIGTERM');
		await submissions;
		expect(isRunning(testPid)).toBe(true);
		await expect
			.poll(() => statuses(inputs, ids), { timeout: 45_000 })
			.toEqual([expect.any(String), expect.any(String)]);
	} finally {
		await submissions;
		await expect.poll(() => processes(inputs).length, { timeout: 15_000 }).toBe(0);
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

function processes({ folder }: Fixture) {
	return execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
		.split('\n')
		.map((line) => line.trim().match(/^(\d+) (.*)$/))
		.filter((match): match is RegExpMatchArray => Boolean(match))
		.map(([, pid, command]) => ({ pid: Number(pid), command }))
		.filter(({ command }) => command.includes(join(folder, 'check-client.ts')));
}

function statuses({ home }: Fixture, ids: string[]): (string | null)[] {
	const db = new DatabaseSync(join(home, 'checks', 'queue.sqlite'), { readOnly: true });
	try {
		const row = db.prepare(
			"SELECT json_extract(result, '$.status') AS status FROM requests WHERE id = ?"
		);
		return ids.map((id) => (row.get(id) as { status: string | null } | undefined)?.status ?? null);
	} finally {
		db.close();
	}
}

function requestId({ repo }: Fixture, commit: string): string {
	const rows = git(
		repo,
		'for-each-ref',
		'--format=%(objectname) %(refname:strip=3)',
		'refs/harness/queued-checks'
	);
	const row = rows.split('\n').find((line) => line.startsWith(`${commit} `));
	return row?.split(' ')[1] ?? '';
}

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}
