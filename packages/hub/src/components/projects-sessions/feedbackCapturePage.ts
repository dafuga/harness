export interface SensitiveRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface CapturedViewport {
	dataUrl: string;
	width: number;
	height: number;
	redactedCount: number;
}

export const SENSITIVE_SELECTOR = [
	'input[type="password"]',
	'input[type="hidden"]',
	'[data-sensitive]',
	'[data-private]',
	'[data-harness-sensitive]',
	'[autocomplete*="cc-" i]',
	'[autocomplete*="password" i]',
	'[autocomplete*="one-time-code" i]',
	'.sensitive',
	'input[name*="token" i]',
	'input[name*="secret" i]',
	'input[name*="password" i]',
	'input[name*="key" i]',
	'input[id*="password" i]',
	'input[aria-label*="password" i]',
	'input[placeholder*="password" i]',
	'textarea[name*="secret" i]',
	'textarea[name*="token" i]',
	'textarea[name*="password" i]'
].join(', ');

export const IGNORE_SELECTOR = '[data-feedback-ignore]';
const PNG_PREFIX = 'data:image/png;base64,';

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function escapeXmlAttr(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

const revealedPasswords = new WeakSet<Element>();
const watchedDocs = new WeakSet<Document>();
const SHOW_HIDE_RE = /\b(?:show|hide)\b/i;

/** Track inputs that are or ever were `type="password"` while the document is open. */
export function watchPasswordFields(doc: Document): () => void {
	for (const el of doc.querySelectorAll('input[type="password"]')) revealedPasswords.add(el);
	if (watchedDocs.has(doc) || typeof MutationObserver === 'undefined') return () => {};
	watchedDocs.add(doc);
	const observer = new MutationObserver((records) => {
		for (const rec of records) {
			if (rec.type === 'attributes' && rec.attributeName === 'type' && rec.target instanceof Element) {
				if (rec.oldValue?.toLowerCase() === 'password' || rec.target.getAttribute('type')?.toLowerCase() === 'password') {
					revealedPasswords.add(rec.target);
				}
			} else if (rec.type === 'childList') {
				for (const node of rec.addedNodes) {
					if (!(node instanceof Element)) continue;
					if (node.matches?.('input[type="password"]')) revealedPasswords.add(node);
					for (const child of node.querySelectorAll?.('input[type="password"]') ?? []) revealedPasswords.add(child);
				}
			}
		}
	});
	const target = doc.documentElement ?? doc.body;
	if (target) {
		observer.observe(target, { subtree: true, childList: true, attributes: true, attributeFilter: ['type'], attributeOldValue: true });
	}
	return () => observer.disconnect();
}

function isNextToShowHideControl(el: Element): boolean {
	if (el.tagName?.toUpperCase() !== 'INPUT') return false;
	const type = (el.getAttribute('type') ?? 'text').toLowerCase();
	if (type !== 'text') return false;
	const parent = el.parentElement;
	if (!parent) return false;
	for (const btn of parent.querySelectorAll('button, [role="button"]')) {
		const label = `${btn.textContent ?? ''} ${btn.getAttribute('aria-label') ?? ''}`;
		if (SHOW_HIDE_RE.test(label)) return true;
	}
	return false;
}

function isSensitiveElement(el: Element): boolean {
	return revealedPasswords.has(el) || el.matches?.(SENSITIVE_SELECTOR) || isNextToShowHideControl(el);
}

function pushClampedRect(
	box: DOMRect,
	offsetX: number,
	offsetY: number,
	viewportWidth: number,
	viewportHeight: number,
	out: SensitiveRect[]
): void {
	if (box.width <= 0 || box.height <= 0) return;
	const x = clamp(Math.floor(box.left + offsetX), 0, viewportWidth);
	const y = clamp(Math.floor(box.top + offsetY), 0, viewportHeight);
	const right = clamp(Math.ceil(box.right + offsetX), 0, viewportWidth);
	const bottom = clamp(Math.ceil(box.bottom + offsetY), 0, viewportHeight);
	if (right > x && bottom > y) out.push({ x, y, width: right - x, height: bottom - y });
}

function collectRectsInRoot(
	root: Document | ShadowRoot,
	offsetX: number,
	offsetY: number,
	viewportWidth: number,
	viewportHeight: number,
	out: SensitiveRect[]
): void {
	for (const el of root.querySelectorAll('*')) {
		if (isSensitiveElement(el) && typeof el.getBoundingClientRect === 'function') {
			pushClampedRect(el.getBoundingClientRect(), offsetX, offsetY, viewportWidth, viewportHeight, out);
		}
		const shadow = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
		if (shadow) {
			collectRectsInRoot(shadow, offsetX, offsetY, viewportWidth, viewportHeight, out);
		}
		if (el.tagName?.toUpperCase() === 'IFRAME' && typeof el.getBoundingClientRect === 'function') {
			const fb = el.getBoundingClientRect();
			let frameDoc: Document | null = null;
			try {
				frameDoc = (el as HTMLIFrameElement).contentDocument;
				// Accessing location.href throws SecurityError on cross-origin frames even if contentDocument is non-null.
				if (frameDoc && frameDoc.location) void frameDoc.location.href;
			} catch {
				frameDoc = null;
			}
			if (frameDoc) {
				collectRectsInRoot(frameDoc, offsetX + fb.left, offsetY + fb.top, viewportWidth, viewportHeight, out);
			} else {
				// Cross-origin iframe cannot be inspected: cover its entire area.
				pushClampedRect(fb, offsetX, offsetY, viewportWidth, viewportHeight, out);
			}
		}
	}
}

/** Collect viewport-clamped bounding rectangles for sensitive DOM regions (including open shadow roots & same-origin iframes). */
export function extractSensitiveRects(
	doc: Document,
	viewportWidth: number,
	viewportHeight: number
): SensitiveRect[] {
	const rects: SensitiveRect[] = [];
	collectRectsInRoot(doc, 0, 0, viewportWidth, viewportHeight, rects);
	return rects;
}

function getInputTag(el: Element): 'INPUT' | 'TEXTAREA' | null {
	if (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) return 'INPUT';
	if (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) return 'TEXTAREA';
	const tag = (el as { tagName?: unknown }).tagName;
	if (typeof tag !== 'string') return null;
	const upper = tag.toUpperCase();
	return upper === 'INPUT' || upper === 'TEXTAREA' ? upper : null;
}

/** Clone the document root, strip scripts/ignored controls/iframe srcdoc, and redact sensitive values. */
export function createRedactedClone(doc: Document): HTMLElement | null {
	const source = doc.body ?? doc.documentElement;
	if (!source) return null;
	const clone = source.cloneNode(true) as HTMLElement;
	// Copy tracked/revealed-password flags onto matching cloned inputs by DOM index before stripping
	const liveInputs = Array.from(source.querySelectorAll('input'));
	const clonedInputs = Array.from(clone.querySelectorAll('input'));
	for (let i = 0; i < Math.min(liveInputs.length, clonedInputs.length); i += 1) {
		if (revealedPasswords.has(liveInputs[i]!) || isNextToShowHideControl(liveInputs[i]!)) {
			clonedInputs[i]!.setAttribute('data-sensitive', 'true');
		}
	}
	for (const el of clone.querySelectorAll(`script, ${IGNORE_SELECTOR}`)) el.remove();
	for (const iframe of clone.querySelectorAll('iframe')) {
		iframe.removeAttribute('src');
		iframe.removeAttribute('srcdoc');
		iframe.setAttribute('data-redacted', 'true');
	}
	for (const el of clone.querySelectorAll(SENSITIVE_SELECTOR)) {
		el.setAttribute('data-redacted', 'true');
		const inputTag = getInputTag(el);
		if (inputTag) {
			(el as HTMLInputElement | HTMLTextAreaElement).value = '';
			el.setAttribute('value', '');
			el.setAttribute('placeholder', '••••••••');
			if (inputTag === 'TEXTAREA') el.textContent = '••••••••';
		} else {
			el.textContent = '••••••••';
		}
	}
	return clone;
}

function collectSameOriginCss(doc: Document, win?: Window): string {
	const sheets = doc.styleSheets ? Array.from(doc.styleSheets) : [];
	const origin = win?.location?.origin ?? doc.location?.origin;
	const baseHref = win?.location?.href ?? doc.location?.href ?? origin;
	const chunks: string[] = [];
	for (const sheet of sheets) {
		if (sheet.href && origin && origin !== 'null') {
			try {
				if (new URL(sheet.href, baseHref).origin !== origin) continue;
			} catch {
				continue;
			}
		}
		try {
			const rules = sheet.cssRules;
			if (!rules) continue;
			for (const rule of Array.from(rules)) chunks.push(rule.cssText);
		} catch {
			// Skip unreadable cross-origin stylesheets.
		}
	}
	return chunks.join('\n').replace(/<\/style/gi, '<\\/style');
}

function resolveBackground(doc: Document, win?: Window): string {
	for (const el of [doc.body, doc.documentElement]) {
		if (!el) continue;
		const bg = win?.getComputedStyle?.(el)?.backgroundColor;
		if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg;
	}
	return '#ffffff';
}

function buildSvgDataUrl(
	doc: Document,
	win: Window | undefined,
	clone: HTMLElement,
	width: number,
	height: number
): string {
	if (typeof XMLSerializer === 'undefined') throw new Error('XMLSerializer unavailable');
	const xhtml = new XMLSerializer().serializeToString(clone);
	const css = collectSameOriginCss(doc, win);
	const bg = escapeXmlAttr(resolveBackground(doc, win));
	const theme = escapeXmlAttr(doc.documentElement?.getAttribute('data-theme') ?? 'light');
	const rootClass = escapeXmlAttr(doc.documentElement?.className ?? '');
	const scrollX = Math.max(0, Math.round(win?.scrollX ?? doc.documentElement?.scrollLeft ?? 0));
	const scrollY = Math.max(0, Math.round(win?.scrollY ?? doc.documentElement?.scrollTop ?? 0));
	const translate =
		scrollX !== 0 || scrollY !== 0
			? `transform:translate(${-scrollX}px,${-scrollY}px);transform-origin:0 0;`
			: '';
	const svg = `<svg data-theme="${theme}" class="${rootClass}" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" class="${rootClass}" style="width:${width}px;height:${height}px;overflow:hidden;margin:0;padding:0;background:${bg};"><style>${css}</style><div style="${translate}width:100%;height:100%;">${xhtml}</div></div></foreignObject></svg>`;
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
	if (typeof Image === 'undefined') return Promise.reject(new Error('Image unavailable'));
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error('Image load failed'));
		img.src = src;
	});
}

