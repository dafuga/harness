import { uiTestRow, uiTestFiles, unboundProjection } from './support/factories/uiCodeReply';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readUiNavigation } from '../src/commands/development-tooling/factory-command/factoryRunUiNavigation';
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

const path = 'src/Inventory.svelte';
const second = 'src/Summary.svelte';
const target = { path, componentName: 'Inventory', blob: 'b'.repeat(40), props: [] };
const targets = [target, { ...target, path: second, componentName: 'Summary' }];
const link = { label: 'Inspect stock', href: '/?page=stock' };
const row = { path, links: [link], callbacks: [], shellControls: ['scope switch'] };
const empty = { path: second, links: [], callbacks: [], shellControls: [] };
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const design = {
	item: 'sample',
	name: 'Inventory',
	planCommit: 'c'.repeat(40),
	planSha256: 'd'.repeat(64),
	sheetSha256: createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex'),
	png,
	instructions: ['Retain the surrounding application.']
};

function capture(navigation: unknown, bind = true) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const caller = vi.fn(async (req: FactorySubscriptionRequest) => ({
		model: req.model,
		costUsd: 0,
		data: uiTestFiles(path, 'List')
	}));
	const work = {
		'wave-work': { order: ['List'] },
		'prepared-targets': [{ ...uiTestRow(path, 'List', design.planSha256), navigation: 'FORGED' }],
		'judge-rows': [uiTestRow(path, 'List', design.planSha256)]
	};
	const call = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			caller,
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
			uiCodeFacts: bind
				? () => ({ ...work, 'approved design': design, 'target APIs': targets, navigation })
				: undefined
		},
		step
	);
	const run = async () => {
		const raw = { ...work, navigation: 'FORGED' };
		const result = call({ prompt: 'untrusted', facts: raw });
		if (!bind) {
			await expect(result).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
			expect(caller).not.toHaveBeenCalled();
			return { ...unboundProjection(raw), images: undefined };
		}
		await result;
		const { prompt, images } = caller.mock.calls[0][0];
		const [instructions, serialized] = prompt.split('\n\nFacts:\n');
		return { prompt, images, instructions, facts: JSON.parse(serialized) };
	};
	return { run, caller };
}

it('projects only host-bound links per target and retains the design attachment', async () => {
	const { prompt, images, instructions, facts } = await capture([row, empty]).run();
	expect(facts.navigation).toEqual([row, empty]);
	expect(images).toEqual([png]);
	expect(prompt).not.toContain('FORGED');
	expect(instructions).toMatch(/direct literal href/i);
	expect(instructions).toMatch(/no programmatic navigation/i);
	expect(instructions).toMatch(/shellControls/);
	expect(instructions).toMatch(/callbacks/);
	expect(instructions).toMatch(/no links/i);
	expect(instructions).not.toMatch(/Open inbox|view=needs-you|onOpenInbox/);
});

it.each([true, false])(
	'keeps untrusted navigation out without bound rows (bind=%s)',
	async (bind) => {
		const { facts, prompt } = await capture(undefined, bind).run();
		expect(facts.navigation).toBeUndefined();
		expect(prompt).not.toContain('FORGED');
	}
);

it.each([
	['missing target', [row]],
	['duplicate target', [row, row]],
	['wrong target', [{ ...row, path: 'src/Other.svelte' }, empty]],
	['guessed callback', [{ ...row, callbacks: ['onOpenInbox'] }, empty]],
	['extra source', [{ ...row, source: 'RAW' }, empty]],
	['private props', [{ ...row, links: [{ ...link, props: {} }] }, empty]],
	['unknown shape', null],
	['empty list', []],
	...[
		'javascript:alert(1)',
		'//example.com',
		'/../etc',
		'/a%2fb',
		'/Users/me/private',
		'/tmp/source',
		'/#',
		'/a?token=abcd&x=',
		'/bad\\path'
	].map((href) => [href, [{ ...row, links: [{ ...link, href }] }, empty]])
])('refuses %s before invoking the caller', async (_, navigation) => {
	const { run, caller } = capture(navigation);
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});

// Substitute reviewed data only. The reader runs real Git against a private repository.
vi.mock('../src/commands/development-tooling/factory-command/factoryUiNavigationContracts', () => ({
	navigationContracts: [
		{
			path: 'src/Inventory.svelte',
			sources: {
				'src/Inventory.svelte': '32e8bc30f4de107e0bb171846cf13e11e8179a7c',
				'src/route.txt': '81b1d9c769501723f210d1113cd22584241eeb32'
			},
			links: [{ label: 'Inspect stock', href: '/?page=stock' }],
			shellControls: ['scope switch']
		}
	]
}));

function repository() {
	const root = mkdtempSync(join(tmpdir(), 'ui-navigation-'));
	const git = (...args: string[]) =>
		execFileSync(
			'git',
			[
				'-c',
				'user.name=Synthetic',
				'-c',
				'user.email=test@example.invalid',
				'-c',
				'commit.gpgSign=false',
				...args
			],
			{ cwd: root, encoding: 'utf8' }
		).trim();
	git('init', '-q');
	mkdirSync(join(root, 'src'));
	const route = join(root, 'src/route.txt');
	writeFileSync(route, link.href);
	writeFileSync(join(root, path), '<section>Stock</section>');
	writeFileSync(join(root, second), '<span>Summary</span>');
	const commit = () => {
		git('add', 'src');
		git('commit', '-qm', 'fixture');
		return git('rev-parse', 'HEAD');
	};
	const pinned = commit();
	const apis = targets.map((api) => ({ ...api, blob: git('rev-parse', pinned + ':' + api.path) }));
	const read = (id = pinned, input: unknown = apis) => readUiNavigation(root, id, input);
	return { root, route, commit, read, pinned, apis };
}

it('reads only exact committed source grants and denies changed, spoofed or missing inputs', () => {
	const { root, route, commit, read, pinned, apis } = repository();
	try {
		writeFileSync(route, '/inbox');
		expect(read()).toEqual([row, empty]);
		expect(read(pinned, [])).toEqual([]);
		expect(read(pinned, [apis[1]])).toEqual([empty]);
		expect(() => read('HEAD')).toThrow(/verify navigation/);
		expect(() => read(pinned, [...apis, apis[0]])).toThrow(/verify navigation/);
		expect(() => read(pinned, [{ ...apis[0], blob: '0'.repeat(40) }])).toThrow(/verify navigation/);
		expect(() => read(pinned, [{ ...apis[0], path: 'src/Absent.svelte' }])).toThrow(
			/verify navigation/
		);
		expect(() => read(pinned, [{ ...apis[0], path: 'src/../Inventory.svelte' }])).toThrow(
			/verify navigation/
		);
		const changed = commit();
		expect(() => read(changed)).toThrow(/verify navigation/);
		expect(read()).toEqual([row, empty]);
		rmSync(route);
		const missing = commit();
		expect(() => read(missing)).toThrow(/verify navigation/);
		symlinkSync(link.href, route);
		const symlink = commit();
		expect(() => read(symlink)).toThrow(/verify navigation/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
