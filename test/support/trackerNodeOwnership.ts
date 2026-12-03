import { connect } from 'node:net';
import { expect } from 'vitest';
import {
	fixtureConfig,
	fixtureTrackerJson,
	finishedTrackerProcess,
	serveTrackerArgs,
	writeTrackerFixture
} from './trackerNodeProcess';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';

export async function verifyCompetingOwners(
	root: string,
	hub: TrackerNodeFixture,
	api: number,
	sync: number
) {
	const { id } = await fixtureTrackerJson(hub, ['add', 'Lease fixture survives native restart']);
	await fixtureTrackerJson(hub, ['note', id, 'Native note visible after rollback']);
	for (const collision of [
		{ apiPort: hub.config.apiPort, syncPort: sync },
		{ apiPort: api, syncPort: 'syncPort' in hub.config ? hub.config.syncPort : sync },
		{ apiPort: api, syncPort: sync, database: hub.config.database }
	]) {
		const second = writeTrackerFixture(root, {
			...fixtureConfig(root, 'other-hub', api),
			role: 'hub',
			...collision
		});
		expect((await finishedTrackerProcess(second, serveTrackerArgs(second))).code).toBe(1);
	}
	const status = await fixtureTrackerJson(hub, ['status']);
	expect(status).toMatchObject({ node: 'fenced-hub', role: 'hub' });
	return id;
}

export async function readSupervisorSocket(path: string): Promise<string> {
	const socket = connect(path);
	socket.setTimeout(4_000, () =>
		socket.destroy(new Error('Synthetic supervisor socket timed out'))
	);
	try {
		const chunks: Buffer[] = [];
		for await (const chunk of socket) chunks.push(chunk);
		return Buffer.concat(chunks).toString().trim();
	} finally {
		socket.destroy();
	}
}
