import type { SensitiveRect } from './feedbackCapturePage.types';

export const SENSITIVE_SELECTOR = [
	'input',
	'textarea',
	'[contenteditable]:not([contenteditable="false"])',
	'[data-sensitive]',
	'[data-private]',
	'[data-secret]',
	'[data-credential]',
	'[data-harness-sensitive]',
	'[autocomplete*="cc-" i]',
	'[autocomplete*="password" i]',
	'[autocomplete*="one-time-code" i]',
	'.sensitive'
].join(', ');

export const IGNORE_SELECTOR = '[data-feedback-ignore]';

const revealedPasswords = new WeakSet<Element>();
const watchedDocs = new WeakSet<Document>();
const SHOW_HIDE_RE = /\b(?:show|hide)\b/i;

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/** Track inputs that are or ever were `type="password"` while the document is open. */
export function watchPasswordFields(doc: Document): () => void {
	for (const el of doc.querySelectorAll('input[type="password"]')) revealedPasswords.add(el);
	if (watchedDocs.has(doc) || typeof MutationObserver === 'undefined') return () => {};
	watchedDocs.add(doc);
	const observer = new MutationObserver((records) => records.forEach(trackField));
	const target = doc.documentElement ?? doc.body;
	if (target) {
		observer.observe(target, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['type'],
			attributeOldValue: true
		});
	}
	return () => observer.disconnect();
}

function trackField(rec: MutationRecord) {
	if (rec.type === 'attributes' && rec.target instanceof Element) {
		if (rec.oldValue?.toLowerCase() === 'password' || rec.target.matches('input[type="password"]'))
			revealedPasswords.add(rec.target);
	}
	for (const node of rec.addedNodes) {
		if (!(node instanceof Element)) continue;
		if (node.matches('input[type="password"]')) revealedPasswords.add(node);
		for (const child of node.querySelectorAll('input[type="password"]'))
			revealedPasswords.add(child);
	}
}

function isNextToShowHideControl(el: Element): boolean {
	if (el.tagName?.toUpperCase() !== 'INPUT') return false;
	if ((el.getAttribute('type') ?? 'text').toLowerCase() !== 'text') return false;
	const parent = el.parentElement;
	if (!parent) return false;
	for (const btn of parent.querySelectorAll('button, [role="button"]')) {
		if (SHOW_HIDE_RE.test(`${btn.textContent ?? ''} ${btn.getAttribute('aria-label') ?? ''}`))
			return true;
	}
	return false;
}

function isSensitiveElement(el: Element): boolean {
	return (
		revealedPasswords.has(el) || el.matches?.(SENSITIVE_SELECTOR) || isNextToShowHideControl(el)
	);
}

interface View {
	offsetX: number;
	offsetY: number;
	viewportWidth: number;
	viewportHeight: number;
}

function pushClampedRect(box: DOMRect, view: View, out: SensitiveRect[]): void {
	const { offsetX, offsetY, viewportWidth, viewportHeight } = view;
	if (box.width <= 0 || box.height <= 0) return;
	const x = clamp(Math.floor(box.left + offsetX), 0, viewportWidth);
	const y = clamp(Math.floor(box.top + offsetY), 0, viewportHeight);
	const right = clamp(Math.ceil(box.right + offsetX), 0, viewportWidth);
	const bottom = clamp(Math.ceil(box.bottom + offsetY), 0, viewportHeight);
	if (right > x && bottom > y) out.push({ x, y, width: right - x, height: bottom - y });
}

function collectRectsInRoot(root: Document | ShadowRoot, view: View, out: SensitiveRect[]): void {
	for (const el of root.querySelectorAll('*')) {
		if (isSensitiveElement(el)) {
			pushClampedRect(el.getBoundingClientRect(), view, out);
		}
		const shadow = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
		if (shadow) collectRectsInRoot(shadow, view, out);
		if (el.tagName !== 'IFRAME') continue;
		const fb = el.getBoundingClientRect();
		let frameDoc: Document | null = null;
		try {
			frameDoc = (el as HTMLIFrameElement).contentDocument;
			if (frameDoc && frameDoc.location) void frameDoc.location.href;
		} catch {
			frameDoc = null;
		}
		if (frameDoc)
			collectRectsInRoot(
				frameDoc,
				{ ...view, offsetX: view.offsetX + fb.left, offsetY: view.offsetY + fb.top },
				out
			);
		else pushClampedRect(fb, view, out);
	}
}

/** Collect viewport-clamped bounding rectangles for sensitive DOM regions (including open shadow roots & same-origin iframes). */
export function extractSensitiveRects(
	doc: Document,
	viewportWidth: number,
	viewportHeight: number
): SensitiveRect[] {
	const rects: SensitiveRect[] = [];
	collectRectsInRoot(doc, { offsetX: 0, offsetY: 0, viewportWidth, viewportHeight }, rects);
	return rects;
}

function getInputTag(el: Element): 'INPUT' | 'TEXTAREA' | null {
	if (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) return 'INPUT';
	if (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement)
		return 'TEXTAREA';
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
	copyScroll(doc, source, clone);
	markRevealed(source, clone);
	for (const el of clone.querySelectorAll(`script, ${IGNORE_SELECTOR}`)) el.remove();
	for (const iframe of clone.querySelectorAll('iframe')) {
		iframe.removeAttribute?.('src');
		iframe.removeAttribute?.('srcdoc');
		iframe.setAttribute?.('data-redacted', 'true');
	}
	for (const el of clone.querySelectorAll(SENSITIVE_SELECTOR)) {
		mask(el);
	}
	return clone;
}

function copyScroll(doc: Document, source: HTMLElement, clone: HTMLElement) {
	if (source.querySelectorAll && clone.querySelectorAll) {
		const originals = source.querySelectorAll<HTMLElement>('*');
		const copies = clone.querySelectorAll<HTMLElement>('*');
		for (let i = 0; i < originals.length; i++) {
			const el = originals[i],
				copy = copies[i];
			if (!copy || (!el.scrollLeft && !el.scrollTop)) continue;
			const wrapper = doc.createElement('div');
			wrapper.style.cssText = 'display:inherit;flex-direction:inherit;gap:inherit;flex:none;';
			wrapper.style.transform = 'translate(' + -el.scrollLeft + 'px,' + -el.scrollTop + 'px)';
			while (copy.firstChild) wrapper.appendChild(copy.firstChild);
			copy.appendChild(wrapper);
		}
	}
}

function markRevealed(source: HTMLElement, clone: HTMLElement) {
	const liveInputs =
		typeof source.querySelectorAll === 'function'
			? Array.from(source.querySelectorAll('input'))
			: [];
	const clonedInputs =
		typeof clone.querySelectorAll === 'function' ? Array.from(clone.querySelectorAll('input')) : [];
	for (let i = 0; i < Math.min(liveInputs.length, clonedInputs.length); i += 1) {
		if (revealedPasswords.has(liveInputs[i]!) || isNextToShowHideControl(liveInputs[i]!)) {
			clonedInputs[i]!.setAttribute('data-sensitive', 'true');
		}
	}
}

function mask(el: Element) {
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
