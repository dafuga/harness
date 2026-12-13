import { expect, test } from 'vitest';
import {
	hubExplorerPart,
	hubExplorerParts
} from '../../src/routes/api/[...path]/hub-projection-service/hub-explorer-parts/hubExplorerLoad';
import { hubSource } from '../../src/utils/development-tooling/hubSource';
import { actor, commit, project, projectionFixture } from '../support/projectionFixture';

type Fixture = ReturnType<typeof projectionFixture>;
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

function addFactoryFiles(f: Fixture) {
	f.files.set(
		'designs/factories/HomeFactory/factory.json',
		encode({
			name: 'HomeFactory',
			summary: 'Home counts.',
			steps: [
				{
					id: 'load-value',
					summary: 'Derive value.',
					kind: 'code',
					inputs: ['hubHome'],
					outputs: ['value'],
					placement: 'server',
					mock: { mode: 'local-fake' }
				}
			],
			interface: {
				inputs: [{ name: 'hubHome', type: 'object' }],
				outputs: [{ name: 'value', type: 'string' }],
				errors: [{ code: 'MALFORMED_REQUEST', when: 'Bad input' }]
			}
		})
	);
	f.files.set('designs/factories/HomeFactory/approved.json', encode({ approved: true }));
	f.files.set(
		'designs/factories/BadFactory/factory.json',
		encode({ name: 'OtherFactory', summary: 'Mismatched.', steps: [] })
	);
	f.files.set(
		'output/built-factories/HomeFactory/receipt.json',
		encode({
			status: 'passed',
			steps: [
				{
					stepId: 'load-value',
					verdicts: [{ passed: true }],
					sample: { secret: 'RECEIPT SAMPLE MUST NOT LEAK' }
				}
			]
		})
	);
}

function addScenarioFiles(f: Fixture) {
	f.files.set(
		'specification/scenarios/home-check.json',
		encode({
			schemaVersion: 1,
			id: 'home-check',
			title: 'Home check',
			kind: 'headless',
			units: ['desktop.page.harness-path'],
			states: [{ id: 'ready', title: 'Ready', coverage: 'required' }],
			viewports: [{ id: 'desktop', width: 920, height: 560 }],
			tests: [
				{ id: 'home-check-ready', kind: 'unit', runner: 'vitest', target: 'test/home.test.ts' }
			],
			evidence: []
		})
	);
	f.files.set('specification/scenarios/corrupt.json', new TextEncoder().encode('{broken'));
}

test('loader reads factories, scenarios and receipts from the pinned tree only', async () => {
	const f = projectionFixture();
	addFactoryFiles(f);
	addScenarioFiles(f);
	const context = await hubSource({
		source: f.source,
		cache: f.cache,
		actor,
		project,
		ref: commit
	});
	const loaded = await hubExplorerParts(context, project.id);
	expect(loaded.factories.map((entry) => entry.id)).toEqual(['HomeFactory']);
	const detail = await hubExplorerPart(context, project.id, 'factories', 'HomeFactory');
	if (!('steps' in detail)) throw new Error('factory detail expected');
	expect(detail.steps[0]).toMatchObject({
		id: 'load-value',
		apiRequest: null,
		mockMode: 'local-fake'
	});
	expect(detail.approved).toBe(true);
	expect(detail.lastRun).toEqual({ status: 'passed', steps: [{ id: 'load-value', passed: true }] });
	expect(detail.interface.errors).toEqual(['MALFORMED_REQUEST']);
	expect(JSON.stringify(loaded)).not.toContain('RECEIPT SAMPLE');
	await expect(hubExplorerPart(context, project.id, 'pages', '../etc/passwd')).rejects.toThrow();
});
