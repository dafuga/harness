// @harness-uid u_r6ewtje7bn
import { join, resolve } from 'node:path';
import type { CosSupervisorOptions } from '../TrackerCosSupervisorService.types';
import type { CosSupervisorInput } from './cosSupervisorOptions.types';
import { chiefOfStaffPrompts, testSessionPrompts } from './cosPrompts';

const settings = [
	'session',
	'directory',
	'name',
	'model',
	'effort',
	'item',
	'claude',
	'tmux',
	'tmux-socket',
	'tracker',
	'state',
	'start-prompt',
	'resume-prompt'
] as const;

/** Daniel's Chief of Staff, with every part replaceable so a drill can use a throwaway one. */
export function cosSupervisorDefaults(
	input: CosSupervisorInput,
	home: string,
	exists: (path: string) => boolean
): CosSupervisorOptions {
	const given = { ...defaults(home), ...input };
	const tmux = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux'].find(exists);
	const { session, name, model, effort, item, claude, tracker } = given;
	return {
		session,
		prompts: supervisedPrompts(input, home),
		directory: resolve(given.directory),
		name,
		model,
		effort,
		// An empty item records nothing.
		item,
		claude,
		tmux: given.tmux ?? tmux ?? 'tmux',
		socket: given['tmux-socket'],
		tracker,
		stateDirectory: resolve(given.state),
		home
	};
}

/** Only Daniel's own session may be told to act as Chief of Staff, so a drill never can. */
function supervisedPrompts(input: CosSupervisorInput, home: string) {
	const own = defaults(home);
	const chief =
		!input['tmux-socket'] &&
		(input.session ?? own.session) === own.session &&
		(input.name ?? own.name) === own.name &&
		resolve(input.directory ?? own.directory) === own.directory;
	const standard = chief ? chiefOfStaffPrompts : testSessionPrompts;
	return {
		fresh: input['start-prompt'] ?? standard.fresh,
		resume: input['resume-prompt'] ?? standard.resume
	};
}

function defaults(home: string) {
	return {
		session: 'cos',
		directory: join(home, 'chief-of-staff'),
		name: 'Chief of Staff',
		model: 'claude-opus-5-6',
		effort: 'medium',
		item: 'wgv8gr',
		claude: join(home, '.local', 'bin', 'claude'),
		tracker: join(home, '.local', 'bin', 'tracker'),
		state: join(home, '.local', 'state', 'harness', 'cos-supervisor')
	};
}

/** The settings given on the command line, so the installed agent keeps them. */
export function cosSupervisorArguments(input: CosSupervisorInput): string[] {
	return settings.flatMap((name) => {
		const value = input[name];
		return value === undefined ? [] : [`--${name}`, value];
	});
}
