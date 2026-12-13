<script lang="ts">import type { HubPagesShellProps, HubShellNavItem } from './HubPagesShell.types';
let { children, pathname, workScope, personalScope, account, chiefOfStaff, morePhone, accountIdentityNameAvatar, activeScopeWorkPersonal }: HubPagesShellProps = $props();
</script>

<div class="shell" data-part="HubPagesShell">
  <header class="topbar">
    <div class="topbar-left">
      <a id="brand-logo" class="brand" href="/home" aria-label="Harness" aria-current={pathname === '/home' || pathname === '/' ? 'page' : undefined}><svg data-brand-mark="modular-h" aria-hidden="true" fill="currentColor" width="22" height="22" viewBox="0 0 32 32"><rect x="0" y="0" width="10" height="10"/><rect x="22" y="0" width="10" height="10"/><rect x="11" y="11" width="10" height="10"/><rect x="0" y="22" width="10" height="10"/><rect x="22" y="22" width="10" height="10"/></svg></a>
      <div class="scope" role="group" aria-label="Workspace scope" data-field="activeScopeWorkPersonal">
        <button id="scope-work" class="scope-btn" type="button" aria-pressed={activeScopeWorkPersonal !== 'personal'} data-action="workScope" onclick={workScope}>Work</button>
        <button id="scope-personal" class="scope-btn" type="button" aria-pressed={activeScopeWorkPersonal === 'personal'} data-action="personalScope" onclick={personalScope}>Personal</button>
      </div>
    </div>
    <button id="account-btn" class="acct-btn" type="button" data-action="account" onclick={account} aria-label="Account"><span class="avatar" aria-hidden="true">A</span><span class="acct-name" data-field="accountIdentityNameAvatar">{accountIdentityNameAvatar}</span></button>
  </header>
  <div class="body-row">
    <nav class="sidebar" aria-label="Primary navigation">
      <a id="nav-home" class="nav-item" class:is-active={pathname === '/home' || pathname === '/'} href="/home" aria-current={pathname === '/home' || pathname === '/' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/></svg><span class="nav-label">Home</span></a>
      <a id="nav-tasks" class="nav-item" class:is-active={pathname === '/tasks'} href="/tasks" aria-current={pathname === '/tasks' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg><span class="nav-label">Tasks</span></a>
      <a id="nav-reminders" class="nav-item" class:is-active={pathname === '/reminders'} href="/reminders" aria-current={pathname === '/reminders' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg><span class="nav-label">Reminders</span></a>
      <a id="nav-agents" class="nav-item" class:is-active={pathname === '/agents'} href="/agents" aria-current={pathname === '/agents' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M14 15a4.5 4.5 0 0 1 6.5 4"/></svg><span class="nav-label">Agents</span></a>
      <a id="nav-projects" class="nav-item" class:is-active={pathname === '/projects'} href="/projects" aria-current={pathname === '/projects' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span class="nav-label">Projects</span></a>
      <a id="nav-scheduled" class="nav-item" class:is-active={pathname === '/scheduled'} href="/scheduled" aria-current={pathname === '/scheduled' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg><span class="nav-label">Scheduled</span></a>
      <a id="nav-plans" class="nav-item" class:is-active={pathname === '/plans'} href="/plans" aria-current={pathname === '/plans' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg><span class="nav-label">Plans</span></a>
      <a id="nav-settings" class="nav-item" class:is-active={pathname === '/settings'} href="/settings" aria-current={pathname === '/settings' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg><span class="nav-label">Settings</span></a>
      <a id="nav-vault" class="nav-item" class:is-active={pathname === '/vault'} href="/vault" aria-current={pathname === '/vault' ? 'page' : undefined}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span class="nav-label">Vault</span></a>
    </nav>
    <main class="content">{@render children?.()}</main>
    <button id="chief-btn" class="chief-btn" type="button" data-action="chiefOfStaff" onclick={chiefOfStaff} aria-label="Chief of Staff"><svg class="ico chat-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3v-3H5A1.5 1.5 0 0 1 3.5 16V8A1.5 1.5 0 0 1 5 6.5z"/></svg><span>Chief of Staff</span></button>
  </div>
  <nav class="tabbar" aria-label="Primary tabs">
    <button id="nav-more" class="nav-item" type="button" data-action="morePhone" onclick={morePhone} aria-label="More"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg><span class="nav-label">More</span></button>
  </nav>
</div>

<style>
*{box-sizing:border-box;margin:0;padding:0}
.shell{width:100%;min-height:100vh;height:100dvh;overflow:hidden;background:#f2efe3;color:#0d1a26;font:15px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;display:flex;flex-direction:column}
.shell header.topbar{min-height:0;height:60px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 24px;background:#f2efe3;border-bottom:1px solid rgba(13,26,38,.06)}
.topbar-left{display:flex;align-items:center;gap:16px}
.brand{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:8px;color:#6b4a00;text-decoration:none}
.brand:visited{color:#6b4a00;text-decoration:none}.brand:hover{text-decoration:none}
.scope{display:inline-flex;background:rgba(13,26,38,.06);border-radius:10px;padding:3px;gap:2px}
.shell button.scope-btn{appearance:none;border:0;background:transparent;color:#465362;font-weight:600;font-size:13px;line-height:1;font-family:inherit;padding:7px 14px;border-radius:7px;cursor:pointer}
.shell button.scope-btn[aria-pressed="true"]{background:#fafcfe;color:#0d1a26;box-shadow:0 1px 2px rgba(13,26,38,.1)}
.shell button.acct-btn{appearance:none;display:inline-flex;align-items:center;gap:10px;border:0;background:transparent;color:#0d1a26;font-weight:500;font-size:14px;line-height:1;font-family:inherit;cursor:pointer;padding:4px 6px;border-radius:999px}
.avatar{width:34px;height:34px;flex:none;border-radius:999px;border:1.5px solid #e2c262;background:#f6e7b4;color:#0d1a26;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;overflow:hidden}
.body-row{flex:1;min-height:0;display:flex;position:relative}
.sidebar{width:216px;flex:none;height:100%;padding:18px 12px;display:flex;flex-direction:column;gap:4px;background:rgba(255,253,247,.52);border-right:1px solid rgba(13,26,38,.07)}
.nav-item{display:flex;align-items:center;gap:11px;width:100%;border:0;background:transparent;font-weight:500;font-size:14px;line-height:1.2;font-family:inherit;padding:10px 12px;border-radius:10px;text-align:left;cursor:pointer;text-decoration:none;color:#43505e}
a.nav-item{text-decoration:none}a.nav-item:visited{text-decoration:none;color:#43505e}a.nav-item:hover{text-decoration:none}
.nav-item .ico{color:#6a7582}.ico{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.nav-item.is-active{background:rgba(243,195,59,.22);color:#0d1a26;font-weight:600;box-shadow:inset 0 0 0 1px rgba(212,160,23,.45)}
.nav-item.is-active .ico{color:#8a6200}
.nav-item:focus-visible,.brand:focus-visible,.shell button:focus-visible{outline:2px solid #8a6200;outline-offset:2px}
.content{flex:1;min-width:0;padding:44px 52px;display:flex;flex-direction:column;gap:22px}
.shell button.chief-btn{appearance:none;position:absolute;right:28px;bottom:24px;display:inline-flex;align-items:center;gap:9px;padding:12px 18px;border-radius:999px;border:0;background:#111b2d;color:#ffffff;font-weight:600;font-size:14px;line-height:1;font-family:inherit;box-shadow:0 10px 24px rgba(13,26,38,.25);cursor:pointer}
.chat-ico{color:#f3c33b}
.tabbar{display:none;height:64px;flex:none;grid-template-columns:1fr;padding:5px 6px;gap:2px;background:rgba(255,253,247,.82);border-top:1px solid rgba(13,26,38,.08)}
.tabbar .nav-item{flex-direction:column;justify-content:center;align-items:center;gap:3px;padding:6px 2px;font-size:11px;text-align:center;border-radius:10px}
@media (max-width:1024px){.sidebar{width:186px}.content{padding:32px 28px}}
@media (max-width:640px){.sidebar{display:none}.tabbar{display:grid}.shell header.topbar{padding:0 16px}.content{padding:24px 16px 96px}.acct-name{display:none}.shell button.chief-btn{right:16px;bottom:16px}}
</style>
