import { expect, it } from 'vitest';
import { parseTrackerModelStatus } from '../src/utils/agents-providers/parseTrackerModelStatus';
import { pickTrackerModel } from '../src/utils/agents-providers/pickTrackerModel';
import { redirectTrackerRung } from '../src/utils/agents-providers/redirectTrackerRung';
import { retryTrackerModel } from '../src/utils/agents-providers/retryTrackerModel';

const astra = { cli: 'codex', model: 'gpt-6.3-astra', effort: 'medium' };
const current = {
	taskTable: parseTrackerModelStatus(
		'## EVERY SESSION ON ASTRA MEDIUM, EXCEPT CHIEF OF STAFF (Daniel 14 Dec; CURRENT, top rule)\n' +
			'## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (Daniel 11 Dec; CURRENT, top rule)\n' +
			'- Map escape keywords: security, deployment'
	)
};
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
const terra = { cli: 'codex', model: 'gpt-6.1-terra', effort: 'medium' };
const taskTypes = 'default,simple,deploy,design,coordinator,computer-use,hard,module-job'.split(
	','
);

it.each([
	['Fix the README typo', ember],
	['Add an export column to the reports page', ember],
	['Investigate the root cause of a crash', opus],
	['Fix the Tracker launch queue', opus],
	['Fix OAuth credential refresh', opus],
	['Open Chrome and check the settings in the browser', terra],
	['BuildFlexity: deploy the fix to staging', opus],
	['Fix deployment documentation', ember]
])('picks the current model for %s', (title, expected) => {
	expect(pickTrackerModel({ title }, options).rung).toMatchObject(expected);
	expect(pickTrackerModel({ title }, current).rung).toMatchObject(astra);
	expect(redirectTrackerRung({ title }, ember, current)?.rung).toMatchObject(astra);
	expect(retryTrackerModel({ title }, { ...opus, rung: 'opus' }, current)).toMatchObject(astra);
});

it('keeps the existing model table when the Ember section is historical', () => {
	const table = parseTrackerModelStatus(
		'## DEFAULT = GEMINI 4 NEON\n\n## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (old)'
	);
	expect(table).toEqual({ defaultGemini: 'neon' });
});

it('honors an explicit model for ordinary work', () => {
	for (const task_type of taskTypes) {
		const item = { title: 'harness#22: Check results', task_type, model: 'ember' };
		expect(pickTrackerModel(item, current).rung).toMatchObject(astra);
	}
	for (const model of ['gpt-6.3-astra:medium', 'gpt-6.2-sol:high', 'opus:medium']) {
		const item = { title: 'Deploy to staging', model, explicit_model: model };
		const picked = pickTrackerModel(item, current);
		expect(picked.rung.pinned).toBe(true);
		expect(picked.rung.model).toBe(model === 'opus:medium' ? opus.model : model.split(':')[0]);
		expect(redirectTrackerRung(item, ember, current)?.rung).toEqual(picked.rung);
		expect(retryTrackerModel(item, { ...ember, rung: 'ember' }, current)).toEqual(picked.rung);
	}
	const title = 'pay down audit:root baseline (320)';
	const notes = 'Hotspots: test 27, other src 26, specification 24, scripts 11, deploy 3.';
	for (const model of ['gpt-6.3-astra:medium', 'gemini-4-neon:medium', 'gpt-6.2-sol:medium']) {
		const item = { title, notes, model, explicit_model: model };
		const rung = { model: model.split(':')[0], effort: 'medium', pinned: true };
		expect(pickTrackerModel(item, options)).toMatchObject({ rung, taskType: 'default' });
		expect(redirectTrackerRung(item, opus, options)?.rung).toMatchObject(rung);
		expect(retryTrackerModel(item, { ...opus, rung: 'opus' }, options)).toMatchObject(rung);
	}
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
	for (const pin of [model, 'haiku', 'claude-haiku-5-5:high']) {
		const deploy = { ...item, model: pin, explicit_model: pin };
		expect(pickTrackerModel(deploy, current)).toMatchObject({ rung: astra, taskType: 'deploy' });
		expect(retryTrackerModel(deploy, { ...ember, rung: 'ember' }, current)).toMatchObject(astra);
	}
	expect(retryTrackerModel(item, { ...ember, rung: 'ember' }, options)).toMatchObject(opus);
});

it('keeps Ember off a deploy when the active policy file is absent', () => {
	const item = { title: 'Release notes', brief: 'Check build 2, deploy 3 to staging', model: 'ember' };
	expect(pickTrackerModel(item).rung).toMatchObject(opus);
	expect(redirectTrackerRung({ ...item, model: undefined }, ember, {})?.rung).toMatchObject(opus);
});

