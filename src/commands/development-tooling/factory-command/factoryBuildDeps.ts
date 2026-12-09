// @harness-uid u_kw7hf3onif
import type { FactoryScriptedDeps } from './factoryBuild.types';

/** Recording tools and a scripted fake model standing in for structuredDesignCall during judging. */
export function scriptedFactoryDeps(fields: string[], wording: string, failModel: boolean) {
	const record: FactoryScriptedDeps = { toolsCalled: [], toolInputs: {}, modelCalls: 0 };
	const tools = new Proxy<Record<string, unknown>>(
		{},
		{
			get: (_target, name) => async (input: Record<string, unknown>) => {
				record.toolsCalled.push(String(name));
				record.toolInputs[String(name)] = input;
				return { tool: String(name), ok: true };
			}
		}
	);
	const model = async () => {
		record.modelCalls += 1;
		if (failModel) throw new Error('scripted model failure');
		return Object.fromEntries(fields.map((field) => [field, wording]));
	};
	return { deps: { tools, model }, record };
}
