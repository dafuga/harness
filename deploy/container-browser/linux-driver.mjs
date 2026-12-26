import { readFileSync, lstatSync, accessSync, constants } from 'node:fs';
import { dockerHost } from '../../src/adapters/execution-runtimes/container-browser-adapter/dockerHost';
import { createViewerAccess } from '../../src/utils/execution-runtimes/createViewerAccess';
import { ViewerDeviceRepository } from '../../src/repositories/execution-runtimes/ViewerDeviceRepository';

const root = '/opt/harness-browser';
const state = '/var/lib/harness-browser';
const file = '/etc/harness-browser/operator.json';
const perms = lstatSync(file);
if (!perms.isFile() || perms.uid !== 0 || perms.mode & 0o027)
	throw new Error('Unsafe operator configuration');
const { subject, host, team, audience, email, item, relay } = JSON.parse(readFileSync(file, 'utf8'));
if (
	![host, team, audience, email, item].every((v) => typeof v === 'string' && v.trim()) ||
	!(
		(typeof subject === 'string' && /^\d{10,32}$/.test(subject)) ||
		(subject === 'pin-on-first-sign-in' && /^[^@\s]+@[^@\s]+$/.test(email))
	) ||
	!/^[a-z0-9-]+$/.test(team) ||
	!/^[a-f0-9]{64}$/.test(audience)
)
	throw new Error('Missing operator approval');
const executable = '/usr/local/bin/tracker';
accessSync(executable, constants.X_OK);
const image = readFileSync(root + '/image', 'utf8').trim();
if (!/^sha256:[a-f0-9]{64}$/.test(image)) throw new Error('Missing browser image');
const socket = '/run/docker.sock';
const dockerConfig = state + '/docker';
const { docker, stream } = dockerHost({ socket, config: dockerConfig });
const name = 'harness-browser-google-slack';
const inside = (...args) => docker(['exec', name, ...args], 45000);
async function health() {
	const status = await inside(
		'timeout',
		'-k',
		'3',
		'35',
		'python3',
		'/opt/browser/protected-chrome-health.py'
	);
	return ['ready', 'reauth-required'].includes(status) ? status : 'unknown';
}
let viewing = false;
export default {
	peerBinary: root + '/peer.node',
	agentSocket: '/var/lib/harness-browser-api/agent.sock',
	deviceId: 'harness-iphone',
	phonePort: 18441,
	phoneSignIn: { subject: subject === 'pin-on-first-sign-in' ? { verifiedEmail: email } : subject },
	protectedBrowser: {
		profile: 'google-slack',
		image,
		socket,
		dockerConfig,
		// This viewer shows a display, which only full Chrome has. Remove with the viewer.
		browser: 'full',
		seccomp: root + '/seccomp.json',
		broker: 'https://pb-mac.novaylo.com'
	},
	// Without a relay in the operator's file nobody can watch from outside, as before.
	viewerRelay: relay && { origin: relay, name: 'Private browser' },
	reviewedRead: health,
	reviewedField: () => undefined,
	submitField: async () => false,
	viewer: {
		port: 18442,
		assets: root + '/viewer',
		pairedDevice: 'vault',
		tracker: { executable, item },
		remote: {
			host,
			devices: new ViewerDeviceRepository(state + '/viewer'),
			authorize: createViewerAccess(team, audience, email)
		},
		async prepare(signal) {
			await inside('test', '-S', '/tmp/.X11-unix/X99');
			signal.throwIfAborted();
			viewing = true;
		},
		pipe() {
			if (!viewing) throw new Error('No active viewer');
			return stream(['exec', '-i', name, 'socat', 'STDIO', 'TCP:127.0.0.1:5900']);
		}
	},
	cleanup: {
		async revokeInput() {
			/* Broker awaits viewer.revoke before this callback. */
		},
		async disposeForm() {
			if (!viewing) return;
			await inside(
				'timeout',
				'-k',
				'2',
				'30',
				'python3',
				'-I',
				'-c',
				readFileSync(root + '/linux-dispose.py', 'utf8')
			);
			viewing = false;
		},
		verifyResult: async () => (await health()) === 'ready'
	}
};
