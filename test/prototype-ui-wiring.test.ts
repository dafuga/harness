import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import {
	generatePrototypePageWiring,
	writePrototypePageWiring
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/prototypeUiWiring';
import { writeWiredPlan } from '../src/commands/development-tooling/factory-command/UIPlanFactory/prototypePlanWiring';
import { readWiring } from '../src/commands/development-tooling/factory-command/uiWiringProof';
import { digest } from '../src/commands/development-tooling/factory-command/uiWiringRegistry';
import { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import type {
	LoadedWithBundle,
	ReferenceCropsManifest
} from '../src/commands/planning-collaboration/design-command/prototypeReferenceCrops.types';
import { withTempRepo } from './support/temporary';

function write(root: string, rel: string, content: string) {
	const file = join(root, rel);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, content);
}

function seedHomeFixture(root: string) {
	write(
		root,
		'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json',
		JSON.stringify({
			pages: {
				home: {
					name: 'Home',
					own: { a: ['HomeFactory'], s: ['HomeServerFactory'], c: ['NumberTile'] }
				}
			}
		})
	);
	write(
		root,
		'packages/reports/src/components/projects-sessions/hub-home/HomePage.svelte',
		'<section data-part="HomePage"></section>\n'
	);
	write(
		root,
		'designs/factories/HomeFactory/factory.json',
		JSON.stringify({
			name: 'HomeFactory',
			steps: [
				{
					id: 'read-overview-counts',
					inputs: ['live-overview-counts'],
					outputs: ['overview-counts']
				}
			]
		})
	);
	write(
		root,
		'output/built-factories/HomeFactory/steps/read-overview-counts/read-overview-counts.ts',
		'export async function executeReadOverviewCounts(input: Record<string, unknown>) { return { "overview-counts": input }; }\n'
	);
}

function sampleSource(root: string): LoadedWithBundle {
	return {
		kind: 'html',
		html: '<main data-part="HomePage"></main>',
		assetDir: root,
		sourcePath: 'index.html',
		artifact: 'demo-art',
		version: 'v1',
		sha256: 'a'.repeat(64)
	};
}

function sampleManifest(source: LoadedWithBundle): ReferenceCropsManifest {
	return {
		schemaVersion: 1,
		generatedAt: '2026-12-26T00:00:00Z',
		prototype: {
			artifact: source.artifact,
			version: source.version,
			sha256: source.sha256,
			sourcePath: source.sourcePath,
			markerContract: 'data-part-or-data-m'
		},
		approval: { status: 'approved', approvedBy: 'daniel', proofSha256: 'b'.repeat(64) },
		mockFixture: {
			source: 'prototype-inline-seed',
			sha256: source.sha256,
			fixedTime: '2026-12-21T10:30:00Z',
			timezoneId: 'UTC',
			locale: 'en-US',
			theme: 'dark'
		},
		viewports: {
			phone: { width: 390, height: 844, deviceScaleFactor: 1 },
			desktop: { width: 1440, height: 900, deviceScaleFactor: 1 }
		},
		crops: {
			'page-HomePage-default-desktop': {
				id: 'page-HomePage-default-desktop',
				kind: 'page',
				part: 'HomePage',
				page: 'home',
				state: 'default',
				viewport: 'desktop',
				file: 'reference-crops/page-HomePage-default-desktop.png',
				sha256: 'c'.repeat(64),
				bytes: 12,
				width: 1440,
				height: 900,
				crop: { x: 0, y: 0, width: 1440, height: 900, selector: 'viewport', method: 'viewport' }
			}
		},
		manifestSha256: 'd'.repeat(64)
	};
}

test('prototype plan pins page wiring and retains controls during layout extension', () =>
	withTempRepo((repo) => {
		seedHomeFixture(repo.root);
		const outDir = join(repo.root, 'output/build-plans/prototypes/demo-hub');
		mkdirSync(outDir, { recursive: true });
		const source = sampleSource(repo.root);
		const options = { root: repo.root, planName: 'DemoHub' };
		const planFile = writeWiredPlan(outDir, source, sampleManifest(source), {
			...options,
			controls: new Map([['HomePage', [{ selector: '#counts', field: 'overview-counts' }]]])
		});
		const sidecar = join(outDir, 'HomePage', 'ui-wiring.json');
		const parsed = wiring.parse(JSON.parse(readFileSync(sidecar, 'utf8')));
		const next = join(repo.root, 'extended');
		writeWiredPlan(next, source, sampleManifest(source), { ...options, layoutFrom: outDir });
		expect(JSON.parse(readFileSync(join(next, 'HomePage/ui-wiring.json'), 'utf8'))).toEqual(parsed);
		expect(parsed.issues).toEqual([]);
		expect(parsed.inventory.map((row) => row.selector)).toEqual(['#counts']);
		expect(parsed.target).toBe('DemoHub');
		expect(parsed.bindings.every((b) => b.moduleSha256 && b.definitionSha256)).toBe(true);

		repo.git('add', '-f', '.');
		repo.git('commit', '-qm', 'pin prototype plan and wiring');
		const planCommit = repo.git('rev-parse', 'HEAD');
		const planPath = 'output/build-plans/prototypes/demo-hub/plan.json';
		const planBytes = readFileSync(planFile, 'utf8');
		const baseRequest = {
			name: 'DemoHub',
			planPath,
			planCommit,
			planSha256: digest(planBytes),
			approvedPlan: JSON.parse(planBytes)
		};
		const explicit = {
			...baseRequest,
			wiringPath: 'output/build-plans/prototypes/demo-hub/HomePage/ui-wiring.json'
		};
		expect(readWiring(repo.root, explicit)).toEqual(parsed);
		expect(readWiring(repo.root, { ...baseRequest, parts: ['HomePage'] })).toEqual(parsed);
		expect(
			readWiring(repo.root, { ...baseRequest, 'prepared-targets': [{ part: 'HomePage' }] })
		).toEqual(parsed);
		for (const parts of [['MissingPage'], ['HomePage', 'OtherPage'], ['../HomePage']])
			expect(() => readWiring(repo.root, { ...baseRequest, parts })).toThrow();
	}));

test('missing binding or unbuilt factory is reported in issues, never guessed', () =>
	withTempRepo((repo) => {
		seedHomeFixture(repo.root);
		const withMissing = generatePrototypePageWiring({
			root: repo.root,
			target: 'DemoHub',
			pageName: 'HomePage',
			inventory: [
				{ tag: 'div', selector: '#counts', field: 'overview-counts', label: 'overview counts' },
				{ tag: 'button', selector: '#mystery', action: 'launch-rocket', label: 'Launch rocket' }
			]
		});
		expect(withMissing.bindings.map((b) => b.selector)).toEqual(['#counts']);
		expect(withMissing.issues.join(' ')).toContain('Unmapped action #mystery');

		const unknownPage = generatePrototypePageWiring({
			root: repo.root,
			target: 'DemoHub',
			pageName: 'UnknownPage',
			inventory: [{ tag: 'button', selector: '#go', action: 'go', label: 'Go' }]
		});
		expect(unknownPage.bindings).toEqual([]);
		expect(unknownPage.issues.join(' ')).toContain('No design factory list found for UnknownPage');

		rmSync(
			join(
				repo.root,
				'output/built-factories/HomeFactory/steps/read-overview-counts/read-overview-counts.ts'
			)
		);
		const { wiring: unbuilt } = writePrototypePageWiring(join(repo.root, 'out'), {
			root: repo.root,
			target: 'DemoHub',
			pageName: 'HomePage',
			inventory: [
				{ tag: 'div', selector: '#counts', field: 'overview-counts', label: 'overview counts' }
			]
		});
		expect(unbuilt.bindings).toEqual([]);
		expect(unbuilt.issues.join(' ')).toContain(
			'Unverified factory HomeFactory.read-overview-counts'
		);
	}));

test('every approved HarnessHub page has reproducible wiring against current factory owners', () => {
	const dir = 'output/build-plans/prototypes/harness-hub';
	const { name, sections } = JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8'));
	expect(sections.length).toBeGreaterThan(0);
	for (const { componentName: pageName } of sections) {
		const plan = generatePrototypePageWiring({ root: process.cwd(), target: name, pageName });
		expect(plan.issues, pageName).toEqual([]);
		expect(plan.bindings.length).toBeGreaterThan(0);
		expect(JSON.parse(readFileSync(join(dir, pageName, 'ui-wiring.json'), 'utf8'))).toEqual(plan);
	}
});
