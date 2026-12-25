export interface Effects {
	write(path: string, value: unknown): void;
	trigger(factory: string): void;
	module(id: string): void;
	request(payload: unknown): void;
}
export type FactoryAdapter = (
	input: Record<string, unknown>,
	actor: string,
	effects: Effects
) => unknown;
