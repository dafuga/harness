// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { DetectedLayout, LayoutRole, RawLandmark } from './layoutParts.types';

export const layoutRoleMeta: Record<LayoutRole, { id: string; name: string; description: string }> =
	{
		'app-shell': {
			id: 'AppShell',
			name: 'App shell',
			description: 'Shared application shell framing navigation and page content.'
		},
		sidebar: {
			id: 'Sidebar',
			name: 'Sidebar',
			description: 'Shared sidebar navigation rail.'
		},
		'top-bar': {
			id: 'TopBar',
			name: 'Top bar',
			description: 'Shared top header bar.'
		},
		'page-header': {
			id: 'PageHeader',
			name: 'Page header',
			description: 'Shared header strip with title and actions.'
		},
		'dialog-frame': {
			id: 'DialogFrame',
			name: 'Dialog frame',
			description: 'Shared modal dialog or sheet surface frame.'
		},
		'phone-tab-bar': {
			id: 'PhoneTabBar',
			name: 'Phone tab bar',
			description: 'Shared bottom navigation tab bar for phone screens.'
		}
	};

/** Runs in-page: collects visible landmark candidates in body-document-order. */
function collectLayoutCandidates() {
	const doc = globalThis.document;
	const [vw, vh] = [globalThis.innerWidth, globalThis.innerHeight];
	const all = Array.from(doc.body.querySelectorAll('*'));
	const dlgSel = '[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"]';
	const openDialog = Array.from(doc.body.querySelectorAll(dlgSel))
		.filter((el) => el.checkVisibility({ checkOpacity: true }))
		.at(-1);
	const dlgKids = new Set(openDialog ? Array.from(openDialog.children) : []);
	const layoutCls = /\b(?:page-?head(?:er)?|tab-?bar|bottom-?nav|app-?shell|hub-?frame)\b/i;
	const isInteresting = (el: Element, tag: string, cls: string) => {
		const role = el.getAttribute('role') ?? '';
		const named = Boolean(el.getAttribute('data-layout')) || layoutCls.test(cls);
		return (
			el === openDialog ||
			dlgKids.has(el) ||
			['aside', 'nav', 'header'].includes(tag) ||
			['banner', 'tablist'].includes(role) ||
			named
		);
	};
	const toRect = (el: Element) => {
		const b = el.getBoundingClientRect();
		const [x, y] = [Math.max(0, Math.floor(b.left)), Math.max(0, Math.floor(b.top))];
		const width = Math.min(vw, Math.ceil(b.right)) - x;
		const height = Math.min(vh, Math.ceil(b.bottom)) - y;
		return width > 0 && height > 0 ? { x, y, width, height } : null;
	};
	const items: RawLandmark[] = [];
	all.forEach((el, i) => {
		if (!el.checkVisibility({ checkOpacity: true })) return;
		const [tag, cls] = [el.tagName.toLowerCase(), el.getAttribute('class') ?? ''];
		const rect = isInteresting(el, tag, cls) ? toRect(el) : null;
		if (!rect) return;
		items.push({
			tag,
			cls,
			role: el.getAttribute('role') ?? '',
			dataLayout: el.getAttribute('data-layout') ?? '',
			elementId: 'e' + (i + 1),
			rect,
			inDialog: Boolean(openDialog?.contains(el)),
			isOpenDialog: el === openDialog,
			isDialogHead: dlgKids.has(el),
			inMain: Boolean(el.closest('main')),
			inAside: Boolean(el.parentElement?.closest('aside')),
			hasNav:
				Boolean(el.querySelector('nav,a,button')) || el.querySelectorAll('li,a,div').length >= 3
		});
	});
	return { vw, vh, hasDialog: Boolean(openDialog), items };
}

function isSidebar(c: RawLandmark, vw: number, vh: number) {
	const sideTag = c.tag === 'aside' || (c.tag === 'nav' && !c.inAside);
	if (c.inDialog || !sideTag || !c.hasNav) return false;
	const nearEdge = c.rect.x <= 40 || c.rect.x + c.rect.width >= vw - 40;
	const sized = c.rect.width >= 120 && c.rect.width <= 360 && c.rect.height >= vh * 0.5;
	return nearEdge && sized;
}

function isTopBar(c: RawLandmark, vw: number) {
	const headerLike = c.tag === 'header' || c.role === 'banner';
	const sized =
		c.rect.y <= 40 &&
		c.rect.height >= 36 &&
		c.rect.height <= 120 &&
		c.rect.width >= Math.max(480, vw * 0.5);
	return !c.inDialog && headerLike && sized;
}

function isDialogHead(c: RawLandmark) {
	if (!c.isDialogHead || c.rect.height < 32 || c.rect.height > 140) return false;
	return c.tag === 'header' || /(?:^|\b|-)(?:head|hd|header)(?:\b|-|$)/i.test(c.cls);
}

function isMainPageHeader(c: RawLandmark, topBarId?: string) {
	if (c.inDialog || !c.inMain || c.elementId === topBarId) return false;
	const named = c.tag === 'header' || /\bpage-?head(?:er)?\b/i.test(c.cls);
	return named && c.rect.height >= 36 && c.rect.height <= 140 && c.rect.width >= 480;
}

function isPhoneTabBar(c: RawLandmark, vw: number, vh: number) {
	const named = /\b(?:tab-?bar|bottom-?nav)\b/i.test(c.cls);
	const navLike = c.tag === 'nav' || c.role === 'tablist' || named;
	if (c.inDialog || !navLike || (vw > 600 && !named)) return false;
	const atBottom = c.rect.y + c.rect.height >= vh - 24;
	return atBottom && c.rect.height >= 36 && c.rect.height <= 104 && c.rect.width >= vw * 0.7;
}

function isAppShell(c: RawLandmark, vw: number, vh: number) {
	const explicit = c.dataLayout === 'app-shell' || /\b(?:app-?shell|hub-?frame)\b/i.test(c.cls);
	return !c.inDialog && explicit && c.rect.width >= vw * 0.8 && c.rect.height >= vh * 0.8;
}

/** Detects shared layout components on the currently rendered artboard. */
export async function detectLayoutLandmarks(page: Page): Promise<DetectedLayout[]> {
	const { vw, vh, hasDialog, items } = await page.evaluate(collectLayoutCandidates);
	const found: DetectedLayout[] = [];
	const push = (role: LayoutRole, c: RawLandmark | undefined, backdrop: boolean) => {
		if (!c || found.some((f) => f.layoutRole === role)) return;
		found.push({
			...layoutRoleMeta[role],
			layoutRole: role,
			elementId: c.elementId,
			rect: c.rect,
			backdrop
		});
	};
	const sidebar = items.find((c) => isSidebar(c, vw, vh));
	const topBar = items.find((c) => isTopBar(c, vw));
	push('sidebar', sidebar, hasDialog);
	push('top-bar', topBar, hasDialog);
	if (hasDialog) {
		push(
			'dialog-frame',
			items.find((c) => c.isOpenDialog),
			false
		);
		push('page-header', items.find(isDialogHead), false);
	} else {
		push(
			'page-header',
			items.find((c) => isMainPageHeader(c, topBar?.elementId)),
			false
		);
	}
	push(
		'phone-tab-bar',
		items.find((c) => isPhoneTabBar(c, vw, vh)),
		hasDialog
	);
	if (!sidebar && !topBar)
		push(
			'app-shell',
			items.find((c) => isAppShell(c, vw, vh)),
			hasDialog
		);
	return found;
}
