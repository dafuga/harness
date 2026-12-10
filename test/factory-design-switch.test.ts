import { expect, test } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	isLegacyDesignFactory,
	runDesignViaFactory
} from '../src/commands/planning-collaboration/design-command/factoryDesignViaFactory';

test('isLegacyDesignFactory defaults to DesignFactory and honors flag/env fallbacks', () => {
	expect(isLegacyDesignFactory(undefined, {})).toBe(false);
	expect(isLegacyDesignFactory(true, {})).toBe(true);
	expect(isLegacyDesignFactory(false, { HARNESS_LEGACY_COMMANDS: '1' })).toBe(true);
	expect(isLegacyDesignFactory(false, { HARNESS_LEGACY_DESIGN_FACTORY: '1' })).toBe(true);
});

test('runDesignViaFactory runs DesignFactory in mock mode with zero paid calls', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-design-switch-'));
	try {
		const receipt = await runDesignViaFactory('NeedsYouCard', {
			root: dir,
			mock: true,
			item: '7vekt3',
			goal: [
				'Name: NeedsYouCard',
				'Purpose: Render and validate the Hub Needs-You card.',
				'Inputs: tracker flag item and choices.',
				'Steps: load payload, render variants, write receipt.',
				'Guards: zero paid calls in mock mode.'
			].join('\n')
		});
		expect(receipt.mode).toBe('MOCK');
		expect(receipt.name).toBe('NeedsYouCard');
		expect(receipt.paidCalls).toBe(0);
		expect(receipt.costUsd).toBe(0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
