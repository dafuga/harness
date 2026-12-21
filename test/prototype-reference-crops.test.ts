import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { prototypeHtml } from '../src/commands/planning-collaboration/design-command/prototypeView';
import {
	revision,
	type PrototypeBundle
} from '../src/commands/planning-collaboration/design-command/prototypeSchema';
import { renderPrototypeReferenceCrops } from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropper';
import {
	readAndVerifyReferenceCrops,
	resolvePartReferenceCrops,
	sha256Hex
} from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { comparePngStrict } from '../src/commands/planning-collaboration/design-command/prototypeStrictCompare';

function solidPng(width: number, height: number, rgba: [number, number, number, number]): Buffer {
	const img = new PNG({ width, height });
	for (let i = 0; i < img.data.length; i += 4) {
		img.data[i] = rgba[0];
		img.data[i + 1] = rgba[1];
		img.data[i + 2] = rgba[2];
		img.data[i + 3] = rgba[3];
	}
	return PNG.sync.write(img);
}

function sampleBundle(): PrototypeBundle {
	const part = {
		name: 'TaskCard',
		responsibility: 'Show one task card',
		inputs: 'task',
		outputs: 'select',
		errors: 'Retry',
		reads: 'tasks',
		writes: 'none',
		recommendation: 'Reuse',
		sources: []
	};
	const data = {
		version: 1 as const,
		parent: null,
		model: 'gpt-6.1-terra',
		planner: 'muse-ember-1.1',
		changedPageIds: ['tasks'],
		design: {
			title: 'Harness Hub',
			pages: [
				{
					id: 'tasks',
					title: 'Tasks',
					subtitle: 'Active work',
					layout: 'board' as const,
					sections: [
						{
							title: 'Needs you',
							records: [
								{
									title: 'Ship reference crops',
									project: 'Harness',
									meta: 'Running',
									detail: 'Crop every page and component',
									action: 'Done'
								}
							]
						}
					]
				}
			]
		},
		plans: {
			tasks: {
				components: [part, { ...part, name: 'TaskBoard' }],
				app: [{ ...part, name: 'TasksFactory' }],
				server: [{ ...part, name: 'TasksServerFactory' }],
				evidence: []
			}
		}
	};
	return { ...data, revision: revision(data) };
}

test('prototype render contract emits stable data-part markers', () => {
	const html = prototypeHtml(sampleBundle());
	expect(html).toContain('data-part="AppShell"');
	expect(html).toContain('data-part="PageHeader"');
	expect(html).toContain('data-part="SearchWindow"');
	expect(html).toContain('data-part="ScopeSwitch"');
	expect(html).toContain('data-part="DetailPanel"');
	expect(html).toContain('tile.dataset.part=');
	expect(html).toContain('window.__harnessPrototype');
});

test('strict comparator fails closed on 1-pixel diffs and requires Daniel approval for tolerances', () => {
	const ref = solidPng(4, 4, [20, 20, 20, 255]);
	const same = solidPng(4, 4, [20, 20, 20, 255]);
	const shifted = solidPng(4, 4, [22, 20, 20, 255]);
	const cropId = 'component-TaskCard-default-desktop';
	const refSha = sha256Hex(ref);

	expect(comparePngStrict(same, ref, { cropId }).passed).toBe(true);
	const strictFail = comparePngStrict(shifted, ref, { cropId });
	expect(strictFail.passed).toBe(false);
	expect(strictFail.maxChannelDiff).toBe(2);

	const agentApproval = {
		cropId,
		cropSha256: refSha,
		approvedBy: 'agent',
		approvedAt: '2026-12-21T08:30:00Z',
		approvalItem: '2varxk',
		reason: 'anti-aliasing',
		maxChannelDiff: 3,
		maxDiffPixelRatio: 1
	};
	expect(() =>
		comparePngStrict(shifted, ref, { cropId, toleranceApproval: agentApproval })
	).toThrow(/manual approval by Daniel/i);

	const danielApproval = { ...agentApproval, approvedBy: 'daniel' };
	const allowed = comparePngStrict(shifted, ref, { cropId, toleranceApproval: danielApproval });
	expect(allowed.passed).toBe(true);
	expect(allowed.match).toBe(100);
	expect(allowed.toleranceApplied).toBe(true);
	expect(allowed.approvedBy).toBe('daniel');
});

