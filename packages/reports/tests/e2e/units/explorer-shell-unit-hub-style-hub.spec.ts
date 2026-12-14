import { expect, test } from '../../../../../test/support/browserTest';
import { buildShellFixture, captureShell, removeShellFixture } from '../support/shellFixture';
import { catalogViewports } from '../support/component-previews/catalogUnits';
import * as preview from '../support/component-previews/previewPage';

/**
 * The signed-in Shared Projects route renders the HubFrame content column from hub.css.
 */
const unit = 'hub.page.projects';
const states = [{ id: 'default', variant: '' }] as const;

let home = '';
test.beforeAll(() => {
	test.setTimeout(180_000);
	home = buildShellFixture(['catalog']);
});
test.afterAll(() => removeShellFixture(home));

for (const viewport of catalogViewports) {
	for (const state of states) {
		test(`hub.style.hub:${state.id} at ${viewport.id}`, async ({ page }) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await preview.openPreview(page, home, unit, state.variant);
			await preview.readyPreview(page, unit, state.variant);
			// hub.css sets the hub page's content column; a computed value proves its own rule applies.
			const main = page.locator('.hub-main');
			await expect(main).toHaveCSS('display', 'grid');
			await expect(main).toHaveCSS('max-width', '860px');
			await expect(page.getByRole('region', { name: 'Your projects', exact: true })).toBeVisible();
			await captureShell(page, home, { state: state.id, viewport: viewport.id });
		});
	}
}
