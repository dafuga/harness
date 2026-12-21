import { expect, test, vi } from 'vitest';
import {
	proposeStyles,
	applyStyles
} from '../src/commands/development-tooling/build-command/existingUiStyles';
import { applyUsableStyles } from '../src/commands/development-tooling/build-command/UIBuildFactory/existingUiUsableStyles';
const css = '.task { gap: 8px; color: #fff; }';
test('refinement only alters existing presentation values, never source or wiring', () => {
	const files = new Map([['tasks.css', css]]);
	const edit = {
		file: 'tasks.css',
		selector: '.task',
		property: 'gap',
		before: '8px',
		after: '10px'
	};
	expect(applyStyles(files, [edit]).get('tasks.css')).toBe(css.replace('8px', '10px'));
	for (const patch of [
		{ file: 'other.css' },
		{ selector: 'body' },
		{ property: 'display' },
		{ after: '0;display:none' },
		{ after: 'url(https://invalid)' },
		{ before: '7px' }
	]) {
		expect(() => applyStyles(files, [{ ...edit, ...patch }])).toThrow();
	}
	const svelte =
		'<script>const x = 1;</script>\n<div class="box">{x}</div>\n<style>\n.box { padding: 24px; }\n</style>\n';
	const svelteMap = new Map([['Box.svelte', svelte]]);
	expect(
		applyStyles(svelteMap, [
			{ file: 'Box.svelte', selector: '.box', property: 'padding', before: '24px', after: '16px' }
		]).get('Box.svelte')
	).toBe(svelte.replace('24px', '16px'));
});
test('one unusable edit does not discard the rest of the answer', () => {
	const source = '.task { gap: 8px; }\n.btn { color: red; }\n.btn { color: blue; }';
	const files = new Map([['tasks.css', source]]);
	const good = {
		file: 'tasks.css',
		selector: '.task',
		property: 'gap',
		before: '8px',
		after: '10px'
	};
	const repeated = { ...good, selector: '.btn', property: 'padding', before: '', after: '4px' };
	const hidden = { ...good, property: 'display', before: '', after: 'none' };
	const { changes, skipped } = applyUsableStyles(files, [repeated, good, hidden]);
	expect(changes).toEqual([['tasks.css', source.replace('8px', '10px')]]);
	expect(skipped).toHaveLength(2);
	expect(skipped[0]).toContain('ambiguous selector: .btn');
	expect(files.get('tasks.css')).toBe(source);
	expect(applyUsableStyles(files, [repeated]).changes).toEqual([]);
});
test('only a launch failure retries the existing UI build with Helium', async () => {
	const call = vi
		.fn()
		.mockRejectedValueOnce(Object.assign(Error('no verified model'), { code: 'E_MODEL_EXEC' }))
		.mockResolvedValueOnce({ model: 'gemini-helium-high', data: { edits: [] } });
	expect((await proposeStyles(call, 'measurements')).model).toBe('gemini-helium-high');
	expect(call.mock.calls.map(([r]) => r.model)).toEqual(['muse-ember-1.1', 'gemini-helium']);
	const rejected = vi
		.fn()
		.mockRejectedValue(Object.assign(Error('wiring'), { code: 'INVALID_BUILD_REQUEST' }));
	await expect(proposeStyles(rejected, 'bad')).rejects.toThrow('wiring');
	expect(rejected).toHaveBeenCalledTimes(1);
});
test('validates existing Hub renderers and their imported styles against a real pinned plan', async () => {
	const { refineExistingPage } =
		await import('../src/commands/development-tooling/build-command/buildExistingUi');
	const fs = await import('node:fs');
	const { execFileSync } = await import('node:child_process');
	const { createHash } = await import('node:crypto');
	const dir = fs.mkdtempSync((await import('node:os')).tmpdir() + '/refine-');
	const planPath = 'output/build-plans/prototypes/harness-hub/plan.json';
	const bytes = fs.readFileSync(planPath);
	const pin = {
		item: 'fixture',
		planPath,
		planSha256: createHash('sha256').update(bytes).digest('hex'),
		planCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
		approvedPlan: JSON.parse(bytes.toString()),
		parts: ['TasksPage'],
		styles: ['packages/hub/src/components/shared-primitives/tasks.css'],
		measurements: [
			{
				part: 'TasksPage',
				state: 'default',
				viewport: 'phone',
				match: 80,
				expected: [390, 844],
				actual: [390, 844]
			}
		]
	};
	const run = (patch: object) => {
		fs.writeFileSync(dir + '/pin.json', JSON.stringify({ ...pin, ...patch }));
		return refineExistingPage('HarnessHub', {
			inputs: dir + '/pin.json',
			publish: false,
			dryRun: true
		});
	};
	try {
		await expect(run({})).resolves.toMatchObject({ status: 'preview', measurements: 1 });
		const proposal = ['packages/hub/src/components/projects-sessions/TasksPage.svelte'];
		await expect(run({ proposal, styles: [] })).resolves.toMatchObject({
			status: 'preview',
			proposal
		});
		await expect(run({ proposal })).rejects.toThrow(/separately/);
		await expect(
			run({ proposal: ['packages/hub/src/Elsewhere.svelte'], styles: [] })
		).rejects.toThrow(/Unbound/);
		await expect(run({ planCommit: '0'.repeat(40) })).rejects.toThrow(/HEAD/);
		await expect(run({ styles: ['packages/hub/src/elsewhere.css'] })).rejects.toThrow(/Unbound/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('proposed component replacements are review-only and reject stale or ambiguous ranges', async () => {
	const { reviewChanges } =
		await import('../src/commands/development-tooling/build-command/existingUiProposal');
	const sources = new Map([['Card.svelte', 'a\nb\nc\n']]);
	const change = { file: 'Card.svelte', start: 2, end: 2, text: 'updated' };
	expect(reviewChanges(sources, [change])[0]?.source).toBe('a\nupdated\nc\n');
	expect(sources.get('Card.svelte')).toBe('a\nb\nc\n');
	for (const edits of [
		[change, change],
		[{ ...change, file: '../outside' }],
		[{ ...change, end: 10 }],
		[{ ...change, start: 0 }]
	])
		expect(() => reviewChanges(sources, edits)).toThrow();
});
