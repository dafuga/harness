// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
import type {
	ControlReading,
	ControlTrial,
	InteractInput,
	InteractSight,
	MarkedControl
} from './partInteract.types';
import { partClientGlobal } from './partInteractClient';
import { partSightScript } from './partSightScript';
import type { Edges } from './partVisibility.types';

const pageGlobal = 'partInteract';
/** How many controls of one part are tried: each costs two page loads. */
export const maxControls = 12;
/** What a hover or a click may take to show: a transition, then a frame. */
const settleMs = 250;
/** Room around a control in a picture, for the focus ring and the shadow that come with it. */
const room = 8;
const tabLimit = 40;

let script: Promise<string> | undefined;
/** The in-page functions of the interaction render, bundled once. */
const inPage = () => (script ??= partSightScript('partInteractPage.ts', pageGlobal));

type InPage = Record<string, (...asked: unknown[]) => unknown>;
const call = <T>(page: Page, method: string, ...asked: unknown[]) =>
	page.evaluate(
		([name, fn, rest]) => (globalThis as unknown as Record<string, InPage>)[name][fn](...rest),
		[pageGlobal, method, asked] as const
	) as Promise<T>;

const centre = ([left, top, right, bottom]: Edges) =>
	[(left + right) / 2, (top + bottom) / 2] as const;
const park = (page: Page, { width, height }: InteractInput['viewport']) =>
	page.mouse.move(width - 1, height - 1);

/**
 * The part, mounted afresh in an empty page, so one control's click never leaks into the next,
 * with the controls its rows name that can be clicked marked, and which they are.
 */
async function mounted(page: Page, input: InteractInput) {
	await page.setContent(input.html, { waitUntil: 'load' });
	await page.addScriptTag({ content: input.client });
	await page.addScriptTag({ content: await inPage() });
	await page.evaluate(
		([name, props]) =>
			(
				globalThis as unknown as Record<
					string,
					{ mountPart(target: unknown, props: unknown): void }
				>
			)[name].mountPart(globalThis.document.querySelector('#part'), props),
		[partClientGlobal, input.props] as const
	);
	await page.waitForTimeout(50);
	return call<MarkedControl[]>(page, 'markControls', input.rows);
}

const reading = (page: Page, index: number, reveal = false) =>
	call<ControlReading | null>(page, 'reading', index, reveal);

/** The control and its surroundings as pixels, with every transition run to its end. */
function pictureOf(page: Page, { doc }: ControlReading) {
	const [left, top, right, bottom] = doc;
	const [x, y] = [Math.max(0, Math.floor(left) - room), Math.max(0, Math.floor(top) - room)];
	const clip = { x, y, width: Math.ceil(right) + room - x, height: Math.ceil(bottom) + room - y };
	return page.screenshot({ clip, fullPage: true, animations: 'disabled' });
}

/** A fresh page with the control in view and the pointer away from it, as it reads there. */
async function ready(page: Page, input: InteractInput, index: number) {
	await mounted(page, input);
	const at = await reading(page, index, true);
	if (!at || at.hidden) return undefined;
	await park(page, input.viewport);
	await page.waitForTimeout(settleMs);
	return at;
}

/** Hover the control: does it stay where it is, and stay drawn. */
async function hovered(page: Page, input: InteractInput, index: number) {
	const from = await ready(page, input, index);
	if (!from) return undefined;
	const [x, y] = centre(from.edges);
	await page.mouse.move(x, y);
	await page.waitForTimeout(settleMs);
	const to = await reading(page, index);
	if (!to) return undefined;
	return { from: from.edges, to: to.edges, hidden: to.hidden };
}

/** Tab through the page until the control holds the keyboard focus. */
async function tabbedTo(page: Page, index: number) {
	for (let press = 0; press < tabLimit; press++) {
		await page.keyboard.press('Tab');
		const held = await page.evaluate(
			(want) => globalThis.document.activeElement?.getAttribute('data-part-try') === want,
			String(index)
		);
		if (held) return true;
	}
	return false;
}

/** Focus the control by the keyboard: does its picture show where the focus is. */
async function focused(page: Page, input: InteractInput, index: number) {
	const at = await ready(page, input, index);
	if (!at || at.disabled) return undefined;
	const plain = await pictureOf(page, at);
	if (!(await tabbedTo(page, index))) return undefined;
	const now = await reading(page, index);
	if (!now) return undefined;
	return { changed: !plain.equals(await pictureOf(page, now)) };
}

/** Click the control with the pointer: how its state and its picture answer. */
async function clicked(page: Page, input: InteractInput, index: number) {
	const at = await ready(page, input, index);
	if (!at) return undefined;
	const plain = await pictureOf(page, at);
	const [x, y] = centre(at.edges);
	await page.mouse.click(x, y);
	await page.evaluate(() => (globalThis.document.activeElement as HTMLElement | null)?.blur());
	await park(page, input.viewport);
	await page.waitForTimeout(settleMs);
	const after = await reading(page, index);
	if (!after) return undefined;
	const changed = !plain.equals(await pictureOf(page, after));
	return { before: at.state, after: after.state, changed };
}

/** One control tried by a person's hand: a step it could not take, or that threw, is left out. */
async function tried(page: Page, input: InteractInput, control: MarkedControl) {
	const step = async <T>(run: (page: Page, input: InteractInput, index: number) => Promise<T>) =>
		run(page, input, control.index).catch(() => undefined);
	const hover = await step(hovered);
	const focus = await step(focused);
	const click = await step(clicked);
	const trial: ControlTrial = { ...control, hover, focus, click };
	return trial;
}

/**
 * Try every clickable control of the part in the browser: hovered, focused with the keyboard and
 * clicked, each in a page that mounts the part afresh. What could not be tried says why.
 */
export async function interactIn(browser: Browser, input: InteractInput): Promise<InteractSight> {
	const context = await browser.newContext({ viewport: input.viewport, serviceWorkers: 'block' });
	try {
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		page.setDefaultTimeout(5000);
		const controls = await mounted(page, input);
		const trials: ControlTrial[] = [];
		for (const control of controls.slice(0, maxControls))
			trials.push(await tried(page, input, control));
		const left = controls.length - maxControls;
		return left > 0 ? { trials, skipped: `${left} more controls were left untried` } : { trials };
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		return { trials: [], skipped: said.split('\n')[0] };
	} finally {
		await context.close();
	}
}
