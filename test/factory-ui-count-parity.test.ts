import { describe, expect, test } from 'vitest';
import { collectCountParityIssues } from '../src/commands/development-tooling/factory-command/uiWiringCountParity';

describe('uiWiringCountParity preflight rule', () => {
	test('rejects "3 options" when fixtureProps only has 2 options', () => {
		const issues = collectCountParityIssues({
			states: [{
				name: 'populated',
				when: 'Agent shows 3 options',
				fixtureProps: { 'PurchaseCard.svelte': { card: { title: '3 options · headphones', options: [{ id: '1' }, { id: '2' }] } } }
			}]
		});
		expect(issues.length).toBeGreaterThan(0);
		expect(issues[0]).toMatch(/3 options.*only 2/);
	});

	test('rejects "7-day" forecast when fixtureProps only has 3 days', () => {
		const issues = collectCountParityIssues({
			states: [{
				name: 'expanded',
				when: '7-day forecast expanded',
				fixtureProps: { 'WeatherCard.svelte': { card: { days: [{ label: 'Tue 15 Dec' }, { label: 'Wed 16 Dec' }, { label: 'Thu 17 Dec' }] } } }
			}]
		});
		expect(issues.length).toBeGreaterThan(0);
		expect(issues[0]).toMatch(/7-day.*only 3/);
	});

	test('rejects "3 tiles" when fixtureProps only has 1 tile', () => {
		const issues = collectCountParityIssues({
			states: [{
				name: 'populated',
				when: 'Shows 3 tiles of external sites',
				fixtureProps: { 'PrivateBrowsers.svelte': { browsers: [{ id: 'b-1' }] } }
			}]
		});
		expect(issues.length).toBeGreaterThan(0);
		expect(issues[0]).toMatch(/3 tiles.*only 1/);
	});

	test('rejects builder-note jargon like "Derived from ISO dates in data" in sample fixtureProps', () => {
		const issues = collectCountParityIssues({
			states: [{
				name: 'expanded',
				when: '7-day forecast expanded',
				fixtureProps: { 'WeatherCard.svelte': { card: { subtitle: 'Derived from ISO dates in data', days: [1, 2, 3, 4, 5, 6, 7] } } }
			}]
		});
		expect(issues.length).toBeGreaterThan(0);
		expect(issues[0]).toMatch(/builder-note jargon/i);
	});

	test('passes when counts match or when "Showing 2 of 6" is explicit', () => {
		const issues = collectCountParityIssues({
			states: [
				{
					name: 'populated',
					when: 'Agent shows 3 options',
					fixtureProps: { 'PurchaseCard.svelte': { card: { title: '3 options', options: [{ id: '1' }, { id: '2' }, { id: '3' }] } } }
				},
				{
					name: 'expanded',
					when: '7-day forecast expanded',
					fixtureProps: { 'WeatherCard.svelte': { card: { days: [1, 2, 3, 4, 5, 6, 7] } } }
				},
				{
					name: 'paged',
					when: 'Showing 2 of 6 options',
					fixtureProps: { 'PurchaseCard.svelte': { card: { options: [{ id: '1' }, { id: '2' }] } } }
				}
			]
		});
		expect(issues).toEqual([]);
	});
});
