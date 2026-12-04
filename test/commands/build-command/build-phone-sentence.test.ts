import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import {
	phoneFacts,
	withPhone
} from '../../../src/commands/development-tooling/build-command/designPhone';
import {
	confirmAnswerPlan,
	phoneOf,
	plainPhone,
	question,
	spannedPhone
} from './inlineSpanFixture';

const page = 'HubConfirmAnswerDialog';
const sections = confirmAnswerPlan.main.slice(1);
const fixed = buildPartRows(confirmAnswerPlan);
const shared = (phone: typeof plainPhone) => {
	const rows = withPhone(fixed, [page], phone, sections);
	const facts = (part: string) => rows.parts.find((row) => row.part === part)!.phone!;
	const shown = (part: string) => facts(part).rows.map((row) => row.value);
	return { facts, shown };
};

describe('the question of HubConfirmAnswerDialog at the phone size (run-SVGmqz)', () => {
	test('the phone artboard shows it in one text: the section owns that row and hides nothing', () => {
		// Batch 9, item 4a3pagyq4y: the section was told to hide e198 and judged on the effect only.
		const { facts, shown } = shared(plainPhone);
		expect(shown('Decision summary')).toEqual([question, '{option effect}']);
		expect(facts('Decision summary').absent).toEqual([]);
		expect(facts(page).absent).toEqual([]);
		expect(facts(page).shares).toContainEqual({ part: 'Decision summary', rows: ['p2', 'p3'] });
	});

	test('a phone artboard that keeps the spans shows it in pieces: it is still not left out', () => {
		const { facts, shown } = shared(spannedPhone);
		expect(facts('Decision summary').absent).toEqual([]);
		expect(facts(page).absent).toEqual([]);
		expect(shown('Decision summary')).toEqual([
			...['This is a', '{decision kind}', 'decision. Answer', '{option label}'],
			'{option effect}'
		]);
	});

	test('a phone artboard without the question leaves it out, with both of its values', () => {
		const { facts, shown } = shared(phoneOf([['{option effect}', 70, 169, 98, 18]]));
		expect(facts('Decision summary').absent).toEqual(['e198', 'e199', 'e200']);
		expect(shown('Decision summary')).toEqual(['{option effect}']);
	});
});

const row = (id: string, value: string, runs?: string[]) => ({
	...{ id, kind: 'text' as const, value, box: { x: 0, y: 0, width: 200, height: 18 } },
	...(runs ? { runs } : {})
});
const sight = (...texts: string[]) =>
	phoneOf(texts.map((text, index) => [text, 16 + index * 90, 20, 80, 18]));
const section = (rows: PartRows['rows']) => {
	const part: PartRows = { part: 'Sign-in', rows };
	const plan = { name: 'Sign-in', description: 'The sign-in copy.', usedBy: ['Page'] };
	return (phone: typeof plainPhone) => ({
		whole: phoneFacts(part, phone),
		share: withPhone({ parts: [part], page: [] }, [], phone, [plan]).parts[0].phone!
	});
};

describe('a desktop text the phone artboard shows with one of its words in an element', () => {
	// The phone artboard is read a text node at a time: <p>Sign in to <b>continue</b></p> is two.
	const facts = section([row('e5', 'Sign in to continue'), row('e9', 'Skip for now')]);

	test('it is present, in the page and in its section, though no single phone row holds it', () => {
		const { whole, share } = facts(sight('Sign in to', 'continue'));
		expect(whole.absent).toEqual(['e9']);
		expect(share.absent).toEqual(['e9']);
		// A single word cut from a row is no claim (it could stand for another): the page judges it.
		expect(share.rows.map((one) => one.value)).toEqual(['Sign in to']);
	});

	test('its words in another order, or with a word between them, do not show it', () => {
		expect(facts(sight('continue', 'Sign in to')).whole.absent).toEqual(['e5', 'e9']);
		expect(facts(sight('Sign in to', 'not', 'continue')).whole.absent).toEqual(['e5', 'e9']);
	});
});

describe('a desktop line whose phone artboard keeps the text and leaves the element out', () => {
	// Desktop: <h1><a>Lists /</a> Groceries</h1>. Phone: the title alone, beside a back button.
	const facts = section([row('e49', 'Lists / Groceries', ['Groceries']), row('e50', 'Lists /')]);

	test('the title stays, as before; only the link the phone does not show is left out', () => {
		const { whole, share } = facts(sight('Groceries'));
		expect(whole.absent).toEqual(['e50']);
		expect(share.absent).toEqual(['e50']);
		expect(share.rows.map((one) => one.value)).toEqual(['Groceries']);
	});
});
