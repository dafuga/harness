// @harness-uid u_fyf7e7kyi5
import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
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

// Leave room for a tool batch before Tracker's 150k watchdog requests a handoff.
const codexContextArguments = [
	'-c',
	'tool_output_token_limit=2000',
	'-c',
	'model_auto_compact_token_limit=110000',
	// Managed runs start from their item brief and can look up prior context as needed.
	'--disable',
	'memories'
];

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
	const { native, docker } = profiles;
	const { platform, backend, itemId, selection, sessionName } = input;
	if (backend === 'docker') {
		const command = dockerTrackerCommand(docker, input, briefPath);
		return command ? { ...command, username: await trackerAccountName() } : undefined;
	}
	if (host !== (platform === 'macos' ? 'darwin' : 'linux') || !native) return undefined;
	const prompt = `Read your brief at ${briefPath} and do that work. Your tracker item is ${itemId}.`;
	const command =
		selection.provider === 'gemini'
			? await trackerGeminiCommand(native, input, prompt)
			: await nativeTrackerProviderCommand(
					native,
					selection,
					{
						prompt,
						itemId,
						claudeSession: trackerClaudeSessionId(trackerManagedToken(input.node, input.key)),
						sessionName
					},
					host
				);
	return command
		? { ...command, username: command.username ?? (await trackerAccountName()) }
		: undefined;
}

function dockerTrackerCommand(
	docker: TrackerManagedProfiles['docker'],
	{ platform, itemId, selection }: TrackerHostStartRequest,
	briefPath: string
): TrackerManagedCommand | undefined {
	if (!docker || platform !== 'linux' || selection.provider === 'gemini') return undefined;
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

async function nativeTrackerProviderCommand(
	profile: NonNullable<TrackerManagedProfiles['native']>,
	{ provider, model, intelligence }: TrackerHostStartRequest['selection'],
	launch: TrackerNativeLaunch,
	host: typeof process.platform
): Promise<TrackerManagedCommand> {
	const { prompt, itemId } = launch;
	const egress = profile.egress?.items.includes(itemId) ? profile.egress.policy : undefined;
	if (provider === 'claude') {
		const account =
			host === 'linux'
				? await trackerLinuxAccount()
				: { home: homedir(), username: await trackerAccountName() };
		return {
			...account,
			argv: [
				profile.claude,
				...claudeSessionArguments(model, launch, egress),
				'--model',
				model,
				...(intelligence ? ['--effort', intelligence] : []),
				prompt
			]
		};
	}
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
			...codexContextArguments,
			`${prompt} Read the brief in small sections so the tool result does not cut it off.`
		]
	};
}

/** Use the current Unix account even if sudo preserved a different user's HOME. */
async function trackerLinuxAccount() {
	const uid = String(process.getuid?.());
	const { code, stdout } = await runTrackerHostCommand(
		'/usr/bin/getent',
		['passwd', uid],
		AbortSignal.timeout(5000)
	);
	const [username, , , , , home] = stdout.trim().split(':');
	if (code !== 0 || !username || !home || !isAbsolute(home))
		throw new Error('Tracker could not read the Linux launch account home');
	return { username, home };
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
	return {
		HOME: home,
		...(username && { USER: username, LOGNAME: username }),
		TERM: 'xterm-256color',
		PATH: `${trackerBin}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`
	};
}

const claudeSignInError =
	/not logged in|please run \/login|oauth.*expired|session expired|authentication/i;

export async function trackerClaudeAuthProblem(
	trackerBin: string,
	command: TrackerManagedCommand,
	signal: AbortSignal
): Promise<ClaudeStartupFailure | undefined> {
	const environment = trackerManagedProviderEnvironment(trackerBin, command);
	try {
		const { code, stdout } = await runTrackerHostCommand(
			command.argv[0],
			['auth', 'status'],
			AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
			{ environment }
		);
		const status = JSON.parse(stdout);
		if (code === 1 && status?.loggedIn === false) return 'claude-sign-in';
		if (code !== 0 || status?.loggedIn !== true) return 'claude-auth-unverified';
		return await trackerClaudeWarmupProblem(command.argv[0], environment, signal);
	} catch {
		signal.throwIfAborted();
	}
	return 'claude-auth-unverified';
}

async function trackerClaudeWarmupProblem(
	executable: string,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<ClaudeStartupFailure | undefined> {
	const { code, stdout, stderr } = await runTrackerHostCommand(
		executable,
		['-p', 'warm-up', '--no-session-persistence', '--tools', '', '--model', 'haiku'],
		AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
		{ environment }
	);
	if (code === 0) return undefined;
	return claudeSignInError.test(`${stdout}\n${stderr}`)
		? 'claude-sign-in'
		: 'claude-auth-unverified';
}
