import { describe, expect, test } from 'vitest';
import { swapped, type Built } from './swapPageFixture';

const fixed = 'comes from a prop: gone once every example value changed';
const said = (path: string, value: string) =>
	`${path}: the value passed as ${path} is shown (the example "${value}" was)`;
const box = { x: 525, y: 115, width: 160, height: 26 };
const rows = {
	part: 'Page header',
	rows: [{ id: 'e36', kind: 'text', value: 'Review request', box }]
};

/**
 * Batch item v8tgxzx2ng, PageHeader extended for VaultRequestReviewDialog (checkpoint f2a757c628):
 * its example is { title: 'Review request', variant: 'review' }. The variant picks a style and is
 * drawn nowhere, but the title holds its word, so it was taken as shown and asked for its change.
 */
describe('a prop whose example value is a word of another prop’s shown text', () => {
	const example = { title: 'Review request', variant: 'review' };

	test('the word is seen only inside the title: the style prop is not asked for', async () => {
		const built: Built = ({ title }) => [title];
		expect(await swapped(rows, example, built)).toEqual([]);
	});

	test('the word is also drawn by itself, from its prop: nothing is fixed content', async () => {
		const built: Built = ({ title, variant }) => [title, variant];
		expect(await swapped(rows, example, built)).toEqual([]);
	});

	test('the word is also drawn by itself as fixed text: its prop still fails', async () => {
		const built: Built = ({ title }) => [title, 'review'];
		expect(await swapped(rows, example, built)).toEqual([said('example.variant', 'review')]);
	});

	test('a hardcoded title still fails, and the word in it is still not asked for', async () => {
		expect(await swapped(rows, example, () => ['Review request'])).toEqual([
			said('example.title', 'Review request'),
			`e36: text "Review request" ${fixed}`
		]);
	});

	test('a page that does not say how often a value is shown is judged as before', async () => {
		const built: Built = ({ title }) => [title];
		expect(await swapped(rows, example, built, 'component', false)).toEqual([
			said('example.variant', 'review')
		]);
	});
});

describe('a word inside a text inside a longer text', () => {
	const example = { long: 'Review request now', title: 'Review request', variant: 'review' };

	test('only the longest is drawn: the two inside it are not asked for', async () => {
		const built: Built = ({ long }) => [long];
		expect(await swapped({ part: 'Page header', rows: [] }, example, built)).toEqual([]);
	});

	test('the word drawn once more as fixed text is its own showing: its prop fails', async () => {
		const built: Built = ({ long }) => [long, 'review'];
		expect(await swapped({ part: 'Page header', rows: [] }, example, built)).toEqual([
			said('example.variant', 'review')
		]);
	});
});
