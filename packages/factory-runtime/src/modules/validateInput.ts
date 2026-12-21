// @harness-uid u_bdqfwrzqn5
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({ schema: z.instanceof(z.ZodType) });

/** Check one typed input; `undefined` means refused. */
export function validateInput<S extends z.ZodType>(settings: { schema: S }) {
	moduleSettings('validate-input', schema, settings);
	const value = (input: unknown): z.output<S> | undefined => settings.schema.safeParse(input).data;
	const json = (text: string): z.output<S> | undefined => {
		try {
			return value(JSON.parse(text));
		} catch {
			return undefined;
		}
	};
	return { value, json };
}
