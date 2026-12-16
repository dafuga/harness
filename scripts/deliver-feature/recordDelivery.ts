// @harness-uid u_msy2owooob
import { lstat, readFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { featureDeliveryDuration } from '../../src/core/projects-sessions/featureDelivery';
import { deliveryProcess } from './deliveryProcess';
import { ExpectedCliError } from '../../src/core/errors';

const maxVideoBytes = 64 * 1024 * 1024;
const defaultImage = 'tracker-headless:local';

export async function recordDelivery(command: string[]) {
	const env = deliveryEnv();
	await assertHeadlessImage(env);
	const run = await deliveryProcess(['headless-run', '--', ...command], env);
	const directory = /^headless-run:.*Artifacts: (\/[^\r\n]+)$/m.exec(run.stderr)?.[1];
	if (run.code !== 0 || !directory)
		throw new ExpectedCliError(
			directory
				? `Headless recording failed. Artifacts at ${directory}`
				: 'Headless recording failed'
		);
	return probeDelivery(join(directory, 'feature-delivery.webm'));
}

function deliveryEnv() {
	const env = Object.fromEntries(
		Object.entries(process.env).filter(
			([key, value]) =>
				value !== undefined && /^(?:PATH|HOME|USER|LOGNAME|TMPDIR|HEADLESS_RUN_[A-Z_]+)$/.test(key)
		)
	) as Record<string, string>;
	if (process.platform === 'darwin' && !env.HEADLESS_RUN_DOCKER_SOCKET) {
		const socket = join(homedir(), '.colima', 'harness-browser', 'docker.sock');
		if (statSync(socket, { throwIfNoEntry: false })?.isSocket()) {
			env.HEADLESS_RUN_DOCKER_SOCKET = socket;
		}
	}
	return env;
}

async function assertHeadlessImage(env: Record<string, string>) {
	if (process.platform !== 'darwin') return;
	const socket = env.HEADLESS_RUN_DOCKER_SOCKET;
	if (!socket) return;
	const configuredImage = env.HEADLESS_RUN_IMAGE?.trim();
	const image = configuredImage ? configuredImage : defaultImage;
	const check = await deliveryProcess(
		['docker', '--host', `unix://${socket}`, 'image', 'inspect', image],
		env
	);
	if (check.code !== 0)
		throw new ExpectedCliError(
			`Headless image ${image} is missing in VM (${socket}). Run deploy/headless-run/setup.sh`
		);
}

export async function probeDelivery(path: string) {
	await assertVideoFile(path);
	return { bytes: await readFile(path), durationSeconds: await duration(path) };
}

async function assertVideoFile(path: string) {
	const file = await lstat(path).catch(() => null);
	if (!file?.isFile() || !file.size || file.size > maxVideoBytes)
		throw new ExpectedCliError('Expected a nonempty feature video under 64 MiB');
}

async function duration(path: string) {
	const probe = await deliveryProcess([
		'ffprobe',
		'-v',
		'error',
		'-select_streams',
		'v:0',
		'-show_entries',
		'stream=codec_type:format=duration,format_name',
		'-of',
		'json',
		path
	]);
	if (probe.code !== 0)
		throw new ExpectedCliError('The recorded feature video could not be opened');
	const value = JSON.parse(probe.stdout);
	if (!value.streams?.some(({ codec_type }: { codec_type?: string }) => codec_type === 'video'))
		throw new ExpectedCliError('The recording has no video track');
	if (!value.format?.format_name?.split(',').includes('webm'))
		throw new ExpectedCliError('The headless recording must be WebM');
	return featureDeliveryDuration.parse(Number(value.format?.duration));
}
