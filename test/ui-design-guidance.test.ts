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
