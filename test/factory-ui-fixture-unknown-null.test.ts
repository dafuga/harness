import { describe, expect, test } from 'vitest';
import {
	matchesFieldType,
	uiPartMount
} from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { buildSignedVisualFixture } from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';

describe('matchesFieldType and imported-type nullable visual fixtures', () => {
	test('accepts any value (including null) for unknown/any, null for nullable unions, and rejects real mismatches', () => {
		expect(matchesFieldType('unknown', null)).toBe(true);
		expect(matchesFieldType('unknown', 'ok')).toBe(true);
		expect(matchesFieldType('unknown', 123)).toBe(true);
		expect(matchesFieldType('unknown', { a: 1 })).toBe(true);
		expect(matchesFieldType('any', null)).toBe(true);

		expect(matchesFieldType('string | null', null)).toBe(true);
		expect(matchesFieldType('string | null', 'Failed to load')).toBe(true);
		expect(matchesFieldType('string | null', 42)).toBe(false);

		expect(matchesFieldType('string', null)).toBe(false);
		expect(matchesFieldType('number', null)).toBe(false);
		expect(matchesFieldType('number', '42')).toBe(false);
		expect(matchesFieldType('boolean', null)).toBe(false);
		expect(matchesFieldType('string[]', null)).toBe(false);
		expect(matchesFieldType('{ id: string }', null)).toBe(false);
		expect(matchesFieldType('ProjectSummary', null)).toBe(false);
	});

	test('mounts HubPageStateFrame with imported props type and errorMessage: null in populated state', async () => {
		const target = 'packages/reports/src/built/components/HubPageStateFrame.svelte';
		const source = `<script lang="ts">
import type { HubPageStateFrameProps } from './HubPageStateFrame.types';
let { title, status, hasData, errorMessage, retrying, onRetry }: HubPageStateFrameProps = $props();
</script>
<main data-part="HubPageStateFrame">{title}</main>`;
		const visualFixture = buildSignedVisualFixture({
			part: 'HubPageStateFrame',
			target,
			state: 'populated',
			planSha256: 'a'.repeat(64),
			props: {
				title: 'Tasks',
				status: 'ready',
				hasData: true,
				errorMessage: null,
				retrying: false
			},
			entry: { name: 'populated' }
		});
		const mounted = await uiPartMount(
			{
				part: 'HubPageStateFrame',
				target,
				state: 'populated',
				planSha256: 'a'.repeat(64),
				visualFixture
			},
			target,
			source
		);
		expect(mounted.fixture).toBe(true);
		expect(mounted.entry).toContain('errorMessage');
	});
});
