// @harness-uid u_fyf7e7kyi5
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { claudeUnattendedResume } from '../../../utils/projects-sessions/claudeUnattendedResume';
import { trackerClaudeSessionId } from '../../../utils/projects-sessions/trackerClaudeSessionId';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type { TrackerManagedCommand } from './trackerManagedHostLauncher.types';
import type { TrackerManagedResume } from './trackerManagedResume.types';
import { findCodexConversation, hasClaudeConversation } from './trackerResumeTranscripts';
import {
	checkTrackerManagedReceipt,
	trackerManagedToken,
	trackerManagedWorkingDirectory,
	trackerProviderSessionRecord
} from './trackerManagedLaunchReceipt';

/**
 * What a restart needs to continue a crashed attempt on this computer: its checkout and its
 * provider conversation. Anything missing means the new attempt starts fresh.
 */
export async function trackerManagedResume(
	stateDirectory: string,
	input: TrackerHostStartRequest,
	home: string
): Promise<TrackerManagedResume | undefined> {
	const { resume, node, itemId, backend, selection } = input;
	if (!resume || backend !== 'native' || selection.provider === 'gemini') return undefined;
	try {
		const prior = join(stateDirectory, trackerManagedToken(node, resume.key));
		const record = checkTrackerManagedReceipt(prior, node, resume.key);
		if (record?.itemId !== itemId) return undefined;
		const worktree = trackerManagedWorkingDirectory(stateDirectory, node, resume.key);
		if (!statSync(worktree).isDirectory()) return undefined;
		const session =
			selection.provider === 'claude'
				? await hasClaudeConversation(home, trackerClaudeSessionId(record.token))
				: await codexConversation(home, { prior, worktree, since: record.issuedAt });
		return session ? { worktree, session } : undefined;
	} catch {
		// A damaged or unreadable earlier attempt must never stop the restart itself.
		return undefined;
	}
}

/** A resumed attempt records its conversation; a first attempt's is found in its rollouts. */
async function codexConversation(
	home: string,
	attempt: { prior: string; worktree: string; since: number }
) {
	return trackerProviderSessionRecord(attempt.prior) ?? findCodexConversation(home, attempt);
}

/** The same launch flags, pointed at the earlier conversation with a prompt to carry on. */
export function resumedProviderCommand(
	command: TrackerManagedCommand,
	request: TrackerHostStartRequest,
	crashed: { session: string; briefPath: string; worktree?: string }
): TrackerManagedCommand {
	const { selection, itemId } = request;
	const { session, briefPath, worktree } = crashed;
	const [executable, ...rest] = command.argv;
	const flags = rest.slice(0, -1);
	const prompt = `Tracker restarted this session after it ended without a final report. Read your brief at ${briefPath} and continue from where you stopped, keeping your branch and uncommitted changes. Check what already ran before repeating it. Your tracker item is ${itemId}.`;
	const argv =
		selection.provider === 'claude'
			? [executable, '--resume', session, '--fork-session', ...unattended(flags, worktree), prompt]
			: [executable, 'resume', ...flags, session, prompt];
	return { ...command, argv };
}

function unattended(flags: string[], resumedWorktree?: string): string[] {
	const settingsAt = flags.indexOf('--settings') + 1;
	const allowedAt = flags.indexOf('--allowedTools') + 1;
	const normalized = resumedWorktree?.trim().replace(/\/+$/, '');
	return flags.map((flag, index) => {
		if (allowedAt && index === allowedAt && normalized) {
			return rewriteScopedWriteTools(flag, normalized);
		}
		if (!settingsAt || index !== settingsAt) return flag;
		const settings = JSON.parse(flag) as Record<string, unknown>;
		const env = {
			...(settings.env as Record<string, unknown> | undefined),
			...claudeUnattendedResume()
		};
		return JSON.stringify(
			normalized
				? withResumedSandboxWorktree({ ...settings, env }, normalized)
				: { ...settings, env }
		);
	});
}

function rewriteScopedWriteTools(csv: string, worktree: string): string {
	const rules = csv
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean);
	let hasWrite = false;
	let hasEdit = false;
	const kept: string[] = [];
	for (const rule of rules) {
		if (/^Write\(.+\)$/.test(rule)) {
			hasWrite = true;
			continue;
		}
		if (/^Edit\(.+\)$/.test(rule)) {
			hasEdit = true;
			continue;
		}
		kept.push(rule);
	}
	if (hasWrite) kept.push(`Write(/${worktree}/**)`);
	if (hasEdit) kept.push(`Edit(/${worktree}/**)`);
	return kept.join(',');
}

function withResumedSandboxWorktree(
	settings: Record<string, unknown>,
	worktree: string
): Record<string, unknown> {
	const sandbox = settings.sandbox as
		| { filesystem?: { allowWrite?: string[] }; [key: string]: unknown }
		| undefined;
	if (!sandbox?.filesystem?.allowWrite) return settings;
	const allowWrite = [...new Set([worktree, ...sandbox.filesystem.allowWrite])];
	return {
		...settings,
		sandbox: { ...sandbox, filesystem: { ...sandbox.filesystem, allowWrite } }
	};
}
