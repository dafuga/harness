// @harness-uid u_5ovyslmirh
import { ModuleRelayError } from './ModuleRelayError';
import { BoundedCommandAdapter } from '../../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { RemoteRelay } from '../module-relay.types';

const host = 'dcnuc3';
const asHarness = ['/usr/sbin/runuser', '-u', 'harness', '--'];
const sshOptions = [
	'-o',
	'BatchMode=yes',
	'-o',
	'StrictHostKeyChecking=yes',
	'-o',
	'ConnectTimeout=10'
];

export function nucRelay(): RemoteRelay {
	const config = join(homedir(), 'chief-of-staff', 'ssh', 'nuc.conf');
	const options = ['-F', config, ...sshOptions];
	const server = [...asHarness, '/usr/lib/openssh/sftp-server'].join(' ');
	const batch = ['-b', '-', '-R', '1', '-l', '40000', '-s', server, host];
	const copy = async (action: 'put' | 'get', from: string, to: string) => {
		await invoke('sftp', [...options, ...batch], `${action} ${sftpPath(from)} ${sftpPath(to)}\n`);
	};
	return {
		command: (argv) =>
			invoke('ssh', [...options, host, [...asHarness, ...argv].map(quote).join(' ')]),
		put: (from, to) => copy('put', from, to),
		get: (from, to) => copy('get', from, to)
	};
}

export async function withRemoteStaging<T>(relay: RemoteRelay, work: (path: string) => Promise<T>) {
	const path = await relay.command(['mktemp', '-d', '/tmp/harness-module-relay.XXXXXXXX']);
	if (!/^\/tmp\/harness-module-relay\.[A-Za-z0-9]{8}$/.test(path))
		throw new ModuleRelayError('NUC did not return a private relay staging directory.');
	try {
		return await work(path);
	} finally {
		await relay.command(['rm', '-r', '--', path]);
	}
}

async function invoke(program: string, args: string[], input?: string) {
	const result = await new BoundedCommandAdapter().run(program, args, {
		input,
		timeoutMs: 300_000,
		maxBuffer: 1024 * 1024
	});
	if (result.code !== 0)
		throw new ModuleRelayError(`NUC relay ${program} failed (exit ${result.code}).`);
	return result.stdout.toString('utf8').trim();
}

function quote(argument: string): string {
	return "'" + argument.replaceAll("'", "'\\''") + "'";
}

function sftpPath(path: string): string {
	if (!/^\/[A-Za-z0-9._/ -]+$/.test(path))
		throw new ModuleRelayError('Unsupported relay staging path.');
	return '"' + path + '"';
}
