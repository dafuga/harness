import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	cosSupervisorArguments,
	cosSupervisorDefaults
} from '../../src/services/projects-sessions/tracker-cos-supervisor/cosSupervisorOptions';
import {
	chiefOfStaffPrompts,
	testSessionPrompts
} from '../../src/services/projects-sessions/tracker-cos-supervisor/cosPrompts';

const home = '/h';
const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-supervisor-options';
const symbol = 'cosSupervisorDefaults';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('no input gives the real Chief of Staff settings', () => {
	const none = () => false;
	const defaults = cosSupervisorDefaults({}, home, none);
	const expected = {
		session: 'cos',
		prompts: { fresh: chiefOfStaffPrompts.fresh, resume: chiefOfStaffPrompts.resume },
		directory: '/h/chief-of-staff',
		name: 'Chief of Staff',
		model: 'claude-opus-5-5',
		effort: 'high',
		item: 'wgv8gr',
		claude: '/h/.local/bin/claude',
		tmux: 'tmux',
		socket: undefined,
		tracker: '/h/.local/bin/tracker',
		stateDirectory: '/h/.local/state/harness/cos-supervisor',
		home
	};
	expect(defaults).toEqual(expected);
	record('defaults', [{ name: 'empty input', input: {}, output: expected }]);
});

test('picks the first existing tmux unless one is given', () => {
	const only = (paths: string[]) => (path: string) => paths.includes(path);
	const usrLocal = cosSupervisorDefaults({}, home, only(['/usr/local/bin/tmux', '/usr/bin/tmux']));
	const everything = cosSupervisorDefaults({}, home, () => true);
	const given = cosSupervisorDefaults({ tmux: '/x/tmux' }, home, () => true);
	expect(usrLocal.tmux).toBe('/usr/local/bin/tmux');
	expect(everything.tmux).toBe('/opt/homebrew/bin/tmux');
	expect(given.tmux).toBe('/x/tmux');
	record('tmux-discovery', [
		{ name: 'usr-local and usr-bin exist', input: 'exists for two paths', output: usrLocal.tmux },
		{ name: 'every path exists', input: 'exists always true', output: everything.tmux },
		{ name: 'explicit tmux wins', input: { tmux: '/x/tmux' }, output: given.tmux }
	]);
});

test('overrides are applied and paths resolved', () => {
	const input = {
		session: 's2',
		directory: '/w/../d',
		state: '/st/./x',
		item: '',
		'tmux-socket': 'sock',
		claude: '/c',
		tracker: '/t',
		model: 'm',
		effort: 'low',
		name: 'N'
	};
	const result = cosSupervisorDefaults(input, home, () => false);
	expect(result).toMatchObject({
		session: 's2',
		directory: '/d',
		stateDirectory: '/st/x',
		item: '',
		socket: 'sock',
		claude: '/c',
		tracker: '/t',
		model: 'm',
		effort: 'low',
		name: 'N',
		prompts: { fresh: testSessionPrompts.fresh, resume: testSessionPrompts.resume }
	});
	record('overrides', [{ name: 'every setting overridden', input, output: result }]);
});

test('any change of socket, session, name or directory gets test prompts', () => {
	const changes = [
		{ 'tmux-socket': 's' },
		{ session: 'other' },
		{ name: 'Other' },
		{ directory: '/elsewhere' }
	];
	const results = changes.map((input) => cosSupervisorDefaults(input, home, () => false).prompts);
	for (const prompts of results) expect(prompts).toEqual(testSessionPrompts);
	const own = cosSupervisorDefaults(
		{ directory: '/h/chief-of-staff', model: 'x' },
		home,
		() => false
	);
	expect(own.prompts).toEqual(chiefOfStaffPrompts);
	record(
		'drill-prompts',
		changes.map((input, index) => ({
			name: `change ${index + 1}`,
			input,
			output: results[index]
		}))
	);
});

test('custom prompts replace the standard ones individually', () => {
	const start = cosSupervisorDefaults({ 'start-prompt': 'S' }, home, () => false).prompts;
	const resume = cosSupervisorDefaults(
		{ session: 'z', 'resume-prompt': 'R' },
		home,
		() => false
	).prompts;
	expect(start).toEqual({ fresh: 'S', resume: chiefOfStaffPrompts.resume });
	expect(resume).toEqual({ fresh: testSessionPrompts.fresh, resume: 'R' });
	record('prompt-overrides', [
		{ name: 'start prompt replaced', input: { 'start-prompt': 'S' }, output: start },
		{
			name: 'resume prompt replaced',
			input: { session: 'z', 'resume-prompt': 'R' },
			output: resume
		}
	]);
});

test('given settings become command-line arguments in fixed order', () => {
	const input = {
		'resume-prompt': 'r',
		session: 's',
		item: '',
		'tmux-socket': 'k',
		state: '/st'
	};
	const args = cosSupervisorArguments(input);
	expect(args).toEqual([
		'--session',
		's',
		'--item',
		'',
		'--tmux-socket',
		'k',
		'--state',
		'/st',
		'--resume-prompt',
		'r'
	]);
	expect(cosSupervisorArguments({})).toEqual([]);
	record('arguments', [
		{ name: 'settings in fixed order', input, output: args },
		{ name: 'no settings', input: {}, output: [] }
	]);
});
