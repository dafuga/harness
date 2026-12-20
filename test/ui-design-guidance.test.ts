import { expect, test } from 'vitest';
import {
	uiDesignPatternRules,
	uiDesignRules
} from '../src/templates/development-tooling/uiDesignGuidance';

const rules = [
	'List cards never contain forms',
	'one-line option chips',
	'two to four columns on desktop and tablet',
	'one column at phone widths',
	'Other… tile opens a dialog',
	'Render explicit HTTP and HTTPS URLs',
	'rel="noopener noreferrer"',
	'bottom-right overlay on desktop',
	'A floating button never covers content or another control',
	'Absence is not failure',
	'Pickers use the shared list rows, never a native list box',
	'One composer: modes always read Comment · Ask · Plan · Change',
	'A gate page has one heading'
];

test('Emits the design rules into the shared UI design guidance', () => {
	for (const fragment of rules) {
		expect(uiDesignPatternRules.some((rule) => rule.includes(fragment))).toBe(true);
		expect(uiDesignRules()).toContain(fragment);
	}
});

import { prepareDesignStep } from '../src/commands/development-tooling/build-command/designSelfCheckShell';

const html =
	'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport"><title>Row</title></head><body>Review</body></html>';

function redraw(report: object, phone = html) {
	const step = {
		actions: {},
		fn: async (_input: Record<string, unknown>): Promise<unknown> => 'redrawn'
	};
	prepareDesignStep('UIDesignFactory', process.cwd(), 'redraw-problem-layouts', step);
	return step.fn({
		'page-name': 'ListRow',
		'self-check-report': report,
		'desktop-html': html,
		'tablet-html': html,
		'phone-html': phone,
		'desktop-artboard': 'desktop',
		'tablet-artboard': 'tablet',
		'phone-artboard': 'phone'
	});
}

test('keeps clean reviewed layouts verbatim without asking for a new document', async () => {
	expect(await redraw({ clean: true, issues: [] })).toEqual({
		'revised-artboards': [],
		'revised-html': html
	});
	await expect(redraw({ clean: true }, '<p>bad</p>')).rejects.toThrow('phone needs');
});

test('redraws unresolved and contradictory reviews', async () => {
	for (const report of [
		{},
		{ clean: false },
		{ clean: true, issues: ['overflow'] },
		{ clean: true, artboards: [{ status: 'failed', issues: ['overflow'] }] }
	]) {
		expect(await redraw(report)).toBe('redrawn');
	}
});

test.each(['desktop', 'tablet', 'phone'])('passes the actual design goal to %s', async (device) => {
	const goal = 'Show one question and two to four choices';
	const step = {
		actions: {},
		fn: async (_input: Record<string, unknown>, deps?: unknown) => {
			const { model } = deps as { model: (request: object) => Promise<unknown> };
			return model({ prompt: 'Draw a component', facts: {} });
		}
	};
	prepareDesignStep('UIDesignFactory', process.cwd(), 'draw-' + device + '-artboard', step);
	await step.fn(
		{ goal, 'page-name': 'ChoiceList' },
		{
			model: async ({ facts }: { facts: Record<string, unknown> }) => {
				expect(facts.goal).toBe(goal);
				return { [device + '-html']: html };
			}
		}
	);
});

import {
	frameDesign,
	loadSharedShell
} from '../src/commands/development-tooling/build-command/designSharedShell';

test('component text ink takes precedence over the shared background alias', () => {
	const shell = loadSharedShell(process.cwd(), { 'page-name': 'ListRow' })!;
	const css = '<style>:root{--ink:#f5f4f1}</style>';
	const page = frameDesign(shell, html.replace('</head>', css + '</head>'));
	expect(page.indexOf(shell.tokens)).toBeGreaterThan(0);
	expect(page.indexOf(shell.tokens)).toBeLessThan(page.indexOf(css));
});

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const sizes = [
	['desktop', 1440, 900],
	['tablet', 768, 1024],
	['phone', 390, 844]
] as const;

function checkReference(root: string, name: string, boards: string[]) {
	const step = {
		actions: {},
		fn: async (_input: Record<string, unknown>): Promise<unknown> => ({})
	};
	prepareDesignStep('UIDesignFactory', root, 'run-self-check', step);
	return step.fn({
		'page-name': name,
		goal: 'Match the approved Opus Harness Hub ' + name + ' exactly',
		...Object.fromEntries(
			sizes.flatMap(([key], i) => [
				[key + '-artboard', key],
				[key + '-html', boards[i]]
			])
		)
	});
}

test('approved prototype required even when Ember reports clean', async () => {
	await expect(
		checkReference(
			process.cwd(),
			'MissingApproval',
			sizes.map(() => html)
		)
	).rejects.toThrow(/approved prototype/i);
});

test.each(['HomePage', 'AppShell'])(
	'compares rendered %s against committed prototype on every device',
	async (name) => {
		const root = mkdtempSync(join(tmpdir(), 'design-check-'));
		try {
			const dir = join(root, 'designs', name);
			mkdirSync(dir, { recursive: true });
			const boards = sizes.map(([key]) => html.replace('Review', '<button>' + key + '</button>'));
			const artboards = sizes.map(([viewport, width, height], i) => {
				const path = 'designs/' + name + '/' + viewport + '.html';
				writeFileSync(join(root, path), boards[i]);
				return { viewport, width, height, path };
			});
			writeFileSync(
				join(dir, 'manifest.json'),
				JSON.stringify({ name, status: 'approved', artboards })
			);
			const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
			git('init', '-q');
			git('add', 'designs');
			git(
				'-c',
				'user.name=Test',
				'-c',
				'user.email=test@example.invalid',
				'commit',
				'-qm',
				'reference'
			);
			await expect(
				checkReference(
					root,
					name,
					boards.map((b) => b + '<!-- equivalent -->')
				)
			).resolves.toMatchObject({ 'structural-problems': [] });
			const altered = boards.map((b, i) =>
				i === 2 ? b.replace('</head>', '<style>body{background:navy}</style></head>') : b
			);
			writeFileSync(join(dir, 'phone.html'), altered[2]);
			await expect(checkReference(root, name, altered)).rejects.toThrow(/phone.*prototype/);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	},
	30000
);

import { redrawCases, runRedrawScenario } from './support/factories/uiRedrawFixture';

test.each(redrawCases)('redraw recheck ($kind)', async (row) => {
	const result = await runRedrawScenario(row);
	expect(result.receipt.status).toBe(row.status);
	expect(result.redraws).toBe(row.redraws);
	expect(result.reviews).toBe(row.reviews);
	if (row.status !== 'passed') {
		expect(result.receipt.steps.find((s) => s.stepId === 'save-run-json')?.status).toBe('skipped');
		expect(result.receipt.steps.some((s) => s.errorCode === 'SELF_CHECK_NOT_CLEAN')).toBe(true);
		return;
	}
	const boards = result.reviewFacts[1]['rendered-artboards'] as { device: string; html: string }[];
	expect(
		boards.some((b) => b.device === row.failDevice && b.html.includes('data-revised="true"'))
	).toBe(true);
	const runJson = JSON.parse(String(result.saved.find((f) => f.path === 'run.json')?.content));
	expect(runJson['self-check-report'].status).toBe('clean');
	expect(runJson['revised-html']).toBe(row.secondRevisedHtml ?? row.revisedHtml);
});
