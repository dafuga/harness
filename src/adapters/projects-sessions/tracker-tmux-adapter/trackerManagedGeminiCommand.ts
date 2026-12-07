// @harness-uid u_gfe5ygxpac
import { statfsSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAntigravityClaude } from '../../../utils/agents-providers/parseTrackerModelSpec';
import { trackerFleetDiskFloorGB } from '../../../utils/projects-sessions/trackerHostResourceHold';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type {
	TrackerHostStartReply,
	TrackerHostStartRequest
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type {
	TrackerGeminiProbeInput,
	TrackerManagedCommand,
	TrackerManagedProfiles
} from './trackerManagedHostLauncher.types';

export function trackerGeminiCommand(
	native: NonNullable<TrackerManagedProfiles['native']>,
	request: TrackerHostStartRequest,
	prompt: string
): TrackerManagedCommand | undefined {
	const {
		itemId,
		selection: { model, intelligence }
	} = request;
	if (!native.agy || native.egress?.items.includes(itemId)) return undefined;
	const agyModel = isAntigravityClaude(model) ? model.slice('antigravity-'.length) : model;
	return {
		home: homedir(),
		argv: [
			native.agy,
			'--dangerously-skip-permissions',
			'--model',
			`${agyModel}-${intelligence || 'medium'}`,
			'--settings',
			JSON.stringify({ useG1Credits: false, modelProvider: '' }),
			'--prompt-interactive',
			prompt
		]
	};
}

/**
 * Rejects only when `agy models` completes without the model, naming why: signed out, model not
 * listed, or a failed check, plus the free disk when the host is under the disk hold. A probe that
 * does not finish leaves the launch pending; a fresh once-a-minute listing skips the probe.
 */
export async function trackerGeminiLaunchRejection(
	command: TrackerManagedCommand,
	{ environment, listed, freeDiskGB = homeFreeDiskGB }: TrackerGeminiProbeInput,
	signal: AbortSignal
): Promise<TrackerHostStartReply | undefined> {
	const model = command.argv[command.argv.indexOf('--model') + 1];
	if (listed?.includes(model)) return undefined;
	let result: Awaited<ReturnType<typeof runTrackerHostCommand>>;
	try {
		result = await runTrackerHostCommand(
			command.argv[0],
			['models'],
			AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
			{ environment }
		);
	} catch {
		signal.throwIfAborted();
		throw new Error(
			`Antigravity model check did not finish${diskNote(freeDiskGB)}; the launch stays pending and will be retried`
		);
	}
	const { code, stdout, stderr } = result;
	if (code === 0 && stdout.split('\n').some((line) => line.trim().split(/\s+/, 1)[0] === model))
		return undefined;
	return {
		status: 'rejected',
		detail: geminiDecline(code, `${stdout}\n${stderr}`, model, freeDiskGB)
	};
}

function geminiDecline(
	code: number,
	output: string,
	model: string,
	freeDiskGB: TrackerGeminiProbeInput['freeDiskGB']
): string {
	if (code === 0) return `Antigravity on this host does not list ${model}${diskNote(freeDiskGB)}`;
	if (/\b(not|un)\s*(signed|logged)\s*in\b|\bsigned out\b|\bunauthenticated\b/i.test(output))
		return 'Antigravity is signed out on this host';
	return `Antigravity model check failed with exit ${code}${diskNote(freeDiskGB)}`;
}

/** Names the free disk only while it is under the fleet disk hold, the condition that hid these causes. */
function diskNote(freeDiskGB: TrackerGeminiProbeInput['freeDiskGB']): string {
	let free: number | undefined;
	try {
		free = freeDiskGB?.();
	} catch {
		return '';
	}
	return free !== undefined && free < trackerFleetDiskFloorGB
		? ` while only ${free.toFixed(1)} GB disk is free`
		: '';
}

function homeFreeDiskGB(): number {
	const { bavail, bsize } = statfsSync(homedir());
	return (bavail * bsize) / 1024 ** 3;
}
