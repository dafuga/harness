import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { buildPlan, defaultPlan } from './buildSpike';
const out = resolve('.cache/harness/rbscd6');
const plan = defaultPlan();
const missing = buildPlan(plan, []);
assert.equal(missing.gaps.length, 4);
assert(!missing.html);
assert.throws(() => buildPlan(JSON.parse(JSON.stringify({ ...plan, factory: 'other' }))), /Stale/);
assert.throws(
	() => buildPlan({ ...plan, actions: { ...plan.actions, policies: [] } }),
	/Missing field/
);
const edited = JSON.parse(readFileSync(out + '/edited.plan.json', 'utf8'));
const built = buildPlan(edited);
assert(built.html);
writeFileSync(out + '/edited.html', built.html);
const browser = await chromium.launch();
try {
	const page = await browser.newPage({ offline: true });
	page.setDefaultTimeout(4000);
	await page.goto(pathToFileURL(out + '/edited.html').href);
	const cards = page.locator('[data-part=ItemCard],[data-part=PlanCard]');
	const last = await cards.last().innerText();
	await cards.nth(1).getByRole('button').click();
	await page.getByRole('dialog').waitFor();
	await page.keyboard.press('Escape');
	assert.equal(await cards.first().innerText(), last);
	console.log(
		'Browser-exported binding executed after offline rebuild. Stale, missing permission and module cases refused.'
	);
} finally {
	await browser.close();
}
