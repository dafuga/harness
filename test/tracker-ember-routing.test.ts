import { expect, it } from 'vitest';
import { parseTrackerModelStatus } from '../src/utils/agents-providers/parseTrackerModelStatus';
import { pickTrackerModel } from '../src/utils/agents-providers/pickTrackerModel';
import { redirectTrackerRung } from '../src/utils/agents-providers/redirectTrackerRung';
import { retryTrackerModel } from '../src/utils/agents-providers/retryTrackerModel';

const taskTable = parseTrackerModelStatus(
	"## SOL REVIEWS EMBER'S WORK (Daniel 11 Dec 2026 15:5x Europe/Lisbon; CURRENT)\n\n" +
		'## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (Daniel 11 Dec 2026 09:4x Europe/Lisbon; CURRENT, top rule)\n\n' +
		'## DEFAULT = GEMINI 4 NEON (old)'
);
const options = {
	taskTable,
	allowanceOrder: { partner: true, claude: true, codex: true, gemini: true }
};
const ember = { cli: 'muse', model: 'muse-ember-1.1', effort: 'max' };
const opus = { cli: 'claude', model: 'claude-opus-5-5', effort: 'medium' };

it.each([
	['Fix the README typo', ember],
	['Add an export column to the reports page', ember],
	['Investigate the root cause of a crash', opus],
	['Fix the Tracker launch queue', opus],
	['Fix OAuth credential refresh', opus],
	[
		'Open Chrome and check the settings in the browser',
		{ cli: 'codex', model: 'gpt-6.1-terra', effort: 'medium' }
	],
	['BuildFlexity: deploy the fix to staging', opus],
	['Fix deployment documentation', ember]
])('picks the current model for %s', (title, expected) => {
	expect(pickTrackerModel({ title }, options).rung).toMatchObject(expected);
});

it('keeps the existing model table when the Ember section is historical', () => {
	const table = parseTrackerModelStatus(
		'## DEFAULT = GEMINI 4 NEON\n\n## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (old)'
	);
	expect(table).toEqual({ defaultGemini: 'neon' });
});

it('honors an explicit model for ordinary work', () => {
	const model = 'gpt-6.2-sol:medium';
	expect(
		pickTrackerModel({ title: 'Update the README', model, explicit_model: model }, options).rung
			.model
	).toBe('gpt-6.2-sol');
});

it('keeps launches and retries for a deploy on Opus despite an Ember pin or queued pick', () => {
	const model = 'muse-ember-1.1:max';
	const item = {
		title: 'Deploy the service to dev',
		model,
		explicit_model: model,
		task_type: 'simple'
	};
	expect(pickTrackerModel(item, options).rung).toMatchObject(opus);
	expect(redirectTrackerRung(item, ember, options)?.rung).toMatchObject(opus);
	expect(retryTrackerModel(item, { ...ember, rung: 'ember' }, options)).toMatchObject(opus);
});

it('keeps Ember off a deploy when the active policy file is absent', () => {
	const item = { title: 'Release notes', brief: '- Deploy to staging', model: 'ember' };
	expect(pickTrackerModel(item).rung).toMatchObject(opus);
	expect(redirectTrackerRung({ ...item, model: undefined }, ember, {})?.rung).toMatchObject(opus);
});

it('starts the next attempt on Opus after Ember fails', () => {
	const item = { title: 'Fix the README typo' };
	const run = { ...ember, rung: 'ember' };
	expect(retryTrackerModel(item, run, options)).toMatchObject(opus);
	expect(
		pickTrackerModel(item, { ...options, evidence: { failed: [run], incidents: [] } }).rung
	).toMatchObject(opus);
});

it('parses Ember as a native provider with max reasoning', () => {
	expect(
		pickTrackerModel({ title: 'Update the README', model: 'muse-ember-1.1:max' }).rung
	).toMatchObject(ember);
});
