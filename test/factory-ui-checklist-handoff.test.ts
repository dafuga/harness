import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { afterEach, expect, test, vi } from 'vitest';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { checkCalls, checklistProject } from './support/factories/uiBuildChecklist';
import { fakeBrowser } from './support/factories/uiBuildEye';
import { stubBundle } from './support/factories/uiBuildNewTarget';
import { publicUi } from './support/factories/uiPlanProject';
import * as tester from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import {
	buildEye,
	publicFields
} from '../src/commands/development-tooling/factory-command/uiBuildEye';

const catalog = vi.hoisted(() => [] as unknown[]);
vi.mock('../src/commands/development-tooling/factory-command/factoryUiVisualCatalog', () => ({
	reviewedVisualCatalog: catalog
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryPlanTable', () => ({
	shootSheetPng: async (
		_root: string,
		_html: string,
		size: number | { width: number; height: number },
		file: string
	) => {
		const viewport = typeof size === 'number' ? { width: size, height: 844 } : size;
		writeFileSync(file, PNG.sync.write(new PNG({ ...viewport, fill: true })));
	}
}));
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	hostname: () => 'harbor-mbp-2.local'
}));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch: async () => observeDocument() })
}));

const documents: string[] = [];
async function observeDocument() {
	const browser = fakeBrowser();
	const context = await browser.newContext();
	context.route.mockImplementation((_pattern, handler) =>
		handler({
			request: () => ({ url: () => 'https://candidate.invalid/' }),
			fulfill: ({ body }: { body: string }) => documents.push(body),
			abort: () => {
				throw Error('Missing component document');
			}
		})
	);
	return browser;
}

const repos = factoryRepos();
const original = process.exitCode;
const cwd = process.cwd();
afterEach(() => {
	process.exitCode = original;
	process.chdir(cwd);
	catalog.length = documents.length = 0;
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	repos.cleanup();
});

const identity = {
	item: 'sample',
	name: 'Cart',
	planCommit: 'a'.repeat(40),
	planSha256: 'b'.repeat(64),
	sheetSha256: 'c'.repeat(64),
	responsiveSheetSha256: 'd'.repeat(64)
};
function theme(patch: Record<string, string> = {}) {
	const design = {
		...identity,
		png: 'parts',
		responsivePng: 'responsive',
		instructions: [],
		...patch
	};
	return buildEye(cwd, design, undefined, {}).testerFields.uiTheme;
}
test('only a matching reviewed theme reaches the isolated tester', () => {
	expect(publicFields({ uiTheme: 'light', 'visual checklist': {}, item: 'sample' })).toEqual({
		item: 'sample'
	});
	expect(theme()).toBeUndefined();
	for (const value of ['light', 'dark']) {
		catalog.splice(0, catalog.length, { ...identity, theme: value, rows: [] });
		expect(theme()).toBe(value);
		expect(theme({ planSha256: 'e'.repeat(64) })).toBeUndefined();
	}
	catalog.push({ ...identity, rows: [] });
	expect(() => theme()).toThrow();
});
test.each(['item', 'name', 'planCommit', 'sheetSha256', 'responsiveSheetSha256'])(
	'refuses drift in %s on a registered plan',
	(key) => {
		catalog.push({ ...identity, theme: 'light', rows: [] });
		expect(() =>
			theme({ [key]: 'e'.repeat(identity[key as keyof typeof identity].length) })
		).toThrow(/checklist/);
	}
);

test('public build uses pinned Hub CSS and component-only checks, and stops on a failed eye verdict', async () => {
	const root = repos.make('ui-checklist-');
	const plan = await checklistProject(root);
	catalog.push({ ...plan.identity, theme: 'light', rows: [...plan.rows].reverse() });
	stubBundle();
	const spy = vi.spyOn(tester, 'runUiPartTester');
	const result = await publicUi('build', plan.args);
	const failure = result.steps.find((s: { status: string }) => s.status === 'failed');
	expect(failure, JSON.stringify(failure)).toMatchObject({
		stepId: 'test-part-and-eye-review',
		errorCode: 'PART_REVIEW_FAILED',
		error: expect.stringContaining('Eye review did not pass')
	});
	expect(spy.mock.calls.map(([, req]) => req.uiTheme)).toEqual(['light', 'light']);
	expect(documents).toHaveLength(2);
	expect(documents[0]).toContain('data-theme="light"');
	expect(documents[0]).toContain('<style data-hub-theme>');
	expect(documents[0]).toContain('--hx-color-background:#f2efe3');
	expect(documents[0]).toContain('--hx-font-family-body:Inter');
	expect(documents[0]).toContain('.from-list');
	expect(documents[0]).not.toMatch(/@import|NEVER EXECUTE|other-app/);
	expect(documents[1]).not.toContain('data-hub-theme');
	checkCalls(root, plan);
	const ref = 'refs/heads/build/testitem';
	expect(git(root, 'rev-parse', ref + '~')).toBe(plan.identity.planCommit);
	expect(git(root, 'rev-parse', ref)).toBe(git(root, '--git-dir=origin.git', 'rev-parse', ref));
	expect(git(root, 'diff', '--name-only', plan.identity.planCommit, ref)).toBe('build.json');
}, 30000);
