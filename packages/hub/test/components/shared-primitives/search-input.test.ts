import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SearchInput from '../../../src/components/shared-primitives/SearchInput.svelte';

test.each(['Search tasks', 'Search projects'])(
	'SearchInput renders an editable search field named %s',
	(label) => {
		const { body } = render(SearchInput, { props: { label } });
		const input = body.match(/<input\b[^>]*>/)?.[0];

		expect(input, 'the design label belongs to a native search input').toBeDefined();
		expect(input).toContain('type="search"');
		expect(input).toContain(`aria-label="${label}"`);
		expect(input).toContain(`placeholder="${label}"`);
		expect(input).not.toMatch(/\s(?:disabled|readonly)(?=[\s=>])/);
	}
);
