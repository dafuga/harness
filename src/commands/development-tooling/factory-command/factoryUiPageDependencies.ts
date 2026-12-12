// @harness-uid u_kw7hf3onif
const home = 'packages/hub/src/components/projects-sessions/HubHome.svelte';
const shared = 'packages/reports/src/components/projects-sessions/hub-home/';
// Reviewed navigation evidence, not writable components. Match the signed plan and
// the actual route, selection owner and mounted source blobs in its Git tree.
const project = {
	[home]: 'd641c39d2bb124ff95a0f99cd2ac7fe5406e1d61',
	'packages/hub/src/routes/+page.svelte': '717c8632f66a9f9251ba48820b4751c68441c61e',
	[shared + 'HubHomeDialogs.svelte']: '141b44bc4573237761d7987a19a6a6d2ba205308',
	[shared + 'HubHomeProjects.svelte']: '4ba8108eb828f7bbd6cdff172ea5a2d0b538bdbb'
};
const vault = {
	[home]: project[home],
	[shared + 'HubPagesShell.svelte']: '71ebacbc32b935a7d06a583be6cb0660b0d08b85',
	[shared + 'HubPersonalWorkspace.svelte']: '03abc031b8db0a57e28f25e88e502321a1d285f2'
};
export function verifiedPageDependency(
	files: Map<string, string>,
	sha: string,
	part: string,
	name: string
) {
	const paths = [...files.keys()].filter((p) => p.endsWith('/' + name + '.svelte'));
	const matches = (entries: Record<string, string>) =>
		Object.entries(entries).every(([path, blob]) => files.get(path) === '100644 blob ' + blob);
	if (sha === '4d50838778b4c644ff0cba1f0f5d879ea3fa1f2b3e0b3bd9b608f543e91a272c')
		return (
			part === 'project-identity-actions' &&
			name === 'Projects' &&
			!paths.length &&
			matches(project)
		);
	return (
		sha === '4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97' &&
		part === 'vault-heading-controls' &&
		paths.length === 1 &&
		Object.hasOwn(vault, paths[0]) &&
		matches(vault)
	);
}
