// @harness-uid u_bl6xl2h4a3
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import type {
	TrackerItem,
	TrackerItemNote
} from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

const exec = promisify(execFile);
const checkWait = /\b(?:exact (?:landing )?check|shared checks?|CI (?:check|billing))\b/i;
const explicitlyBroken =
	/\b(?:known (?:main|baseline) breakage|main (?:build )?(?:breakage|break|is broken)|CI billing|billing.blocked)\b/i;
const automationNote =
	/^(?:watchdog |Area claim on |auto-launch |(?:Tracker answer|Hub message) \S+ (?:not )?delivered to |Tracker recovery held: )/i;
const gh = ['/opt/homebrew/bin/gh', '/usr/local/bin/gh', '/usr/bin/gh'].find(existsSync);

export function stallProgressNotes({ notes_log }: TrackerItem) {
	const notes = notes_log.filter(({ text }) => !automationNote.test(text));
	return {
		last: notes.at(-1),
		check: notes
			.filter(({ text }) => /^Shared check (?:failed|blocked|passed|cancelled) on /i.test(text))
			.at(-1)
	};
}

/** Only use recognized categories from the screen. Pane contents never go to CoS or to disk. */
export function stalledRunWait(
	last: TrackerItemNote | undefined,
	check: TrackerItemNote | undefined,
	screen: string | null
) {
	const visible = (screen ?? '').split('\n').slice(-18).join(' ');
	const lastText = last?.text ?? '';
	const pending = /\b(?:wait(?:ing)?|poll(?:ing)?|pending|queued|watch(?:ing)?)\b/i;
	const context = [lastText, visible].filter((text) => pending.test(text)).join(' ');
	const checkText = check?.text ?? '';
	if (hasRecordedCheckBlock(last === check, context, checkText)) return knownCheckWait();
	if (checkWait.test(context)) {
		if (explicitlyBroken.test(lastText)) return knownCheckWait();
		return { known: false, detail: 'waiting on the exact or shared check' };
	}
	if (/\b(?:test|build|install)\b/i.test(context))
		return { known: false, detail: 'waiting on a test, build or install' };
	return { known: false, detail: 'waiting condition unavailable from the item and pane' };
}

function hasRecordedCheckBlock(lastIsCheck: boolean, context: string, checkText: string) {
	return (lastIsCheck || checkWait.test(context)) && brokenSharedCheck(checkText);
}

function brokenSharedCheck(text: string) {
	return (
		/^Shared check (?:failed|blocked) on /i.test(text) &&
		(explicitlyBroken.test(text) || /\b0 executed\b.*\bsetup:\d+ (?:timeout|failed)/i.test(text))
	);
}

function knownCheckWait() {
	return {
		known: true,
		detail: 'waiting on a shared check with a recorded setup or infrastructure blocker'
	};
}

export async function readStallGit(cwd: string | undefined, signal: AbortSignal) {
	if (!cwd || !isAbsolute(cwd)) return undefined;
	const [head, branch] = await Promise.all([
		read('/usr/bin/git', ['log', '-1', '--format=%H:%ct'], cwd, signal),
		read('/usr/bin/git', ['branch', '--show-current'], cwd, signal)
	]);
	if (!head || !/^[a-f0-9]{40,64}:\d+$/u.test(head)) return undefined;
	const upstream = branch
		? await read('/usr/bin/git', ['rev-parse', '--symbolic-full-name', '@{upstream}'], cwd, signal)
		: undefined;
	let refs = branch && `refs/remotes/origin/${branch}`;
	if (upstream?.startsWith('refs/remotes/')) refs = upstream;
	const pushed = refs
		? await read('/usr/bin/git', ['show-ref', '--verify', '--hash', refs], cwd, signal)
		: undefined;
	const [commit, seconds] = head.split(':');
	return { commit, committedAt: Number(seconds) * 1000, pushed, branch };
}

export async function readStallPull(cwd: string, branch: string, signal: AbortSignal) {
	if (!gh || !branch || branch.startsWith('-') || branch === 'main' || branch === 'dev')
		return undefined;
	const fields = 'number,state,headRefOid,updatedAt,reviewDecision,statusCheckRollup';
	const result = await read(gh, ['pr', 'view', branch, '--json', fields], cwd, signal);
	// Store only a fingerprint. Check output, URLs and authentication errors stay on this host.
	if (!result) return undefined;
	return createHash('sha256').update(result).digest('hex');
}

async function read(executable: string, args: string[], cwd: string, signal: AbortSignal) {
	try {
		const { stdout } = await exec(executable, args, {
			cwd,
			signal,
			timeout: 2_000,
			maxBuffer: 96_000,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }
		});
		return stdout.trim();
	} catch {
		signal.throwIfAborted();
		return undefined;
	}
}
