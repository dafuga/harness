import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { interactFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partInteractChecks';
import { interactIn } from '../../../src/commands/development-tooling/build-command/part-tester/partInteractRun';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	fixtureCheckArgv,
	partTesterWorkspace,
	realLookRows,
	realPlanFolder
} from './partTesterFixture';

const toggle = ['Toggle switch', 'shared-primitives/ToggleSwitch.svelte', 'component'];
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** The toggle switch built one way, judged on its fixed rows in both themes. */
async function judged(stem: string, wrong = '') {
	const props = { label: 'Show on Home', checked: true, wrong };
	const argv = fixtureCheckArgv(out, toggle, stem, props);
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return { exit, report, failures: report.failures };
}
const interacted = (failures: PartReport['failures']) =>
	failures.filter((failure) => failure.check === 'interact');
const row = { row: 'e216', check: 'interact', viewport: '1440x900' };

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	const fixed = realLookRows() as { parts: { part: string }[] };
	// The dark rows of the toggle are the light ones: the part is judged a second time in the dark.
	const parts = fixed.parts.map((part) =>
		part.part === 'Toggle switch' ? { ...part, dark: part } : part
	);
	writeFileSync(
		join(workspace.root, `${realPlanFolder}/part-rows.json`),
		JSON.stringify({ ...fixed, parts })
	);
});
afterAll(() => workspace?.remove());

describe('a built toggle, clicked, hovered and focused in the browser', () => {
	test('one built right passes in both themes and says what was tried', async () => {
		const right = await judged('toggle-right');
		expect(right.failures).toEqual([]);
		expect(right.exit).toBe(0);
		expect(right.report.notes).toContain('Interaction: 1 control tried, 3 checks made');
		expect(right.report.notes).toContain('dark: Interaction: 1 control tried, 3 checks made');
	}, 240_000);

	test('a toggle that does not toggle fails, in each theme', async () => {
		const stuck = await judged('toggle-stuck', 'stuck');
		expect(stuck.exit).toBe(1);
		expect(interacted(stuck.failures)).toMatchObject([row, { ...row, theme: 'dark' }]);
		expect(stuck.failures[0].expected).toBe(
			'switch "Show on Home" changes its state when it is clicked'
		);
		expect(stuck.failures[0].seen).toBe(
			'its state stays "true" and its picture is the same after a click'
		);
		expect(stuck.failures).toHaveLength(2);
	}, 240_000);

	test('a toggle that loses its focus ring, or moves when hovered, fails', async () => {
		const ring = await judged('toggle-no-ring', 'noRing');
		expect(ring.failures).toMatchObject([row, { ...row, theme: 'dark' }]);
		expect(ring.failures[0].seen).toBe('it looks the same focused as not focused');
		const jumps = await judged('toggle-jumps', 'jumps');
		expect(jumps.failures).toMatchObject([row, { ...row, theme: 'dark' }]);
		expect(jumps.failures[0].expected).toBe(
			'switch "Show on Home" stays where it is when it is hovered'
		);
	}, 240_000);

	test('a disabled toggle that still toggles fails; one that is disabled for real passes', async () => {
		const leaky = await judged('toggle-leaky', 'off leaky');
		expect(leaky.failures[0]).toMatchObject({
			...row,
			seen: expect.stringContaining('went from "true" to "false"')
		});
		expect(leaky.failures[0].expected).toBe(
			'disabled switch "Show on Home" stays as it is when it is clicked'
		);
		const off = await judged('toggle-off', 'off');
		expect(off.failures).toEqual([]);
	}, 240_000);

	test('a toggle that is dead only in the dark theme fails the dark theme alone', async () => {
		const dead = await judged('toggle-dead-dark', 'deadInDark');
		expect(dead.exit).toBe(1);
		expect(dead.failures).toMatchObject([{ ...row, theme: 'dark' }]);
		expect(dead.failures).toHaveLength(1);
	}, 240_000);
});

describe('the options of a one-of-many control, clicked in the browser', () => {
	const names = ['Soonest first', 'By project'];
	const rows = names.map((value) => ({ kind: 'control' as const, role: 'button', value }));
	const ids = [{ id: 'e200' }, { id: 'e201' }];
	/** A group of pressed-or-not buttons: `pick` selects the clicked one alone, else a click is dead. */
	const client = `globalThis.partClient = { mountPart(target, { pressed, pick }) {
		target.innerHTML = '<div role="group" aria-label="Sort">' + pressed.map((on, at) =>
			'<button type="button" aria-pressed="' + on + '">' + ${JSON.stringify(names)}[at] + '</button>'
		).join('') + '</div>';
		const all = [...target.querySelectorAll('button')];
		for (const one of all) one.addEventListener('click', () => {
			if (pick) for (const each of all) each.setAttribute('aria-pressed', String(each === one));
		});
	} };`;
	/** The rows that failed a click, for a group built one way. */
	async function clickFailures(pressed: boolean[], pick: boolean) {
		const browser = await chromium.launch();
		try {
			const viewport = { width: 600, height: 300 };
			// Whole-pixel boxes with a gap: a shared fractional edge is not drawn the same twice.
			const style = '<style>button { width: 120px; height: 24px; margin: 0 8px 0 0; }</style>';
			const html = `<!doctype html><html><head>${style}</head><body><div id="part"></div></body></html>`;
			const input = { html, viewport, client, props: { pressed, pick }, rows };
			const { trials, skipped } = await interactIn(browser, input);
			expect(skipped).toBeUndefined();
			expect(trials.map((trial) => trial.click?.before)).toEqual(pressed.map(String));
			return interactFailures(ids, trials, '600x300')
				.filter((failure) => /when it is clicked$/.test(failure.expected))
				.map((failure) => failure.row);
		} finally {
			await browser.close();
		}
	}

	test('the selected option stays selected and passes; the other one must become selected', async () => {
		expect(await clickFailures([true, false], true)).toEqual([]);
		expect(await clickFailures([true, false], false)).toEqual(['e201']);
	}, 120_000);

	test('toggles that are not one-of-many must each still change', async () => {
		expect(await clickFailures([true, true], false)).toEqual(['e200', 'e201']);
	}, 120_000);
});
