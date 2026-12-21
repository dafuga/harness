import { readFileSync } from 'node:fs';
import { unitJobs } from '../scripts/shared-checks/checkUnitJobs';
import { test, expect } from 'vitest';
import { PNG } from 'pngjs';
import { perception } from '../scripts/shared-checks/checkUnitPerception';
import { designTarget } from '../src/commands/planning-collaboration/design-command/prototypeDesignTarget';
import { comparePngStrict } from '../src/commands/planning-collaboration/design-command/prototypeStrictCompare';
function edge(x: number, y: number) {
	return x >= 14 && x <= 36 && (y === 32 || (y > 15 && y < 32 && (x === 14 || x === 36)));
}
function rowInk(row: number, x: number) {
	return row % 64 >= 24 && row % 64 < 35 && x > 12 && x < 155;
}
function icon(base: number, offset = 0, width = 52, empty = false) {
	const png = new PNG({ width, height: 52 });
	for (let i = 0; i < width * 52; i++) {
		const x = i % width,
			y = Math.floor(i / width) - offset;
		const active = !empty && edge(x, y);
		const value = active ? 244 : base;
		png.data.set([value, value, value, 255], i * 4);
	}
	return png;
}
test('small translations and neutral surface drift do not destroy shape similarity', () => {
	const ref = icon(48),
		built = icon(33, 1);
	const result = perception(ref, built);
	expect(result.offsetY).toBe(1);
	expect(result.backgroundShift).toBe(15);
	expect(result.perceptualMatch).toBeGreaterThan(90);
	expect(result.exactMatch).toBeLessThan(5);
	const args = [PNG.sync.write(built), PNG.sync.write(ref)] as const;
	const cropId = 'component-Notifications-default-phone';
	expect(comparePngStrict(...args, { cropId }).passed).toBe(false);
	expect(comparePngStrict(...args, { cropId, designTarget: 90 }).passed).toBe(true);
	expect(comparePngStrict(...args, { cropId, designTarget: 100 }).passed).toBe(false);
});
test('missing details or area cannot hide behind a matching background', () => {
	const ref = icon(40);
	expect(perception(ref, ref)).toMatchObject({
		exactMatch: 100,
		perceptualMatch: 100,
		offsetX: 0,
		offsetY: 0
	});
	expect(perception(ref, icon(40, 0, 52, true)).perceptualMatch).toBeLessThan(90);
	expect(perception(ref, icon(40, 0, 104)).perceptualMatch).toBeLessThanOrEqual(50);
	expect(designTarget('TaskCard')).toBe(90);
	expect(designTarget('TaskCard', { TaskCard: 97 })).toBe(97);
	expect(() => designTarget('TaskCard', { TaskCard: 101 })).toThrow();
});

test('fixed header and footer with a displaced body keep their own alignment', () => {
	const screen = (offset: number, erase = false) => {
		const png = new PNG({ width: 192, height: 384 });
		for (let y = 0; y < 384; y++)
			for (let x = 0; x < 192; x++) {
				const row = y >= 64 && y < 320 ? y - offset : y;
				const foreground = rowInk(row, x) && (!erase || y < 64 || y >= 320);
				const v = foreground ? 244 : 26;
				png.data.set([v, v, v, 255], 4 * (y * 192 + x));
			}
		return png;
	};
	const a = screen(0),
		b = screen(14),
		m = perception(a, b);
	expect(m.perceptualMatch).toBeGreaterThan(95);
	expect(m.perceptualMatch).toBeLessThan(100);
	expect(m.exactMatch).toBeLessThan(90);
	expect(perception(a, screen(14, true)).perceptualMatch).toBeLessThan(90);
	expect(
		comparePngStrict(PNG.sync.write(b), PNG.sync.write(a), {
			cropId: 'page-TasksPage-default-phone'
		}).passed
	).toBe(false);
});

test('each Hub page has its own layout case before content and depends on the shared shell', () => {
	const jobs = unitJobs(process.cwd());
	const pages = jobs.filter((j) => j.shot?.kind === 'page' && j.shot.state === 'default');
	expect(pages.length).toBeGreaterThanOrEqual(26);
	for (const page of pages) {
		const shot = page.shot!;
		const layout = jobs.find(
			(j) => j.id === 'component-AppShell-' + shot.route + '-default-' + shot.viewport
		);
		expect(layout?.shot?.route, shot.part).toBe(shot.route);
		expect(jobs.indexOf(layout!)).toBeLessThan(jobs.indexOf(page));
		expect(page.files.some((f) => f.endsWith('/AppShell.svelte'))).toBe(true);
	}
});

test('a transparent page slot earns no layout credit', async () => {
	const a = new PNG({ width: 100, height: 100 }),
		b = new PNG({ width: 100, height: 100 });
	a.data.fill(0);
	b.data.fill(0);
	expect(perception(a, b, true).perceptualMatch).toBe(0);
	a.data.fill(255, 0, 400);
	expect(perception(a, b, true).exactMatch).toBe(0);
	expect(perception(a, a, true).perceptualMatch).toBeCloseTo(100);
});

