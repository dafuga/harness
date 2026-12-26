import type { Page } from '@playwright/test';
import type { CaptureCollector } from '../../../planning-collaboration/design-command/prototypeReferenceCrops.types';

export async function collectPageControls(page: Page, name: string, collector: CaptureCollector) {
	const rows = await page.evaluate((part) => {
		const scope =
			globalThis.document.querySelector(
				`[data-part="${CSS.escape(part)}"], [data-m="${CSS.escape(part)}"]`
			) ?? globalThis.document.querySelector('main');
		if (!scope) return [];
		const elements = scope.querySelectorAll(
			'button,a,input,textarea,select,form,summary,[role],[data-field],[data-action]'
		);
		return Array.from(elements).map((el) => {
			const attr = (key: string) => el.getAttribute(key) ?? '';
			const key = ['data-action', 'data-field', 'id', 'name', 'href', 'aria-label'].find((k) =>
				attr(k)
			);
			const path: string[] = [];
			for (let node: Element | null = el; node && node !== scope; node = node.parentElement) {
				const index = Array.from(node.parentElement!.children).indexOf(node) + 1;
				path.unshift(node.localName + ':nth-child(' + index + ')');
			}
			const selector = key ? `[${key}="${CSS.escape(attr(key))}"]` : path.join(' > ');
			return {
				tag: el.localName,
				selector,
				role: attr('role'),
				href: attr('href'),
				route: attr('data-page'),
				action: attr('data-action'),
				field: attr('data-field'),
				label:
					attr('data-action') ||
					attr('data-field') ||
					attr('aria-label') ||
					attr('name') ||
					el.textContent?.trim().slice(0, 120)
			};
		});
	}, name);
	const controls = (collector.controls ??= new Map<string, unknown[]>());
	controls.set(name, [...(controls.get(name) ?? []), ...rows]);
}
