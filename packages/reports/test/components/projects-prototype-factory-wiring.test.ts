import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import PrototypePage from '../../src/components/projects-sessions/hub-home/PrototypePage.svelte';
import { initialProjectPlans } from '../../src/lib/projects-sessions/hub-home/PlansFactory';
import { PrototypesFactory } from '../../src/lib/projects-sessions/hub-home/PrototypesFactory';
import type * as PlansModule from '../../src/lib/projects-sessions/hub-home/PlansFactory';
import type * as PrototypesModule from '../../src/lib/projects-sessions/hub-home/PrototypesFactory';
import { view } from './hub-personal-workspace.fixture';

vi.mock('../../src/lib/projects-sessions/hub-home/PlansFactory', async (load) => {
	const actual = await load<typeof PlansModule>();
	return { ...actual, initialProjectPlans: vi.fn(actual.initialProjectPlans) };
});
const created = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/projects-sessions/hub-home/PrototypesFactory', async (load) => {
	const actual = await load<typeof PrototypesModule>();
	class Spy extends actual.PrototypesFactory {
		constructor(...args: ConstructorParameters<typeof actual.PrototypesFactory>) {
			super(...args);
			created(this);
		}
	}
	return { ...actual, PrototypesFactory: Spy };
});

beforeEach(() => created.mockClear());

const selection = {
	part: 'hub.home',
	projectId: '00000000-1111-4111-8111-000000000000',
	commit: 'a'.repeat(40),
	branch: 'main',
	version: 'v001'
};

test('ProjectsPage turns imports into initial plans with PlansFactory and shows them as project chips', () => {
	const plan = { project: 'elan', name: 'Élan', revision: 'a'.repeat(64) };
	vi.mocked(initialProjectPlans).mockReturnValueOnce(initialProjectPlans([plan]));
	const data = { ...view, native: undefined, projects: [], projectDirectory: [] };
	const body = render(ProjectsPage, { props: { view: data } }).body;
	expect(initialProjectPlans).toHaveBeenCalledWith([]);
	expect(body).toContain('>Élan</');
});

test('PrototypePage makes its own PrototypesFactory for the revision history it shows', () => {
	const props = { selection, read: vi.fn(), close: vi.fn(), prototypeSlug: 'elan' };
	const body = render(PrototypePage, { props }).body;
	expect(created).toHaveBeenCalledTimes(1);
	expect(created.mock.calls[0][0]).toBeInstanceOf(PrototypesFactory);
	// The review loads on mount, so server output stops at the loading state before the history.
	expect(body).toContain('Loading design…');
});
