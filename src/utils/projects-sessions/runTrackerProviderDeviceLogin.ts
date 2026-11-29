// @harness-uid u_nje63qo3ps
import { stripVTControlCharacters } from 'node:util';
import { spawn } from 'node:child_process';
import type { DeviceLoginIntent, DeviceSignInPrompt } from './trackerDeviceSignIn.types';
import { deviceSignInPrompt } from './trackerDeviceSignIn';
import { trackerProviderEnvironment } from './trackerProviderLogin';

const commands = {
	codex: ['codex', 'login', '--device-auth'],
	github: ['gh', 'auth', 'login', '--hostname', 'github.com', '--web', '--skip-ssh-key']
};
const patterns = {
	codex:
		/(?:^|\n)\s*https:\/\/auth\.openai\.com\/codex\/device\s*\n\s*2\. Enter this one-time code \(expires in 15 minutes\)\s*\n[ \t]*([A-Z0-9-]+)[ \t]*\r?\n/,
	github:
		/(?:^|\n)[ \t]*!?[ \t]*First copy your one-time code:[ \t]*([A-Z0-9]{4}-[A-Z0-9]{4})[ \t]*\r?\n/
};

type LoginProvider = DeviceLoginIntent['provider'];

/** Only a validated user-facing device code leaves the child process. */
export async function runTrackerProviderDeviceLogin(
	provider: LoginProvider,
	expiresAt: string,
	onPrompt: (prompt: DeviceSignInPrompt) => void,
	signal: AbortSignal
): Promise<boolean> {
	signal.throwIfAborted();
	const [name, ...args] = commands[provider];
	const child = spawn(name, args, {
		env: trackerProviderEnvironment(),
		stdio: ['ignore', 'pipe', 'pipe'],
		signal
	});
	const stream = provider === 'codex' ? child.stdout : child.stderr;
	const other = provider === 'codex' ? child.stderr : child.stdout;
	let failed = false;
	const exit = new Promise<number | null>((resolve) => {
		child.on('error', () => (failed = true));
		child.once('close', resolve);
	});
	other.resume();
	try {
		const [, code] = await Promise.all([
			readTrackerDevicePrompt(stream, { provider, expiresAt }, onPrompt),
			exit
		]);
		return code === 0 && !failed && !signal.aborted;
	} finally {
		if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
		await exit;
	}
}

/** Read bounded CLI output until the exact known prompt, then drain and discard subsequent bytes. */
export async function readTrackerDevicePrompt(
	output: AsyncIterable<Uint8Array>,
	context: { provider: LoginProvider; expiresAt: string },
	onPrompt: (prompt: DeviceSignInPrompt) => void
): Promise<void> {
	const decoder = new TextDecoder();
	let buffered = '';
	let consumed = false;
	for await (const chunk of output) {
		if (consumed) continue;
		if (buffered.length + chunk.byteLength > 8192) {
			buffered = '';
			consumed = true;
			continue;
		}
		buffered += decoder.decode(chunk, { stream: true });
		const text = stripVTControlCharacters(buffered);
		const code = patterns[context.provider].exec(text)?.[1];
		const prompt = code && deviceSignInPrompt.safeParse({ ...context, code }).data;
		if (prompt) onPrompt(prompt);
		if (prompt) buffered = '';
		consumed = Boolean(prompt);
	}
}
