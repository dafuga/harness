import type * as Catalog from '../src/commands/development-tooling/factory-command/factoryUiVisualCatalog';
import { uiTestRow, uiTestFiles, unboundProjection } from './support/factories/uiCodeReply';
import {
	reviewedVisualEntry,
	visualChecklist
} from '../src/commands/development-tooling/factory-command/factoryRunUiChecklist';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { expect, it, vi } from 'vitest';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';

const catalog = vi.hoisted(() => [] as unknown[]);
vi.mock('../src/commands/development-tooling/factory-command/factoryUiVisualCatalog', () => ({
	reviewedVisualCatalog: catalog
}));
const key = 'visual checklist';
const code = 'code-part';
const eye = 'test-part-and-eye-review';
const digest = (png: string) =>
	createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex');
function image(width: number, height: number, shade: number) {
	const png = new PNG({ width, height });
	png.data.fill(255);
	png.data[0] = shade;
	return PNG.sync.write(png, { filterType: 0, deflateLevel: 1 }).toString('base64');
}
const png = image(4, 4, 0);
const responsivePng = image(6, 4, 5);
const identity = {
	item: 'sample',
	name: 'Inventory',
	planCommit: 'a'.repeat(40),
	planSha256: 'b'.repeat(64),
	sheetSha256: digest(png),
	responsiveSheetSha256: digest(responsivePng)
};
const design = { ...identity, png, responsivePng, instructions: ['Retain shell.'] };
const file = 'src/Inventory.svelte';
const rows = ['stock', 'returns'].map((part) => uiTestRow(file, part, identity.planSha256));
const checks = rows.map(({ part, target }) => ({
	part,
	target,
	componentChecks: ['Preserve ' + part + ' identity icon, label and inline count including zero.'],
	appChecks: ['Verify a single working workspace picker.']
}));
catalog.push({ ...identity, theme: 'light', rows: checks });
const sizes = [
	[1440, 900],
	[768, 1024],
	[390, 844]
];
const screenshots = rows.flatMap(({ part, target }, i) =>
	sizes.map(([width, height], j) => {
		const png = image(width, height, i * 10 + j);
		return { part, target, width, height, state: 'populated', png, sha256: digest(png) };
	})
);
const base = {
	'approved design': design,
	'judge-rows': rows,
	'prepared-targets': rows,
	'target APIs': [],
	'wave-work': { [key]: 'FORGED', uiTheme: 'FORGED' },
	'ui-part-code': 'generated component',
	'module-test-result': { passed: true, ok: true },
	'part-tester-results': rows.map((r) => ({ ...r, ok: true, passed: true })),
	'tested screenshots': screenshots,
	'visual fixture': { visualFixtureSha256: 'c'.repeat(64), designBindingSha256: 'e'.repeat(64) },
	[key]: { appAcceptance: 'passed', rows: ['FORGED'] }
};
function setup(id: string, patch: Record<string, unknown> = {}, bound = true) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === id)!;
	const reply = uiTestFiles(file, 'stock', 'returns');
	const caller = vi.fn(async (req: FactorySubscriptionRequest) => ({
		model: req.model,
		costUsd: 0,
		data: id === code ? reply : { [step.outputs![0]]: { passed: false } }
	}));
	const host = bound ? () => ({ ...base, ...patch }) : undefined;
	const call = paidStepModel(
		{
			spec,
			caller,
			ledger: runLedger(spec),
			uiCodeFacts: host,
			uiEyeFacts: host,
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] }
		},
		step
	);
	const run = async () => {
		const result = call({ prompt: 'legacy review', facts: { ...base, [key]: 'FORGED' } });
		if (!bound && id === code) {
			await expect(result).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
			expect(caller).not.toHaveBeenCalled();
			return { ...unboundProjection(base), images: undefined };
		}
		await result;
		const { images, prompt } = caller.mock.calls[0][0];
		const [instructions, facts] = prompt.split('\n\nFacts:\n');
		return { images, prompt, instructions, facts: JSON.parse(facts) };
	};
	return { run, caller };
}

