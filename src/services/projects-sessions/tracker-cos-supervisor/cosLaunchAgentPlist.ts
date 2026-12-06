// @harness-uid u_2lcywzjgbc
export const cosLaunchAgentLabel = 'local.harness.cos-supervisor';

/**
 * One check a minute, all day. AbandonProcessGroup matters: without it launchd kills the tmux
 * server a check started as soon as that check exits.
 */
export function cosLaunchAgentPlist({ program, log }: { program: string[]; log: string }): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	${text(cosLaunchAgentLabel)}
	<key>ProgramArguments</key>
	<array>
		${program.map(text).join('\n\t\t')}
	</array>
	<key>StartInterval</key>
	<integer>60</integer>
	<key>RunAtLoad</key>
	<true/>
	<key>AbandonProcessGroup</key>
	<true/>
	<key>EnvironmentVariables</key>
	<dict>
		<key>LANG</key>
		<string>en_US.UTF-8</string>
	</dict>
	<key>StandardOutPath</key>
	${text(log)}
	<key>StandardErrorPath</key>
	${text(log)}
</dict>
</plist>
`;
}

function text(value: string): string {
	const escaped = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
	return `<string>${escaped}</string>`;
}
