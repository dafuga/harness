// @harness-uid u_52j6jt46ts
import { execFile } from 'node:child_process';
import { z } from 'zod';
import type { DeviceProviderStatus, DeviceSignInProvider } from './trackerDeviceSignIn.types';

const probeCommands = {
	codex: ['codex', 'login', 'status'],
	claude: ['claude', 'auth', 'status', '--json'],
	github: ['gh', 'auth', 'status', '--active', '--hostname', 'github.com'],
	npm: ['npm', 'whoami', '--registry=https://registry.npmjs.org'],
	google: ['gcloud', 'auth', 'list', '--filter=status:ACTIVE', '--format=value(status)']
};
const claudeStatus = z.object({ loggedIn: z.boolean(), authMethod: z.string().optional() });

type Probe = { code: number; stdout: string; stderr: string };
type ProbeRunner = (command: string[]) => Promise<Probe | null>;

/** Reports only whether the target CLI's managed profile has a provider login. */
export async function trackerProviderLogin(
	provider: DeviceSignInProvider,
	run: ProbeRunner = runProbe
): Promise<DeviceProviderStatus['status']> {
	try {
		const result = await run(probeCommands[provider]);
		return result ? probeReaders[provider](result) : 'unavailable';
	} catch {
		return 'unknown';
	}
}

const probeReaders: Record<DeviceSignInProvider, (probe: Probe) => DeviceProviderStatus['status']> =
	{
		claude({ code, stdout }) {
			const status = claudeStatus.safeParse(JSON.parse(stdout)).data;
			if (!status) return 'unknown';
			return code === 0 && status.loggedIn && status.authMethod === 'claude.ai'
				? 'signed-in'
				: 'missing';
		},
		codex({ code, stdout, stderr }) {
			const lines = [stdout.trim(), stderr.trim()];
			if (code === 0 && lines.includes('Logged in using ChatGPT')) return 'signed-in';
			return lines.some((line) => /^(?:Not logged in|Logged in using an API key)/i.test(line))
				? 'missing'
				: 'unknown';
		},
		google({ code, stdout }) {
			if (code !== 0) return 'unknown';
			return stdout.trim() === 'ACTIVE' ? 'signed-in' : 'missing';
		},
		npm({ code, stdout, stderr }) {
			if (code === 0 && /^[a-z0-9._-]{1,100}$/i.test(stdout.trim())) return 'signed-in';
			return code !== 0 && /ENEEDAUTH|E401/.test(stderr) ? 'missing' : 'unknown';
		},
		github({ code, stderr }) {
			if (code === 0) return 'signed-in';
			return /not logged into any GitHub hosts/i.test(stderr) ? 'missing' : 'unknown';
		}
	};

function runProbe([executable, ...args]: string[]): Promise<Probe | null> {
	return new Promise((resolve, reject) => {
		execFile(
			executable,
			args,
			{
				env: trackerProviderEnvironment(),
				encoding: 'utf8',
				timeout: 5000,
				maxBuffer: 8192
			},
			(error, stdout, stderr) => {
				if (error?.code === 'ENOENT') resolve(null);
				else if (error && typeof error.code !== 'number')
					reject(new Error('Provider probe failed'));
				else resolve({ code: Number(error?.code ?? 0), stdout, stderr });
			}
		).stdin?.end();
	});
}

export function trackerProviderEnvironment() {
	const env: Record<string, string | undefined> = { GH_PROMPT_DISABLED: '1', NO_COLOR: '1' };
	for (const name of [
		'HOME',
		'PATH',
		'SHELL',
		'USER',
		'LOGNAME',
		'LANG',
		'LC_ALL',
		'TMPDIR',
		'CODEX_HOME',
		'CLAUDE_CONFIG_DIR',
		'GH_CONFIG_DIR',
		'CLOUDSDK_CONFIG',
		'NPM_CONFIG_USERCONFIG',
		'npm_config_userconfig',
		'CLOUDSDK_ACTIVE_CONFIG_NAME',
		'XDG_CONFIG_HOME',
		'XDG_DATA_HOME',
		'XDG_RUNTIME_DIR',
		'DBUS_SESSION_BUS_ADDRESS',
		'SSL_CERT_FILE',
		'SSL_CERT_DIR',
		'CODEX_CA_CERTIFICATE'
	])
		env[name] = process.env[name];
	return env;
}
