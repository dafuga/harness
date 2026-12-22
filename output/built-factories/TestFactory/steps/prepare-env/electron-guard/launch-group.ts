/** Start the supervisor as its own launchd job, so it gets its own memory group. */
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Returns the clean-up for whatever was registered. */
export function launchGroup(command: string[], dir: string): () => void {
	if (process.platform !== 'darwin') {
		spawn(command[0], command.slice(1), { detached: true, stdio: 'ignore' }).unref();
		return () => {};
	}
	const label = `local.harness.electron.${process.pid}`;
	const plist = join(dir, 'job.plist');
	writeFileSync(
		plist,
		`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array>${[...command, label].map((part) => `<string>${xml(part)}</string>`).join('')}</array>
<key>RunAtLoad</key><true/><key>ProcessType</key><string>Interactive</string>
<key>StandardErrorPath</key><string>${xml(join(dir, 'supervisor.log'))}</string>
</dict></plist>`,
		{ mode: 0o600 }
	);
	const domain = `gui/${process.getuid!()}`;
	execFileSync('/bin/launchctl', ['bootstrap', domain, plist], { stdio: 'pipe' });
	return () => {
		try {
			execFileSync('/bin/launchctl', ['bootout', `${domain}/${label}`], { stdio: 'pipe' });
		} catch {
			/* The job already left. */
		}
	};
}

/** A supervisor's last step: remove its own job, whatever became of the launcher. */
export function leaveGroup(label: string | undefined): void {
	if (!label?.startsWith('local.harness.electron.')) return;
	// Synchronous: launchd ends a job's other processes as soon as the job itself exits.
	try {
		execFileSync('/bin/launchctl', ['bootout', `gui/${process.getuid!()}/${label}`], { stdio: 'pipe' });
	} catch {
		/* The launcher removed it first. */
	}
}
