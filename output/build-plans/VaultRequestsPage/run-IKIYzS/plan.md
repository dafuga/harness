Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | VaultRequestsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | VaultRequestsPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Requests Page | The complete approved page. | — | [View](./artboard-0.png) |
| Brokers | Heading "Brokers" followed by a list of two broker status rows. Each row shows the broker name, then its status text with a small status icon. Current rows: Atlas-Mac, "Online, checked 12s ago"; dcnuc3, "Online, checked 40s ago". | VaultRequestsPage | [View](./main-0.png) |
| Pending requests | Section headed 'Pending requests' listing three repeated request entries. Each entry shows a title, a detail line, and a countdown: 'Sign in to github.com' with 'Atlas-Mac, tracker item TRK-2041, needs a verification code' and 42s; 'Open AWS console' with 'dcnuc3, approval only' and 180s; 'Import 14 passwords from Chrome' with 'Waiting for confirmation' and 95s. | VaultRequestsPage | [View](./main-1.png) |
| Latest login | Section headed 'Latest login · Atlas-Mac' with one summary line reading 'Latest login: github.com via Atlas-Mac, 2 min ago'. | VaultRequestsPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Card container that holds the Brokers section heading and its broker status rows. | Brokers, Pending requests, Latest login | reuse | CardFrame | [View](./shared-0.png) |
| Broker status list | List of broker status rows under the Brokers heading. | Brokers | reuse | BrokerStatusList | [View](./shared-2.png) |
| Broker status row | Repeated row showing one broker's name and its online status. | Broker status list | reuse | BrokerStatusRow | [View](./shared-3.png) |
| Broker status badge | Status label with a small status dot and text such as 'Online, checked 12s ago'. | Broker status row | reuse | BrokerStatusBadge | [View](./shared-4.png) |
| Pending request row | Repeated clickable row for one pending approval, showing a title, a detail line, and a seconds countdown on the trailing edge. | Pending requests | reuse | TextButton | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| BrokerStatusApiClient | Data source that loads the vault's brokers, each with its name, online or offline state, and last-checked timestamp. | BrokerStatusStore | NEW | new |
| BrokerStatusStore | Holds the broker list and keeps each broker's online state and last-checked time current so elapsed times keep updating. Supplies the list to the Brokers section and the page. | Brokers section, VaultRequestsPage | NEW | new |
| RelativeTimeFormatter | Helper that turns a broker's last-checked timestamp into a short elapsed-time phrase, such as 12 seconds or 40 seconds, measured against the current time. | Brokers section | NEW | new |
| PendingRequestsApiClient | Fetches the list of pending vault requests (sign-in verification code needed, approval only, and password import waiting for confirmation) along with each request's expiry time. | Pending requests section | NEW | new |
| PendingRequestsStore | Holds the current pending vault requests with their loading and error state, and removes a request from the list once it is answered or expires. | Pending requests section | NEW | new |
| RequestCountdown | Derives the remaining seconds for each pending request from its expiry time, updates the value as time passes, and reports when a request has expired. | Pending requests section | NEW | new |
| PendingRequestActions | Handles activation of a pending request and routes to the response flow that matches its kind: sign-in verification code, approval only, or password import confirmation. | Pending requests section | NEW | new |
| LatestLoginApiClient | Fetches the most recent login event, including the site that was signed in to, the device it came from, and when it occurred. | Latest login section | NEW | new |
| LatestLoginStore | Holds the most recent login event with its loading and error state so the latest login summary can show the site, device, and time since login. | Latest login section | NEW | new |
