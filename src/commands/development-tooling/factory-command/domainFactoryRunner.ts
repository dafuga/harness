// @harness-uid u_kw7hf3onif
import { spawn } from 'node:child_process';
import {
	domainFactoryGoal,
	domainFactoryInput,
	domainFactoryInputs,
	operationPlans
} from './domainFactoryInputs';
import type { DomainFactoryInput } from './domainFactoryInputs.types';
import type {
	DomainFactoryRunOptions,
	DomainFactoryRunResult,
	DomainFactoryStage
} from './domainFactoryRunner.types';

export type { DomainFactoryRunOptions, DomainFactoryRunResult, DomainFactoryStage };

export const DOMAIN_FACTORY_MODEL = 'muse-ember-1.1';

/** Resolve the tracker item id from explicit option or HARNESS_DOMAIN_FACTORY_ITEM (no default). */
export function resolveDomainFactoryItem(item?: string): string {
	const value = (item ?? process.env.HARNESS_DOMAIN_FACTORY_ITEM ?? '').trim();
	if (!value) {
		throw new Error('Missing tracker item: pass --item <id> or set HARNESS_DOMAIN_FACTORY_ITEM');
	}
	return value;
}

/** Every harness invocation runs from source through bun, never the installed binary. */
export function domainFactoryArgv(args: string[]): string[] {
	return ['run', 'src/cli/index.ts', ...args];
}

export function domainPlanPngPaths(factory: string): {
	desktop: string;
	phone: string;
	planJson: string;
} {
	const dir = `output/build-plans/factories/${factory}`;
	return {
		desktop: `${dir}/plan-table.png`,
		phone: `${dir}/plan-table.phone.png`,
		planJson: `${dir}/plan.json`
	};
}

const pinned = ['--model', DOMAIN_FACTORY_MODEL, '--max-model', DOMAIN_FACTORY_MODEL];

/** Design, approve, plan, approve, build: the repeatable sequence for one domain factory. */
export function domainFactoryStages(
	input: DomainFactoryInput,
	options: { item?: string; designCommit?: string; planCommit?: string } = {}
): DomainFactoryStage[] {
	const item = resolveDomainFactoryItem(options.item);
	const name = input.factory;
	const stages: DomainFactoryStage[] = [
		{
			stage: 'design',
			argv: domainFactoryArgv([
				'design',
				'factory',
				name,
				'--goal',
				domainFactoryGoal(input),
				'--item',
				item,
				...pinned,
				'--json'
			])
		}
	];
	if (options.designCommit)
		stages.push({
			stage: 'approve-design',
			argv: domainFactoryArgv([
				'design',
				'factory',
				name,
				'--approve',
				options.designCommit,
				'--json'
			])
		});
	stages.push({
		stage: 'plan',
		argv: domainFactoryArgv([
			'plan',
			'factory',
			name,
			'--item',
			item,
			...pinned,
			'--json'
		])
	});
	if (options.planCommit)
		stages.push({
			stage: 'approve-plan',
			argv: domainFactoryArgv(['plan', 'factory', name, '--approve', options.planCommit, '--json'])
		});
	stages.push({
		stage: 'build',
		argv: domainFactoryArgv(['build', 'factory', name, '--no-publish', ...pinned, '--json'])
	});
	return stages;
}

function askCommit(stdout: string): string | undefined {
	try {
		const receipt = JSON.parse(stdout) as { ask?: { commit?: string }; commit?: string };
		return receipt.ask?.commit ?? receipt.commit;
	} catch {
		return undefined;
	}
}

function defaultExec(root: string) {
	return (argv: string[], env: Record<string, string>) =>
		new Promise<string>((resolve, reject) => {
			const child = spawn('bun', argv, { cwd: root, env });
			let out = '';
			child.stdout.setEncoding('utf8');
			child.stderr.setEncoding('utf8');
			child.stdout.on('data', (chunk: string) => (out += chunk));
			child.stderr.on('data', (chunk: string) => process.stderr.write(chunk));
			child.on('error', reject);
			child.on('close', (code) =>
				code === 0 ? resolve(out) : reject(new Error(`bun ${argv.join(' ')} exited ${code}`))
			);
		});
}

function buildDomainEnv(): Record<string, string> {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (key !== 'META_API_KEY' && value !== undefined) env[key] = value;
	}
	return env;
}

async function runDesignApproval(
	input: DomainFactoryInput,
	options: DomainFactoryRunOptions,
	designCommit: string | undefined,
	exec: (argv: string[], env: Record<string, string>) => Promise<string>,
	env: Record<string, string>
): Promise<DomainFactoryRunResult['steps'][number]> {
	if (!designCommit) throw new Error('Missing factory design commit');
	const approval = domainFactoryStages(input, { item: options.item, designCommit })[1];
	options.onProgress?.(`approve-design: bun ${approval.argv.join(' ')}`);
	const approved = await exec(approval.argv, env);
	return { stage: 'approve-design', status: 'passed', commit: askCommit(approved) };
}

/**
 * Plan one operation and pause for forwarding. Plan PNG paths are
 * reported before the build stage runs. Dry runs only list the stage commands.
 */
export async function runDomainFactory(
	domain: string,
	options: DomainFactoryRunOptions
): Promise<DomainFactoryRunResult> {
	const op = domainFactoryInputs
		.flatMap((d) => operationPlans(d.domain))
		.find((o) => o.factory === domain);
	if (options.execute && !op)
		throw new Error('Select one operation from harness plan factory ' + domain);
	const input = op ?? domainFactoryInput(domain);
	const env = buildDomainEnv();
	const exec = options.exec ?? defaultExec(options.root);
	const result: DomainFactoryRunResult = {
		domain: input.domain,
		factory: input.factory,
		steps: [],
		planPngs: null
	};

	for (const stage of domainFactoryStages(input, { item: options.item })) {
		if (stage.stage === 'approve-design' || stage.stage === 'approve-plan') continue;
		if (stage.stage === 'build' && !result.planPngs) {
			const pngs = domainPlanPngPaths(input.factory);
			result.planPngs = { desktop: pngs.desktop, phone: pngs.phone };
			options.onProgress?.(`plan PNGs: ${pngs.desktop} ${pngs.phone} plan: ${pngs.planJson}`);
		}
		if (options.execute && stage.stage === 'build') break;
		options.onProgress?.(`${stage.stage}: bun ${stage.argv.join(' ')}`);
		if (!options.execute) {
			result.steps.push({ stage: stage.stage, status: 'dry-run' });
			continue;
		}
		const commit = askCommit(await exec(stage.argv, env));
		result.steps.push({ stage: stage.stage, status: 'passed', commit });
		if (stage.stage === 'design') {
			result.steps.push(await runDesignApproval(input, options, commit, exec, env));
		}
	}
	return result;
}
