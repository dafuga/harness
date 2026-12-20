import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';
import PageHeader from '../../src/components/projects-sessions/hub-home/PageHeader.svelte';
import { pageParts, recommendations } from '../../src/lib/projects-sessions/hub-home/pageContracts';

test('the page breakdown separates its own parts from global and chat controls', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Schedules', composition: 'reminders', expanded: true }
	});
	expect(body).toContain('How this page is made');
	expect(body).toContain('Server factories');
	expect(body).toContain('SchedulesServerFactory');
	expect(body).toContain('On every page');
	expect(body).toContain('See all recommendations');
});

test('every named contract resolves once on its page, with no invented Home server', () => {
	const ids = new Set<string>();
	for (const route of [
		'home',
		'tasks',
		'reminders',
		'agents',
		'projects',
		'plans',
		'prototype',
		'vault',
		'settings',
		'signin'
	]) {
		const groups = pageParts(route);
		expect(groups).toHaveLength(3);
		const parts = groups.flatMap((g) => g.sections.flatMap((s) => s.parts));
		expect(new Set(parts.map((part) => part.id)).size).toBe(parts.length);
		for (const part of parts) {
			expect(part.description).toBeTruthy();
			expect(part.name).toBeTruthy();
			ids.add(part.id);
		}
	}
	expect(ids.has('HomeServerFactory')).toBe(false);
	expect(ids.has('GatewayServerFactory')).toBe(true);
	expect(ids.has('TaskCard')).toBe(true);
	expect(recommendations).toHaveLength(25);
	expect(pageParts('unknown')).toEqual([]);
});

test('published page links separate app, server and component groups without guessing projects', () => {
	const card = (id: string, catalog: boolean) =>
		render(PartCard, {
			props: {
				part: { id, title: id, category: 'Pages', summary: '', status: 'Live' },
				browse: catalog ? () => {} : undefined
			}
		}).body;
	const html = card('HomePage', true);
	for (const group of pageParts('home')) {
		expect(html).toContain(group.title);
		expect(html).toContain('See all ' + group.count);
	}
	expect(card('SchedulesPage', true)).toContain('Components');
	expect(card('SignInPage', true)).toContain('Components');
	expect(card('OtherPage', true)).not.toContain('App factories');
	expect(card('HomePage', false)).not.toContain('App factories');
});
