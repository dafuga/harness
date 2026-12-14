import { expect, test } from 'vitest';
import {
	assertShellFit,
	assertShellHistory,
	assertShellNavigation
} from '../../src/lib/preview/shell-navigation/assertShellNavigation';
import { proposeUiWiring } from '../../../../src/commands/development-tooling/factory-command/uiWiringPropose';

// The shell is a component. A framed page deliberately drops these same controls.
const navigation = [
	['brand-logo', 'Harness logo home', 'harnessLogoHome', '/home'],
	['nav-home', 'Home', 'home', '/home'],
	['nav-tasks', 'Tasks', 'tasks', '/tasks'],
	['nav-agents', 'Agents', 'agents', '/agents'],
	['nav-plans', 'Plans', 'plans', '/plans'],
	['nav-reminders', 'Reminders', 'reminders', '/reminders'],
	['nav-projects', 'Projects', 'projects', '/projects'],
	['nav-scheduled', 'Scheduled', 'scheduled', '/scheduled'],
	['nav-vault', 'Vault', 'vault', '/vault'],
	['nav-settings', 'Settings', 'settings', '/settings'],
	['nav-needs-you', 'Needs you', 'needsYou', '/needs-you']
] as const;

test('MOCK HubPagesShell plans one local route per destination across repeated artboards', () => {
	const controls = navigation.map(([id, label, , href]) => ({
		tag: 'a',
		selector: '#' + id,
		label,
		href,
		attributes: id === 'nav-needs-you' ? { 'data-page': 'needs-you' } : {}
	}));
	const { bindings } = proposeUiWiring('/mock-hub-shell', {
		kind: 'component',
		'target name': 'HubPagesShell',
		domElements: [
			...controls,
			...controls.map((row) => ({ ...row, selector: 'a' + row.selector })),
			{ tag: 'summary', selector: '#nav-more', label: 'More' }
		]
	});
	expect(bindings.filter((binding) => binding.kind === 'route')).toHaveLength(navigation.length);
	for (const [id, , prop, step] of navigation) {
		expect(bindings.find((binding) => binding.selector === '#' + id)).toMatchObject({
			kind: 'route',
			factory: 'route',
			port: 'navigate',
			apiRequest: 'local only',
			prop,
			step
		});
	}
	expect(bindings.find((binding) => binding.selector === '#nav-more')?.kind).toBe('action');
});

const items = navigation.slice(1).map(([selector, label, , href]) => ({
	id: selector.slice(4),
	href,
	label,
	icon: 'mock-icon'
}));

test('MOCK generated anchors reach the preview through the injected layout helper once', () => {
	const rewrite = (href: string) => '/preview' + href;
	assertShellNavigation(items, rewrite);
	expect(() => assertShellNavigation(items.slice(0, -1), rewrite)).toThrow('one navigation item');
	expect(() => assertShellNavigation([...items, items[0]], rewrite)).toThrow('one navigation item');
	expect(() => assertShellNavigation(items, (href) => href)).toThrow('preview destination');
	const prefixed = items.map((item) =>
		item.id === 'needs-you' ? { ...item, href: '/preview/needs-you' } : item
	);
	expect(() => assertShellNavigation(prefixed, rewrite)).toThrow('shell href for needs-you');
});

test('MOCK direct entries and Back keep exactly the matching navigation link current', () => {
	const tasks = { pathname: '/preview/tasks', currentIds: ['tasks'] };
	const list = { pathname: '/preview/needs-you', currentIds: ['needs-you'] };
	const answer = { ...list, pathname: '/preview/needs-you/mock-ask' };
	const steps = [tasks, list, answer, list, tasks, list, answer];
	assertShellHistory(steps);
	for (const currentIds of [[], ['tasks'], ['needs-you', 'tasks']]) {
		expect(() => assertShellHistory(steps.with(2, { ...answer, currentIds }))).toThrow(
			'active navigation'
		);
		expect(() => assertShellHistory(steps.with(6, { ...answer, currentIds }))).toThrow(
			'direct answer'
		);
	}
	expect(() => assertShellHistory(steps.with(3, tasks))).toThrow('Back to list');
	expect(() => assertShellHistory(steps.slice(0, 5))).toThrow('Incomplete');
});

test.each([1440, 768, 390, 320])('MOCK shell control bounds at %i px', (width) => {
	const personal = { left: 90, right: 190, top: 16, bottom: 60 };
	const feedback = { ...personal, left: width - 110, right: width - 16 };
	const more = { ...feedback, top: 490, bottom: 540 };
	const controls = { personal, feedback, more };
	assertShellFit(width, width, controls);
	expect(() => assertShellFit(width, width + 1, controls)).toThrow('scrolls horizontally');
	expect(() =>
		assertShellFit(width, width, { ...controls, feedback: { ...feedback, left: 189 } })
	).toThrow('feedback overlaps personal');
	if (width <= 390) {
		expect(() => assertShellFit(width, width, { personal, feedback })).toThrow('more');
		expect(() => assertShellFit(width, width, { ...controls, more: feedback })).toThrow(
			'more overlaps'
		);
	}
});
