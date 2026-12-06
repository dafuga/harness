// @harness-uid u_ei5qww33nb
// @harness-uid u_myrnsch01
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../../core/development-tooling/errors';

const exec = promisify(execFile);

export const MYTHOS_LAUNCH_LABEL = 'com.danielfugere.harness-mythos-rotate';
const TWELVE_HOURS_SECONDS = 43_200;

export function mythosPlistPath(home: string = homedir()): string {
	return join(home, 'Library', 'LaunchAgents', `${MYTHOS_LAUNCH_LABEL}.plist`);
}

/** Renders a launchd LaunchAgent plist running `harness mythos rotate --if-due` with core dumps disabled. */
export function renderMythosRotatePlist(
	harnessBin: string,
	logPath: string,
	intervalSeconds: number = TWELVE_HOURS_SECONDS
): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>HardResourceLimits</key>
\t<dict>
\t\t<key>Core</key>
\t\t<integer>0</integer>
\t</dict>
\t<key>Label</key>
\t<string>${escapeXml(MYTHOS_LAUNCH_LABEL)}</string>
\t<key>ProgramArguments</key>
\t<array>
\t\t<string>${escapeXml(harnessBin)}</string>
\t\t<string>mythos</string>
\t\t<string>rotate</string>
\t\t<string>--if-due</string>
\t</array>
\t<key>RunAtLoad</key>
\t<true/>
\t<key>StandardErrorPath</key>
\t<string>${escapeXml(logPath)}</string>
\t<key>StandardOutPath</key>
\t<string>${escapeXml(logPath)}</string>
\t<key>StartInterval</key>
\t<integer>${intervalSeconds}</integer>
</dict>
</plist>
`;
}

export async function manageMythosSchedule(
	op: string | undefined,
	stateDir: string,
	home: string = homedir()
): Promise<Record<string, unknown>> {
	const plist = mythosPlistPath(home);
	const logPath = join(stateDir, 'rotate.log');
	if (op === 'status') {
		return { label: MYTHOS_LAUNCH_LABEL, plistPath: plist, installed: existsSync(plist) };
	}
	if (op === 'install') {
		const bin = process.execPath.endsWith('/harness')
			? process.execPath
			: join(home, '.local', 'state', 'harness', 'tracker-native', 'tools', 'harness');
		mkdirSync(join(home, 'Library', 'LaunchAgents'), { recursive: true, mode: 0o755 });
		mkdirSync(stateDir, { recursive: true, mode: 0o700 });
		writeFileSync(plist, renderMythosRotatePlist(bin, logPath), { mode: 0o600 });
		if (process.platform === 'darwin') {
			await exec('launchctl', ['unload', plist]).catch(() => undefined);
			await exec('launchctl', ['load', plist]);
		}
		return { label: MYTHOS_LAUNCH_LABEL, plistPath: plist, installed: true };
	}
	if (op === 'uninstall') {
		if (process.platform === 'darwin' && existsSync(plist)) {
			await exec('launchctl', ['unload', plist]).catch(() => undefined);
		}
		if (existsSync(plist)) unlinkSync(plist);
		return { label: MYTHOS_LAUNCH_LABEL, plistPath: plist, installed: false };
	}
	throw new ExpectedCliError('Use schedule install, status, or uninstall.');
}

function escapeXml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}
