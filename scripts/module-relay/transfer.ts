// @harness-uid u_ejaxoaffnr
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import type { RelayTarget, RemoteRelay } from '../module-relay.types';
import { packAssignment, receiveCheckpoint } from './exchange';
import { nucRelay, withRemoteStaging } from './ssh';

export async function transferAssignment(target: RelayTarget, relay: RemoteRelay = nucRelay()) {
	await withExchange(relay, async (local, remote) => {
		await packAssignment(target.git, target.assignment, local);
		for (const file of ['assignment.json', 'assignment.bundle'])
			await relay.put(join(local, file), posix.join(remote, file));
		await remoteStep(relay, target, 'ingest', remote);
	});
}

export async function transferCheckpoint(target: RelayTarget, relay: RemoteRelay = nucRelay()) {
	return withExchange(relay, async (local, remote) => {
		await remoteStep(relay, target, 'collect', remote);
		for (const file of ['checkpoint.bundle', 'receipt.json'])
			await relay.get(posix.join(remote, file), join(local, file));
		return receiveCheckpoint(target.git, target.assignment, local);
	});
}

async function remoteStep(relay: RemoteRelay, target: RelayTarget, step: string, path: string) {
	const assignment = Buffer.from(JSON.stringify(target.assignment)).toString('base64url');
	await relay.command([
		'/usr/bin/env',
		'-i',
		'HOME=/home/harness',
		'USER=harness',
		'LOGNAME=harness',
		'PATH=/home/harness/.local/bin:/home/harness/.bun/bin:/usr/local/bin:/usr/bin:/bin',
		'bun',
		'--env-file=/dev/null',
		target.remoteScript,
		step,
		target.remoteRoot,
		assignment,
		path
	]);
}

async function withExchange<T>(
	relay: RemoteRelay,
	exchange: (local: string, remote: string) => Promise<T>
) {
	const local = await mkdtemp(join(tmpdir(), 'harness-module-relay-'));
	try {
		return await withRemoteStaging(relay, (remote) => exchange(local, remote));
	} finally {
		await rm(local, { recursive: true, force: true });
	}
}
