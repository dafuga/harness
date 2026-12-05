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

const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-supervisor-options';
const symbol = 'cosSupervisorDefaults';
const home = '/h';
const noneExist = () => false;
const allExist = () => true;

type Cases = Parameters<typeof recordExampleCases>[1];

function record(state: string, cases: Cases) {
	return recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function existingOnly(...paths: string[]) {
	return (path: string) => paths.includes(path);
}

test('defaults are the real Chief of Staff settings', () => {
	const result = cosSupervisorDefaults({}, home, noneExist);
	expect(result).toEqual({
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
		home: '/h'
	});
	record('defaults', [
		{
			name: 'no input gives the real Chief of Staff settings',
			input: { input: {}, home },
			output: result
		}
	]);
});

test('tmux discovery picks the first existing tmux unless one is given', () => {
	const usrLocal = cosSupervisorDefaults(
		{},
		home,
		existingOnly('/usr/local/bin/tmux', '/usr/bin/tmux')
	).tmux;
	const homebrew = cosSupervisorDefaults({}, home, allExist).tmux;
	const given = cosSupervisorDefaults({ tmux: '/x/tmux' }, home, allExist).tmux;
	expect(usrLocal).toBe('/usr/local/bin/tmux');
	expect(homebrew).toBe('/opt/homebrew/bin/tmux');
	expect(given).toBe('/x/tmux');
	record('tmux-discovery', [
		{
			name: 'first existing candidate wins',
			input: { existing: ['/usr/local/bin/tmux', '/usr/bin/tmux'] },
			output: { tmux: usrLocal }
		},
		{
			name: 'homebrew wins when every candidate exists',
			input: { existing: 'all' },
			output: { tmux: homebrew }
		},
		{
			name: 'given tmux is kept',
			input: { tmux: '/x/tmux', existing: 'all' },
			output: { tmux: given }
		}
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
	const result = cosSupervisorDefaults(input, home, noneExist);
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
		name: 'N'
	});
	expect(result.prompts).toEqual(testSessionPrompts);
	record('overrides', [
		{ name: 'overrides replace defaults and paths resolve', input, output: result }
	]);
});

test('any change of socket, session, name or directory gets test prompts', () => {
	const changes = [
		{ 'tmux-socket': 's' },
		{ session: 'other' },
		{ name: 'Other' },
		{ directory: '/elsewhere' }
	];
	const cases: Cases = changes.map((input) => {
		const prompts = cosSupervisorDefaults(input, home, noneExist).prompts;
		expect(prompts).toEqual(testSessionPrompts);
		return { name: `${JSON.stringify(input)} gets test prompts`, input, output: { prompts } };
	});
	const chiefInput = { directory: '/h/chief-of-staff', model: 'x' };
	const chiefPrompts = cosSupervisorDefaults(chiefInput, home, noneExist).prompts;
	expect(chiefPrompts).toEqual(chiefOfStaffPrompts);
	cases.push({
		name: 'own directory with another model keeps Chief of Staff prompts',
		input: chiefInput,
		output: { prompts: chiefPrompts }
	});
	record('drill-prompts', cases);
});

test('custom prompts replace the standard ones individually', () => {
	const startInput = { 'start-prompt': 'S' };
	const resumeInput = { session: 'z', 'resume-prompt': 'R' };
	const startPrompts = cosSupervisorDefaults(startInput, home, noneExist).prompts;
	const resumePrompts = cosSupervisorDefaults(resumeInput, home, noneExist).prompts;
	expect(startPrompts).toEqual({ fresh: 'S', resume: chiefOfStaffPrompts.resume });
	expect(resumePrompts).toEqual({ fresh: testSessionPrompts.fresh, resume: 'R' });
	record('prompt-overrides', [
		{
			name: 'start prompt replaces only the fresh prompt',
			input: startInput,
			output: { prompts: startPrompts }
		},
		{
			name: 'resume prompt replaces only the resume prompt',
			input: resumeInput,
			output: { prompts: resumePrompts }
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
		{ name: 'given settings follow the fixed argument order', input, output: args },
		{ name: 'no settings give no arguments', input: {}, output: [] }
	]);
});
