import type { Page } from '@playwright/test';
import type { InspectedUiPartMatch } from './factoryRunUiPartCapture.types';
import { uiStage } from './factoryRunUiStage';

export function requireUiPartProof(condition: unknown, reason: string): asserts condition {
	if (!condition) throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED' });
}

export async function inspectUiPart(
	page: Page,
	part: string,
	fixture: boolean,
	width: number
): Promise<InspectedUiPartMatch[]> {
	const results = await uiStage('inspect-' + width, () =>
		page.locator('[data-part]').evaluateAll(
			(nodes, selected) => {
				const selectedPart = typeof selected === 'string' ? selected : selected.part;
				const hasContent = (node: Element) => {
					const label = (node as HTMLElement).innerText?.trim();
					return Boolean(
						label ||
						(typeof selected === 'string'
							? node.querySelector('svg,img,button,input')
							: Array.from(node.querySelectorAll('img,svg')).some((image) => {
									const rect = image.getBoundingClientRect();
									const drawn =
										image.tagName === 'IMG'
											? (image as HTMLImageElement).naturalWidth > 0
											: image.querySelector('path,circle,rect,polygon,line,use');
									return (
										drawn &&
										rect.width > 0 &&
										rect.height > 0 &&
										image.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
									);
								}))
					);
				};
				return nodes.map((node) => {
					const view = node.ownerDocument.defaultView!;
					if (node.getAttribute('data-part') === selectedPart) {
						if (node.ownerDocument.body.hasAttribute('data-hub-page'))
							view.scrollTo({ top: 0, left: 0, behavior: 'instant' });
						else node.scrollIntoView({ block: 'center', behavior: 'instant' });
					}
					const box = node.getBoundingClientRect();
					const painted = node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
					const inView = box.bottom > 0 && box.top < view.innerHeight;
					const visible = painted && box.width > 0 && box.height > 0 && inView;
					const meaningful = hasContent(node);
					const contained = view.document.documentElement.scrollWidth <= view.innerWidth;
					const fits = contained && box.left >= 0 && box.right <= view.innerWidth;
					const tag = node.tagName.toLowerCase();
					const cls = typeof (node as HTMLElement).className === 'string' ? (node as HTMLElement).className.trim() : '';
					const el = `<${tag} data-part="${node.getAttribute('data-part') ?? ''}"${cls ? ` class="${cls}"` : ''}>`;
					const textLen = ((node as HTMLElement).innerText ?? '').trim().length;
					return {
						part: node.getAttribute('data-part'),
						visible,
						meaningful,
						fits,
						el,
						box: `${Math.round(box.width)}x${Math.round(box.height)}`,
						scroll: `${view.document.documentElement.scrollWidth}/${view.innerWidth}`,
						textLen
					};
				});
			},
			fixture ? { part } : part
		)
	);
	return results.filter((result) => result.part === part);
}

export function formatRenderFailure(
	part: string,
	state: string,
	width: number,
	height: number,
	matches: InspectedUiPartMatch[],
	expected: { visible: boolean; meaningful: boolean; fits: boolean },
	errors: readonly string[] = []
): string {
	const prefix = `Invalid rendered part (state="${state}", part="${part}", viewport=${width}x${height}`;
	const errSuffix = errors.length ? ` consoleErrors=[${errors.slice(0, 3).join(' | ')}]` : '';
	if (matches.length === 0) return `${prefix}, check=missing-element): found 0 elements${errSuffix}`;
	if (matches.length > 1) return `${prefix}, check=duplicate-element): matches=${matches.length}${errSuffix}`;
	const m = matches[0];
	const failed = (['visible', 'meaningful', 'fits'] as const).filter((k) => m[k] !== expected[k]);
	return `${prefix}, check=${failed.join(',') || 'mismatch'}): element=${m.el} box=${m.box} scroll=${m.scroll} textLen=${m.textLen}${errSuffix}`;
}

/** Verify a shell-owned launcher renders an empty, inert clearance box carrying its label bindings. */
export async function verifyClearance(page: Page, props: Record<string, unknown>): Promise<void> {
	const valid = await page.locator('[data-part="vault-chief"]').evaluateAll(
		(nodes, labels) => {
			if (nodes.length !== 1) return false;
			const node = nodes[0] as HTMLElement;
			const box = node.getBoundingClientRect();
			const view = node.ownerDocument.defaultView!;
			const style = view.getComputedStyle(node);
			const empty = node.matches('div[aria-hidden="true"]:empty') && node.tabIndex < 0;
			const space =
				box.height >= 44 && box.height <= view.innerHeight && box.width >= view.innerWidth / 2;
			const bound =
				node.dataset.chiefLabel === labels.chief && node.dataset.phoneLabel === labels.phone;
			const controls = node.ownerDocument.querySelector(
				'button,a,input,select,textarea,[role="button"]'
			);
			return [empty, space, bound, !controls, style.pointerEvents === 'none'].every(Boolean);
		},
		{ chief: props.chiefLabel, phone: props.phoneLabel }
	);
	requireUiPartProof(valid, 'Invalid rendered part');
}

export function classifyUiPartKind(
	part: string,
	target?: string
): 'shell' | 'heading' | 'page' | 'card' {
	if (part.endsWith('Shell')) return 'shell';
	if (part.endsWith('Heading')) return 'heading';
	if (target) return target.includes('/pages/') ? 'page' : 'card';
	if (
		part.endsWith('Page') ||
		(/^Project[A-Z]/.test(part) && !part.endsWith('Card') && !part.endsWith('Widget'))
	) {
		return 'page';
	}
	return 'card';
}