test('headless plan cropper rejects unapproved prototypes and crops approved bundles with verified hashes', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'proto-crops-'));
	try {
		const bundlePath = join(dir, 'prototype.json');
		writeFileSync(bundlePath, JSON.stringify(sampleBundle(), null, 2));
		await expect(
			renderPrototypeReferenceCrops({
				root: dir,
				source: bundlePath,
				outDir: join(dir, 'plan-unapproved'),
				approval: { status: 'unapproved' }
			})
		).rejects.toThrow(/approved/i);

		const outDir = join(dir, 'plan-approved');
		const rendered = await renderPrototypeReferenceCrops({
			root: dir,
			source: bundlePath,
			outDir,
			statesFilter: ['default', 'empty'],
			approval: {
				status: 'approved',
				approvedBy: 'daniel',
				approvedAt: '2026-12-21T08:30:00Z',
				trackerItem: '2varxk'
			}
		});
		const verified = readAndVerifyReferenceCrops(outDir, {
			requireApproved: true,
			verifyFiles: true
		});
		expect(verified.manifestSha256).toBe(rendered.manifest.manifestSha256);
		expect(verified.crops['page-TasksPage-default-phone']).toBeDefined();
		expect(verified.crops['page-TasksPage-default-desktop']).toBeDefined();
		expect(verified.crops['component-TaskCard-default-phone']?.crop.method).toBe('data-part');
		expect(verified.crops['component-TaskCard-default-desktop']?.crop.method).toBe('data-part');

		const plan = JSON.parse(readFileSync(rendered.planPath, 'utf8'));
		const taskCard = plan.shared.find((c: { name: string }) => c.name === 'TaskCard');
		expect(taskCard.referenceCrops).toEqual(resolvePartReferenceCrops(verified, 'TaskCard'));

		const cropFile = join(outDir, verified.crops['component-TaskCard-default-desktop'].file);
		writeFileSync(cropFile, Buffer.from('corrupt'));
		expect(() => readAndVerifyReferenceCrops(outDir, { verifyFiles: true })).toThrow(/SHA256/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 60_000);

test('comparison removes design tools from layout but preserves explicitly public content', async () => {
	const { comparisonCss } =
		await import('../src/commands/planning-collaboration/design-command/prototypeComparisonMode');
	const { chromium } = await import('@playwright/test');
	const browser = await chromium.launch();
	try {
		for (const width of [390, 1440]) {
			const page = await browser.newPage({ viewport: { width, height: 844 } });
			await page.setContent(
				'<body style="margin:0"><div data-design-only><div data-part="Inspector">Tools</div></div><section class="made" aria-label="How this page is made">Design</section><div data-design-only="false">Tasks</div>'
			);
			await page.addStyleTag({ content: comparisonCss });
			expect(await page.locator('[data-part]').boundingBox()).toBeNull();
			expect((await page.getByText('Tasks').boundingBox())?.y).toBe(0);
			await page.close();
		}
	} finally {
		await browser.close();
	}
});

test('the Hub plan resolves ambiguous Tasks adapters to their renderer only for the Hub', async () => {
	const { prototypeRendererPath } =
		await import('../src/commands/planning-collaboration/design-command/prototypePlanArtifacts');
	for (const name of ['PageHeader', 'TaskCard', 'ScopeSwitch']) {
		const path = prototypeRendererPath('Mkdmryjnj1QL6DHTYBZ91L', name)!;
		expect(
			readFileSync('packages/hub/src/components/shared-primitives/' + name + '.svelte', 'utf8')
		).toContain(path.replace('packages/reports/src/', '$reports/'));
		expect(prototypeRendererPath('another', name)).toBeUndefined();
	}
});
