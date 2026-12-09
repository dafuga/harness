// @harness-uid u_kw7hf3onif
import type { FactoryModelScript, FactoryScriptedDeps } from './factoryBuild.types';
import type { FactoryScriptedDepsOptions } from './factoryBuildDeps.types';

function scripted(script: FactoryModelScript | undefined, fallback: () => unknown) {
	if (script?.error) throw Object.assign(new Error(script.error), { code: script.error });
	if (script && 'reply' in script) return script.reply;
	return fallback();
}

/** Recording outside actions (`deps.git('commit', {...})`): nothing reaches the host while judging. */
function outsideActions(
	families: string[],
	record: FactoryScriptedDeps,
	scripts: Record<string, FactoryModelScript> = {}
) {
	const entries = families.map((family) => {
		const call = async (action: string, request: Record<string, unknown> = {}) => {
			const name = `${family}:${action}`;
			record.actionsCalled.push({ action: name, request });
			return scripted(scripts[name], () => ({ action: name, ok: true }));
		};
		return [family, call] as const;
	});
	return Object.fromEntries(entries);
}

/** Recording tools, outside actions and a scripted fake model standing in for structuredDesignCall during judging. */
export function scriptedFactoryDeps(options: FactoryScriptedDepsOptions) {
	const { fields, wording = 'Scripted reply.', failModel = false, model: script } = options;
	const record: FactoryScriptedDeps = {
		toolsCalled: [],
		toolInputs: {},
		modelCalls: 0,
		actionsCalled: []
	};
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
		return scripted(script, () => {
			if (failModel) throw new Error('scripted model failure');
			return Object.fromEntries(fields.map((field) => [field, wording]));
		});
	};
	const actions = outsideActions(options.families ?? [], record, options.actions);
	return { deps: { ...actions, tools, model }, record };
}
