// @harness-uid u_fyf7e7kyi5
import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
	controlledTrackerExecutable,
	runTrackerHostCommand
} from '../tracker-host-process-adapter/trackerHostCommand';
import { trackerEgressArguments } from '../../../utils/projects-sessions/trackerEgressPolicy';
import type {
	ClaudeStartupFailure,
	TrackerHostStartRequest
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type {
	TrackerManagedCommand,
	TrackerManagedProfiles,
	TrackerNativeLaunch
} from './trackerManagedHostLauncher.types';
import { claudeSessionArguments } from './trackerClaudeSessionArguments';
import { trackerManagedToken } from './trackerManagedLaunchReceipt';
import { trackerClaudeSessionId } from '../../../utils/projects-sessions/trackerClaudeSessionId';
import { trackerGeminiCommand } from './trackerManagedGeminiCommand';
import { trackerManagedMuseCommand } from './trackerManagedMuseCommand';

export function validateManagedProfiles(profiles: TrackerManagedProfiles): TrackerManagedProfiles {
	const { native, docker } = profiles;
	const validated = {
		native: native && {
			...native,
			profile: privateTrackerDirectory(native.profile),
			codex: controlledTrackerExecutable(native.codex),
			claude: controlledTrackerExecutable(native.claude),
			...(native.agy && { agy: controlledTrackerExecutable(native.agy) })
		},
		docker: docker && {
			profile: privateTrackerDirectory(docker.profile),
			harness: controlledTrackerExecutable(docker.harness),
			image: docker.image
		}
	};
	if (validated.native && validated.docker?.profile === validated.native.profile)
		throw new TypeError('Tracker native and Docker launcher profiles must be isolated');
	return validated;
}

export function privateTrackerDirectory(path: string): string {
	const directory = realpathSync(path);
	const stat = statSync(directory);
	if (!stat.isDirectory() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.())
		throw new TypeError('Tracker launch needs a private directory owned by the service user');
	return directory;
}

export async function trackerManagedProviderCommand(
	profiles: TrackerManagedProfiles,
	input: TrackerHostStartRequest,
	briefPath: string,
	host: typeof process.platform
): Promise<TrackerManagedCommand | undefined> {
	const command =
		input.backend === 'docker'
			? dockerTrackerCommand(profiles.docker, input, briefPath)
			: nativeTrackerCommand(profiles.native, input, briefPath, host);
	if (!command) return undefined;
	return { ...command, username: await trackerAccountName() };
}

function nativeTrackerCommand(
	native: TrackerManagedProfiles['native'],
	input: TrackerHostStartRequest,
	briefPath: string,
	host: typeof process.platform
): TrackerManagedCommand | undefined {
	const { platform, itemId, selection, sessionName } = input;
	if (host !== (platform === 'macos' ? 'darwin' : 'linux') || !native) return undefined;
	const prompt = `Read your brief at ${briefPath} and do that work. Your tracker item is ${itemId}.`;
	if (selection.provider === 'gemini') return trackerGeminiCommand(native, input, prompt);
	if (selection.provider === 'muse') return trackerManagedMuseCommand(native, input, briefPath);
	const claudeSession = trackerClaudeSessionId(trackerManagedToken(input.node, input.key));
	return nativeTrackerProviderCommand(native, selection, {
		prompt,
		itemId,
		claudeSession,
		sessionName
	});
}

function dockerTrackerCommand(
	docker: TrackerManagedProfiles['docker'],
	{ platform, itemId, selection }: TrackerHostStartRequest,
	briefPath: string
): TrackerManagedCommand | undefined {
	if (!docker || platform !== 'linux' || !['claude', 'codex'].includes(selection.provider))
		return undefined;
	return {
		home: docker.profile,
		image: docker.image,
		argv: [
			docker.harness,
			'task',
			'orchestrate',
			'--platform',
			'linux',
			'--tracker',
			itemId,
			'--brief',
			briefPath,
			'--model',
			selection.model,
			'--intelligence',
			selection.intelligence ?? 'medium'
		]
	};
}

function nativeTrackerProviderCommand(
	profile: NonNullable<TrackerManagedProfiles['native']>,
	{ provider, model, intelligence }: TrackerHostStartRequest['selection'],
	launch: TrackerNativeLaunch
): TrackerManagedCommand {
	const { prompt, itemId } = launch;
	const egress = profile.egress?.items.includes(itemId) ? profile.egress.policy : undefined;
	if (provider === 'claude')
		return {
			home: homedir(),
			argv: [
				profile.claude,
				...claudeSessionArguments(model, launch, egress),
				'--model',
				model,
				...(intelligence ? ['--effort', intelligence] : []),
				prompt
			]
		};
	return {
		home: profile.profile,
		argv: [
			profile.codex,
			...(egress
				? ['-a', 'never', ...trackerEgressArguments('codex', egress)]
				: ['--dangerously-bypass-approvals-and-sandbox']),
			'-m',
			model,
			...(intelligence ? ['-c', `model_reasoning_effort=${JSON.stringify(intelligence)}`] : []),
			prompt
		]
	};
}

/** Bun reads os.userInfo() from $USER, so ask the system without blocking the Tracker service. */
async function trackerAccountName(): Promise<string> {
	const signal = AbortSignal.timeout(5000);
	const { code, stdout } = await runTrackerHostCommand('/usr/bin/id', ['-un'], signal);
	const name = stdout.trim();
	if (code !== 0 || !name) throw new Error('Tracker could not read the launch account name');
	return name;
}

export function trackerManagedProviderEnvironment(
	trackerBin: string,
	command: TrackerManagedCommand
): Record<string, string> {
	const { home, username } = command;
	const tmpBase = join(home, '.cache', 'harness-tmp');
	return {
		HOME: home,
		...(username && { USER: username, LOGNAME: username }),
		TERM: 'xterm-256color',
		PATH: `${trackerBin}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
		TMPDIR: tmpBase,
		TMP: tmpBase,
		TEMP: tmpBase,
		NODE_COMPILE_CACHE: join(tmpBase, 'node-compile-cache'),
		PWTEST_CACHE_DIR: join(tmpBase, 'playwright-transform-cache')
	};
}

export async function trackerClaudeAuthProblem(
	trackerBin: string,
	command: TrackerManagedCommand,
	signal: AbortSignal
): Promise<ClaudeStartupFailure | undefined> {
	try {
		const { code, stdout } = await runTrackerHostCommand(
			command.argv[0],
			['auth', 'status'],
			AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
			{ environment: trackerManagedProviderEnvironment(trackerBin, command) }
		);
		const status = JSON.parse(stdout);
		if (code === 0 && status?.loggedIn === true) return undefined;
		if (code === 1 && status?.loggedIn === false) return 'claude-sign-in';
	} catch {
		signal.throwIfAborted();
	}
	return 'claude-auth-unverified';
}
