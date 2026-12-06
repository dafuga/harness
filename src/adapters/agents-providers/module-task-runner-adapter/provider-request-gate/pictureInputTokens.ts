// @harness-uid u_rw64iex44n
import type { CountInputTokens } from './requestContext.types';

const patch = 28;
const pictureOverhead = 256;
const encryptedCharsPerToken = 3;
const dataUrl = /^data:image\/[a-z0-9.+-]+;base64,/i;

/**
 * Estimate request input, counting each readable inline picture by its pixels (one token per
 * 28-pixel patch plus a flat overhead), encrypted thinking/reasoning payloads by encoded length,
 * and omitting cache_control metadata. Unreadable picture data stays counted as text.
 */
export function inputTokens(value: unknown, count: CountInputTokens): number {
	let extra = 0;
	const text = JSON.stringify(value, function (this: unknown, key: string, item: unknown) {
		if (key === 'cache_control') return undefined;
		if (typeof item !== 'string') return item;
		const encrypted = encryptedTokens(this, key, item);
		if (encrypted !== undefined) {
			extra += encrypted;
			return '';
		}
		const encoded = pictureData(this, key, item);
		const pixels = encoded === undefined ? undefined : pictureSize(encoded);
		if (!pixels) return item;
		extra += Math.ceil(pixels[0] / patch) * Math.ceil(pixels[1] / patch) + pictureOverhead;
		return '';
	});
	return (text === undefined ? 0 : count(text)) + extra;
}

const encryptedField: Record<string, string> = {
	thinking: 'signature',
	redacted_thinking: 'data',
	reasoning: 'encrypted_content'
};

/** Estimate tokens for opaque base64 thinking signatures and encrypted reasoning payloads. */
function encryptedTokens(holder: unknown, key: string, item: string): number | undefined {
	const block = holder as { type?: unknown; thinking?: unknown } | null;
	if (!block || typeof block.type !== 'string' || encryptedField[block.type] !== key)
		return undefined;
	if (block.type === 'thinking' && typeof block.thinking === 'string' && block.thinking.length > 0)
		return 0;
	return Math.ceil(item.length / encryptedCharsPerToken);
}

/** The base64 of a data URL, or of a `data` field beside an image media type. */
function pictureData(holder: unknown, key: string, item: string): string | undefined {
	const prefix = dataUrl.exec(item)?.[0];
	if (prefix) return item.slice(prefix.length);
	const media = (holder as { media_type?: unknown } | null)?.media_type;
	return key === 'data' && typeof media === 'string' && media.startsWith('image/')
		? item
		: undefined;
}

function pictureSize(encoded: string): [number, number] | undefined {
	const bytes = Buffer.from(encoded, 'base64');
	const size = pngSize(bytes) ?? gifSize(bytes) ?? webpSize(bytes) ?? jpegSize(bytes);
	return size && size[0] > 0 && size[1] > 0 ? size : undefined;
}

function pngSize(bytes: Buffer): [number, number] | undefined {
	if (bytes.length < 24 || bytes.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n') return undefined;
	if (bytes.toString('latin1', 12, 16) !== 'IHDR') return undefined;
	return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function gifSize(bytes: Buffer): [number, number] | undefined {
	if (bytes.length < 10 || !/^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6))) return undefined;
	return [bytes.readUInt16LE(6), bytes.readUInt16LE(8)];
}

function webpSize(bytes: Buffer): [number, number] | undefined {
	if (bytes.length < 30 || bytes.toString('latin1', 0, 4) !== 'RIFF') return undefined;
	const format = bytes.toString('latin1', 8, 16);
	if (format === 'WEBPVP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
	if (format === 'WEBPVP8 ')
		return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
	if (format !== 'WEBPVP8L' || bytes[20] !== 0x2f) return undefined;
	const bits = bytes.readUInt32LE(21);
	return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
}

/** Walk JPEG segments to the first start-of-frame, which carries the height and width. */
function jpegSize(bytes: Buffer): [number, number] | undefined {
	if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
	let offset = 2;
	while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
		const marker = bytes[offset + 1];
		if (startOfFrame(marker))
			return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
		offset += segmentLength(bytes, offset, marker);
	}
	return undefined;
}

function startOfFrame(marker: number): boolean {
	return marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
}

/** Fill bytes and markers without a payload advance by themselves; the rest state their length. */
function segmentLength(bytes: Buffer, offset: number, marker: number): number {
	if (marker === 0xff) return 1;
	if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) return 2;
	return 2 + bytes.readUInt16BE(offset + 2);
}
