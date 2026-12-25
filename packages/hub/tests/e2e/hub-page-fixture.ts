import { atlas, hostedData } from './hosted-fixture';
import type { Page } from '@playwright/test';
import type { FixtureProject } from './hub-home-fixture.types';
import { homeClock } from './hub-home-fixture-data';
function projectId(index: number) {
	return index === 0 ? atlas : `70000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export async function projectFixture(page: Page, projects: FixtureProject[], held?: Promise<void>) {
	const source = hostedData().projects[0];
	await page.route(
		/\/api\/(?:projects$|hub-home\?page=(?:home|projects)&resource=projectList$)/,
		async (route) => {
			await held;
			return route.fulfill({
				json: projects.map((project, index) => ({
					...source,
					id: projectId(index),
					name: project.name,
					sourceRepository: {
						...source.sourceRepository,
						name: project.name.toLowerCase().replaceAll(' ', '-')
					}
				}))
			});
		}
	);
	await page.route(
		/\/api\/(?:projects\/[^/]+\/snapshot$|hub-home\?page=(?:home|projects)&resource=projectSnapshot&projectId=)/,
		(route) => {
			const project = projects.find((_, index) => route.request().url().includes(projectId(index)));
			if (!project) return route.fulfill({ json: { commits: [], entities: [] } });
			const entities = [
				...Array.from({ length: project.pages }, (_, index) => ({
					id: `${index % project.apps === 0 ? 'hub' : `app-${index % project.apps}`}.page.${index}`,
					category: 'pages',
					title: ['Home', 'Projects', 'Project overview'][index] ?? `Page ${index + 1}`
				})),
				...Array.from({ length: project.components }, (_, index) => ({
					id: `${index % project.apps === 0 ? 'hub' : `app-${index % project.apps}`}.component.${index}`,
					category: 'components',
					title: ['AgentCard', 'PlanCard', 'QuotaBar'][index] ?? `Component ${index + 1}`
				}))
			];
			const commits = [
				{
					hash: project.hash.padEnd(40, '0'),
					subject: project.change,
					authoredAt: new Date(homeClock - 3600000).toISOString()
				}
			];
			return route.fulfill({
				json: {
					project: { name: project.name },
					revision: { branch: 'main', commit: 'a'.repeat(40) },
					entities,
					commits
				}
			});
		}
	);
}
