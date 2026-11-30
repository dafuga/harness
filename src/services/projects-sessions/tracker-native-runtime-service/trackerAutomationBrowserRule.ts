// @harness-uid u_uchzbpfigk
export const trackerAutomationBrowserRule = `## Automation Chrome (primary Mac)

On daniel-primary-mbp, run CDP/Playwright work in automation Chrome at http://127.0.0.1:9333 (\`curl -s http://127.0.0.1:9333/json/version\`; restart with \`launchctl kickstart -k gui/$(id -u)/com.daniel.automation-chrome\`). Open/close only your own tabs; never close the browser, clear storage, read cookies/auth headers, or expose beyond loopback.
Sign in only via Credential Vault script-only steps (\`~/.local/bin/automation-signin request github\` or \`slack\`; flag Face ID approval if it waits). Do not turn on or ask for remote debugging in Daniel's main Chrome (9222) or copy its profile.`;
