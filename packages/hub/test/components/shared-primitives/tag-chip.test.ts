import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TagChip from '../../../src/components/shared-primitives/TagChip.svelte';

test('TagChip exposes a health label with its success tone', () => {
	const { body } = render(TagChip, { props: { label: 'Healthy', tone: 'success' } });
	expect(body).toContain('data-tone="success"');
	expect(body).toContain('>Healthy<');
});
