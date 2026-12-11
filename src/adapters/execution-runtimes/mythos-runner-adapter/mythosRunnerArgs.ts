// @harness-uid u_qey26sjaaj
// @harness-uid u_myrn4rgs01
import { join } from 'node:path';
import type { MythosNordVpnCredentials } from '../MythosSecretStoreAdapter.types';

export const MYTHOS_COLIMA_PROFILE = 'harness-mythos';
export const MYTHOS_VPN_CONTAINER = 'harness-mythos-vpn';
export const MYTHOS_RUNNER_CONTAINER = 'harness-mythos-runner';
export const MYTHOS_VPN_IMAGE = 'qmcgaw/gluetun:v3';
export const MYTHOS_RUNNER_IMAGE = 'harness-mythos-runner:1';
export const MYTHOS_PROXY_PORT = 18888;
export const MYTHOS_LABEL = 'org.harness.mythos';
export const MYTHOS_GLUETUN_VOLUME = 'harness-mythos-gluetun';

/** Colima VM args with --mount=none and --activate=false so host files and context stay isolated. */
export function mythosColimaStartArgs(diskImage?: string): string[] {
	return [
		'start',
		MYTHOS_COLIMA_PROFILE,
		'--cpus=2',
		'--memory=4',
		'--disk=20',
		'--vm-type=vz',
		'--mount=none',
		'--activate=false',
		'--ssh-config=false',
		...(diskImage ? [`--disk-image=${diskImage}`] : [])
	];
}

export function mythosColimaEndpoint(home: string): { socket: string; config: string } {
	return {
		socket: join(home, '.colima', MYTHOS_COLIMA_PROFILE, 'docker.sock'),
		config: join(home, '.harness', 'mythos', 'docker')
	};
}

/** Gluetun VPN container args; credentials travel via /run/secrets tar stream, never env flags. */
export function mythosVpnCreateArgs(
	creds: MythosNordVpnCredentials,
	proxyPort: number = MYTHOS_PROXY_PORT
): string[] {
	const vpnType = creds.wireguardPrivateKey ? 'wireguard' : 'openvpn';
	return [
		'create',
		`--name=${MYTHOS_VPN_CONTAINER}`,
		`--hostname=${MYTHOS_VPN_CONTAINER}`,
		`--label=${MYTHOS_LABEL}=vpn`,
		'--restart=unless-stopped',
		'--cap-add=NET_ADMIN',
		'--device=/dev/net/tun:/dev/net/tun',
		'--env=VPN_SERVICE_PROVIDER=nordvpn',
		`--env=VPN_TYPE=${vpnType}`,
		'--env=SERVER_COUNTRIES=Canada',
		'--env=UPDATER_VPN_SERVICE_PROVIDERS=nordvpn',
		'--env=UPDATER_PERIOD=24h',
		'--env=FIREWALL=on',
		'--env=HTTPPROXY=on',
		'--env=HTTPPROXY_LISTENING_ADDRESS=:8888',
		`--volume=${MYTHOS_GLUETUN_VOLUME}:/gluetun`,
		`--publish=127.0.0.1:${proxyPort}:8888`,
		'--log-opt=max-size=1m',
		MYTHOS_VPN_IMAGE
	];
}

/** Hardened Claude Code runner sharing only the VPN container's network namespace. */
export function mythosRunnerRunArgs(): string[] {
	return [
		'run',
		'--detach',
		'--pull=never',
		`--name=${MYTHOS_RUNNER_CONTAINER}`,
		`--label=${MYTHOS_LABEL}=runner`,
		`--network=container:${MYTHOS_VPN_CONTAINER}`,
		'--restart=unless-stopped',
		'--init',
		'--stop-timeout=15',
		'--cap-drop=ALL',
		'--security-opt=no-new-privileges',
		'--cpus=2',
		'--memory=3g',
		'--memory-swap=3g',
		'--pids-limit=512',
		'--log-opt=max-size=1m',
		MYTHOS_RUNNER_IMAGE
	];
}

/** Builds a POSIX USTAR tar archive of mode-0600 secret files under secrets/ for /run inside Gluetun. */
export function buildNordVpnSecretsTar(creds: MythosNordVpnCredentials): Buffer {
	const entries: { name: string; data: Buffer; isDir?: boolean }[] = [
		{ name: 'secrets/', data: Buffer.alloc(0), isDir: true }
	];
	if (creds.openvpnUser && creds.openvpnPassword) {
		entries.push({ name: 'secrets/openvpn_user', data: Buffer.from(creds.openvpnUser, 'utf8') });
		entries.push({
			name: 'secrets/openvpn_password',
			data: Buffer.from(creds.openvpnPassword, 'utf8')
		});
	}
	if (creds.wireguardPrivateKey) {
		entries.push({
			name: 'secrets/wireguard_private_key',
			data: Buffer.from(creds.wireguardPrivateKey, 'utf8')
		});
	}
	const chunks = entries.map(tarRecord);
	chunks.push(Buffer.alloc(1024));
	return Buffer.concat(chunks);
}

function tarRecord(entry: { name: string; data: Buffer; isDir?: boolean }): Buffer {
	const header = Buffer.alloc(512);
	header.write(entry.name, 0, 100, 'utf8');
	header.write(entry.isDir ? '0000700\0' : '0000600\0', 100, 8, 'ascii');
	header.write('0000000\0', 108, 8, 'ascii');
	header.write('0000000\0', 116, 8, 'ascii');
	header.write(entry.data.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
	header.write(
		Math.floor(Date.now() / 1000)
			.toString(8)
			.padStart(11, '0') + '\0',
		136,
		12,
		'ascii'
	);
	header.fill(0x20, 148, 156);
	header.write(entry.isDir ? '5' : '0', 156, 1, 'ascii');
	header.write('ustar\0', 257, 6, 'ascii');
	header.write('00', 263, 2, 'ascii');
	let sum = 0;
	for (const byte of header) sum += byte;
	header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
	const pad = (512 - (entry.data.length % 512)) % 512;
	return Buffer.concat([header, entry.data, Buffer.alloc(pad)]);
}
