# Nimbus product sketch (2026-10-04): an imaging hub that beats the OSD vendors

Nick: "Sketch it out and we will build it when usage resets. Do much better. I am trying to
compete with DeployR and other vendors." This sketch replaces the claim-first, ticket-first
direction. We build from it after the weekly reset (2026-10-08).

## The pitch

Cloud imaging run from ServiceNow. No SCCM, no distribution points, no PXE servers, no file
shares. Boot any machine anywhere, pick a task sequence, and get a device that is truly ready at
the sign-in screen. It lives inside IntuneSync, where IT already works.

## Four journeys (design every screen from these)

1. **Bench tech at the office.** Boot from USB or the boot menu. The Nimbus screen lists the task
   sequences for this model and site. Pick one, confirm the name, Go. Two clicks, like SCCM, but
   faster and with no infrastructure.
2. **Tech away from the office.** Same menu, after a personal **tech PIN** (set once in
   ServiceNow, stored hashed, lockout after 5 wrong tries). The USB stick holds no secrets.
3. **User at home (not a tech).** The user never picks anything. IT schedules the reimage in
   ServiceNow. The device either reimages itself through the agent (download first, wipe last,
   falls back to the old Windows on failure), or starts by itself the moment the user boots the
   stick (assigned serial plus hardware match). The user only watches the splash.
4. **Builder or admin.** Builds task sequences in ServiceNow, tests them on a lab VM with one
   click, submits them, an admin approves, and they appear on every boot menu.

Tickets are optional everywhere: a field, never a gate.

## The device experience (boot screens, one style with the splash)

1. **Hello:** hardware detected (model, serial, network, battery and AC), and the suggested name
   `NYC-LPF4XK2M1`.
2. **Tech PIN** (off the office network only): email and PIN, then remaining tries and lockout.
3. **Task sequence menu:** cards with name, description, Windows version, finish (Entra or
   hybrid), estimated minutes, and a "Recommended for this model" badge. A search box. Only
   approved sequences for this model, site and the tech's role.
4. **Device details:** the name as a site picker plus a locked suffix (only the site can
   change), and optional owner, ticket and extra apps from the IntuneSync catalog.
5. **Confirm:** "This erases the disk": hold the button for 3 seconds. The disk serial and size
   are shown.
6. **Progress:** the approved splash (phase rail, ready check, restarts, Needs attention with a
   QR, Ready).

Assigned devices skip straight to a 30 second countdown. Remote jobs show only the splash.

## The ServiceNow hub (IntuneSync, Imaging)

| Page | What it does | Who |
|---|---|---|
| Overview | Command center: live jobs, needs attention, today's results, fleet readiness | All |
| Jobs and job page | Live timeline, logs, Retry and Skip, history, a test-jobs filter | All |
| **Task sequences** | List with versions, status, usage; **Builder**: SCCM-style step tree, Properties and Options tabs, conditions, variables, At a glance strip (Windows, finish, apps, ready check), plain-language change list, one-click lab test, submit, approve, history and compare | Builder, Admin |
| Step library and scripts | Reusable steps and signed PowerShell scripts with parameters (the secret guard) | Builder |
| Windows versions | Auto-detected from Microsoft's catalog; New, Testing, Approved; Windows 10 22H2 with end-of-support warnings | Builder, Admin |
| Drivers and models | Per-model driver pack coverage, BIOS levels, known issues, success rate by model | Builder |
| Boot media | Build, versions, download the ISO and USB kit, the Nimbus boot entry rollout, later HTTPS boot | Admin |
| **Sites and naming** | Site codes and their subnets (seeded from SCCM's OSDNameComputer.xml on the instance, never in the repo), the naming rule, "test a serial" preview | Admin |
| Devices and remote imaging | Agent health; schedule a reimage for a user or a group; maintenance windows | Tech, Admin |
| Access | Roles (Technician, Sequence Builder, Admin), tech PINs (set, reset, lockouts), site scope | Admin |
| Reports | Success rate and time-to-ready by model, site and sequence; failures by step | All |
| Settings | Azure, credentials, policies, gate defaults | Admin |

## Why this beats DeployR-class and SCCM OSD tools

- **ServiceNow-native.** Requests, approvals, audit, CMDB and tickets in one place, with no
  separate console to license, patch or host.
- **Zero infrastructure.** Windows and drivers come from Microsoft and the OEM clouds, and logs
  and engine from Azure. No distribution points, PXE servers or VPN, so it works at home.
- **Zero secrets on media.** Per-job tokens, role-gated menus, personal tech PINs, one-time secret
  release, and a security mode for Defender-isolated devices.
- **Ready at sign-in.** The ready gate holds sign-in until drivers, BIOS, required apps and the
  join are done. LAPS and optional apps finish after.
- **Remote and home reimage with no truck roll.** Download first, wipe last, roll back on failure.
- **Live visibility.** A step timeline, logs in Azure, a QR for help, and remote Retry and Skip.
- **Safe change control.** Versioned task sequences, a one-click lab VM test, approval with a
  plain-language diff, and auto-detected Windows builds that are tested before they go live.
- **IntuneSync built in.** Apps from mapped applications, primary user, LAPS, Entra or hybrid.

(Check DeployR's current feature list before any comparison is shown to people. These are our
strengths, not claims about theirs.)

## Build plan after the reset (in order)

1. **Task sequences and the Builder** (laptop): pages, versioning, approval, lab test hook.
2. **Boot menu and tech PIN:**
   - laptop: contract draft 4 and the ServiceNow side:
     - `POST boot/hello` answers mode `assigned`, `menu` (office network) or `pin_required`
     - `POST boot/pin` gives a short tech session
     - `GET boot/sequences` lists the sequences for this device and tech
     - `POST boot/start` takes the sequence, site, and optional owner, apps and ticket, and
       returns the job token
     - claim stays only as an optional QR assist
   - test machine: the WPF menu screens above.
3. **Sites and naming** page, seed the 45 subnets on dev, and a name preview on every screen.
4. **Windows versions**, **Boot media**, **Drivers and models**.
5. **Remote imaging for users** (agent and schedules), **Reports**, then approvals polish and
   the IntuneSync app catalog.

Process fix: show Nick the device screens and the builder as mockups first, then build them
end to end, so he never gets pages without the parts that make the product work.
