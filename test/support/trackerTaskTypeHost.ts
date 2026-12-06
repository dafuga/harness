import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import type { TrackerTaskTypeHost as Host } from '../services/projects-sessions/tracker-task-type-launch.test.types';
import { quotaHost, quotaNode } from './trackerQuotaPauseFixture';
import {
	call,
	exchangeFleetReport,
	fleet,
	fleetReport,
	hubNode,
	peerNode
} from './trackerFleetFixture';
import { withTempDir } from './temporary';

export const start = Date.parse('2026-11-28T20:00:00Z');
export const prefer = { provider: 'claude', until: '2026-11-29T21:00:00.000Z' };
export function withHost(run: (host: Host) => Promise<void>) {
	return withTempDir('hnt-task-type-', async (root) => {
		// The synthetic driver lists every session it started until the test ends them.
		const endSessions = () => writeFileSync(join(root, 'sessions'), '[]');
		const host = { ...quotaHost(root), endSessions };
		host.clock.now = start;
		try {
			await run(host);
		} finally {
			host.database.close();
		}
	});
}

export const latestRun = (host: Host, itemId: string) =>
	host.database
		.prepare(
			`SELECT id, rung, cli, model, effort, task_type, state, reason FROM runs
			WHERE item_id = ? ORDER BY id DESC LIMIT 1`
		)
		.get(itemId) as Record<string, string> & { id: number };

export async function create(host: Host, title: string, fields: object = {}) {
	const { status, body } = await host.api('POST', '/items', {
		title,
		project: 'Harness',
		force: true,
		...fields
	});
	expect(status, JSON.stringify(body)).toBeLessThan(300);
	return (body.item ?? body).id as string;
}

export async function launch(host: Host, id: string, options: object = {}) {
	const body = { computer: quotaNode, ...options };
	const response = await host.api('POST', `/items/${id}/launch`, body);
	expect(response.status, JSON.stringify(response.body)).toBeLessThan(300);
	await host.tick();
}

export async function fail(host: Host, itemId: string) {
	const { id } = latestRun(host, itemId);
	const meta = host.runtime.store.getMeta(`harness_dispatch_run:${id}`)!;
	const { revision } = JSON.parse(meta) as { revision: number };
	host.clock.now += 60_000;
	await host.runtime.dispatch!.record(
		itemId,
		{ id, revision },
		{ type: 'monitor', session: 'exited', exitCode: 1 }
	);
	host.endSessions();
}

export async function verifyResearchPlacement() {
	const nodes = fleet({
		planLaunch: (fields) => ({
			...fields,
			computer: fields.computer ?? hubNode,
			launch_target: fields.computer ?? hubNode
		})
	});
	try {
		await nodes.tick();
		const place = async (title: string, type: string) => {
			const { data } = await call(nodes.hub, ['add', title, '--force']);
			// Exercise placement from the stored type independently of the CLI writer.
			nodes.hub.store.appendLocal({ itemId: data.id, fields: { task_type: type } });
			return (await call(nodes.hub, ['update', data.id, '--auto', '--computer', 'auto'])).data;
		};
		const available = fleetReport(nodes, peerNode, []);
		await exchangeFleetReport(nodes, available);
		expect(await place('Read a synthetic page in Chrome', 'research')).toMatchObject({
			computer: 'auto'
		});
		const capacity = { ...available.runner.capacity, generalWorkspace: true };
		await exchangeFleetReport(nodes, {
			...available,
			runner: { ...available.runner, capacity }
		});
		expect(await place('Read a second synthetic page in Chrome', 'research')).toMatchObject({
			computer: peerNode,
			project: null,
			repo: null
		});
		expect(await place('Check the synthetic workspace', 'computer-use')).toMatchObject({
			computer: hubNode
		});
	} finally {
		nodes.close();
	}
}
