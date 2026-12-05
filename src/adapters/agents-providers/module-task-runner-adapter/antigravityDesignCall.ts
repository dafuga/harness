// @harness-uid u_rw64iex44n
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { agyModelSlug, resolveAgyExecutable } from './geminiTaskCommand';
import type { DesignCall } from './structuredDesignCall.types';

const agyEvent = z.object({
	event: z.string(),
	conversation_id: z.string().nullish(),
	init: z.object({ model: z.string().nullish() }).nullish(),
	result: z
		.object({
			conversation_id: z.string().nullish(),
			status: z.string().nullish(),
			response: z.string().nullish(),
			error: z.string().nullish(),
			structured_output: z.unknown().optional(),
			usage: z.record(z.string(), z.unknown()).nullish()
		})
		.nullish()
});

export function antigravityModel(request: DesignCall) {
	return agyModelSlug(request.model, request.effort || 'high');
}

export async function prepareAntigravityPrompt(cwd: string, prompt: string, images?: Buffer[]) {
	if (!images?.length) return { prompt, cleanup: async () => {} };
	const dir = await mkdtemp(join(cwd, '.design-images-'));
	const cleanup = () => rm(dir, { recursive: true, force: true });
	try {
		const paths: string[] = [];
		for (const [index, bytes] of images.entries()) {
			const ext = bytes[0] === 0xff ? 'jpg' : 'png';
			const file = join(dir, `image-${index + 1}.${ext}`);
			await writeFile(file, bytes);
			paths.push(`${index + 1}. ${file}`);
		}
		const prefix =
			'Inspect each attached image file in exact order with view_file before answering:\n' +
			paths.join('\n') +
			'\n\n';
		return { prompt: prefix + prompt, cleanup };
	} catch (error) {
		await cleanup();
		throw error;
	}
}

export function antigravityCommand(request: DesignCall, model: string) {
	return [
		resolveAgyExecutable(),
		'--dangerously-skip-permissions',
		'--disable-slash-commands',
		'--model',
		model,
		'--settings',
		JSON.stringify({ useG1Credits: false, modelProvider: '' }),
		'--output-format',
		'stream-json',
		'--json-schema',
		JSON.stringify(z.toJSONSchema(request.schema, { io: 'input', target: 'draft-07' }))
	];
}

function parseAgyEvent(line: string) {
	try {
		const parsed = agyEvent.safeParse(JSON.parse(line));
		return parsed.success ? [parsed.data] : [];
	} catch {
		return [];
	}
}

export function knownDesignFailureReason(message: string): string | undefined {
	const known = [
		[/not logged in|authentication|oauth token/i, 'authentication'],
		[/rate limit|usage limit|out of credits|resource_exhausted|quota|429/i, 'provider limit'],
		[/invalid.*schema|schema.*invalid|schema.*too/i, 'invalid structured schema'],
		[/model.*not found|does not exist|not have access|invalid model/i, 'model unavailable']
	] as const;
	return known.find(([pattern]) => pattern.test(message))?.[1];
}

function antigravityFailure(code: number, result: z.infer<typeof agyEvent>['result']): Error {
	const message = result?.error ?? result?.response ?? '';
	const fallback = result?.status ?? 'exit ' + code;
	const reason = knownDesignFailureReason(message) ?? fallback;
	return new Error(`Antigravity did not produce a structured result (${reason}).`);
}

function confirmedAgyModel(
	init: z.infer<typeof agyEvent> | undefined,
	model: string,
	matchesModel: (reported: string | undefined, expected: string) => boolean
) {
	const reported = init?.init?.model ?? undefined;
	if (!reported || !matchesModel(reported, model))
		throw new Error('Antigravity ran a different model.');
	return reported;
}

export function readAntigravityResult(
	stdout: string,
	model: string,
	code: number,
	matchesModel: (reported: string | undefined, expected: string) => boolean
) {
	const events = stdout.trim().split('\n').flatMap(parseAgyEvent);
	const init = events.find(({ event }) => event === 'init');
	const result = [...events].reverse().find(({ event }) => event === 'result')?.result;
	if (code !== 0 || result?.status !== 'SUCCESS' || result.structured_output === undefined)
		throw antigravityFailure(code, result);
	return {
		model: confirmedAgyModel(init, model, matchesModel),
		costUsd: 0,
		data: result.structured_output,
		sessionId: result.conversation_id ?? init?.conversation_id ?? undefined,
		usage: result.usage ?? undefined
	};
}
