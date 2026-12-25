import type { Compare } from './pictures.types';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { z } from 'zod';

const label = z.string().min(1).max(120);
const id = z.string().regex(/^[a-zA-Z][a-zA-Z0-9-]{0,64}$/);
const size = z.number().int().min(100).max(4096);
const step = z.discriminatedUnion('do', [
	z.strictObject({
		do: z.literal('count'),
		components: z.array(id).min(1),
		expect: z.number().int().nonnegative()
	}),
	z.strictObject({ do: z.literal('click'), name: label }),
	z.strictObject({ do: z.literal('openFirst'), component: id }),
	z.strictObject({ do: z.literal('dialog'), visible: z.boolean() }),
	z.strictObject({ do: z.literal('escape') }),
	z.strictObject({
		do: z.literal('picture'),
		component: id,
		button: label.optional(),
		text: label.optional(),
		state: id,
		mode: z.enum(['capture', 'compare'])
	})
]);
export const pageChecks = z.strictObject({
	viewport: z.strictObject({ width: size, height: size }),
	steps: z.array(step).min(1).max(128)
});

// Candidates and approved references have different roots. A missing reference is never approved by a test.
export function recordPicture(
	file: string,
	mode: 'capture' | 'compare',
	actual: Buffer,
	options: { references: string; candidates: string; compare: Compare }
) {
	if (
		!/^[a-zA-Z][\w-]+\.png$/.test(file) ||
		resolve(options.candidates) === resolve(options.references)
	)
		throw Error('Invalid picture destination');
	const approved = join(options.references, file);
	const candidate = join(options.candidates, file);
	mkdirSync(options.candidates, { recursive: true });
	writeFileSync(candidate, actual);
	if (mode === 'capture' && !existsSync(approved)) return { file: candidate, status: 'unreviewed' };
	if (!existsSync(approved)) throw Error('Missing approved reference ' + file);
	const result = options.compare(readFileSync(approved), actual, 0);
	if (result.different !== 0) {
		if (result.diff) writeFileSync(candidate + '.diff.png', result.diff);
		throw Error('Picture mismatch ' + file + ' (' + result.different + ' pixels)');
	}
	return { file: candidate, status: 'matched' };
}

export async function checkPage(
	page: Page,
	url: string,
	raw: unknown,
	options: Parameters<typeof recordPicture>[3]
) {
	const { viewport, steps } = pageChecks.parse(raw);
	const pictures = new Map<string, ReturnType<typeof recordPicture>>();
	await page.setViewportSize(viewport);
	await page.goto(url);
	await page.waitForSelector('body[data-ready]');
	for (const action of steps) {
		switch (action.do) {
			case 'count': {
				const count = await page
					.locator(action.components.map((c) => '[data-part="' + c + '"]').join(','))
					.count();
				if (count !== action.expect)
					throw Error('Expected ' + action.expect + ' components, found ' + count);
				break;
			}
			case 'click':
				await page.getByRole('button', { name: action.name, exact: true }).click();
				break;
			case 'openFirst':
				await page
					.locator('[data-part="' + action.component + '"]')
					.first()
					.getByRole('button')
					.click();
				break;
			case 'dialog':
				await page.getByRole('dialog').waitFor({ state: action.visible ? 'visible' : 'hidden' });
				break;
			case 'escape':
				await page.keyboard.press('Escape');
				break;
			case 'picture':
				await capturePagePart(page, action, viewport, pictures, options);
				break;
		}
	}
	return [...pictures.values()];
}

async function capturePagePart(
	page: Page,
	action: Extract<z.infer<typeof pageChecks>['steps'][number], { do: 'picture' }>,
	viewport: { width: number; height: number },
	pictures: Map<string, ReturnType<typeof recordPicture>>,
	options: Parameters<typeof recordPicture>[3]
) {
	const file =
		[action.component, action.state, viewport.width + 'x' + viewport.height].join('-') + '.png';
	if (pictures.has(file)) throw Error('Duplicate component state ' + file);
	let target = page.locator('[data-part="' + action.component + '"]');
	if (action.button)
		target = target.filter({
			has: page.getByRole('button', { name: action.button, exact: true })
		});
	if (action.text) target = target.filter({ hasText: action.text });
	await target.waitFor();
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	const actual = await target.screenshot({
		animations: 'disabled',
		caret: 'hide',
		scale: 'css'
	});
	pictures.set(file, recordPicture(file, action.mode, actual, options));
}

// A host supplies the browser context and fixture. The plan can only select
// accessible controls and assert their state, never evaluate arbitrary code.
const control = z.strictObject({
	role: z.enum([
		'button',
		'heading',
		'navigation',
		'dialog',
		'group',
		'region',
		'textbox',
		'tab',
		'switch'
	]),
	name: label.optional(),
	prefix: z.boolean().optional(),
	checked: z.boolean().optional()
});
const target = z.strictObject({
	within: z.array(control).max(6).default([]),
	frame: z.boolean().default(false),
	control
});
const interactions = z
	.array(
		z.discriminatedUnion('do', [
			target.extend({ do: z.literal('click') }),
			target.extend({ do: z.literal('visible') }),
			target.extend({ do: z.literal('fill'), value: label }),
			z.strictObject({ do: z.literal('text'), within: z.array(control).max(6), value: label })
		])
	)
	.min(1)
	.max(128);

export async function checkInteractions(page: Page, raw: unknown) {
	const steps = interactions.parse(raw);
	const byRole = (item: z.infer<typeof control>) => ({
		name:
			item.prefix && item.name
				? new RegExp('^' + item.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
				: item.name,
		exact: !item.prefix,
		...(item.checked === undefined ? {} : { checked: item.checked })
	});
	for (const action of steps) {
		const [first, ...more] = action.within;
		let scope = first ? page.getByRole(first.role, byRole(first)) : page.locator('body');
		for (const parent of more) scope = scope.getByRole(parent.role, byRole(parent));
		if (action.do === 'text') {
			await scope.getByText(action.value, { exact: true }).waitFor({ state: 'visible' });
			continue;
		}
		const frame = scope.locator('iframe');
		if (action.frame && (await frame.getAttribute('sandbox')) !== 'allow-scripts')
			throw Error('Embedded preview must isolate the host origin');
		const host = action.frame ? frame.contentFrame() : scope;
		const element = host.getByRole(action.control.role, byRole(action.control));
		if (action.do === 'click') await element.click();
		else if (action.do === 'fill') await element.fill(action.value);
		else await element.waitFor({ state: 'visible' });
	}
	return steps.length;
}
