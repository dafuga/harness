// @harness-uid u_kw7hf3onif
import { mockComputerName, mockHostName } from './judge-host/judgePlace';
import { eyeMockSwitch } from './part-tester/partEyeMock';
import { reviewerSignIn } from './part-tester/partEyeSignIn';

/** The MOCK switches a rehearsal keeps, so its checks neither call a model nor leave this computer. */
const mocks = [eyeMockSwitch, 'HARNESS_BUILD_MOCK', mockHostName, mockComputerName];

/** What a part check is given as it is, when set: where programs, the home and scratch files are, and the MOCK switches. */
const kept = ['PATH', 'HOME', 'TMPDIR', ...mocks];

/**
 * The environment of a part check the build starts itself (an adoption's, an existing
 * component's): what a task check has, the eye review's mock switch, and the sign-in its eye
 * reviewer needs, named from the operating system when the session names no user. One place,
 * so no check can leave the sign-in out; and nothing else of the build's environment.
 */
export function checkEnvironment(env: Record<string, string | undefined>): Record<string, string> {
	const own = kept.flatMap((name) => (env[name] ? [[name, env[name]]] : []));
	return { ...Object.fromEntries(own), ...reviewerSignIn(env) };
}
