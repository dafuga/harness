// @harness-uid u_gfe5ygxpac
import { homedir } from 'node:os';
import { isAntigravityClaude } from '../../../utils/agents-providers/parseTrackerModelSpec';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type {
	TrackerHostStartReply,
	TrackerHostStartRequest
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type {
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
 * Rejects only when a completed `agy models` lacks the model. A probe that times out under host load
 * leaves the launch pending, and a fresh once-a-minute listing skips the probe entirely.
 */
export async function trackerGeminiLaunchRejection(
	command: TrackerManagedCommand,
	{ environment, listed }: { environment: Record<string, string>; listed?: readonly string[] },
	signal: AbortSignal
): Promise<TrackerHostStartReply | undefined> {
	const model = command.argv[command.argv.indexOf('--model') + 1];
	if (listed?.includes(model) || (await geminiModelListed(command, environment, model, signal)))
		return undefined;
	return {
		status: 'rejected',
		detail: 'Antigravity sign-in or the requested model is unavailable on this host'
	};
}

async function geminiModelListed(
	command: TrackerManagedCommand,
	environment: Record<string, string>,
	model: string,
	signal: AbortSignal
): Promise<boolean> {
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
		throw new Error(geminiProbeUnfinished);
	}
	const { code, stdout } = result;
	return code === 0 && stdout.split('\n').some((line) => line.trim().split(/\s+/, 1)[0] === model);
}

export const geminiProbeUnfinished =
	'Antigravity model check did not finish; the launch stays pending and will be retried';