function hasContentPixels(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
	if (typeof ctx.getImageData !== 'function') return true;
	const data = ctx.getImageData(0, 0, width, height).data;
	if (data.length < 4) return false;
	const [r0, g0, b0, a0] = [data[0], data[1], data[2], data[3]];
	for (let i = 0; i < data.length; i += 4) {
		if (data[i] !== r0 || data[i + 1] !== g0 || data[i + 2] !== b0 || data[i + 3] !== a0) return true;
	}
	return false;
}

/** Capture the current viewport as a PNG data URL with sensitive regions redacted. */
export async function captureViewportPng(
	doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
	win: Window | undefined = typeof window !== 'undefined' ? window : undefined
): Promise<CapturedViewport> {
	if (!doc) throw new Error('document unavailable');
	const width = Math.max(1, Math.round((win ? win.innerWidth : 1280) || 1280));
	const height = Math.max(1, Math.round((win ? win.innerHeight : 720) || 720));
	const clone = createRedactedClone(doc);
	if (!clone) throw new Error('document root unavailable');
	const sensitiveRects = extractSensitiveRects(doc, width, height);
	const canvas = doc.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('2D canvas context unavailable');
	const img = await loadImage(buildSvgDataUrl(doc, win, clone, width, height));
	ctx.drawImage(img, 0, 0, width, height);
	if (!hasContentPixels(ctx, width, height)) throw new Error('rendered capture is blank');
	if (sensitiveRects.length) {
		ctx.save();
		ctx.fillStyle = '#111827';
		for (const rect of sensitiveRects) ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
		ctx.restore();
	}
	const dataUrl = canvas.toDataURL('image/png');
	if (!dataUrl.startsWith(PNG_PREFIX) || dataUrl.length <= PNG_PREFIX.length) {
		throw new Error('Failed to encode PNG data URL');
	}
	return { dataUrl, width, height, redactedCount: sensitiveRects.length };
}

/** CapturePage action: returns a redacted PNG data URL or null on failure (never throws). */
export async function capturePage(
	doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
	win: Window | undefined = typeof window !== 'undefined' ? window : undefined
): Promise<string | null> {
	try {
		return (await captureViewportPng(doc, win)).dataUrl;
	} catch {
		return null;
	}
}
