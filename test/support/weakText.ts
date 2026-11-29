import type { Page } from '@playwright/test';

/** Runs in the page: paints colours on a canvas to measure text against what lies under it. */
function contrastTools() {
	const canvas = globalThis.document
		.createElement('canvas')
		.getContext('2d', { willReadFrequently: true })!;
	const rgba = (color: string) => {
		canvas.clearRect(0, 0, 1, 1);
		canvas.fillStyle = color;
		canvas.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
		return [r, g, b, a / 255];
	};
	const over = (top: number[], under: number[]) =>
		[0, 1, 2].map((at) => top[at] * top[3] + under[at] * (1 - top[3]));
	const luminance = (rgb: number[]) => {
		const [r, g, b] = rgb.slice(0, 3).map((value) => {
			const part = value / 255;
			return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const fill = (element: Element) => {
		const layers: number[][] = [];
		for (let at: Element | null = element; at; at = at.parentElement) {
			const style = globalThis.getComputedStyle(at);
			/* A gradient sits over the fill; its last stop is the one that holds the text. */
			const stops = style.backgroundImage.match(/(?:rgba?|color|oklab)\([^()]*\)/g);
			if (stops) layers.push(rgba(stops.at(-1)!));
			layers.push(rgba(style.backgroundColor));
		}
		const root = globalThis.getComputedStyle(globalThis.document.documentElement);
		return layers
			.reverse()
			.reduce((under, layer) => over(layer, under), rgba(root.backgroundColor));
	};
	return (element: Element) => {
		const back = fill(element);
		const ink = over(rgba(globalThis.getComputedStyle(element).color), back);
		const [low, high] = [luminance(ink), luminance(back)].sort((a, b) => a - b);
		return (high + 0.05) / (low + 0.05);
	};
}

/**
 * Every visible run of text measured as painted: its colour against the fills of the element and
 * its ancestors. Lists text under 3:1, the floor below which a card, chip or column title is not
 * readable. Disabled controls are exempt, as in WCAG.
 */
export async function weakText(page: Page, least = 3): Promise<string[]> {
	const contrast = await page.evaluateHandle(contrastTools);
	return page.evaluate(
		({ contrast, least }) => {
			const found = new Set<string>();
			const walker = globalThis.document.createTreeWalker(
				globalThis.document.body,
				4 /* NodeFilter.SHOW_TEXT */
			);
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				const element = node.parentElement!;
				const words = node.textContent!.trim();
				if (!words || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
					continue;
				const box = element.getBoundingClientRect();
				if (box.width < 2 || box.height < 2 || element.closest(':disabled, script, style, svg'))
					continue;
				const ratio = contrast(element);
				if (ratio < least)
					found.add(
						`${ratio.toFixed(2)} ${element.className || element.tagName}: ${words.slice(0, 40)}`
					);
			}
			return [...found];
		},
		{ contrast, least }
	);
}