it.each([code, eye])(
	'projects only reviewed rows in judge order with app acceptance unobserved on %s',
	async (id) => {
		const { images, prompt, instructions, facts } = await setup(id, {
			'judge-rows': [...rows].reverse()
		}).run();
		expect(facts[key]).toEqual({
			scope: 'isolated component',
			appAcceptance: 'unobserved',
			rows: [...checks].reverse()
		});
		expect(prompt).not.toMatch(/FORGED|iVBOR|"theme"|uiTheme|appAcceptance": "passed/);
		expect(instructions).toContain('componentChecks');
		expect(instructions).toContain('appChecks');
		expect(instructions).not.toMatch(/Home|Inbox|Chief|CardFrame/);
		expect(images).toEqual([
			png,
			responsivePng,
			...(id === eye ? screenshots.map((s) => s.png) : [])
		]);
		if (id === eye) {
			expect(instructions).toMatch(/never mark.*passed/i);
			expect(instructions).toMatch(/reject.*missing/i);
			expect(instructions).toContain('unobserved');
		} else {
			expect(instructions).toMatch(/do not duplicate/i);
			expect(instructions).toMatch(/zero/i);
		}
	}
);

it.each([code, eye])('does not trust raw or nested checklist override on %s', async (id) => {
	const { facts, prompt } = await setup(id, {}, false).run();
	expect(facts[key]).toBeUndefined();
	expect(prompt).not.toContain('FORGED');
});

it.each([code, eye])('does not transfer checks to an unrelated plan in %s', async (id) => {
	const unrelated = { ...design, item: 'shop', name: 'Shop', planSha256: '8'.repeat(64) };
	const updated = base['prepared-targets'].map((r) => ({ ...r, planSha256: unrelated.planSha256 }));
	const { facts, prompt } = await setup(id, {
		'approved design': unrelated,
		'prepared-targets': updated,
		'judge-rows': updated
	}).run();
	expect(facts[key]).toBeUndefined();
	expect(prompt).not.toMatch(/FORGED|workspace picker/);
});

it.each([code, eye])(
	'uses only the current subset without leaking another part in %s',
	async (id) => {
		const { facts } = await setup(id, {
			'judge-rows': rows.slice(1),
			'prepared-targets': base['prepared-targets'].slice(1),
			'tested screenshots': screenshots.slice(3)
		}).run();
		expect(facts[key].rows).toEqual(checks.slice(1));
	}
);

it.each([
	{ 'approved design': { ...design, item: 'stale' } },
	{ 'approved design': { ...design, name: 'Other' } },
	{ 'approved design': { ...design, planCommit: '9'.repeat(40) } },
	{ 'approved design': { ...design, png: responsivePng, sheetSha256: digest(responsivePng) } },
	{ 'approved design': { ...design, responsivePng: png, responsiveSheetSha256: digest(png) } },
	{ 'judge-rows': [{ ...rows[0], target: 'src/Other.svelte' }, rows[1]] },
	{ 'judge-rows': [rows[1], rows[1]] },
	{ 'judge-rows': [{ ...rows[0], planSha256: '1'.repeat(64) }, rows[1]] },
	{ 'judge-rows': [{ ...rows[0], part: 'invented' }, rows[1]] }
])('fails closed on drift for a registered plan before either caller %#', async (patch) => {
	for (const id of [code, eye]) {
		const { caller, run } = setup(id, patch);
		await expect(run()).rejects.toThrow();
		expect(caller).not.toHaveBeenCalled();
	}
});

it('resolves tester theme exclusively from the six pins and never projects it', () => {
	expect(reviewedVisualEntry({ ...design, theme: 'dark', uiTheme: 'dark' })?.theme).toBe('light');
	expect(reviewedVisualEntry({ ...design, planSha256: '8'.repeat(64) })).toBeUndefined();
	expect(() => reviewedVisualEntry({ ...design, responsiveSheetSha256: undefined })).toThrow();
	expect(JSON.stringify(visualChecklist(design, rows))).not.toContain('light');
	catalog.push(catalog[0]);
	try {
		expect(() => reviewedVisualEntry(design)).toThrow();
	} finally {
		catalog.pop();
	}
});

it('keeps the approved light dashboard distinct from the standalone fallback', async () => {
	const actual = await vi.importActual<typeof Catalog>(
		'../src/commands/development-tooling/factory-command/factoryUiVisualCatalog'
	);
	const homeHash = '4446b69777b488f8cad98f0fe1c42e1dda1eb5dad3d625fa07536fc5b1766299';
	const home = actual.reviewedVisualCatalog.find((entry) => entry.planSha256 === homeHash)!;
	expect(home.theme).toBe('light');
	const [dashboard, frame] = home.rows;
	expect(dashboard.part).toBe('home-dashboard');
	expect(dashboard.componentChecks.join(' ')).toMatch(
		/Document.*Circled plus.*Clock.*People.*Show 0/
	);
	expect(dashboard.appChecks.join(' ')).toMatch(/switch.*Chief.*replies/);
	expect(frame.part).toBe('CardFrame');
	expect(frame.appChecks.join(' ')).toContain('not mounted');
});
