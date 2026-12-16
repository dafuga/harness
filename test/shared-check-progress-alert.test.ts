import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const module = (name: string) => JSON.stringify(resolve(`scripts/shared-checks/${name}.ts`));
const setup = `
	import { CheckQueue } from ${module('checkQueue')};
	import { alertStalledQueue } from ${module('checkProgressAlert')};
	import { checkHousekeeping } from ${module('checkHousekeeping')};
	const [home] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const minute = 60_000;
	const alerts = [];
	const alert = async (item, text) => { alerts.push({ item, text }); };
`;
const alertScript = `${setup}
	const watch = (item, now, waitingSince = 0) => alertStalledQueue({ home, item, waitingSince, now, alert });
	const empty = await watch('first1', 40 * minute);
	queue.add({ id: 'waiting', repo: '/repo', item: 'first1', commit: 'a'.repeat(40), priority: 'normal', release: false });
	const early = await watch('first1', 29 * minute);
	const recentWaiter = await watch('first1', 40 * minute, 20 * minute);
	const first = await watch('first1', 31 * minute);
	const duplicate = await watch('second', 45 * minute);
	const hourly = await watch('second', 92 * minute);
	console.log(JSON.stringify({ empty, early, recentWaiter, first, duplicate, hourly, alerts }));
`;
const sweepScript = `${setup}
	const killed = [];
	const rows = [
		{ pid: 1, ppid: 0, uid: 0, args: '/sbin/launchd' },
		{ pid: 10, ppid: 1, uid: 5, args: 'bash -c bun run check' },
		{ pid: 11, ppid: 10, uid: 5, args: 'bun scripts/shared-checks.ts --item gone01' },
		{ pid: 20, ppid: 1, uid: 5, args: 'bun scripts/shared-checks.ts --item self01' }
	];
	const chores = (pid) => checkHousekeeping({ home, alert, processes: () => rows, kill: (p) => killed.push(p), pid, uid: 5 });
	const self = await chores(20)();
	const other = (await chores(99)()) ?? 'kept';
	console.log(JSON.stringify({ killed, self, other }));
`;

async function runBun(script: string) {
	return withTempDir('shared-check-alert-', (folder) => {
		const out = execFileSync('bun', ['-e', script, join(folder, 'home')], {
			encoding: 'utf8',
			timeout: 30_000
		});
		return JSON.parse(out.trim().split('\n').pop()!);
	});
}

test('a stalled queue raises one Chief of Staff alert, repeated at most hourly', async () => {
	const result = await runBun(alertScript);
	expect(result).toMatchObject({
		empty: false,
		early: false,
		recentWaiter: false,
		first: true,
		duplicate: false,
		hourly: true
	});
	expect(result.alerts).toHaveLength(2);
	expect(result.alerts[0].item).toBe('first1');
	expect(result.alerts[0].text).toMatch(/finished nothing for 31 min with 1 requests waiting/);
	expect(result.alerts[0].text).toContain('Cancelling a request does not stop its process');
});

test('waiting clients stop orphaned clients and stop themselves when orphaned', async () => {
	expect(await runBun(sweepScript)).toEqual({
		killed: [11, 11, 20],
		self: 'orphaned',
		other: 'kept'
	});
});

test('a delayed check reports its own current stage once, even with other requests running', async () => {
	const result = await runBun(`${setup}
		import { watchCheckRequest, markChecking } from ${module('checkProgressAlert')};
		let now = 0;
		const watch = watchCheckRequest(home, {id:'waiting',item:'first1'}, alert, () => now);
		const stop = markChecking(home, [{id:'other'}]);
		await watch();
		now = 10 * minute;
		await watch();
		const early = alerts.length;
		now += 1000;
		await watch();
		await watch();
		const finish = markChecking(home, [{id:'waiting'}]);
		await watch();
		await watch();
		stop();
		finish();
		console.log(JSON.stringify({early, alerts}));
	`);
	expect(result.early).toBe(0);
	expect(result.alerts.map((entry: { text: string }) => entry.text)).toEqual([
		expect.stringContaining('queued'),
		expect.stringContaining('check running')
	]);
});
