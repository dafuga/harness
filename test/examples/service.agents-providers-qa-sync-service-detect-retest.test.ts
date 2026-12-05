import { test } from 'vitest';
import { detectRetest } from '../../src/services/agents-providers/qa-sync-service/detectRetest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const retest = {
	label: 'needs testing on {environment}',
	environments: { staging: ['staging'], production: ['production', 'prod'] },
	defaultEnvironment: 'staging',
	requesters: []
};

const demoRetest = { ...retest, defaultEnvironment: 'demo' };

function assertAndRecord(
	state: string,
	config: typeof retest,
	inputs: Array<{ text: string; output: string[] }>
): void {
	const cases = inputs.map(({ text, output }) => {
		const actual = detectRetest(text, config);
		expect(actual).toEqual(output);
		return { name: text || 'empty-message', input: { text, retest: config }, output: actual };
	});
	recordExampleCases(
		{
			unitId: 'service.agents-providers-qa-sync-service-detect-retest',
			symbol: 'detectRetest',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('A retest request returns the environments named in it', () => {
	assertAndRecord('requests-name-environments-in-config-order', retest, [
		{ text: 'Please re-test this on production', output: ['production'] },
		{ text: 'This needs testing on staging and prod', output: ['staging', 'production'] },
		{ text: 'Not fixed on prod, but please retest on staging', output: ['staging'] }
	]);
});

test('A request that names no environment falls back to the default', () => {
	assertAndRecord('request-without-environment-uses-default', retest, [
		{ text: 'Retest please', output: ['staging'] },
		{ text: 'retest: logo upload', output: ['staging'] },
		{ text: 'Can you test it again?', output: ['staging'] }
	]);
});

test('One environment named outside the request is used, several fall back to the default', () => {
	assertAndRecord('environment-named-elsewhere-is-used-when-unique', demoRetest, [
		{ text: 'Deployed to prod. Ready to test', output: ['production'] },
		{ text: 'Fixed on staging and prod. Please retest.', output: ['demo'] }
	]);
});

test('Environment words match ignoring case and only as whole words', () => {
	assertAndRecord('matching-is-case-insensitive-and-whole-word', retest, [
		{ text: 'PLEASE RETEST ON PROD', output: ['production'] },
		{ text: 'Please retest on products page', output: ['staging'] }
	]);
});

test('Negations, the sender own plans and plain questions never count', () => {
	assertAndRecord('negated-own-plan-and-question-sentences-are-ignored', retest, [
		{ text: 'No need to retest this', output: [] },
		{ text: "I'm ready to test", output: [] },
		{ text: 'I will retest tomorrow', output: [] },
		{ text: 'Is this ready for testing?', output: [] },
		{ text: 'Does it need a retest?', output: [] },
		{ text: 'This doesn’t need testing', output: [] },
		{ text: 'I retested and step 3 still fails', output: [] }
	]);
});

test('Quoted lines, code spans and link markup do not count as requests', () => {
	assertAndRecord('quoted-and-code-text-is-ignored', retest, [
		{ text: '> Ready for retest\nstill broken', output: [] },
		{ text: 'The label says `ready for retest`', output: [] },
		{ text: 'Notes\n```\nretest on prod\n```', output: [] },
		{ text: 'GitHub retest instructions: <https://github.com/acme/app/issues/5>', output: [] }
	]);
});

test('A polite question is a request', () => {
	assertAndRecord('polite-question-still-counts', retest, [
		{ text: 'Could you please retest on prod?', output: ['production'] },
		{ text: '', output: [] }
	]);
});
