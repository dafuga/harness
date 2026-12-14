import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';
import { checkChatSharedParts } from '../src/commands/development-tooling/factory-command/uiWiringChatSharedParts';
import { PIN_MINIMAL_SAMPLES } from './support/pinMinimalSamples';

const REPO_ROOT = process.cwd();
const PINS_DIR = path.join(REPO_ROOT, 'output/ember/opus/pins');
const HAS_PINS = fs.existsSync(path.join(PINS_DIR, 'HubPagesShell.input.json')) && fs.existsSync(path.join(PINS_DIR, 'ChiefOfStaffWidget.input.json'));

function loadPin(name: string) {
	return JSON.parse(fs.readFileSync(path.join(PINS_DIR, `${name}.input.json`), 'utf8'));
}

describe.skipIf(!HAS_PINS)('runPinPreflight minimal-sample gate and demanded contextProps', () => {
	it('refuses a pin when requireMinimalSample is set and no sample is provided', async () => {
		const pin = loadPin('HubPagesShell');
		const res = await runPinPreflight({
			root: REPO_ROOT,
			page: 'HubPagesShell',
			approvedPlan: { uiWiring: pin.approvedPlan.uiWiring },
			requireMinimalSample: true
		});
		expect(res.ok).toBe(false);
		expect(res.issues.some((i) => i.includes('Missing minimal correct sample for pin "HubPagesShell"'))).toBe(true);
	});

	it('passes HubPagesShell and NeedsYouAnswer with their registered minimal samples', async () => {
		for (const name of ['HubPagesShell', 'NeedsYouAnswer'] as const) {
			const pin = loadPin(name);
			const res = await runPinPreflight({
				root: REPO_ROOT,
				page: name,
				approvedPlan: { uiWiring: pin.approvedPlan.uiWiring },
				minimalSample: PIN_MINIMAL_SAMPLES[name],
				requireMinimalSample: true
			});
			expect(res.issues, `${name} preflight issues`).toEqual([]);
			expect(res.ok).toBe(true);
		}
	});

	it('refuses undemanded fixtureProp "session" on ChiefOfStaffWidget until declared in contextProps, then passes', async () => {
		const pin = loadPin('ChiefOfStaffWidget');
		const wiringWithoutContext = pin.approvedPlan.uiWiring;
		const red = await runPinPreflight({
			root: REPO_ROOT,
			page: 'ChiefOfStaffWidget',
			approvedPlan: { uiWiring: wiringWithoutContext },
			minimalSample: PIN_MINIMAL_SAMPLES.ChiefOfStaffWidget,
			requireMinimalSample: true
		});
		expect(red.ok).toBe(false);
		expect(red.issues.some((i) => i.includes('Undemanded fixtureProp "session"'))).toBe(true);

		const wiringWithContext = {
			...wiringWithoutContext,
			contextProps: [
				{
					component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte',
					prop: 'session',
					reason: 'Author name for own messages'
				}
			]
		};
		const green = await runPinPreflight({
			root: REPO_ROOT,
			page: 'ChiefOfStaffWidget',
			approvedPlan: { uiWiring: wiringWithContext },
			minimalSample: PIN_MINIMAL_SAMPLES.ChiefOfStaffWidget,
			requireMinimalSample: true
		});
		expect(green.issues).toEqual([]);
		expect(green.ok).toBe(true);
	});

	it('checkChatSharedParts handles object entries in plan.components without throwing', () => {
		const pin = loadPin('ChiefOfStaffWidget');
		const sample = PIN_MINIMAL_SAMPLES.ChiefOfStaffWidget.files[0];
		expect(() => checkChatSharedParts(sample.path, sample.content, pin.approvedPlan.uiWiring)).not.toThrow();
	});
});
