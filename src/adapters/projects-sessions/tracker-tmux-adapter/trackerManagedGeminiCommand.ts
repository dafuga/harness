// @harness-uid u_gfe5ygxpac
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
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

const geminiModelCacheTtlMs = 60_000;
const geminiProbeTimeoutMs = 12_000;
const geminiModelCache = new Map<string, { models: ReadonlySet<string>; expiresAt: number }>();

type GeminiProbeOutcome = 'available' | 'unavailable' | 'timed-out' | 'error';

export async function trackerGeminiLaunchRejection(
	command: TrackerManagedCommand,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<TrackerHostStartReply | undefined> {
	const outcome = await checkGeminiModel(command, environment, signal);
	if (outcome === 'available') return undefined;
	if (outcome === 'timed-out') return { status: 'pending' };
	return {
		status: 'rejected',
		detail: 'Antigravity sign-in or the requested model is unavailable on this host'
	};
}

export async function trackerGeminiModelAvailable(
	command: TrackerManagedCommand,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<boolean> {
	return (await checkGeminiModel(command, environment, signal)) === 'available';
}

async function checkGeminiModel(
	command: TrackerManagedCommand,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<GeminiProbeOutcome> {
	const executable = command.argv[0];
	const model = command.argv[command.argv.indexOf('--model') + 1];
	const cacheKey = `${executable}\0${environment.HOME ?? ''}`;
	const cached = geminiModelCache.get(cacheKey);
	if (cached && cached.expiresAt > Date.now() && cached.models.has(model)) return 'available';
	for (let attempt = 0; attempt < 2; attempt++) {
		if (attempt > 0) await delay(250, undefined, { signal });
		const outcome = await probeGeminiModel({ executable, model, cacheKey }, environment, signal);
		if (outcome !== 'error') return outcome;
	}
	return 'unavailable';
}

async function probeGeminiModel(
	{ executable, model, cacheKey }: { executable: string; model: string; cacheKey: string },
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<GeminiProbeOutcome> {
	const timeout = AbortSignal.timeout(geminiProbeTimeoutMs);
	try {
		const { code, stdout } = await runTrackerHostCommand(
			executable,
			['models'],
			AbortSignal.any([signal, timeout]),
			{ environment }
		);
		if (code !== 0) return 'error';
		const models = new Set(
			stdout
				.split('\n')
				.map((line) => line.trim().split(/\s+/, 1)[0])
				.filter(Boolean)
		);
		geminiModelCache.set(cacheKey, { models, expiresAt: Date.now() + geminiModelCacheTtlMs });
		return models.has(model) ? 'available' : 'unavailable';
	} catch {
		signal.throwIfAborted();
		return timeout.aborted ? 'timed-out' : 'error';
	}
}
