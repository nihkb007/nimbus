# Imaging while ServiceNow is down (proposal, 2026-10-02)

Nick: "If ServiceNow goes down, we should still be able to image. The tasks can be pulled from
Azure, even on USB boots." Draft from the test machine; decisions marked **Decide**.

## What has to keep working
1. Devices already assigned (by serial) before the outage start and finish.
2. Walk-up USB boots can be claimed by a technician and imaged.
3. Jobs in progress finish (first boot, ready watch) and report afterwards.
4. Nothing gets weaker: no secrets on the USB, a signed-in technician authorizes every job.

## Design: a standby control plane in Azure that speaks the same device API
- **Mirror.** ServiceNow publishes, on every change and at least every 5 minutes, a signed
  snapshot to Blob: approved task sequences (resolved, no secret values), global variables,
  open serial assignments, the technician group, the naming rules. Devices never read it directly.
- **Standby API.** A small Azure Function app implements `docs/03-api-contract.md` (hello, claim,
  plan, event, secret, logsas, control) from the snapshot. Same request and response shapes, so the
  bootstrap and engine do not change, only the endpoint.
- **Claim page.** An Azure Static Web App: technicians sign in with Entra ID (not ServiceNow), must
  be in the Nimbus Technicians group, scan the QR or type the code, pick a sequence. Same flow as
  ServiceNow's claim page, smaller.
- **Secrets.** Key Vault, read by the Function's managed identity and released only to a job a
  technician claimed (or a pre-assignment), exactly as ServiceNow does. Same job token rules.
- **Records.** Events and logs go to Azure (Table and Blob); when ServiceNow is back, a sync job
  replays them into the ServiceNow job records, so the history has no gap.
- **Device failover.** The boot image config lists both endpoints: `apiBases: [ServiceNow, Azure]`.
  The device uses ServiceNow and fails over only when it cannot reach it (connection errors or 5xx
  for about 2 minutes), never on a 4xx answer. A job stays on the plane that issued it. Cheap to
  build and testable now with two lab mocks.
- **Splash.** A quiet line on the device: "Using the backup service" so IT knows which plane runs.

## Decide
1. **Walk-up claims during an outage:** the Entra-signed claim page above (recommended), or
   pre-assigned devices only (no claim page; simpler, but a USB walk-up waits for ServiceNow).
2. **Secrets during an outage:** all of them from Key Vault (recommended, same as normal), or a
   reduced set (no BIOS password; one-off local admin password). The Defender-isolated plan
   (architecture 4, path C) already defines a reduced "security mode" that could be reused.
3. **Where sequences are edited:** only in ServiceNow (recommended; Azure holds a read-only mirror),
   so an outage freezes changes but not imaging.
4. Azure was deferred on 2026-10-01; this brings the Function app, Static Web App and Key Vault
   forward. The Blob storage for engine and media is already in the plan.

## Order of work
1. Device failover with two lab mocks (no Azure needed): test machine. **Built 2026-10-02**
   (boot `apiBases`, `failoverSeconds`; `lab\Invoke-NimbusSimulation.ps1 -Path Failover`). The
   splash says so only in its activity lines ("Using the backup imaging service"); the claim screen
   names the backup claim page. A dedicated splash line waits for a mockup. **Proven in the VM**
   (2026-10-02): NIMTEST-01 with ServiceNow down tried it 6 times, then ran the whole job on the
   standby, first boot included; Ready, 56 events, timeline passed.
   Jobs already running when ServiceNow goes down keep going: their events wait in an outbox on
   the device and are sent, in order, when it is back (`docs/03-api-contract.md`, event). A step
   that needs ServiceNow itself during the outage (a password, the plan) waits for it up to
   `NimbusServiceWaitMinutes` (default 10), then stops for IT.
2. Snapshot publisher in ServiceNow: laptop.
3. Function app, claim page, Key Vault: test machine, against Azurite and a dev tenant.
4. Replay into ServiceNow: laptop.
