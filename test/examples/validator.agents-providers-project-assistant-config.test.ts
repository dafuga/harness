import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ProjectAssistantConfigValidator } from '../../src/validators/agents-providers/ProjectAssistantConfigValidator';

const UNIT = 'validator.agents-providers-project-assistant-config';
const SYMBOL = 'ProjectAssistantConfigValidator.parse';

function validConfig() {
	return {
		project: 'demo',
		displayName: 'Demo',
		github: {
			owner: 'acme',
			repo: 'app',
			appId: '1',
			installationId: '2',
			stagingBranch: 'dev',
			mainBranch: 'main'
		},
		tracker: { agent: 'demo', owner: 'bot' },
		health: { api: 'https://example.test/health' },
		writers: ['U1'],
		answerChannels: ['C1'],
		answerDirectMessages: false
	};
}

function errorName(run: () => unknown): string | null {
	try {
		run();
		return null;
	} catch (caught) {
		return (caught as Error).name;
	}
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('valid config is returned unchanged', () => {
	const validator = new ProjectAssistantConfigValidator();
	const valid = validConfig();
	const emptyWriters = { ...validConfig(), writers: [] };
	expect(validator.parse(valid)).toEqual(valid);
	expect(validator.parse(emptyWriters)).toEqual(emptyWriters);
	record('valid', [
		{ name: 'valid config parses unchanged', input: valid, output: valid },
		{ name: 'empty writers are accepted', input: emptyWriters, output: emptyWriters }
	]);
});

test('unknown keys such as credentials are refused', () => {
	const validator = new ProjectAssistantConfigValidator();
	const valid = validConfig();
	const withToken = { ...valid, token: 'fake' };
	const withGithubExtra = { ...valid, github: { ...valid.github, secret: 'fake' } };
	const withTrackerExtra = { ...valid, tracker: { ...valid.tracker, token: 'fake' } };
	expect(errorName(() => validator.parse(withToken))).toBe('ZodError');
	expect(errorName(() => validator.parse(withGithubExtra))).toBe('ZodError');
	expect(errorName(() => validator.parse(withTrackerExtra))).toBe('ZodError');
	record('strict', [
		{ name: 'top-level credential key is refused', input: withToken, error: 'ZodError' },
		{ name: 'extra key inside github is refused', input: withGithubExtra, error: 'ZodError' },
		{ name: 'extra key inside tracker is refused', input: withTrackerExtra, error: 'ZodError' }
	]);
});

test('health addresses must be HTTPS', () => {
	const validator = new ProjectAssistantConfigValidator();
	const httpHealth = { ...validConfig(), health: { api: 'http://example.test' } };
	const badHealth = { ...validConfig(), health: { api: 'not a url' } };
	expect(errorName(() => validator.parse(httpHealth))).toBe('ZodError');
	expect(errorName(() => validator.parse(badHealth))).toBe('ZodError');
	record('https-only', [
		{ name: 'plain http health address is refused', input: httpHealth, error: 'ZodError' },
		{ name: 'non-URL health address is refused', input: badHealth, error: 'ZodError' }
	]);
});

test('identifiers and list limits are enforced', () => {
	const validator = new ProjectAssistantConfigValidator();
	const base = validConfig();
	const rejected = [
		{ name: 'project with uppercase is refused', input: { ...base, project: 'Demo' } },
		{
			name: 'non-numeric github appId is refused',
			input: { ...base, github: { ...base.github, appId: 'abc' } }
		},
		{ name: 'writer that is a channel id is refused', input: { ...base, writers: ['C1'] } },
		{ name: 'empty answerChannels is refused', input: { ...base, answerChannels: [] } },
		{ name: 'direct-message channel is refused', input: { ...base, answerChannels: ['D1'] } },
		{ name: 'empty displayName is refused', input: { ...base, displayName: '' } },
		{
			name: 'non-boolean answerDirectMessages is refused',
			input: { ...base, answerDirectMessages: 'no' }
		}
	];
	for (const { input } of rejected) {
		expect(errorName(() => validator.parse(input))).toBe('ZodError');
	}
	const accepted = [
		{ ...base, writers: ['W2'] },
		{ ...base, answerChannels: ['G2'] }
	];
	expect(accepted.map((input) => validator.parse(input))).toEqual(accepted);
	record('ids-and-limits', [
		...rejected.map(({ name, input }) => ({ name, input, error: 'ZodError' })),
		{ name: 'writer W2 parses', input: accepted[0], output: accepted[0] },
		{ name: 'group channel G2 parses', input: accepted[1], output: accepted[1] }
	]);
});
