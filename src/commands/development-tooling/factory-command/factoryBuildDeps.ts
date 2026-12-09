// @harness-uid u_kw7hf3onif
import type { FactoryModelScript, FactoryScriptedDeps } from './factoryBuild.types';

/** Recording tools and a scripted fake model standing in for structuredDesignCall during judging. */
export function scriptedFactoryDeps(
	fields: string[],
	wording: string,
	failModel: boolean,
	script?: FactoryModelScript
) {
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
		if (script?.error) throw Object.assign(new Error(script.error), { code: script.error });
		if (script && 'reply' in script) return script.reply;
		if (failModel) throw new Error('scripted model failure');
		return Object.fromEntries(fields.map((field) => [field, wording]));
	};
	return { deps: { tools, model }, record };
}

/** Split a row sample's reserved `$model` key (a scripted reply or error code) from its inputs. */
export function splitModelScript(sample: Record<string, unknown>) {
	const { $model, ...input } = sample;
	const isScript = typeof $model === 'object' && $model !== null && !Array.isArray($model);
	return { input, script: isScript ? ($model as FactoryModelScript) : undefined };
}
