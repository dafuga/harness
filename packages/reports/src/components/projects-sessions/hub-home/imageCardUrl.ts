// @harness-uid u_imgcardurl
const SAFE_DATA_IMAGE_BASE64 =
	/^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/i;
const SAFE_DATA_IMAGE_UTF8_SVG = /^data:image\/svg\+xml;charset=utf-8,/i;
const UNSAFE_SVG_SNIPPET = /<script\b|javascript:|vbscript:|\bon[a-z]+\s*=|<foreignObject\b/i;

function hasControlChars(value: string): boolean {
	for (let index = 0; index < value.length; index += 1) {
		const code = value.charCodeAt(index);
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
}

function safeSvgDataUrl(value: string): string | undefined {
	const payload = value.slice(value.indexOf(',') + 1);
	let decoded = payload;
	try {
		decoded = decodeURIComponent(payload);
	} catch {
		return undefined;
	}
	return UNSAFE_SVG_SNIPPET.test(decoded) ? undefined : value;
}

function safeHttpsUrl(value: string): string | undefined {
	if (!URL.canParse(value)) return undefined;
	const parsed = new URL(value);
	if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return undefined;
	return parsed.href;
}

/** Validates an image source for ImageCard: https URLs, same-origin paths, or safe data:image URIs. */
export function safeImageUrl(raw: string | null | undefined): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const value = raw.trim();
	if (!value || hasControlChars(value)) return undefined;
	if (value.startsWith('/')) {
		return value.startsWith('//') || value.includes('\\') ? undefined : value;
	}
	if (SAFE_DATA_IMAGE_BASE64.test(value)) return value;
	if (SAFE_DATA_IMAGE_UTF8_SVG.test(value)) return safeSvgDataUrl(value);
	return safeHttpsUrl(value);
}
