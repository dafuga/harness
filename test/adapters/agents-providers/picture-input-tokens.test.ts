import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { inputTokens } from '../../../src/adapters/agents-providers/module-task-runner-adapter/provider-request-gate/pictureInputTokens';

const characters = (text: string) => text.length;
const filler = Buffer.alloc(30_000, 0x5a);
/** 640 x 480 is 23 x 18 patches of 28 pixels, plus the flat 256 a picture always costs. */
const picture = 23 * 18 + 256;

function header(hex: string, write: (bytes: Buffer) => void): string {
	const bytes = Buffer.concat([Buffer.from(hex, 'hex'), Buffer.alloc(16)]);
	write(bytes);
	return Buffer.concat([bytes, filler]).toString('base64');
}

const formats = {
	png: header('89504e470d0a1a0a0000000d49484452', (bytes) => {
		bytes.writeUInt32BE(640, 16);
		bytes.writeUInt32BE(480, 20);
	}),
	gif: header('474946383961', (bytes) => {
		bytes.writeUInt16LE(640, 6);
		bytes.writeUInt16LE(480, 8);
	}),
	jpeg: header('ffd8ffe000044a46ffffc0001108', (bytes) => {
		bytes.writeUInt16BE(480, 14);
		bytes.writeUInt16BE(640, 16);
	}),
	webp: header('524946460000000057454250565038580a00000000000000', (bytes) => {
		bytes.writeUIntLE(639, 24, 3);
		bytes.writeUIntLE(479, 27, 3);
	})
};

test('a readable inline picture counts by its pixels in every format the providers accept', () => {
	for (const [format, data] of Object.entries(formats)) {
		const source = { type: 'base64', media_type: `image/${format}`, data };
		const url = { type: 'input_image', image_url: `data:image/${format};base64,${data}` };
		expect([format, inputTokens(source, characters)]).toEqual([
			format,
			characters(JSON.stringify({ ...source, data: '' })) + picture
		]);
		expect([format, inputTokens([url], characters)]).toEqual([
			format,
			characters(JSON.stringify([{ ...url, image_url: '' }])) + picture
		]);
	}
});

test('data that is not a readable picture stays counted as the text it was sent as', () => {
	const unreadable = { type: 'base64', media_type: 'image/png', data: filler.toString('base64') };
	const document = { type: 'base64', media_type: 'application/pdf', data: formats.png };
	const empty = { type: 'base64', media_type: 'image/gif', data: formats.gif.slice(0, 8) };
	const plainSignature = { type: 'text', text: 'hi', signature: filler.toString('base64') };
	for (const value of [
		unreadable,
		document,
		empty,
		{ data: formats.png },
		plainSignature,
		'plain text'
	])
		expect(inputTokens(value, characters)).toBe(characters(JSON.stringify(value)));
});

test('encrypted thinking signatures, redacted thinking, reasoning content and cache_control do not inflate token counts', () => {
	const signature = Buffer.alloc(48_582, 0x61).toString('base64');
	const omitted = { type: 'thinking', thinking: '', signature };
	expect(inputTokens(omitted, characters)).toBe(
		characters(JSON.stringify({ ...omitted, signature: '' })) + Math.ceil(signature.length / 3)
	);
	const plaintext = { type: 'thinking', thinking: 'Check box size.', signature };
	expect(inputTokens(plaintext, characters)).toBe(
		characters(JSON.stringify({ ...plaintext, signature: '' }))
	);
	const redacted = { type: 'redacted_thinking', data: signature };
	expect(inputTokens(redacted, characters)).toBe(
		characters(JSON.stringify({ ...redacted, data: '' })) + Math.ceil(signature.length / 3)
	);
	const reasoning = { type: 'reasoning', encrypted_content: signature };
	expect(inputTokens(reasoning, characters)).toBe(
		characters(JSON.stringify({ ...reasoning, encrypted_content: '' })) +
			Math.ceil(signature.length / 3)
	);
	const cached = {
		type: 'text',
		text: 'hello',
		cache_control: { type: 'ephemeral', ttl: '1h' }
	};
	expect(inputTokens(cached, characters)).toBe(
		characters(JSON.stringify({ type: 'text', text: 'hello' }))
	);
});

test('a request of twenty artboard pictures is estimated in well under a second', () => {
	const content = Array.from({ length: 20 }, () => ({
		type: 'image',
		source: { type: 'base64', media_type: 'image/png', data: formats.png }
	}));
	const started = performance.now();
	const tokens = inputTokens({ messages: [{ role: 'user', content }] }, characters);
	expect(performance.now() - started).toBeLessThan(500);
	expect(tokens).toBeLessThan(20 * (picture + 120));
});
