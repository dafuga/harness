// @harness-uid u_kw7hf3onif
import { spawn } from 'node:child_process';
import { domainFactoryGoal, domainFactoryInput } from './domainFactoryInputs';
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const DOMAIN_FACTORY_MODEL = 'muse-ember-1.1';
export const DOMAIN_FACTORY_ITEM = 'fmpprv';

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

export interface DomainFactoryStage {
	stage: 'design' | 'approve-design' | 'plan' | 'approve-plan' | 'build';
	argv: string[];
}

const pinned = ['--model', DOMAIN_FACTORY_MODEL, '--max-model', DOMAIN_FACTORY_MODEL];

/** Design, approve, plan, approve, build: the repeatable sequence for one domain factory. */
export function domainFactoryStages(
	input: DomainFactoryInput,
	options: { designCommit?: string; planCommit?: string } = {}
): DomainFactoryStage[] {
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
				DOMAIN_FACTORY_ITEM,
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
			DOMAIN_FACTORY_ITEM,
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
		argv: domainFactoryArgv([
			'build',
			'factory',
			name,
			'--parts',
			String(input.steps.length),
			...pinned,
			'--json'
		])
	});
	return stages;
}

export interface DomainFactoryRunResult {
	domain: string;
	factory: string;
	steps: { stage: DomainFactoryStage['stage']; status: string; commit?: string }[];
	planPngs: { desktop: string; phone: string } | null;
}

export interface DomainFactoryRunOptions {
	root: string;
	execute?: boolean;
	/** Injectable process runner for tests; defaults to bun with META_API_KEY removed. */
	exec?: (argv: string[], env: Record<string, string>) => Promise<string>;
	onProgress?: (line: string) => void;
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

/**
 * Run one domain through design, approvals, plan and build. Plan PNG paths are
 * reported before the build stage runs. Dry runs only list the stage commands.
 */
export async function runDomainFactory(
	domain: string,
	options: DomainFactoryRunOptions
): Promise<DomainFactoryRunResult> {
	const input = domainFactoryInput(domain);
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (key !== 'META_API_KEY' && value !== undefined) env[key] = value;
	}
	const exec = options.exec ?? defaultExec(options.root);
	const result: DomainFactoryRunResult = {
		domain: input.domain,
		factory: input.factory,
		steps: [],
		planPngs: null
	};
	const progress = (line: string) => options.onProgress?.(line);
	let designCommit: string | undefined;
	let planCommit: string | undefined;
	for (const stage of domainFactoryStages(input)) {
		if (stage.stage === 'approve-design' || stage.stage === 'approve-plan') continue;
		if (stage.stage === 'build' && !result.planPngs) {
			const pngs = domainPlanPngPaths(input.factory);
			result.planPngs = { desktop: pngs.desktop, phone: pngs.phone };
			progress(`plan PNGs: ${pngs.desktop} ${pngs.phone} plan: ${pngs.planJson}`);
		}
		progress(`${stage.stage}: bun ${stage.argv.join(' ')}`);
		if (!options.execute) {
			result.steps.push({ stage: stage.stage, status: 'dry-run' });
			continue;
		}
		const stdout = await exec(stage.argv, env);
		const commit = askCommit(stdout);
		result.steps.push({ stage: stage.stage, status: 'passed', commit });
		if (stage.stage === 'design') designCommit = commit;
		if (stage.stage === 'plan') planCommit = commit;
		const followUp =
			stage.stage === 'design' && designCommit
				? {
						stage: 'approve-design' as const,
						argv: domainFactoryStages(input, { designCommit })[1]
					}
				: stage.stage === 'plan' && planCommit
					? {
							stage: 'approve-plan' as const,
							argv: domainFactoryStages(input, { planCommit }).find(
								(s) => s.stage === 'approve-plan'
							)
						}
					: undefined;
		if (followUp?.argv) {
			progress(`${followUp.stage}: bun ${followUp.argv.argv.join(' ')}`);
			const approved = await exec(followUp.argv.argv, env);
			result.steps.push({ stage: followUp.stage, status: 'passed', commit: askCommit(approved) });
		}
	}
	return result;
}
