import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeaderToolbar, {
	example
} from '../../../src/components/shared-primitives/PageHeaderToolbar.svelte';

test('the Requests toolbar places Done before the heading and Refresh after it', () => {
	const { body } = render(PageHeaderToolbar, { props: example });
	expect(body).toMatch(/>Done<.*>Requests<.*aria-label="Refresh requests"/s);
});
