// @harness-uid u_qteonwy4tg
/// <reference path="../../../../../../deploy/vault/setup/sh.d.ts" />
import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import type { VaultSetupBridge } from '../../../../../../deploy/vault/setup/macInstaller.types';
import { trustedSender } from '../desktop-initialization/initialize-desktop/trustedSender';

export function vaultSetupIpc(current: () => BrowserWindow | undefined): void {
	let installer: Promise<VaultSetupBridge> | undefined;
	const load = () => {
		if (!installer) {
			installer = import(
				/* @vite-ignore */ '../../../../../../deploy/vault/setup/macInstaller'
			).then((mod) => mod.macVaultInstaller());
		}
		return installer;
	};
	ipcMain.handle('vault-setup:status', async (event) => {
		const window = current();
		if (process.platform !== 'darwin' || !window || !trustedSender(event, window))
			return 'unsupported';
		return (await load()).status();
	});
	ipcMain.handle('vault-setup:run', async (event, action: unknown) => {
		const window = current();
		if (process.platform !== 'darwin' || !window || !trustedSender(event, window))
			return 'Vault setup requires the local Harness Mac window.';
		if (action !== 'setup' && action !== 'remove') return 'Unknown Vault operation.';
		return (await load()).run(action);
	});
}
