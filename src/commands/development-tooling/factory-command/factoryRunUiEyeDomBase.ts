import type { Page } from '@playwright/test';

const COUNT_LABEL_RE_A = /^(\d+)\s+(?:apps?|items?|tasks?|agents?|projects?|plans?|runs?|reminders?|requests?)$/i;
const COUNT_LABEL_RE_B = /^(?:apps?|tasks?|agents?|projects?|plans?|runs?|reminders?|requests?)\s+(\d+)$/i;
const INVALID_PARAM_RE = /(?:^|\/):[A-Za-z_][\w-]*(?:\/|$|[?#])/;
const INVALID_NULL_RE = /(?:^|\/)(?:undefined|null)(?:\/|$|[?#])/i;

function parseCountLabel(text: string, isPill: boolean): number | null {
	const m = COUNT_LABEL_RE_A.exec(text) ?? COUNT_LABEL_RE_B.exec(text) ?? (isPill ? /^(\d+)$/.exec(text) : null);
	return m ? Number(m[1]) : null;
}

/** Shared exemption for deliberately visually-hidden screen-reader elements (exact 1px absolute clip). */
export function isVisuallyHiddenSrOnly(box: {
	pos: string;
	cw: number;
	ch: number;
	ox: string;
	oy?: string;
}): boolean {
	const clipped =
		box.ox === 'hidden' ||
		box.ox === 'clip' ||
		box.oy === 'hidden' ||
		box.oy === 'clip';
	return box.pos === 'absolute' && box.cw <= 1 && box.ch <= 1 && clipped;
}

function summarizeNavCounts(raw: {
	looseIconsOrButtons: number;
	clippedCandidates: Array<{ text: string; ox: string; pos: string; cw: number; ch: number; sw: number }>;
	countCandidates: Array<{ text: string; isPill: boolean }>;
	visibleItemCount: number;
	sectionTexts: string[];
	visibleNavItems: string[];
	visibleButtons: string[];
	activeNavItems: string[];
}) {
	const clippedTexts = (raw?.clippedCandidates ?? [])
		.filter((c) => {
			const clipped = c.ox === 'hidden' || c.ox === 'clip';
			return !isVisuallyHiddenSrOnly(c) && Boolean(c.text) && clipped && c.sw > c.cw + 2;
		})
		.map((c) => ({ text: c.text, scrollW: Math.round(c.sw), clientW: Math.round(c.cw) }));
	const countLabels = (raw?.countCandidates ?? []).flatMap((c) => {
		const n = parseCountLabel(c.text, c.isPill);
		return n !== null ? [{ text: c.text, count: n }] : [];
	});
	return {
		looseIconsOrButtons: raw?.looseIconsOrButtons ?? 0,
		clippedTexts,
		countLabels,
		visibleItemCount: raw?.visibleItemCount ?? 0,
		sectionTexts: raw?.sectionTexts ?? [],
		visibleNavItems: raw?.visibleNavItems ?? [],
		visibleButtons: raw?.visibleButtons ?? [],
		activeNavItems: raw?.activeNavItems ?? []
	};
}

async function collectRootAndHeadings(page: Page, part: string, isShell: boolean) {
	return page.evaluate(
		({ partName, shell }) => {
			const root =
				(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
				(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
				document.body;
			const vis = (el: Element) => {
				const r = el.getBoundingClientRect();
				return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
			};
			const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
			const rr = root.getBoundingClientRect();
			const firstEl = Array.from(root.querySelectorAll('h1,h2,a,p,article,section,header')).find((el) => vis(el) && txt(el).length > 0);
			const rootCs = getComputedStyle(root);
			const flexCenter = rootCs.display.includes('flex') && rootCs.flexDirection.startsWith('column') && rootCs.justifyContent === 'center';
			const gridCenter = rootCs.display.includes('grid') && rootCs.alignContent === 'center';
			const emptySkip = 'header, nav, .ex-crumb, .ex-tabs, [role="tablist"], [data-part="PageHeading"], .ny-head, button, a';
			const emptyStateBodyText = shell
				? ''
				: Array.from(root.querySelectorAll('p, .hx-notice, .empty, [role="status"], [role="alert"], [data-empty], dd, li'))
						.filter((el) => vis(el) && !el.closest(emptySkip) && txt(el).length > 0)
						.map(txt)
						.join(' ');
			const visibleIconControls = Array.from(root.querySelectorAll('button, a, [role="button"]'))
				.filter((el) => {
					if (!vis(el)) return false;
					const r = el.getBoundingClientRect();
					if (r.width < 43.5 || r.height < 43.5) return false;
					const label = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
					if (label.length < 2) return false;
					return Array.from(el.querySelectorAll('svg, img')).some((icon) => vis(icon));
				})
				.map((el) => {
					const r = el.getBoundingClientRect();
					const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
					return {
						el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
						label: (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim(),
						width: Math.round(r.width),
						height: Math.round(r.height)
					};
				})
				.slice(0, 6);
			return {
				viewport: { width: window.innerWidth, height: window.innerHeight },
				rootText: txt(root),
				rootRect: { top: rr.top, left: rr.left, right: rr.right, bottom: rr.bottom, width: rr.width, height: rr.height },
				firstContentTop: firstEl ? firstEl.getBoundingClientRect().top : null,
				h1s: Array.from(root.querySelectorAll('h1')).map((el) => ({ text: txt(el), visible: vis(el) })),
				headings: Array.from(root.querySelectorAll('h1,h2,h3,[role="heading"]')).map((el) => ({
					tag: el.tagName.toLowerCase(),
					text: txt(el),
					visible: vis(el)
				})),
				emptyStateBodyText,
				visibleIconControls,
				rootBoxStyle: {
					paddingTop: Math.round(parseFloat(rootCs.paddingTop) || 0),
					marginTop: Math.round(parseFloat(rootCs.marginTop) || 0),
					verticallyCentered: flexCenter || gridCenter
				}
			};
		},
		{ partName: part, shell: isShell }
	);
}

async function collectNavCountsAndClipped(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const cardSel = 'article,.hx-card,.ny-tile,[data-card]';
		const cardEls = [...(root.matches(cardSel) && vis(root) ? [root] : []), ...Array.from(root.querySelectorAll(cardSel)).filter(vis)];
		const looseSkip = 'a,button,header,nav,[aria-disabled="true"],.ny-review,[data-brand-mark],.ny-project-identity,.ny-identity,.ny-glyph--mark';
		const looseIconsOrButtons = Array.from(root.querySelectorAll('svg')).filter(
			(svg) => vis(svg) && !cardEls.some((c) => c.contains(svg)) && !svg.closest(looseSkip)
		).length;
		const clippedCandidates = Array.from(root.querySelectorAll('span,p,h1,h2,h3,h4,a,button,div,li')).filter(vis).map((el) => {
			const cs = getComputedStyle(el);
			return { text: txt(el), ox: cs.overflowX, pos: cs.position, cw: el.clientWidth, ch: el.clientHeight, sw: el.scrollWidth };
		});
		const countCandidates = Array.from(root.querySelectorAll('.hx-pill,[role="tab"],span,strong'))
			.filter((el) => vis(el) && !cardEls.some((c) => c.contains(el)))
			.map((el) => ({ text: txt(el), isPill: el.classList.contains('hx-pill') }));
		return {
			looseIconsOrButtons,
			clippedCandidates,
			countCandidates,
			visibleItemCount: cardEls.length,
			sectionTexts: Array.from(root.querySelectorAll('h1,h2,h3,button,[role="tab"],[role="heading"]')).filter(vis).map(txt).filter(Boolean),
			visibleNavItems: Array.from(root.querySelectorAll('nav a, nav button')).filter(vis).map(txt).filter(Boolean),
			visibleButtons: Array.from(root.querySelectorAll('button'))
				.filter((el) => vis(el) && !el.closest('nav') && el.id !== 'account-btn' && !el.classList.contains('acct-btn'))
				.map(txt)
				.filter(Boolean),
			activeNavItems: Array.from(root.querySelectorAll('nav [aria-current="page"], nav .is-active')).filter(vis).map(txt).filter(Boolean)
		};
	}, part);
	return summarizeNavCounts(raw);
}

export async function collectBaseDomMetrics(page: Page, part: string, isShell: boolean) {
	const [rootHead, navCounts] = await Promise.all([
		collectRootAndHeadings(page, part, isShell),
		collectNavCountsAndClipped(page, part)
	]);
	return { ...rootHead, ...navCounts };
}

export async function collectStyleAndHrefMetrics(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const optCandidates = Array.from(root.querySelectorAll('.hx-pill,.pill,.badge,.chip,.tag,.avatar,.circle,.dot,[data-field]')).filter(vis).map((el) => {
			const cs = getComputedStyle(el);
			const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : '';
			return {
				tag: el.tagName.toLowerCase(),
				label: `${el.tagName.toLowerCase()}${cls}`,
				hasContent: txt(el).length > 0 || Boolean(el.querySelector('svg,img,input,button,article')),
				sr: cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1,
				styled: (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0
			};
		});
		const links = Array.from(root.querySelectorAll('a[href]')).filter(vis).map((el) => ({ text: txt(el), href: (el.getAttribute('href') ?? '').trim() }));
		const styleTexts = Array.from(document.querySelectorAll('style')).filter((s) => !s.hasAttribute('data-hub-theme')).map((s) => s.textContent ?? '');
		const rStyle = getComputedStyle(root), dStyle = getComputedStyle(document.documentElement);
		const tokenVals: Record<string, boolean> = {};
		for (const css of styleTexts) {
			for (const m of css.matchAll(/var\(\s*(--hx-[a-z0-9-]+)\b/gi)) {
				tokenVals[m[1]] = Boolean(rStyle.getPropertyValue(m[1]).trim() || dStyle.getPropertyValue(m[1]).trim());
			}
		}
		return { optCandidates, links, bodyFontFamily: rStyle.fontFamily || getComputedStyle(document.body).fontFamily || '', tokenVals };
	}, part);
	const skipTags = new Set(['input', 'textarea', 'select', 'svg', 'img', 'main', 'ul', 'ol']);
	const emptyOptionalElements = (raw?.optCandidates ?? []).filter((c) => !skipTags.has(c.tag) && !c.hasContent && !c.sr && c.styled).map((c) => c.label);
	const invalidHrefs = (raw?.links ?? []).filter((l) => l.href && (INVALID_PARAM_RE.test(l.href) || INVALID_NULL_RE.test(l.href))).slice(0, 4);
	const unresolvedHxTokens = Object.entries(raw?.tokenVals ?? {}).filter(([, ok]) => !ok).map(([tok]) => tok);
	return { emptyOptionalElements, invalidHrefs, bodyFontFamily: raw?.bodyFontFamily ?? '', unresolvedHxTokens };
}