it('starts the next attempt on Opus after Ember fails, honors explicit --model, and ignores abandoned runs', () => {
	const item = { title: 'Fix the README typo' };
	const run = { ...ember, rung: 'ember', outcome: 'failed' };
	const failed = { ...options, evidence: { failed: [run], incidents: [] } };
	expect(retryTrackerModel(item, run, options)).toMatchObject(opus);
	expect(pickTrackerModel(item, failed).rung).toMatchObject(opus);
	const explicit = { ...item, model: 'ember', explicit_model: 'ember' };
	expect(pickTrackerModel(explicit, failed).rung).toMatchObject(ember);
	expect(retryTrackerModel(explicit, run, failed)).toMatchObject(ember);
	const abandoned = { ...ember, rung: 'ember', outcome: 'abandoned', lost: true };
	const abandonedEvidence = { ...options, evidence: { failed: [abandoned], incidents: [] } };
	expect(pickTrackerModel(item, abandonedEvidence).rung).toMatchObject(ember);
	expect(retryTrackerModel(item, abandoned, abandonedEvidence)).toMatchObject(ember);
	const mapAbandoned = { ...mapOptions, evidence: { failed: [abandoned], incidents: [] } };
	expect(pickTrackerModel({ title: 'harness#1503: Fix typo' }, mapAbandoned).rung).toMatchObject(
		ember
	);
});

it('parses Ember as a native provider with max reasoning', () => {
	const item = { title: 'Update the README', model: 'muse-ember-1.1:max' };
	expect(pickTrackerModel(item).rung).toMatchObject(ember);
});

const mapOptions = {
	...options,
	taskTable: parseTrackerModelStatus(
		'## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (CURRENT)\n' +
			'- Map escape keywords: security, secrets, vault, credentials, keys, launcher, launch queue, dispatch queue, landing queue, landing code, tracker core, watchdog, deploy, deployment, attestation, multi-session, live-device, production, real clock and budgets, card entry, outside action, CoS alerts, Nudge pilot, Nudge talks-to-Mom\n'
	)
};
const sol = { cli: 'codex', model: 'gpt-6.2-sol', effort: 'medium' };

// Chief of Staff's December 11 sample, with the original GitHub issue titles.
it.each([
	[1503, 'Run the official harness-audit and prompt-audit and diff with the table'],
	[1467, 'Show factory step status: harness optimize factory'],
	[1456, 'Gemini Decisions trial 2: tracker model+effort pick side-by-side vs model-status rules'],
	[1434, 'Land backlog batch 1: Tracker clean/recent PRs (13 PRs)'],
	[
		1332,
		'Preserve designProductRules in split outlines, strip inline modal sections from overview pages, and lock Hub shell page canvas background'
	],
	[1299, 'Prepare open app design reviews as Needs-you cards for Daniel'],
	[1114, 'Reconcile daily X digest (harness x-digest) with the new X feed adapter'],
	[1096, 'Implement Telegram chat inbound watch adapter'],
	[1091, 'Build mock-mode inbound watch schema, CLI (tracker watch), and secret-safe redactor'],
	[981, "Build a factory's steps judged by the contract tester (harness build factory)"],
	[972, 'Wayfinder adapter links a map to its charting item']
])('starts ordinary sample #%i on Ember', (id, title) => {
	expect(pickTrackerModel({ title: `harness#${id}: ${title}` }, mapOptions)).toMatchObject({
		rung: ember,
		reason: expect.stringMatching(/^default Ember/)
	});
});

it.each([
	[1496, 'Show sessions the real clock and budgets', 'real clock and budgets'],
	[1310, 'Container browser viewer nav controls and private takeover for card entry', 'card entry'],
	[1305, 'iPhone Vault approval polling, APNs push delivery and saved-account picker', 'vault'],
	[
		1254,
		'Guard every outside action a factory step takes, with grants, shared limits and an audit log',
		'outside action'
	],
	[
		1058,
		'Confidential checks & agent safety layer: Mac attestation verifier and Greymass SEV-SNP host',
		'attestation'
	],
	[
		1053,
		'Tracker launcher & watchdog reliability: dispatch timeouts, stall alerts, and pane delivery',
		'launcher'
	],
	[
		1073,
		'Route CoS alerts, digests, and Hub messages through provider-agnostic chiefChannel',
		'CoS alerts'
	],
	[986, 'Build Nudge pilot 3 end to end with no hand-fixing', 'Nudge pilot'],
	[
		1259,
		'Milestone 1: design, plan and build the Nudge talks-to-Mom factory in mock mode',
		'Nudge talks-to-Mom'
	]
])('starts hard sample #%i on Sol and names the matching rule', (id, title, rule) => {
	expect(pickTrackerModel({ title: `harness#${id}: ${title}` }, mapOptions)).toMatchObject({
		rung: sol,
		reason: `escaped: ${rule}`
	});
});

it('applies labels, declared gates, and model metadata to map work', () => {
	const pickMap = (item: Parameters<typeof pickTrackerModel>[0]) =>
		pickTrackerModel(item, mapOptions);
	const title = 'Update the policy docs';
	expect(pickMap({ title, notes: 'Labels: wayfinder:task, security' })).toMatchObject({
		rung: sol,
		reason: 'escaped: security'
	});
	expect(pickMap({ title: 'Merge PR #1234' }).rung).toMatchObject(ember);
	expect(
		pickMap({ title: 'harness#1234: Update the examples', brief: '**Model:** gemini' })
	).toMatchObject({
		rung: sol,
		reason: 'escaped: Model line'
	});
	expect(
		pickMap({ title: 'harness#1234: Update the examples', notes: 'Gate: live-device' })
	).toMatchObject({
		rung: sol,
		reason: 'escaped: live-device'
	});
	expect(pickMap({ title: 'harness#1234: Deploy to staging' })).toMatchObject({
		rung: sol,
		reason: 'escaped: deployment'
	});
});
