import { ZodError } from 'zod';
import { QaSyncConfigValidator } from '../../src/validators/agents-providers/QaSyncConfigValidator';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { test } from 'vitest';

const unitId = 'validator.agents-providers-qa-sync-config';
const validator = new QaSyncConfigValidator();
const validConfig = {
	project: 'harbor',
	slack: { workspaceId: 'T123', channels: ['C123'] },
	github: { owner: 'greymass', repo: 'harbor' },
	threads: { authors: ['U123'] },
	testers: [{ slackUser: 'U456', name: 'Ana' }],
	tracker: { agent: 'harbor', inboxItem: 'abc123' }
};

function record(state: string, input: unknown, output: unknown) {
	recordExampleCases(
		{
			unitId,
			symbol: 'QaSyncConfigValidator.parse',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: 'parse input', input, output }]
	);
}

test('Fills approval, retest and lookback defaults', () => {
	const output = validator.parse(validConfig);
	expect(output.threads.headingMarker).toBe('QA · #');
	expect(output.approval).toEqual({
		reactions: ['white_check_mark', 'heavy_check_mark', 'ballot_box_with_check'],
		label: 'approved by {name}'
	});
	expect(output.retest).toEqual({
		label: 'needs testing on {environment}',
		environments: { staging: ['staging'] },
		defaultEnvironment: 'staging',
		requesters: []
	});
	expect(output.lookbackDays).toBe(30);
	record('fills-approval-retest-and-lookback-defaults', validConfig, output);
});

test('Rejects a default environment that is not listed', () => {
	const input = { ...validConfig, retest: { defaultEnvironment: 'prod' } };
	let error: unknown;
	try {
		validator.parse(input);
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(ZodError);
	if (!(error instanceof ZodError)) throw new Error('Expected a ZodError');
	expect(
		error.issues.some(
			({ path, message }) =>
				path.join('.') === 'retest.defaultEnvironment' &&
				message === 'retest.defaultEnvironment must be one of retest.environments'
		)
	).toBe(true);
	record('rejects-a-default-environment-not-listed', input, {
		name: error.name,
		issues: error.issues.map(({ path, message }) => ({ path, message }))
	});
});

test('Rejects an approval label without its placeholder', () => {
	const input = { ...validConfig, approval: { label: 'approved' } };
	let error: unknown;
	try {
		validator.parse(input);
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(ZodError);
	if (!(error instanceof ZodError)) throw new Error('Expected a ZodError');
	expect(error.message).toContain('must contain {name} and no comma');
	record('rejects-an-approval-label-without-its-placeholder', input, {
		name: error.name,
		issues: error.issues.map(({ path, message }) => ({ path, message }))
	});
});
