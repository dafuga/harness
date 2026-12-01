// @harness-uid u_h2cj5iwl23
import { expect } from 'vitest';

export async function expectContractError(
	run: () => unknown,
	type: abstract new (...args: never[]) => Error,
	message: string
): Promise<void> {
	let thrown: unknown;
	try {
		await run();
	} catch (error) {
		thrown = error;
	}
	expect(thrown).toBeInstanceOf(type);
	expect((thrown as Error).constructor).toBe(type);
	expect((thrown as Error).message).toBe(message);
}
