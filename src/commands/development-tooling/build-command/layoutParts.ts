// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { CropRect } from './designCropCandidates.types';
import type {
	DetectedLayout,
	LayoutBoard,
	LayoutRole,
	LayoutSlot,
	RawLandmark,
	ViewportSize
} from './layoutParts.types';

export const layoutRoleMeta: Record<LayoutRole, { id: string; name: string; description: string }> =
	{
		'app-shell': { id: 'AppShell', name: 'App shell', description: 'Shared application shell framing navigation and page content.' },
		sidebar: { id: 'Sidebar', name: 'Sidebar', description: 'Shared sidebar navigation shell with a page-content slot.' },
		'page-header': { id: 'PageHeader', name: 'Page header', description: 'Shared header strip with title and actions.' },
		'dialog-frame': { id: 'DialogFrame', name: 'Dialog frame', description: 'Shared modal dialog or sheet frame with a dialog-body slot.' },
		'phone-tab-bar': { id: 'PhoneTabBar', name: 'Phone tab bar', description: 'Shared bottom navigation tab bar for phone screens.' }
	};

/** Runs in-page: collects visible landmark candidates in body-document-order. */
function collectLayoutCandidates() {
	const doc = globalThis.document;
	const [vw, vh] = [globalThis.innerWidth, globalThis.innerHeight];
	const all = Array.from(doc.body.querySelectorAll('*'));
	const dlgSel = '[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"],.psheet';
	const openDialog = Array.from(doc.body.querySelectorAll(dlgSel))
		.filter((el) => el.checkVisibility({ checkOpacity: true }))
		.at(-1);
	const dlgKids = new Set(openDialog ? Array.from(openDialog.children) : []);
	const layoutCls =
		/\b(?:page-?head(?:er)?|tab-?bar|tabs|bottom-?nav|nav|app-?shell|hub-?frame)\b/i;
	const isInteresting = (el: Element, tag: string, cls: string) =>
		el === openDialog ||
		dlgKids.has(el) ||
		['aside', 'nav', 'header'].includes(tag) ||
		el.getAttribute('role') === 'tablist' ||
		Boolean(el.getAttribute('data-layout')) ||
		layoutCls.test(cls);
	const toRect = (el: Element) => {
		const b = el.getBoundingClientRect();
		const [x, y] = [Math.max(0, Math.floor(b.left)), Math.max(0, Math.floor(b.top))];
		const width = Math.min(vw, Math.ceil(b.right)) - x;
		const height = Math.min(vh, Math.ceil(b.bottom)) - y;
		return width > 0 && height > 0 ? { x, y, width, height } : null;
	};
	const inside = (el: Element, sel: string) => Boolean(el.parentElement?.closest(sel));
	const hasNav = (el: Element) =>
		Boolean(el.querySelector('nav,a,button')) || el.querySelectorAll('li,a,div').length >= 3;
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
			inAside: inside(el, 'aside'),
			inSection: inside(el, 'section,article,.card'),
			hasHeading: Boolean(el.querySelector('h1,h2,[role="heading"]')),
			hasNav: hasNav(el)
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

function isDialogHead(c: RawLandmark) {
	if (!c.isDialogHead || c.rect.height < 32 || c.rect.height > 140) return false;
	return c.tag === 'header' || /(?:^|\b|-)(?:head|hd|header)(?:\b|-|$)/i.test(c.cls);
}

function isHeaderStripSize(rect: CropRect) {
	return rect.height >= 36 && rect.height <= 140 && rect.width >= 480;
}

function isNamedPageHeader(c: RawLandmark) {
	return c.inMain && (c.dataLayout === 'page-header' || /\bpage-?head(?:er)?\b/i.test(c.cls));
}

function isMainPageHeader(c: RawLandmark) {
	if (c.inDialog || c.inAside || c.inSection) return false;
	if (!isHeaderStripSize(c.rect)) return false;
	return isNamedPageHeader(c) || (c.tag === 'header' && c.hasHeading && c.rect.y <= 160);
}

function isPhoneTabNavElement(c: RawLandmark, vw: number) {
	if (vw > 600) return /\b(?:tab-?bar|bottom-?nav)\b/i.test(c.cls);
	return (
		c.tag === 'nav' || c.role === 'tablist' || /\b(?:tab-?bar|tabs|bottom-?nav|nav)\b/i.test(c.cls)
	);
}

function isPhoneTabBar(c: RawLandmark, vw: number, vh: number) {
	if (c.inDialog || !isPhoneTabNavElement(c, vw)) return false;
	const atBottom = c.rect.y + c.rect.height >= vh - 24;
	return atBottom && c.rect.height >= 36 && c.rect.height <= 110 && c.rect.width >= vw * 0.7;
}

function isAppShell(c: RawLandmark, vw: number, vh: number) {
	const explicit = c.dataLayout === 'app-shell' || /\b(?:app-?shell|hub-?frame)\b/i.test(c.cls);
	return !c.inDialog && explicit && c.rect.width >= vw * 0.8 && c.rect.height >= vh * 0.8;
}

function sidebarSlot(rect: CropRect, vw: number): LayoutSlot | null {
	const leftSide = rect.x <= 40;
	const x = leftSide ? rect.x + rect.width : 0;
	const width = leftSide ? vw - x : rect.x;
	return width >= 120 ? { name: 'page-content', x, y: rect.y, width, height: rect.height } : null;
}

function dialogBodySlot(dlg: CropRect, head?: CropRect): LayoutSlot {
	if (head) {
		const y = head.y + head.height;
		const height = Math.max(24, dlg.y + dlg.height - y);
		return { name: 'dialog-body', x: dlg.x, y, width: dlg.width, height };
	}
	return {
		name: 'dialog-body',
		x: dlg.x + 12,
		y: dlg.y + 12,
		width: Math.max(24, dlg.width - 24),
		height: Math.max(24, dlg.height - 24)
	};
}

function toDetectedLayout(
	role: LayoutRole,
	c: RawLandmark,
	meta: {
		viewport: ViewportSize;
		artboard: string;
		artboardIndex: number;
		backdrop: boolean;
		slot: LayoutSlot | null;
	}
): DetectedLayout {
	return {
		...layoutRoleMeta[role],
		layoutRole: role,
		elementId: c.elementId,
		rect: c.rect,
		...meta
	};
}

/** The header inside main that `harness.build.json` names as this artboard's page header. */
function namedHeader(items: RawLandmark[], artboard: string, rules: LayoutBoard['pageHeaders']) {
	const rule = rules?.find((named) => named.artboard === artboard);
	if (!rule) return undefined;
	const [tag, cls] = rule.element.split('.');
	return items.find((c) => c.inMain && c.tag === tag && c.cls === cls);
}

/** Detects reusable layout components on the currently rendered artboard. */
export async function detectLayoutLandmarks(
	page: Page,
	board: LayoutBoard
): Promise<DetectedLayout[]> {
	const { vw, vh, hasDialog, items } = await page.evaluate(collectLayoutCandidates);
	const base = {
		viewport: { width: vw, height: vh },
		artboard: board.artboard,
		artboardIndex: board.artboardIndex
	};
	const found: DetectedLayout[] = [];
	const push = (
		role: LayoutRole,
		c: RawLandmark | undefined,
		backdrop: boolean,
		slot: LayoutSlot | null
	) => {
		if (!c || found.some((f) => f.layoutRole === role)) return;
		found.push(toDetectedLayout(role, c, { ...base, backdrop, slot }));
	};
	if (board.phoneOnly) {
		if (vw <= 600)
			push(
				'phone-tab-bar',
				items.find((c) => isPhoneTabBar(c, vw, vh)),
				hasDialog,
				null
			);
		return found;
	}
	const sidebar = items.find((c) => isSidebar(c, vw, vh));
	push('sidebar', sidebar, hasDialog, sidebar ? sidebarSlot(sidebar.rect, vw) : null);
	push('page-header', namedHeader(items, board.artboard, board.pageHeaders), false, null);

	if (hasDialog) {
		const dlg = items.find((c) => c.isOpenDialog);
		const head = items.find(isDialogHead);
		push('dialog-frame', dlg, false, dlg ? dialogBodySlot(dlg.rect, head?.rect) : null);
		push('page-header', head, false, null);
	} else {
		push('page-header', items.find(isMainPageHeader), false, null);
	}
	push(
		'phone-tab-bar',
		items.find((c) => isPhoneTabBar(c, vw, vh)),
		hasDialog,
		null
	);
	if (!sidebar) {
		const shell = items.find((c) => isAppShell(c, vw, vh));
		push('app-shell', shell, hasDialog, shell ? { name: 'page-content', ...shell.rect } : null);
	}
	return found;
}
