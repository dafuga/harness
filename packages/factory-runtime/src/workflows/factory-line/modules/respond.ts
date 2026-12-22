// @harness-uid u_potcysbsb6
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({
	refusals: z.record(z.string(), z.tuple([z.int().min(400).max(599), z.string().min(1)]))
});

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

/** Private, uncached JSON replies, with one status and error word per refusal. */
export function respond<K extends string>(settings: {
	refusals: Record<K, readonly [status: number, error: string]>;
}) {
	moduleSettings('respond', schema, settings);
	const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
	const refuse = (name: NoInfer<K>, details: Record<string, unknown> = {}) => {
		if (!Object.hasOwn(settings.refusals, name)) throw new Error('Unknown refusal');
		const [status, error] = settings.refusals[name];
		return json({ error, ...details }, status);
	};
	return { json, refuse };
}
