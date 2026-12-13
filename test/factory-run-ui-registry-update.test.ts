import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	hostOutsideAdapter,
	unwiredOutsideActions
} from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import {
	bindUiTestChild,
	uiTestChild
} from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import {
	bindUiRegistryChild,
	runBoundUiRegistryUpdate,
	uiRegistryEvidence
} from '../src/commands/development-tooling/factory-command/factoryRunUiRegistryUpdate';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

const item = 'UI-1042';
const branch = 'build/' + item;
const header = 'packages/reports/src/Panel.svelte';
const footer = 'src/Footer.svelte';
const planSha256 = 'a'.repeat(64);
const prepared = ['Header', 'Title', 'Footer'].map((part, i) => ({
	part,
	target: i === 2 ? footer : header,
	path: i === 2 ? footer : header,
	planSha256,
	componentName: i === 2 ? 'Footer' : 'Panel',
	content: 'Design instructions',
	sharedDependencies: []
}));
const parts = prepared.map((row) => row.part);
const files = [
	{
		path: header,
		content: '<section data-part="Header"><h2 data-part="Title">Welcome</h2></section>'
	},
	{ path: footer, content: '<footer data-part="Footer">Copyright</footer>' }
];
const code = ' ' + JSON.stringify({ files }) + '\n';
const codeSha256 = createHash('sha256').update(code).digest('hex');
const moduleResult = {
	ok: true,
	passed: true,
	status: 'passed',
	factory: 'ModuleUnitTestFactory',
	modes: ['mock'],
	costUsd: 0,
	paidCalls: 0,
	codeSha256,
	planSha256,
	paths: [header, footer],
	parts
};

function seedReceipt(repo: TemporaryRepo, from: string) {
	repo.git('switch', '-qc', branch);
	writeFileSync(
		join(repo.root, 'build.json'),
		JSON.stringify({
			item,
			branch,
			from,
			file: 'build.json',
			status: 'initial',
			mock: false,
			parts
		})
	);
	repo.git('add', '--', 'build.json');
	repo.git('commit', '-qm', 'receipt');
	repo.git('switch', '-q', 'main');
}

async function workspace(repo: TemporaryRepo, from: string) {
	const out = join(repo.root, 'out');
	for (const layer of ['designs/factories', 'output/built-factories']) {
		cpSync(join(layer, 'UIBuildFactory'), join(repo.root, layer, 'UIBuildFactory'), {
			recursive: true
		});
	}
	const specPath = join(repo.root, 'designs/factories/UIBuildFactory/factory.json');
	const spec = JSON.parse(readFileSync(specPath, 'utf8'));
	spec.flows = [{ name: 'registry', steps: ['run-module-unit-tests', 'land-wave'] }];
	writeFileSync(specPath, JSON.stringify(spec));
	seedReceipt(repo, from);
	const inputs = {
		item,
		planCommit: from,
		'ui-part-code': code,
		'prepared-targets': prepared,
		'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
		'part-review-result': {
			ok: true,
			passed: true,
			results: prepared.map((row) => ({
				part: row.part,
				target: row.path,
				testerPassed: true,
				eyeReviewPassed: true
			}))
		},
		'initial-receipt': {
			item,
			branch,
			from,
			file: 'build.json',
			status: 'initial',
			mock: false,
			parts
		}
	};
	return { out, inputs };
}

test('live land-wave persists verified hashes and completes landed-parts for TestFactory', async () => {
	await withTempRepo(async (repo) => {
		const { out, inputs } = await workspace(repo, 'b'.repeat(40));
		const host = hostOutsideAdapter(repo.root, out);
		const outputs: Record<string, unknown> = {};
		const receipt = await runFactory('UIBuildFactory', {
			root: repo.root,
			outDir: out,
			inputs,
			env: {},
			onStepOutput: (_id, values) => Object.assign(outputs, values),
			outsideAdapter: async (family, action, request) =>
				family === 'git' && action === 'push-branch'
					? { ok: true, branch: request.branch }
					: host(family, action, request)
		});
		expect(receipt.status, 'land-wave must pass').toBe('passed');
		expect(outputs['landed-parts']).toMatchObject({
			parts,
			target: header,
			paths: [header, footer],
			codeSha256,
			planSha256,
			updated: 3
		});
		const registry = JSON.parse(readFileSync(join(out, 'component-registry.json'), 'utf8'));
		expect(registry).toEqual({
			components: Object.fromEntries(
				prepared.map((row) => [
					row.part,
					{ part: row.part, path: row.path, planSha256, codeSha256, item }
				])
			),
			'landed-parts': parts
		});
		const bag = {
			...inputs,
			'module-test-result': outputs['module-test-result'],
			'landed-parts': outputs['landed-parts']
		};
		expect(() => uiTestChild(bag)).not.toThrow();
		expect(() =>
			bindUiTestChild({}, { factory: 'TestFactory', status: 'passed' }, bag)
		).not.toThrow();
	});
});

test('direct host registry:update refuses without runner proof and writes nothing', async () => {
	await withTempRepo(async (repo) => {
		seedReceipt(repo, 'b'.repeat(40));
		const host = hostOutsideAdapter(repo.root, join(repo.root, 'out'));
		for (const request of [{}, { parts }, { parts, item }]) {
			await expect(host('registry', 'update', request)).rejects.toMatchObject({
				code: 'E_ACTION_NOT_WIRED'
			});
		}
		expect(unwiredOutsideActions(['registry:update'])).toEqual([]);
		expect(existsSync(join(repo.root, 'out/component-registry.json'))).toBe(false);
		expect(repo.git('status', '--porcelain')).toBe('');
	});
});

test('bound handler refuses tampered parts, wrong code hash, and a mismatched receipt', async () => {
	await withTempRepo(async (repo) => {
		const out = join(repo.root, 'out');
		seedReceipt(repo, 'b'.repeat(40));
		const bag = {
			item,
			planCommit: 'b'.repeat(40),
			'ui-part-code': code,
			'prepared-targets': prepared,
			'module-test-result': moduleResult
		};
		const evidence = uiRegistryEvidence(bag);
		await expect(
			runBoundUiRegistryUpdate(
				repo.root,
				bindUiRegistryChild({ parts: ['Header'] }, evidence, bag),
				out
			)
		).rejects.toMatchObject({ code: 'E_BAD_ACTION_REQUEST' });
		let evidenceError: { code?: string } | undefined;
		try {
			uiRegistryEvidence({ ...bag, 'ui-part-code': 'tampered' });
		} catch (error) {
			evidenceError = error as { code?: string };
		}
		expect(evidenceError?.code).toBe('MODULE_UNIT_TESTS_FAILED');
		const wrongReceipt = uiRegistryEvidence({ ...bag, planCommit: 'c'.repeat(40) });
		await expect(
			runBoundUiRegistryUpdate(repo.root, bindUiRegistryChild({ parts }, wrongReceipt, bag), out)
		).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
		expect(existsSync(join(out, 'component-registry.json'))).toBe(false);
	});
});

test('bound handler refuses a missing build receipt', async () => {
	await withTempRepo(async (repo) => {
		const bag = {
			item,
			planCommit: 'b'.repeat(40),
			'ui-part-code': code,
			'prepared-targets': prepared,
			'module-test-result': moduleResult
		};
		const evidence = uiRegistryEvidence(bag);
		await expect(
			runBoundUiRegistryUpdate(
				repo.root,
				bindUiRegistryChild({ parts }, evidence, bag),
				join(repo.root, 'out')
			)
		).rejects.toMatchObject({ code: 'RECEIPT_NOT_FOUND' });
	});
});
