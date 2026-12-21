// @harness-uid u_aahgyppaxd
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({ parse: z.custom((value) => typeof value === 'function') });

/** Read through the factory's adapter and check the shape. Errors reach the caller unchanged. */
export function readSource<T>(settings: { parse: (body: unknown) => T }) {
	moduleSettings('read-source', schema, settings);
	return async (read: () => Promise<unknown>): Promise<T> => settings.parse(await read());
}
