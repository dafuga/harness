// @harness-uid u_fbbkk6bv5s
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
	DeliverCommandRunner,
	DeliverDesignDeps,
	DeliverDesignOptions,
	DeliverDesignResult,
	DesignFlagPayload,
	ExecContext
} from './deliverDesign.types';
import { DeliverDesignError } from './DeliverDesignError';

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
		throw new DeliverDesignError(
			'flag-file must contain JSON with "question" and at least 2 "options".'
		);
	}
	return {
		question: parsed.question,
		options: parsed.options,
		recommend: parsed.recommend,
		summary: parsed.summary
	};
}

function runChecked(ctx: ExecContext, command: string, args: string[]): string {
	ctx.log.push([command, ...args].join(' '));
	const res = ctx.run(command, args, ctx.cwd);
	if (res.status !== 0) {
		throw new DeliverDesignError(`${command} ${args[0] ?? ''} failed: ${res.stderr || res.stdout}`);
	}
	return res.stdout;
}

function ensurePr(ctx: ExecContext, options: DeliverDesignOptions, summary: string): string {
	const existing = ctx.run('gh', ['pr', 'view', '--json', 'url', '-q', '.url'], ctx.cwd);
	if (existing.status === 0 && existing.stdout) return existing.stdout;
	const title = options.prTitle ?? `design: ${options.canvas}`;
	return runChecked(ctx, 'gh', ['pr', 'create', '--title', title, '--body', summary]);
}

function buildFlagArgs(item: string, payload: DesignFlagPayload, canvasUrl?: string): string[] {
	const args = ['flag', item, payload.question];
	for (const opt of payload.options) args.push('--option', opt);
	if (payload.recommend) args.push('--recommend', String(payload.recommend));
	if (canvasUrl) args.push('--design', canvasUrl);
	return args;
}

function dryRunCommands(
	options: DeliverDesignOptions,
	commitMsg: string,
	flagPayload?: DesignFlagPayload
): string[] {
	const commands = [
		`git add designs/${options.canvas}`,
		`git commit -m "${commitMsg}"`,
		'git push -u origin HEAD',
		`gh pr create --title "${options.prTitle ?? `design: ${options.canvas}`}"`,
		`harness design attach ${options.canvas} --item ${options.item} --stage ${options.stage}`
	];
	if (options.land !== false) commands.push(`tracker land ${options.item} <PR>`);
	if (flagPayload) commands.push(`tracker ${buildFlagArgs(options.item, flagPayload).join(' ')}`);
	return commands;
}

function publishCanvas(
	ctx: ExecContext,
	options: DeliverDesignOptions,
	commitMsg: string,
	summary: string
): string {
	runChecked(ctx, 'git', ['add', `designs/${options.canvas}`]);
	if (ctx.run('git', ['diff', '--cached', '--quiet'], ctx.cwd).status !== 0) {
		runChecked(ctx, 'git', ['commit', '-m', commitMsg]);
	}
	runChecked(ctx, 'git', ['push', '-u', 'origin', 'HEAD']);
	return ensurePr(ctx, options, summary);
}

function landAndFlag(
	ctx: ExecContext,
	options: DeliverDesignOptions,
	prUrl: string,
	flag?: { payload: DesignFlagPayload; canvasUrl?: string }
): void {
	if (options.land !== false) runChecked(ctx, 'tracker', ['land', options.item, prUrl]);
	if (flag) {
		runChecked(ctx, 'tracker', buildFlagArgs(options.item, flag.payload, flag.canvasUrl));
	}
}

async function executeDelivery(
	options: DeliverDesignOptions,
	deps: DeliverDesignDeps,
	commitMsg: string,
	flagPayload?: DesignFlagPayload
): Promise<DeliverDesignResult> {
	const summary =
		flagPayload?.summary ?? `Delivered design canvas \`${options.canvas}\` for ${options.item}.`;
	const ctx: ExecContext = { run: deps.run ?? defaultRunner, cwd: options.root, log: [] };
	if (options.render !== false && deps.renderCanvas) await deps.renderCanvas(options.canvas);
	const prUrl = publishCanvas(ctx, options, commitMsg, summary);
	const canvasUrl = deps.attach?.(options.canvas, options).url;
	landAndFlag(ctx, options, prUrl, flagPayload ? { payload: flagPayload, canvasUrl } : undefined);
	return {
		canvas: options.canvas,
		item: options.item,
		prUrl,
		canvasUrl,
		commands: ctx.log,
		dryRun: false
	};
}

/**
 * One-command design delivery (vvfexn idea 1): render, commit, push, PR, attach, land, and flag.
 * Keeps post-design paperwork off Fable.
 */
export async function deliverDesign(
	options: DeliverDesignOptions,
	deps: DeliverDesignDeps = {}
): Promise<DeliverDesignResult> {
	const flagPayload = options.flagFile ? readFlagFile(options.root, options.flagFile) : undefined;
	const commitMsg = options.message ?? `design: deliver ${options.canvas}`;
	if (options.dryRun) {
		return {
			canvas: options.canvas,
			item: options.item,
			commands: dryRunCommands(options, commitMsg, flagPayload),
			dryRun: true
		};
	}
	return executeDelivery(options, deps, commitMsg, flagPayload);
}
