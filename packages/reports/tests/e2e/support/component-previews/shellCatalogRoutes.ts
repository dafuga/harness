import { expect, type Page, type Route } from '@playwright/test';
import { isHubHomePreview } from './hubHomeCatalogData';
import { revision, record } from '../../../../test/entityFixture';
import { activity } from './activity';
import { serveVideoPlayerFixture } from './videoPlayerFixture';
import { liveWorkspaceFixture } from '../../../../../hub/tests/e2e/hub-workspace-fixture';

/** Repository naming is scoped to this shell's caller; other component fixtures retain their data. */
export function shellActivity(route: Route) {
	const unit = new URL(route.request().frame().page().url()).searchParams.get('unit');
	return unit === 'reports.component.harness-harness-console'
		? { ...activity, repository: { ...activity.repository, name: 'Northstar Store' } }
		: activity;
}

/** Hold or refuse the real data requests before the console mounts. */
export async function routeShellCatalog(page: Page, id: string, variant: string) {
	await routeHubCatalog(page, id);
	if (id === 'reports.component.harness-entity-behavior' && variant === 'loading')
		await page.route('**/media/**', async () => {
			await new Promise<void>((resolve) => page.once('close', () => resolve()));
		});
	if (id !== 'reports.component.harness-harness-console' || !variant || variant === 'missing')
		return;
	const waiting = variant.startsWith('loading-');
	const history = variant === 'loading-history' || variant === 'index-error';
	const path = history ? '**/data/index.json' : '**/data/revisions/*.json';
	await page.route(path, async (route) => {
		if (waiting) {
			await new Promise<void>((resolve) => page.once('close', () => resolve()));
			return;
		}
		if (variant === 'unindexed') {
			const commit = new URL(route.request().url()).pathname.split('/').pop()!.replace('.json', '');
			const head = revision(commit, [record(commit)]);
			await route.fulfill({
				json: {
					...head,
					registry: {
						...head.registry,
						available: false,
						gap: 'This selected revision has no unit registry'
					}
				}
			});
		} else await route.fulfill({ contentType: 'application/json', body: '{' });
	});
	// An invalid payload exercises the client's handled parsing failure without network console errors.
	if (variant === 'index-error')
		await page.route('**/data/activity.json', (route) =>
			route.fulfill({ json: { repository: { name: 'Northstar Store' } } })
		);
}

async function routeHubCatalog(page: Page, id: string) {
	if (id === 'hub.component.projects-sessions-delivered-features')
		await routeDeliveredFeatures(page);
	if (['hub.page.root', 'hub.component.projects-sessions-hub-home'].includes(id))
		await liveWorkspaceFixture(page);
}

async function routeDeliveredFeatures(page: Page) {
	await page.route('**/api/tracker-overview/deliveries?project=*', (route) =>
		route.fulfill({
			json: {
				deliveries: [
					{
						id: 'ordersreview',
						project: 'Northstar Store',
						title: 'Review the order export',
						at: '2026-10-20T10:00:00.000Z',
						stage: 'dev',
						sha256: 'a'.repeat(64),
						durationSeconds: 24
					}
				],
				cursor: null
			}
		})
	);
	await page.route('**/api/tracker-overview/deliveries?item=*', serveVideoPlayerFixture);
}

export async function assertHubRouteReady(page: Page, id: string) {
	if (id === 'hub.page.projects-project-id-harness-path')
		await expect(page.getByRole('heading', { name: 'Pages', exact: true })).toBeVisible();
	if (id === 'hub.page.projects-project-id-members')
		await expect(
			page
				.getByRole('listitem')
				.filter({ has: page.getByText('Ada Morgan', { exact: true }) })
				.getByText('ada@example.invalid', { exact: true })
		).toBeVisible();
	if (id === 'hub.page.projects')
		await expect(
			page.getByRole('link', { name: 'Open Northstar Store', exact: true })
		).toBeVisible();
	if (id === 'hub.component.projects-sessions-delivered-features')
		await expect(page.getByText('Review the order export', { exact: true })).toBeVisible();
	if (['hub.page.root', 'hub.component.projects-sessions-hub-home'].includes(id))
		await expect(page.getByRole('list', { name: 'Summary', exact: true })).toContainText(
			'Needs you 1'
		);
	else if (isHubHomePreview(id))
		await expect(page.locator('[data-catalog-home-part]')).toBeAttached();
}
