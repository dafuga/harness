// @harness-uid u_k2r2kijevd
import { getContext, setContext } from 'svelte';
import type {
	HomeDeviceLogin,
	OpenHomeDeviceLogin
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';

const key = Symbol('home-device-login');

export function provideHomeDeviceLogin(start: HomeDeviceLogin, open?: OpenHomeDeviceLogin) {
	setContext(key, { start, open });
}

export function homeDeviceLogin() {
	return getContext<{ start: HomeDeviceLogin; open?: OpenHomeDeviceLogin } | undefined>(key);
}