test('Hub prototype preview labels the shared layout once and preserves default source', async () => {
	const { describeHubLayout, previewDocument } =
		await import('../packages/reports/src/lib/projects-sessions/hub-home/prototypeFrame');
	const hub =
		"AppShell:CO('Menu and page frame','The menu, the page area, the side panel and the chat button. Every page sits inside it.') const made=n=>" +
		'<div class="mgc"></div>';
	const updated = describeHubLayout(hub);
	expect(updated).toContain('data-layout-part="AppShell"');
	expect(updated).toContain("AppShell:CO('Layout (AppShell)'");
	expect(describeHubLayout(updated)).toBe(updated);
	expect(previewDocument(hub, false, false)).toContain(hub);
	expect(previewDocument(hub, false, true)).toContain(updated);
});

test('registered page styles cannot override the shared header, navigation or outer spacing', () => {
	const sources = new Set(
		unitJobs(process.cwd())
			.filter((j) => j.shot?.kind === 'page')
			.flatMap((j) => j.files)
			.filter((f) => f.endsWith('Page.svelte'))
	);
	sources.add('packages/reports/src/components/projects-sessions/hub-home/QuotaMeter.svelte');
	sources.add('packages/hub/src/components/shared-primitives/tasks.css');
	for (const file of sources) {
		const css = readFileSync(file, 'utf8').split('<style').at(-1)!;
		expect(
			css.match(/[^{}]*\.(?:hs-page-head|hs-content|hs-sidebar|hs-tabbar|oh-actions)\)?\s*\{/g),
			file
		).toBeNull();
	}
});

test('desktop layout crops the visible title when the phone header is clipped', async () => {
	const { chromium } = await import('@playwright/test');
	const { layoutCrop } =
		await import('../src/commands/planning-collaboration/design-command/prototypeComparisonMode');
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ viewport: { width: 1000, height: 500 } });
		await page.setContent(`<style>div{position:absolute;width:30px;height:30px}
 .hs-page-head{width:1px;height:1px;clip-path:inset(50%)}
 .oh-heading{left:110px;top:40px;width:800px;background:red}</style>
 <div class="hs-content"><div class="hs-page-head"></div><div class="oh-heading"></div></div>
 <div class="hs-sidebar"></div><div class="oh-actions"><div aria-label="Notifications"></div><div class="chat"></div></div>`);
		const { bytes, frame } = await layoutCrop(page, 'home');
		expect(PNG.sync.read(frame).data[(200 * 1000 + 120) * 4 + 3]).toBe(255);
		const png = PNG.sync.read(bytes);
		expect(png.data[(50 * png.width + 120) * 4 + 3]).toBe(255);
		expect(png.data[(200 * png.width + 120) * 4 + 3]).toBe(0);
		await page.locator('.oh-heading').evaluate((e) => e.remove());
		await expect(layoutCrop(page, 'home')).rejects.toThrow('Missing AppShell region');
		await page.locator('.hs-content').evaluate((e) => {
			e.innerHTML =
				'<section data-part="SchedulesPage"><div class="compact-head" style="left:110px;top:40px;width:800px">Schedules</div></section>';
		});
		const compact = PNG.sync.read((await layoutCrop(page, 'reminders')).bytes);
		expect(compact.data[(50 * compact.width + 120) * 4 + 3]).toBe(255);
	} finally {
		await browser.close();
	}
});

test('schedules previews use the real calendar and job view states', async () => {
	const { scheduleProps } = await import('../packages/hub/tests/units/componentStates');
	for (const part of ['SchedulesCalendar', 'SchedulesJobs']) {
		for (const state of ['default', 'empty', 'loading', 'unavailable']) {
			const fixture = scheduleProps(part, state);
			expect(fixture?.view.state).toBe(state === 'unavailable' ? 'error' : state);
		}
	}
	expect(scheduleProps('TaskCard', 'empty')).toBeUndefined();
});

test('an in-flight layout supplies the matching page only once, without reusing stale frames', async () => {
	const { pageFrames } =
		await import('../src/commands/planning-collaboration/design-command/prototypeComparisonMode');
	const render = pageFrames();
	let calls = 0;
	const shot = {
		kind: 'page',
		part: 'HomePage',
		state: 'default',
		viewport: 'phone',
		route: 'home'
	} as const;
	const layout = { ...shot, kind: 'component', part: 'AppShell', state: 'home-default' } as const;
	const capture = async () => {
		calls++;
		return { image: Buffer.from('crop'), frame: Buffer.from('whole') };
	};
	const fresh = async () => {
		calls++;
		return { image: Buffer.from('fresh') };
	};
	const frames = await Promise.all([
		render(layout, capture),
		render(shot, fresh),
		render({ ...shot, viewport: 'desktop' }, fresh),
		render({ ...shot, state: 'empty' }, fresh)
	]);
	expect(frames.map((f) => f.toString())).toEqual(['crop', 'whole', 'fresh', 'fresh']);
	expect(calls).toBe(3);
	expect((await render(shot, fresh)).toString()).toBe('fresh');
	const failed = render(layout, async () => {
		throw Error('missing region');
	});
	const independent = render(shot, fresh);
	await expect(failed).rejects.toThrow('missing region');
	expect((await independent).toString()).toBe('fresh');
});
