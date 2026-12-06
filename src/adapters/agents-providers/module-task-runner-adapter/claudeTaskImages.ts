// @harness-uid u_rw64iex44n
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';

/** The most one picture may weigh to go inline: the Claude API refuses a larger one. */
const largest = 4 * 1024 * 1024;

/** The flags that let `claude -p` read its prompt as a message with pictures in it. */
export const claudeInputFlags = (images?: string[]) =>
	images?.length ? ['--input-format', 'stream-json'] : [];

/** Pure: the media type of a PNG or JPEG by its first bytes; nothing for any other file. */
function mediaType(bytes: Buffer) {
	if (bytes.subarray(1, 4).toString() === 'PNG' && bytes[0] === 0x89) return 'image/png';
	return bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : undefined;
}

/** One picture as an image block, or nothing when it cannot be read, is too large or is no picture. */
async function imageBlock(path: string) {
	const bytes = await readFile(path).catch(() => undefined);
	const type = bytes && bytes.length <= largest ? mediaType(bytes) : undefined;
	if (!bytes || !type) return undefined;
	return {
		type: 'image',
		source: { type: 'base64', media_type: type, data: bytes.toString('base64') }
	};
}

/**
 * A Claude task's pictures go to the model with its prompt, as image blocks of one message in
 * `stream-json` input, the way the plan's own model calls send them: the worker sees them without
 * a turn spent opening each one. The input given back lists only the pictures that were attached
 * (its `images`), which is what turns on `stream-json`. A picture that cannot be attached stays a
 * path to read; when none can be, the prompt is plain text that names every path, as it always
 * was. Any other provider, or a task with no pictures, is left as it is.
 */
export async function claudeImageInput(input: TaskRunInput): Promise<TaskRunInput> {
	if (input.provider !== 'claude' || !input.images?.length) return input;
	const asked = await Promise.all(
		input.images.map(async (path) => ({ path, block: await imageBlock(path) }))
	);
	const attached = asked.filter(({ block }) => block);
	const unread = asked.filter(({ block }) => !block).map(({ path }) => JSON.stringify(path));
	const reading = ['Read these extracted frame images before editing:', ...unread].join('\n');
	if (!attached.length)
		return { ...input, images: undefined, prompt: `${input.prompt}\n\n${reading}` };
	const names = attached.map(({ path }) => basename(path)).join(', ');
	const text = [
		input.prompt,
		`These pictures are attached to this message, in order: ${names}. Look at them before editing.`,
		...(unread.length ? [reading] : [])
	].join('\n\n');
	const content = [{ type: 'text', text }, ...attached.map(({ block }) => block)];
	const message = { type: 'user', message: { role: 'user', content } };
	return {
		...input,
		images: attached.map(({ path }) => path),
		prompt: JSON.stringify(message) + '\n'
	};
}
