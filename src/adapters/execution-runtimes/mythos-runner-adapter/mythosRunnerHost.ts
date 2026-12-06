// @harness-uid u_jcvs62gq2h
// @harness-uid u_myrnhst01
import { execFile, spawn } from 'node:child_process';
import type { Duplex } from 'node:stream';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { ContainerBrowserHost, DockerEndpoint } from '../ContainerBrowserAdapter.types';
import type { MythosRunnerHost } from '../MythosRunnerAdapter.types';
import {
	buildNordVpnSecretsTar,
	MYTHOS_GLUETUN_VOLUME,
	MYTHOS_LABEL,
	MYTHOS_RUNNER_CONTAINER,
	MYTHOS_RUNNER_IMAGE,
	MYTHOS_VPN_CONTAINER,
	MYTHOS_VPN_IMAGE,
	mythosRunnerRunArgs,
	mythosVpnCreateArgs
} from './mythosRunnerArgs';
import type { MythosSetupOptions } from '../MythosRunnerAdapter.types';

const exec = promisify(execFile);

export function isFullHost(
	host: ContainerBrowserHost | MythosRunnerHost
): host is MythosRunnerHost {
	return 'execInteractive' in host && 'copyTarToContainer' in host;
}

/** Extends a ContainerBrowserHost with stdin-first container exec and tar streaming. */
export function wrapDockerHost(
	base: ContainerBrowserHost,
	endpoint: DockerEndpoint
): MythosRunnerHost {
	const prefix = ['--host', `unix://${endpoint.socket}`];
	const env: Record<string, string | undefined> = {
		...process.env,
		DOCKER_CONFIG: endpoint.config
	};
	delete env.DOCKER_CONTEXT;
	return {
		...base,
		execInteractive(container, command, stdinLine) {
			return new Promise((resolve, reject) => {
				const child = spawn('docker', [...prefix, 'exec', '-i', container, ...command], {
					env,
					stdio: ['pipe', 'inherit', 'inherit']
				});
				child.stdin.write(stdinLine);
				child.stdin.end();
				child.once('error', reject);
				child.once('close', (code) => resolve({ exitCode: code ?? 1 }));
			});
		},
		copyTarToContainer(container, destination, tarBytes) {
			return new Promise((resolve, reject) => {
				const child = spawn('docker', [...prefix, 'cp', '-', `${container}:${destination}`], {
					env,
					stdio: ['pipe', 'ignore', 'pipe']
				});
				let stderr = '';
				child.stderr.on('data', (chunk: Buffer) => {
					stderr += chunk.toString('utf8');
				});
				child.stdin.write(tarBytes);
				child.stdin.end();
				child.once('error', reject);
				child.once('close', (code) => {
					if (code === 0) resolve();
					else reject(new ExpectedCliError(stderr.trim() || 'docker cp failed.'));
				});
			});
		}
	};
}

export function collectStream(stream: Duplex, input: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		stream.on('data', (chunk: Buffer) => chunks.push(chunk));
		stream.once('error', reject);
		stream.once('end', () => resolve(Buffer.concat(chunks).toString('utf8').trim()));
		stream.write(input);
		stream.end();
	});
}

export async function readHostCountry(): Promise<string> {
	const { stdout } = await exec('curl', ['-fsS', '--max-time', '8', 'https://ipinfo.io/country']);
	return stdout.trim();
}

export async function readContainerCountry(host: MythosRunnerHost): Promise<string> {
	const stream = host.stream([
		'exec',
		'-i',
		MYTHOS_RUNNER_CONTAINER,
		'node',
		'/opt/mythos/entrypoint.mjs'
	]);
	const output = await collectStream(stream, JSON.stringify({ checkOnly: true }) + '\n');
	const parsed = JSON.parse(output) as { country?: string };
	return parsed.country ?? '';
}

export async function setupVpnAndRunner(
	host: MythosRunnerHost,
	options: MythosSetupOptions,
	proxyPort: number
): Promise<void> {
	await host.docker(['pull', MYTHOS_VPN_IMAGE], 600_000);
	const kbps = options.downloadKbps ?? 10_000;
	await host.docker(
		[
			'build',
			`--build-arg=DOWNLOAD_KBPS=${kbps}`,
			`--tag=${MYTHOS_RUNNER_IMAGE}`,
			options.imageDir
		],
		900_000
	);
	for (const name of [MYTHOS_RUNNER_CONTAINER, MYTHOS_VPN_CONTAINER]) {
		await host.docker(['rm', '--force', name]).catch(() => undefined);
	}
	await host
		.docker(
			[
				'run',
				'--rm',
				`--volume=${MYTHOS_GLUETUN_VOLUME}:/gluetun`,
				'--entrypoint=/gluetun-entrypoint',
				MYTHOS_VPN_IMAGE,
				'update',
				'-enduser',
				'-providers',
				'nordvpn'
			],
			120_000
		)
		.catch(() => undefined);
	await host.docker(mythosVpnCreateArgs(options.nordVpn, proxyPort));
	const tar = buildNordVpnSecretsTar(options.nordVpn);
	try {
		await host.copyTarToContainer(MYTHOS_VPN_CONTAINER, '/run', tar);
	} finally {
		tar.fill(0);
	}
	await host.docker(['start', MYTHOS_VPN_CONTAINER]);
	await host.docker(mythosRunnerRunArgs());
	await waitForCanadaExit(host);
}

export async function waitForCanadaExit(host: MythosRunnerHost, attempts = 30): Promise<void> {
	for (let i = 0; i < attempts; i++) {
		const country = await readContainerCountry(host).catch(() => '');
		if (country === 'CA') return;
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	throw new ExpectedCliError('NordVPN Canada tunnel did not verify exit country CA.');
}

export async function listMythosContainers(
	host: MythosRunnerHost
): Promise<Map<string, { running: boolean; image: string }>> {
	const listed = await host
		.docker([
			'ps',
			'-a',
			'--filter',
			`label=${MYTHOS_LABEL}`,
			'--format',
			'{{.Names}}\t{{.State}}\t{{.Image}}'
		])
		.catch(() => '');
	const map = new Map<string, { running: boolean; image: string }>();
	for (const row of listed.split('\n').filter(Boolean)) {
		const [name, state, image] = row.split('\t');
		if (name) map.set(name, { running: state === 'running', image: image ?? '' });
	}
	return map;
}
