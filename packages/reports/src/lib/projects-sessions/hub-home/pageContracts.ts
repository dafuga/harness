import design from './hubContracts.json' with { type: 'json' };

// The Opus page contract is a design declaration. Runtime availability belongs
// to Explore and must never be inferred from the presence of a name here.
const kinds = [
	{ id: 'a', title: 'App factories', hint: 'Run on your device' },
	{ id: 's', title: 'Server factories', hint: 'Handle requests, storage and timers' },
	{ id: 'c', title: 'Components', hint: 'What you see' }
] as const;
const sections = [
	{ id: 'own', title: '' },
	{ id: 'all', title: 'On every page' },
	{ id: 'via', title: 'Opened from chat or notifications' }
] as const;

export const recommendations = design.recommendations;
export type PagePart = (typeof design.contracts)[keyof typeof design.contracts];
const contracts: Record<string, PagePart> = design.contracts;
const pages: Record<string, typeof design.pages.home> = design.pages;
export function pageParts(route: string) {
	const key = route === 'scheduled' ? 'reminders' : route;
	if (!Object.hasOwn(pages, key)) return [];
	const page = pages[key];
	return kinds.map((kind) => {
		const groups = sections
			.map((section) => ({
				title: section.title,
				parts: page[section.id][kind.id].map((id) => contracts[id])
			}))
			.filter((group) => group.parts.length);
		return {
			...kind,
			sections: groups,
			count: groups.reduce((total, g) => total + g.parts.length, 0)
		};
	});
}

export function consumersOf(id: string) {
	return Object.values(pages)
		.filter((page) =>
			sections.some((section) => kinds.some((kind) => page[section.id][kind.id].includes(id)))
		)
		.map((page) => page.name);
}

export function publishedGroups(id: string) {
	const route = Object.keys(pages).find((key) => {
		const name = pages[key].name;
		return id === (name === 'Sign-in' ? 'SignIn' : name) + 'Page';
	});
	if (!route) return [];
	return pageParts(route).map((group) => ({
		...group,
		parts: group.sections.flatMap((section) => section.parts)
	}));
}

export interface PageFilter {
	title: string;
	ids: string[];
}

export function pageFilter(id: string): PageFilter {
	return {
		title: id.replace(/Page$/, '').replace('SignIn', 'Sign-in'),
		ids: publishedGroups(id).flatMap((group) => group.parts.map((part) => part.id))
	};
}

export interface HubPageOption {
	id: string;
	label: string;
}

// Shell destinations only: prototype, app, sign-in and platforms are viewer or
// nested surfaces, so they never appear as switchable Hub pages.
const shellPageIds = [
	'home',
	'tasks',
	'projects',
	'agents',
	'computers',
	'reminders',
	'plans',
	'vault',
	'settings'
] as const;

export const hubPageOptions: HubPageOption[] = shellPageIds
	.filter((id) => Object.hasOwn(pages, id) && pages[id].name)
	.map((id) => ({ id, label: pages[id].name }));

export function hubPageIdFor(partOrName: string): string | undefined {
	const key = partOrName
		.trim()
		.toLowerCase()
		.replace(/^hub[.-]/, '')
		.replace(/^hub(?=[a-z])/, '')
		.replace(/page$/, '');
	const route = key === 'scheduled' || key === 'schedules' ? 'reminders' : key;
	return hubPageOptions.some((option) => option.id === route) ? route : undefined;
}

// The nested tab and its shell header share a workspace-scoped selection.
export const projectComposition = Symbol('project composition');
export interface ProjectComposition {
	platforms: boolean;
}
