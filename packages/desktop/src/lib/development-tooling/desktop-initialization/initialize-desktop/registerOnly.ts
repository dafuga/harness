import { app, safeStorage } from 'electron';
import { resolve } from 'node:path';
import { NativeSessionAdapter } from '../../../../adapters/networking-security/NativeSessionAdapter';
import { RemoteRegistrationAdapter } from '../RemoteRegistrationAdapter';
import { browserSwitch, registerBrowserComputer } from './registerBrowserComputer';

/** Runs beside the open app: it reads the stored sign-in once and changes nothing here. */
export async function registerOnly(): Promise<null> {
	app.setActivationPolicy('prohibited');
	await app.whenReady();
	const hosted = new NativeSessionAdapter(
		resolve(app.getPath('userData'), 'session.enc'),
		safeStorage
	);
	const registration = new RemoteRegistrationAdapter({
		origin: process.env.HARNESS_HUB_ORIGIN,
		credentials: () => hosted.read()
	});
	const done = await registerBrowserComputer(app.commandLine.getSwitchValue(browserSwitch), {
		registration,
		print: (line) => void process.stdout.write(line + '\n')
	});
	app.exit(done ? 0 : 1);
	return null;
}
