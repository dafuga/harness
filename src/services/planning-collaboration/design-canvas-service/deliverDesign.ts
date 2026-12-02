import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
	DeliverCommandRunner,
	DeliverDesignDeps,
	DeliverDesignOptions,
	DeliverDesignResult,
	DesignFlagPayload
} from './deliverDesign.types';

const defaultRunner: DeliverCommandRunner = (command, args, cwd) => {
	const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
	return {
		status: result.status ?? 1,
		stdout: (result.stdout ?? '').trim(),
		stderr: (result.stderr ?? '').trim()
	};
};

function readFlagFile(root: string, flagFile: string): DesignFlagPayload {
	const raw = readFileSync(resolve(root, flagFile), 'utf8');
	const parsed = JSON.parse(raw) as Partial<DesignFlagPayload>;
	if (!parsed.question || !Array.isArray(parsed.options) || parsed.options.length < 2) {
		throw new Error('flag-file must contain JSON with "question" and at least 2 "options".');
	}
	return {
		question: parsed.question,
		options: parsed.options,
		recommend: parsed.recommend,
		summary: parsed.summary
	};
}

function runChecked(
	run: DeliverCommandRunner,
	command: string,
	args: string[],
	cwd: string,
	log: string[]
): string {
	log.push([command, ...args].join(' '));
	const res = run(command, args, cwd);
	if (res.status !== 0) {
		throw new Error(`${command} ${args[0] ?? ''} failed: ${res.stderr || res.stdout}`);
	}
	return res.stdout;
}

function ensurePr(
	run: DeliverCommandRunner,
	options: DeliverDesignOptions,
	summary: string,
	log: string[]
): string {
	const existing = run('gh', ['pr', 'view', '--json', 'url', '-q', '.url'], options.root);
	if (existing.status === 0 && existing.stdout) return existing.stdout;
	const title = options.prTitle ?? `design: ${options.canvas}`;
	return runChecked(
		run,
		'gh',
		['pr', 'create', '--title', title, '--body', summary],
		options.root,
		log
	);
}

function buildFlagArgs(item: string, payload: DesignFlagPayload, canvasUrl?: string): string[] {
	const args = ['flag', item, payload.question];
	for (const opt of payload.options) args.push('--option', opt);
	if (payload.recommend) args.push('--recommend', String(payload.recommend));
	if (canvasUrl) args.push('--design', canvasUrl);
	return args;
}

/**
 * One-command design delivery (vvfexn idea 1): render, commit, push, PR, attach, land, and flag.
 * Keeps post-design paperwork off Fable.
 */
export async function deliverDesign(
	options: DeliverDesignOptions,
	deps: DeliverDesignDeps = {}
): Promise<DeliverDesignResult> {
	const run = deps.run ?? defaultRunner;
	const commands: string[] = [];
	const flagPayload = options.flagFile ? readFlagFile(options.root, options.flagFile) : undefined;
	const commitMsg = options.message ?? `design: deliver ${options.canvas}`;
	const summary =
		flagPayload?.summary ?? `Delivered design canvas \`${options.canvas}\` for ${options.item}.`;

	if (options.dryRun) {
		commands.push(`git add designs/${options.canvas}`);
		commands.push(`git commit -m "${commitMsg}"`);
		commands.push('git push -u origin HEAD');
		commands.push(`gh pr create --title "${options.prTitle ?? `design: ${options.canvas}`}"`);
		commands.push(
			`harness design attach ${options.canvas} --item ${options.item} --stage ${options.stage}`
		);
		if (options.land !== false) commands.push(`tracker land ${options.item} <PR>`);
		if (flagPayload) commands.push(`tracker ${buildFlagArgs(options.item, flagPayload).join(' ')}`);
		return { canvas: options.canvas, item: options.item, commands, dryRun: true };
	}

	if (options.render !== false && deps.renderCanvas) {
		await deps.renderCanvas(options.canvas);
	}
	runChecked(run, 'git', ['add', `designs/${options.canvas}`], options.root, commands);
	const staged = run('git', ['diff', '--cached', '--quiet'], options.root);
	if (staged.status !== 0) {
		runChecked(run, 'git', ['commit', '-m', commitMsg], options.root, commands);
	}
	runChecked(run, 'git', ['push', '-u', 'origin', 'HEAD'], options.root, commands);
	const prUrl = ensurePr(run, options, summary, commands);
	const attached = deps.attach?.(options.canvas, options);
	if (options.land !== false) {
		runChecked(run, 'tracker', ['land', options.item, prUrl], options.root, commands);
	}
	if (flagPayload) {
		runChecked(
			run,
			'tracker',
			buildFlagArgs(options.item, flagPayload, attached?.url),
			options.root,
			commands
		);
	}
	return {
		canvas: options.canvas,
		item: options.item,
		prUrl,
		canvasUrl: attached?.url,
		commands,
		dryRun: false
	};
}
