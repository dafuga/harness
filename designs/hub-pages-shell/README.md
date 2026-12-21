# Layout (AppShell)

Every Hub page fills the content slot in [AppShell](../../packages/reports/src/components/projects-sessions/hub-home/AppShell.svelte). The layout owns the page title, search, quota meter, avatar, notifications bell, chat button, page padding and safe areas. Navigation uses bottom tabs on phones and a side rail on desktop.

Home, Tasks, Projects, Agents, Computers, Schedules, Plans, Vault and Settings share that frame. Platforms, App and Prototype open within Projects and inherit its single frame. Sign-in uses the public frame without private navigation or account controls.

The page registry declares AppShell as the layout. The component list and page breakdown link to that same part. In design checks, Layout (AppShell) comes first. Its prototype and build crops keep the position of the shared controls. The content slot is transparent so page content is assessed independently. The historical HubPagesShell artboards retain their original filenames.
