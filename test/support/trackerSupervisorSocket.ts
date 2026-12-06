import { once } from 'node:events';
import { existsSync, realpathSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import { expect } from 'vitest';
import { withTempDir } from './temporary';
import {
	fixtureConfig,
	finishedTrackerProcess,
	freeTrackerPorts,
	serveTrackerArgs,
	startTrackerFixture,
	trackerFixtureFiles,
	writeTrackerFixture
} from './trackerNodeProcess';

/** Connects to a local UNIX socket and collects its output until EOF. */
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

/** Verifies standalone supervisor socket claim and predecessor rejection. */
export async function proveSupervisorSocketTakeover(): Promise<void> {
	await withTempDir('hnt-', async (temporary) => {
		const root = realpathSync(temporary);
		trackerFixtureFiles(root);
		const [apiPort, syncPort] = await freeTrackerPorts(2);
		const socket = join(root, 'legacy.sock');
		const fixture = writeTrackerFixture(root, {
			...fixtureConfig(root, 'socket-hub', apiPort),
			role: 'hub',
			syncPort,
			legacySupervisorSocket: socket
		});
		const incumbent = createServer((connection) => connection.end('synthetic-predecessor\n'));
		incumbent.listen(socket);
		await once(incumbent, 'listening');
		try {
			expect((await finishedTrackerProcess(fixture, serveTrackerArgs(fixture))).code).toBe(1);
			expect(await readSupervisorSocket(socket)).toBe('synthetic-predecessor');
		} finally {
			await new Promise<void>((resolve) => incumbent.close(() => resolve()));
		}
		const owner = await startTrackerFixture(fixture);
		try {
			expect(await readSupervisorSocket(socket)).toBe(String(owner.ready.pid));
		} finally {
			expect((await owner.stop()).code).toBe(0);
		}
		expect(existsSync(socket)).toBe(false);
	});
}
