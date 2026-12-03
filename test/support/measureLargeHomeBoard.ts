import { expect, type Locator, type Page } from './browserTest';

const column = '.hb-column[data-column="todo"]';
const lastCard = '[aria-posinset="1202"]';
const baseline = process.env.HARNESS_HOME_BOARD_UNWINDOWED === '1';

async function refillLargeHomeBoard(page: Page) {
	const search = page.getByRole('searchbox', { name: 'Search tasks' });
	await search.fill('no synthetic work matches this');
	await expect(page.locator(column).locator('.hb-card')).toHaveCount(0);
	return search.evaluate(async (element: HTMLInputElement, selector) => {
		const { ownerDocument } = element;
		const view = ownerDocument.defaultView!;
		const start = performance.now();
		element.value = '';
		element.dispatchEvent(new Event('input', { bubbles: true }));
		while (performance.now() - start < 2_000) {
			await new Promise((resolve) => view.requestAnimationFrame(resolve));
			const card = ownerDocument.querySelector(selector);
			if (card) {
				card.getBoundingClientRect();
				return performance.now() - start;
			}
		}
		throw new Error('Clearing search did not restore the board.');
	}, `${column} .hb-card`);
}

/** Scrolls the list's end into view: the list itself, the web shell's scroll area or the page. */
function scrollListEnd(list: Locator): Promise<number> {
	return list.evaluate((element) => {
		const { ownerDocument } = element;
		const view = ownerDocument.defaultView!;
		const scrollStart = performance.now();
		const scrolls = (area: Element) =>
			/auto|scroll/.test(view.getComputedStyle(area).overflowY) &&
			area.scrollHeight > area.clientHeight;
		let area =
			view.getComputedStyle(element).overflowY === 'auto' ? element : element.parentElement;
		while (area && area !== element && !scrolls(area)) area = area.parentElement;
		if (area === element) element.scrollTop = element.scrollHeight;
		else {
			const scroller = area ?? ownerDocument.scrollingElement!;
			const bottom = area ? area.getBoundingClientRect().bottom : view.innerHeight;
			scroller.scrollTop += element.getBoundingClientRect().bottom - bottom + 150;
		}
		return scrollStart;
	});
}

async function scrollToLast(list: Locator) {
	await list.scrollIntoViewIfNeeded();
	const scrollStart = await scrollListEnd(list);
	return list.evaluate(
		async (element, { selector, scrollStart }) => {
			const { ownerDocument } = element;
			const view = ownerDocument.defaultView!;
			while (performance.now() - scrollStart < 2_000) {
				await new Promise((resolve) => view.requestAnimationFrame(resolve));
				const mounted = element.querySelectorAll('.hb-card');
				const last =
					element.querySelector(selector) ?? (mounted.length === 1202 ? mounted[1201] : null);
				const end = last?.getBoundingClientRect();
				const clip = element.getBoundingClientRect();
				if (
					end &&
					end.bottom > Math.max(0, clip.top) &&
					end.top < Math.min(view.innerHeight, clip.bottom)
				) {
					return {
						scrollMs: performance.now() - scrollStart,
						mountedLast: mounted.length,
						totalMounted: ownerDocument.querySelectorAll('.hb-card').length
					};
				}
			}
			throw new Error('The final task never entered the viewport.');
		},
		{ selector: lastCard, scrollStart }
	);
}

export async function measureLargeHomeBoard(page: Page, surface: string) {
	const todo = page.locator(column);
	const list = todo.getByRole('list', { name: 'To do tasks' });
	const cards = todo.locator('.hb-card');
	await expect(todo.locator('.hb-count')).toHaveText('1202');
	await expect(cards.first()).toBeVisible();
	const mountedFirst = await cards.count();
	const refillMs = await refillLargeHomeBoard(page);
	const stats = await scrollToLast(list);
	console.log(
		`Large Home board (${surface}) ${JSON.stringify({ mountedFirst, refillMs, ...stats })}`
	);
	if (baseline) {
		expect(mountedFirst).toBe(1202);
		return;
	}
	expect(mountedFirst).toBeLessThan(22);
	expect(stats.mountedLast).toBeLessThan(22);
	const last = todo.locator(lastCard);
	await expect(last).toBeInViewport();
	const trigger = last.getByRole('button');
	await trigger.click();
	const detail = page.getByRole('dialog');
	await expect(detail).toBeVisible();
	await detail.getByRole('button', { name: 'Close' }).click();
	await expect(trigger).toBeFocused();
}
