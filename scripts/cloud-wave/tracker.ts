import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { openSync } from 'node:fs';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const node = 'cloud-wave';
const ports = { apiPort: 47811, syncPort: 47812 };

/** A Tracker that lives only on this disposable machine, with no host effects. */
export async function startThrowawayTracker(root: string, home: string) {
	const directory = join(home, 'tracker');
	const bin = join(home, 'bin');
	await mkdir(directory, { recursive: true, mode: 0o700 });
	await mkdir(bin, { recursive: true, mode: 0o700 });
	const database = join(directory, 'tracker.sqlite');
	const fence = join(directory, 'fence.json');
	const secret = join(directory, 'sync.secret');
	const config = join(directory, 'tracker.json');
	const shared = { node, role: 'hub', database, ...ports };
	const secretText = randomBytes(32).toString('hex');
	await privateFile(database, '');
	await privateFile(secret, secretText);
	await privateFile(
		fence,
		JSON.stringify({ version: 1, checkpoint: node, legacyAutostart: 'disabled', ...shared })
	);
	await privateFile(
		config,
		JSON.stringify({
			version: 1,
			...shared,
			legacyFenceFile: fence,
			syncSecretFile: secret,
			backupDirectory: join(directory, 'backups')
		})
	);
	// Build children keep only an allowlisted environment, so each shim names the config itself.
	const cli = `HARNESS_TRACKER_CONFIG="${config}" exec "${process.execPath}" "${join(root, 'src/cli/index.ts')}"`;
	for (const [name, args] of [
		['tracker', 'tracker '],
		['harness', '']
	]) {
		await writeFile(join(bin, name!), `#!/bin/sh\n${cli} ${args}"$@"\n`);
		await chmod(join(bin, name!), 0o700);
	}
	const env = { HARNESS_TRACKER_CONFIG: config, PATH: `${bin}:${process.env.PATH}` };
	const log = openSync(join(directory, 'serve.log'), 'a');
	const argv = [
		join(root, 'src/cli/index.ts'),
		'tracker',
		'serve',
		'--config',
		config,
		'--role',
		'hub'
	];
	const server = spawn(process.execPath, argv, {
		cwd: root,
		env: { ...process.env, ...env },
		detached: true,
		stdio: ['ignore', log, log]
	});
	server.unref();
	await ready(root, env);
	return { env, pid: server.pid };
}

async function privateFile(path: string, text: string) {
	await writeFile(path, text, { mode: 0o600 });
	await chmod(path, 0o600);
}

async function ready(root: string, env: Record<string, string>) {
	for (let attempt = 0; attempt < 60; attempt++) {
		const probe = Bun.spawnSync(['tracker', 'list', '--json'], {
			cwd: root,
			env: { ...process.env, ...env }
		});
		if (probe.exitCode === 0) return;
		await delay(1000);
	}
	throw new Error('The throwaway Tracker did not become ready; read tracker/serve.log.');
}
