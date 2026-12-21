import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import ChoiceList from '../../../src/components/projects-sessions/hub-home/ChoiceList.svelte';
import HubHomeChoices from '../../../src/components/projects-sessions/hub-home/HubHomeChoices.svelte';
import type { HomeChoice } from '../../../src/components/projects-sessions/hub-home/hubHomeChoices.types';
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
	expect(body).toContain('data-part="ChoiceList"');
	expect(body).toContain('Answer choices unavailable');
	expect(body).not.toContain('<button');
});

function directChoices(choices: HomeChoice[], options: { busy?: boolean; selected?: number } = {}) {
	const onpick = vi.fn();
	const { body } = render(ChoiceList, {
		props: { choices, busy: options.busy, selected: options.selected, onpick }
	});
	expect(onpick).not.toHaveBeenCalled();
	return body;
}

test('ChoiceList places only the first recommended choice first without pre-sorting', () => {
	const body = directChoices([
		{ number: 3, option: { label: 'Wait', effect: 'Hold' } },
		{ number: 1, option: { label: 'Approve', effect: 'Ship', recommended: true } },
		{ number: 2, option: { label: 'Defer', effect: 'Later', recommended: true } }
	]);
	expect(body.indexOf('Approve')).toBeLessThan(body.indexOf('Wait'));
	expect(body.indexOf('Wait')).toBeLessThan(body.indexOf('Defer'));
	expect(body.match(/Recommended/g)).toHaveLength(1);
	expect(body.match(/data-recommended/g)).toHaveLength(1);
});

test('ChoiceList preserves order and omits Recommended when none is recommended', () => {
	const body = directChoices([
		{ number: 1, option: { label: 'First', effect: 'One' } },
		{ number: 2, option: { label: 'Second', effect: 'Two' } }
	]);
	expect(body.indexOf('First')).toBeLessThan(body.indexOf('Second'));
	expect(body).not.toContain('Recommended');
	expect(body).not.toContain('data-recommended');
});

test('ChoiceList marks a linked selected choice busy once and keeps links outside buttons', () => {
	const body = directChoices(
		[
			{
				number: 1,
				option: {
					label: 'Open https://example.org/plan',
					effect: 'Check https://example.org/details',
					recommended: true
				}
			},
			{ number: 2, option: { label: 'Hold', effect: 'Wait' } }
		],
		{ busy: true, selected: 1 }
	);
	expect(body.match(/data-chosen/g)).toHaveLength(1);
	expect(body.match(/data-recommended/g)).toHaveLength(1);
	expect(body.match(/Recommended/g)).toHaveLength(1);
	expect(body.match(/ disabled/g)).toHaveLength(2);
	for (const button of body.match(/<button[^]*?<\/button>/g) ?? []) {
		expect(button).not.toContain('<a ');
	}
});

test.each([
	[
		'blank label',
		[
			{ number: 1, option: { label: '   ', effect: 'Empty' } },
			{ number: 2, option: { label: 'Valid', effect: 'Ok' } }
		]
	],
	[
		'duplicate numbers',
		[
			{ number: 1, option: { label: 'One', effect: 'First' } },
			{ number: 1, option: { label: 'Two', effect: 'Second' } }
		]
	],
	[
		'invalid number',
		[
			{ number: 0, option: { label: 'Zero', effect: 'Invalid' } },
			{ number: 2, option: { label: 'Two', effect: 'Valid' } }
		]
	]
])('ChoiceList is unavailable for %s', (_label, choices) => {
	const body = directChoices(choices);
	expect(body).toContain('Answer choices unavailable');
	expect(body).not.toContain('<button');
});
