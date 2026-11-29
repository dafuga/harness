import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { expect, test } from 'vitest';
import { mockNpmApproval } from './support/deviceSignInFixture';
import {
	finishedTrackerProcess,
	fixtureConfig,
	fixtureTrackerJson,
	freeTrackerPorts,
	loopback,
	startTrackerFixture,
	trackerFixtureFiles,
	writeTrackerFixture
} from './support/trackerNodeProcess';
import type { TrackerNodeFixture } from './support/trackerNodeProcess.types';
import { withTempDir } from './support/temporary';

test('npm request stays pending until same-profile whoami and records only the completion event', async () => {
	await withTempDir('tracker-device-npm-', async (temporary) => {
		const root = realpathSync(temporary);
		trackerFixtureFiles(root);
		const [apiPort, syncPort] = await freeTrackerPorts(2);
		const fixture = writeTrackerFixture(root, {
			...fixtureConfig(root, 'synthetic-hub', apiPort),
			role: 'hub',
			syncPort
		});
		const owner = await startTrackerFixture(fixture);
		try {
			await proveNpmRequest(root, fixture);
		} finally {
			expect((await owner.stop()).code).toBe(0);
		}
	});
}, 25_000);

async function proveNpmRequest(root: string, fixture: TrackerNodeFixture) {
	const item = await fixtureTrackerJson(fixture, ['add', 'MOCK npm release']);
	const api = loopback(fixture.config.apiPort) + '/device-sign-ins';
	const expiresAt = new Date(Date.now() + 60_000).toISOString();
	const response = await fetch(api + '/register', {
		method: 'POST',
		body: JSON.stringify({
			provider: 'npm',
			itemId: item.id.slice(0, 6),
			approvalUrl: mockNpmApproval,
			expiresAt
		})
	});
	expect(response.status).toBe(201);
	const { id } = await response.json();
	const read = async () => (await fetch(api)).json();
	expect(await read()).toMatchObject([{ signIns: [{ id, state: 'waiting', itemId: item.id }] }]);
	await fakeNpmReadback(root, fixture, id);
	expect(await read()).toMatchObject([{ signIns: [{ id, state: 'approved', itemId: item.id }] }]);
	const settled = await fixtureTrackerJson(fixture, ['show', item.id]);
	expect(settled.notes_log).toContainEqual(
		expect.objectContaining({
			text: 'npm CLI sign-in confirmed on synthetic-hub.'
		})
	);
	expect(JSON.stringify(settled)).not.toContain(mockNpmApproval);
	expect(JSON.stringify(await read())).not.toContain(mockNpmApproval);
}

async function fakeNpmReadback(root: string, fixture: TrackerNodeFixture, id: string) {
	const originalPath = process.env.PATH;
	const bin = join(root, 'fixture-bin');
	mkdirSync(bin);
	process.env.PATH = bin + delimiter + originalPath;
	const npm = join(bin, 'npm');
	const verify = () => finishedTrackerProcess(fixture, ['device-login', 'verify', 'npm', id]);
	try {
		writeFileSync(npm, '#!/bin/sh\necho E401 >&2\nexit 1\n', { mode: 0o700 });
		expect((await verify()).code).toBe(1);
		writeFileSync(
			npm,
			'#!/bin/sh\ntest "$1 $2" = "whoami --registry=https://registry.npmjs.org" || exit 2\necho mock-account\n'
		);
		const approved = await verify();
		expect(approved.code).toBe(0);
		expect(approved.stdout + approved.stderr).not.toContain('mock-account');
	} finally {
		process.env.PATH = originalPath;
	}
}
