// @harness-uid u_gfe5ygxpac
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { isAntigravityClaude } from '../../../utils/agents-providers/parseTrackerModelSpec';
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

/** Pre-trust the attempt checkout in Antigravity's session-only settings so launches never stall on the trust dialog. */
export function withGeminiTrustedWorkspace(
	command: TrackerManagedCommand,
	worktree: string
): TrackerManagedCommand {
	const index = command.argv.indexOf('--settings') + 1;
	if (!index || index >= command.argv.length) return command;
	const settings = JSON.parse(command.argv[index]) as Record<string, unknown>;
	const trusted = new Set<string>(
		Array.isArray(settings.trustedWorkspaces) ? (settings.trustedWorkspaces as string[]) : []
	);
	trusted.add(worktree);
	try {
		trusted.add(realpathSync(worktree));
	} catch {
		// Keep the logical checkout path when the directory cannot be resolved yet.
	}
	const argv = command.argv.slice();
	argv[index] = JSON.stringify({ ...settings, trustedWorkspaces: [...trusted] });
	return { ...command, argv };
}

export async function trackerGeminiModelAvailable(
	command: TrackerManagedCommand,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<boolean> {
	const model = command.argv[command.argv.indexOf('--model') + 1];
	for (let attempt = 0; attempt < 2; attempt++) {
		if (attempt > 0) await delay(250, undefined, { signal });
		if (await probeGeminiModel(command.argv[0], model, environment, signal)) return true;
	}
	return false;
}

async function probeGeminiModel(
	executable: string,
	model: string,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<boolean> {
	try {
		const { code, stdout } = await runTrackerHostCommand(
			executable,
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
