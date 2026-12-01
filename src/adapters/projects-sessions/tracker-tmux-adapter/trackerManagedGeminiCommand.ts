// @harness-uid u_gfe5ygxpac
import { homedir } from 'node:os';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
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
	return {
		home: homedir(),
		argv: [
			native.agy,
			'--dangerously-skip-permissions',
			'--model',
			`${model}-${intelligence || 'medium'}`,
			'--settings',
			JSON.stringify({ useG1Credits: false, modelProvider: '', queuedMessages: 'queue' }),
			'-i',
			prompt
		]
	};
}

export async function trackerGeminiModelAvailable(
	command: TrackerManagedCommand,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<boolean> {
	const model = command.argv[command.argv.indexOf('--model') + 1];
	try {
		const { code, stdout } = await runTrackerHostCommand(
			command.argv[0],
			['models'],
			AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
			{ environment }
		);
		return (
			code === 0 && stdout.split('\n').some((line) => line.trim().split(/\s+/, 1)[0] === model)
		);
	} catch {
		signal.throwIfAborted();
		return false;
	}
}
