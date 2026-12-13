import { test, expect } from 'vitest';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const target = 'HubTasksPage';
function issues(markup: string, approved?: unknown) {
	const plan = { ...planUi(process.cwd(), target, [], {}), kind: 'page' as const, issues: [] };
	return verifyUi(
		plan,
		JSON.stringify({
			files: [{ path: 'packages/reports/src/built/pages/HubTasksPage.svelte', content: markup }]
		}),
		approved
	).join('\n');
}
test.each([
	'<nav/>',
	'<aside class="hs-sidebar"/>',
	'<div role="navigation"/>',
	'<HubPagesShell/>',
	'<HubChiefOfStaff/>',
	'<header class="topbar"/>',
	'<button id="chief-btn"/>'
])('disallows shell chrome in both page verification paths: %s', (markup) => {
	for (const approved of [undefined, { shared: [] }])
		expect(issues(markup, approved)).toContain('belongs to HubPagesShell');
});
test('ordinary page headings and content asides are allowed', () => {
	expect(issues('<header><h1>Tasks</h1></header><aside>Summary</aside>')).not.toContain(
		'belongs to HubPagesShell'
	);
});

import { widgetStateIssues } from '../src/commands/development-tooling/factory-command/uiLayoutBoundary';
test('Chief widget requires the full panel, phone, unread and streaming state set', () => {
	const fixture = (name: string) => ({
		name,
		fixtureProps: { 'src/HubChiefOfStaff.svelte': { state: name } }
	});
	const complete = [
		'closed',
		'open',
		'typing',
		'sending',
		'reply streaming',
		'error',
		'offline',
		'unread badge',
		'phone Chief'
	].map(fixture);
	expect(widgetStateIssues('HubChiefOfStaff', complete)).toEqual([]);
	expect(widgetStateIssues('HubChiefOfStaff', complete.slice(2)).join(' ')).toContain('closed');
	expect(
		widgetStateIssues('HubChiefOfStaff', [
			...complete.slice(0, -1),
			{ name: 'phone Chief', notApplicable: 'desktop' }
		]).join(' ')
	).toContain('phone Chief');
	expect(widgetStateIssues('Other', [])).toEqual([]);
});
