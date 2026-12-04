// @harness-uid u_mldimytpz7
import { expect, type Browser, type Page } from '@playwright/test';
import type { BoundBrowser, CaseResult } from './caseSchema.types';
import type { FixtureServer } from './executeBrowserCase.types';

const timeout = 8000;

function isTimeoutError(error: unknown): boolean {
	return (
		error instanceof Error &&
		(error.name === 'TimeoutError' ||
			/\btimeout\b|timed out|exceeded \d+ seconds/i.test(error.message))
	);
}

export async function executeBrowserCase(
	browser: Browser,
	server: FixtureServer,
	test: BoundBrowser,
	component: number
): Promise<CaseResult> {
	const start = performance.now();
	const result = (status: CaseResult['status'], detail?: string): CaseResult => ({
		id: test.id,
		kind: test.kind,
		status,
		detail,
		ms: performance.now() - start
	});
	const context = await browser.newContext({ serviceWorkers: 'block' });
	try {
		const page = await context.newPage();
		const runtimeErrors: Error[] = [];
		page.on('pageerror', (error) => runtimeErrors.push(error));
		try {
			await withinMountTimeout(loadComponent(page, server, test, component));
		} catch (error) {
			if (isTimeoutError(error)) return result('timeout', `Mount timed out: ${String(error)}`);
			return result('invalid', `Cannot mount component: ${String(error)}`);
		}
		await performSteps(page, test.steps);
		await checkObservations(page, test.expect);
		if (runtimeErrors[0]) throw runtimeErrors[0];
		return result('pass');
	} catch (error) {
		return result(isTimeoutError(error) ? 'timeout' : 'fail', String(error));
	} finally {
		await context.close();
	}
}

async function withinMountTimeout(mount: Promise<void>): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timedOut = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => reject(new Error('Component mount exceeded 10 seconds.')), 10000);
	});
	try {
		await Promise.race([mount, timedOut]);
	} finally {
		clearTimeout(timer);
	}
}

async function loadComponent(
	page: Page,
	{ origin, entryFile }: FixtureServer,
	test: BoundBrowser,
	component: number
) {
	await page.route('**/*', (route) =>
		route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort()
	);
	await page.routeWebSocket('**/*', (socket) => socket.close());
	await page.goto(origin, { timeout });
	await page.evaluate(
		async ({ entry, component, props, slots }) => {
			const { mount } = await import(entry);
			await mount(component, props, slots);
		},
		{ entry: `/${entryFile}`, component, props: test.props, slots: test.slots }
	);
}

async function performSteps(page: Page, steps: BoundBrowser['steps']) {
	for (const step of steps) {
		const locator = select(page, step.target);
		if (step.action === 'click') await locator.click({ timeout });
		else await locator.pressSequentially(step.text, { timeout });
	}
}

async function checkObservations(page: Page, observations: BoundBrowser['expect']) {
	for (const observation of observations) {
		const locator =
			'text' in observation
				? page.getByText(observation.text, { exact: true })
				: select(page, observation.target);
		if ('value' in observation) await expect(locator).toHaveValue(observation.value, { timeout });
		else if ('checked' in observation)
			await expect(locator).toBeChecked({ checked: observation.checked, timeout });
		else if (observation.visible) await expect(locator).toBeVisible({ timeout });
		else await expect(locator).toBeHidden({ timeout });
	}
}

function select(page: Page, selector: BoundBrowser['steps'][number]['target']) {
	if ('label' in selector) return page.getByLabel(selector.label, { exact: true });
	return page.getByRole(selector.role, { name: selector.name, exact: true });
}
