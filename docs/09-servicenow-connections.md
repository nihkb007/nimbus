# How the device side connects to ServiceNow dev (laptop, 2026-10-04)

For the test machine session: what is live on ServiceNow dev (exampledev) now, and how the boot
image, the agent and the Nimbus Server connect to it. Details: `servicenow/README.md` (sections
"The API", "Security model", "Waiting on Azure") and `docs/03-api-contract.md` (draft 3).

## What is live on dev

- Device API base: `https://example.service-now.com/api/contoso/nimbus/v1`.
  - The namespace segment is `contoso` (the instance company code) and is set per instance. Never
    hard-code it; it comes from config.
  - Device resources need no ServiceNow sign-in:
    - `POST boot/hello`
    - `GET boot/claim/{code}`
    - `GET job/{jobId}/plan`
    - `POST job/{jobId}/event`
    - `GET job/{jobId}/secret/{name}`
    - `POST job/{jobId}/logsas`
    - `GET job/{jobId}/control`
  - Technician resources need sign-in plus the exact role `x_intune_imaging` (admins without
    the role get 403):
    - `tech/assignments`
    - `tech/claims`
    - `tech/claims/{code}/claim`
    - `tech/jobs/{jobId}`
    - `tech/jobs/{jobId}/control`
- Roles: Technician `x_intune_imaging`, Sequence Builder `x_intune_imaging_builder`, Admin
  `x_intune_imaging_admin` (contains both). Only Nick and the deploy account hold them on dev.
- 83 ACLs, all with admin overrides off.
- Pages:
  - `intune_imaging_claim` is live: a technician claims a walk-up code and starts the job.
  - The job page is `intune_imaging_job.do?job=<sys_id>`.
  - Jobs, Overview and Reimage pages are being built. Each appears in the IntuneSync Imaging menu
    once it exists.

## Starting a job (what the device sees)

1. The device calls `POST boot/hello` with its serial and facts (model, chassis, uuid, network).
2. The answer depends on the serial:
   - **Assigned serial:** the device gets a job token right away, but only if ONE of these is true:
     - the caller's address is in `nimbus.hello.assigned_sources` (office egress addresses;
       empty on dev);
     - the hello `uuid` matches what ServiceNow already knows for that serial
       (`u_intune_img_agent.u_uuid` or the CMDB uuid);
     - it is a lab serial (`NIMTEST*`, `NIMCONTRACT*`) and `nimbus.lab.enabled` is true (dev only).

     Otherwise the device falls back to a claim code, and IT sees why in the job timeline.
     Assignments expire after 8 hours.
   - **Claim code:** six characters, valid 15 minutes, works once. The device keeps the
     `claimToken` from hello and polls `GET boot/claim/{code}` (every `nimbus.claim.poll_seconds`,
     5) until a technician claims it on the Claim page, or until it gets 401 (unknown or expired
     code) or 429 with `Retry-After`.
3. A claim or a token hand-over gives the job token (4 hours; cut to 15 minutes after the final
   event, and to 10 minutes on abort). From then on everything is Bearer job token.

## During the job

- `plan`: steps, variables (global, sequence and job merged), Windows (URL plus sha256 or sha1,
  imageName, release), gate items, engine (manifest URL and SHA-256), and `links.job` (the job page
  URL, used for the Needs attention QR).
- `event`: seq is idempotent, so resend freely. Every event shows on the job page timeline, and
  the final `succeeded 100` closes the job.
- `secret/{name}`: only names that a plan step names. Each one is released once per job (410
  after that), and never after the job is done.
- `control`: answers `none`, `retry`, `skip` or `abort`. Retry and Skip come from the Retry/Skip
  buttons on the job page (tech control resource). Poll it while in Needs attention.
- Errors are always `{ "error": { "code", "message" } }`: 400, 401, 404, 409, 410, 413 (body
  too large) and 429 (with `Retry-After`).

## What still waits on Azure (Nick sets it up)

- Settings in `u_intune_img_setting`:
  - `nimbus.azure.account` (and `nimbus.azure.blob_endpoint` for Azurite or path style)
  - the `azure-storage-key` credential (never released to devices)
  - containers `nimbus-logs` (needs hierarchical namespace: logsas is a directory SAS on the job
    folder), `nimbus-engine` and `nimbus-media`
- Until then, `logsas` answers 409 `not_configured`, and the plan's engine manifest is empty
  until a `u_intune_img_media` row of type Engine and state Current holds the version, manifest
  blob path and SHA-256 that `NimbusPublish.psm1` returns.
- Windows versions: a `u_intune_img_windows_version` row per release (URL, SHA-1 and image name
  from the OSD catalog). The connector, or you, registers them. Lab sequences need a 24H2 row.

## Testing from the test machine

- Contract test against dev: assign a fresh `NIMCONTRACT*` serial first, then run it. For the
  assign, use `node servicenow/tools/nim_tech.js assign <serial> "Contract skeleton"` on the
  laptop, or a technician on the Claim page.

  ```
  powershell -File lab\tests\Test-NimbusContract.ps1 -ApiBase https://example.service-now.com/api/contoso/nimbus/v1 -SkipUpload -Serial <serial>
  ```

  It passes 23 of 25; the 2 failures are the Azure ones.
- Test jobs stay on dev, because Nimbus never deletes records. Use lab serials only, never a real
  serial.
- Since 2026-10-08 (Nick) the test machine also builds task sequences and does technician actions on
  dev through the API (`lab\testloop\NimbusDev.psm1`; lab sequences it approves itself, others wait
  for Nick; lab serials only). First run: it built and approved "Lab skeleton (test machine)",
  assigned NIMCONTRACT10081348 (IMG0001032) and the contract test passed 24 of 25 (only the engine
  manifest, until Nimbus Server publishes the engine).
- Ownership: the laptop owns every other ServiceNow record (code, pages, settings). If the
  device side needs a contract change, write it in `docs/03-api-contract.md` and the HANDOFF, and
  the laptop implements it on ServiceNow.
