import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import GameMechanicsGameSectionNavigation, {
	example
} from '../../../src/components/planning-collaboration/GameMechanicsGameSectionNavigation.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Each rendered native button's opening tag and its visible label. */
const buttons = (body: string) =>
	[...body.matchAll(/<button\b([^>]*)>([^<]*)<\/button>/g)].map((match) => ({
		attributes: match[1] ?? '',
		label: match[2] ?? ''
	}));

test('GameMechanicsGameSectionNavigation shows its design', () => {
	const { body } = render(GameMechanicsGameSectionNavigation, { props: example });
	expect(visibleText(body)).toBe('Preview Checkpoints Mechanics');
});

test('GameMechanicsGameSectionNavigation shows other props as their own tabs', () => {
	const { body } = render(GameMechanicsGameSectionNavigation, {
		props: {
			tabs: [
				{ label: 'Overview', selected: true },
				{ label: 'Rules', selected: false }
			]
		}
	});
	expect(visibleText(body)).toBe('Overview Rules');
});

test('GameMechanicsGameSectionNavigation exposes the selected tab as pressed', () => {
	const { body } = render(GameMechanicsGameSectionNavigation, { props: example });
	const tabs = buttons(body);

	expect(tabs.map((tab) => tab.label)).toEqual(['Preview', 'Checkpoints', 'Mechanics']);
	expect(tabs.map((tab) => tab.attributes.match(/aria-pressed="(\w+)"/)?.[1])).toEqual([
		'false',
		'false',
		'true'
	]);
	// No tab is disabled unless the caller marks it.
	expect(tabs.every((tab) => !/\sdisabled[\s=>]/.test(tab.attributes))).toBe(true);
});

test('GameMechanicsGameSectionNavigation disables only the tabs marked disabled', () => {
	const { body } = render(GameMechanicsGameSectionNavigation, {
		props: {
			tabs: [
				{ label: 'Preview', selected: false },
				{ label: 'Checkpoints', selected: true, disabled: true },
				{ label: 'Mechanics', selected: false, disabled: false }
			]
		}
	});
	const tabs = buttons(body);
	const disabled = tabs.map((tab) => ({
		label: tab.label,
		disabled: /\sdisabled[\s=>]/.test(tab.attributes),
		pressed: tab.attributes.match(/aria-pressed="(\w+)"/)?.[1]
	}));

	expect(disabled).toEqual([
		{ label: 'Preview', disabled: false, pressed: 'false' },
		{ label: 'Checkpoints', disabled: true, pressed: 'true' },
		{ label: 'Mechanics', disabled: false, pressed: 'false' }
	]);
});
