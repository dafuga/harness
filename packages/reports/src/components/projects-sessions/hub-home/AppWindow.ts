import type { AppPartSelection, VerifiedFrameEvent, PreviewMotion } from './AppWindow.types';
import type { AppEnvironmentItem } from './BrowserBar.types';

export const previewLinkKey = Symbol('hosted-preview-link');
function fraction(value: unknown): value is number {
	return typeof value === 'number' && value >= 0 && value <= 1;
}
export function sendPreviewMotion(
	target: { postMessage: (message: unknown, origin: string) => void },
	origin: string,
	value: PreviewMotion
) {
	if ('page' in value) {
		if (/^[a-zA-Z0-9_-]{1,80}$/.test(value.page))
			target.postMessage({ type: 'harness:navigate', page: value.page }, origin);
	} else if (fraction(value.scroll))
		target.postMessage({ type: 'harness:scroll', scroll: value.scroll }, origin);
}
export const hostedPreviewKey = Symbol('hosted-app-preview');
function trimmedText(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function parseFrameMessage(data: unknown): VerifiedFrameEvent | null {
	if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
	const record = data as Record<string, unknown>;
	if (record.type === 'harness:scrolled' && fraction(record.scroll))
		return { kind: 'scrolled', scroll: record.scroll };
	if (record.type === 'harness:page-changed') {
		const page = trimmedText(record.page);
		return page ? { kind: 'page-changed', page } : null;
	}
	if (record.type === 'harness:part-selected') {
		const part = trimmedText(record.part);
		if (!part) return null;
		return {
			kind: 'part-selected',
			part,
			page: trimmedText(record.page),
			label: trimmedText(record.label)
		};
	}
	return null;
}

export function buildPartSelection(
	event: Pick<AppPartSelection, 'part' | 'label' | 'page'>,
	environmentId: string,
	version: string
): AppPartSelection {
	return {
		part: event.part,
		...(event.label ? { label: event.label } : {}),
		...(event.page ? { page: event.page } : {}),
		environmentId,
		version
	};
}

export function classifyAppWindowState(
	env: AppEnvironmentItem | null | undefined,
	openInSecureBrowser: boolean
): 'missing' | 'secure-browser' | 'asleep' | 'not-live' | 'embed' {
	if (!env) return 'missing';
	if (openInSecureBrowser || env.state === 'secure-browser') return 'secure-browser';
	if (env.state === 'asleep' || env.canBeOpened === 'asleep') return 'asleep';
	if (env.state === 'not-live' || env.canBeOpened === 'not-live') return 'not-live';
	return 'embed';
}

export function attachFrameMessageListener(
	origin: string,
	getFrame: () => HTMLIFrameElement | undefined,
	onParsed: (event: VerifiedFrameEvent) => void
): () => void {
	function onMessage(event: MessageEvent) {
		const frame = getFrame();
		if (!frame || event.source !== frame.contentWindow || event.origin !== origin) return;
		const parsed = parseFrameMessage(event.data);
		if (parsed) onParsed(parsed);
	}
	window.addEventListener('message', onMessage);
	return () => window.removeEventListener('message', onMessage);
}
