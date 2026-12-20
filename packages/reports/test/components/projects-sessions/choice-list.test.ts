import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import HubHomeChoices from '../../../src/components/projects-sessions/hub-home/HubHomeChoices.svelte';
import type { HomeAskOption } from '../../../src/lib/projects-sessions/hub-home/hubHome.types';

function chat(count: number, busy = false, compact = false) {
	const onpick = vi.fn(),
		onother = vi.fn();
	const options: HomeAskOption[] = Array.from({ length: count }, (_, i) => ({
		label: 'Option ' + (i + 1),
		effect: 'Effect ' + (i + 1),
		recommended: i === 1 || i === 2 ? true : undefined
	}));
	const { body } = render(HubHomeChoices, {
		props: {
			agent: { options, confirm: 'money', question: 'Continue?' },
			busy,
			selected: 2,
			onpick,
			onother,
			present: compact ? vi.fn() : undefined
		}
	});
	expect(onpick).not.toHaveBeenCalled();
	expect(onother).not.toHaveBeenCalled();
	return body;
}

test.each([2, 3, 4])(
	'renders %i native options plus Other and only one recommendation',
	(count) => {
		const body = chat(count);
		expect(body.match(/type="button"/g)).toHaveLength(count + 1);
		expect(body.match(/Recommended/g)).toHaveLength(1);
		expect(body.indexOf('Option 2')).toBeLessThan(body.indexOf('Option 1'));
		expect(body).toContain('Write a different answer');
		expect(body).not.toContain('Confirm answer');
	}
);

test('locks all answers until the parent clears pending after refusal', () => {
	const busy = chat(3, true);
	expect(busy.match(/ disabled/g)).toHaveLength(4);
	expect(busy.match(/data-chosen/g)).toHaveLength(1);
	expect(chat(3)).not.toContain(' disabled');
});

test('compact confirmation and Other launch dialogs without inline descriptions', () => {
	const body = chat(2, false, true);
	expect(body.match(/aria-haspopup="dialog"/g)).toHaveLength(3);
	expect(body).not.toContain('Effect 1');
});

test.each([0, 1, 5])('unavailable for %i answers', (count) => {
	const body = chat(count);
	expect(body).toContain('Answer choices unavailable');
	expect(body).not.toContain('<button');
});
