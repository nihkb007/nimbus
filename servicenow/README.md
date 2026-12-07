# Nimbus on ServiceNow (global scope)

Everything the ServiceNow side of Nimbus needs, as files. `tools/nim_push.js` deploys it to the
instance in `<root>\IntuneSync-Dev\.env` and reads every record back. The device API it serves is
`docs/03-api-contract.md`; the reference behaviour is `lab/mock-servicenow/server.js`.

## Deploy, check, test
```
node servicenow/tools/nim_push.js --dev --allow-open   # dev: everything, lab data included, then read-back
node servicenow/tools/nim_push.js            # TEST, Prod: no lab sequences, credentials empty and inactive
node servicenow/tools/nim_push.js --check --dev   # read only: missing records, drift, ACL settings; exit 1 if any
node servicenow/tools/nim_push.js --dev --only scripts,rest   # one or more sections
node servicenow/tools/nim_push.js --acl-script servicenow/acl_background_script.js   # regenerate after acls.json changes
node servicenow/tools/nim_hello_paths.js     # dev: proves the assigned-path rules (see the security model)
node servicenow/tools/nim_build_updateset.js # the add-on update set (dist/, read only against dev; see below)
```
- `--dev` works only when `SN_INSTANCE` is in the script's `DEV_HOSTS` (exampledev). It seeds
  the lab task sequences, random `TEST-ONLY-...` credential values and `nimbus.lab.enabled=true`,
  and gives the deploy account Nimbus Admin at once. Without it, lab sequences are skipped, the
  device credentials are created empty and inactive (an admin sets the real values), and the lab
  stays off.
- Seeding stops while any Nimbus ACL is missing, because the tables are then open to every
  signed-in user; `--allow-open` seeds anyway (dev, until Nick runs the ACL script).
- `nim_push` writes the setting `nimbus.deploy.user` (the sys_id of the account it signs in as) on
  every run; the ACL script grants that account Nimbus Admin. The repo never names the account.
- Node 18 or later, no packages. Credentials: `SN_INSTANCE`, `SN_USER`, `SN_PASS` from
  `<root>\IntuneSync-Dev\.env` (or `--env <file>`). The tool never prints them.
- Upsert by natural key (role name, table name, table plus field, ACL name plus operation, Script
  Include name, API service id plus resource name, setting name, ...). **It never deletes.** A
  record removed from these files stays on the instance until someone removes it by hand.
- Seeds keep values admins set on the instance: settings and variables are created with the repo
  value and never overwritten; credentials are created once (random `TEST-ONLY-...` values with
  `--dev`, the claim code pepper on every instance) and never overwritten or read back.
- Order: roles, tables, fields, choices, numbers, ACLs (check only), Script Includes, business
  rules, REST, deploy account, seeds.

## The add-on update set (the IntuneSync way)
Nimbus is an add-on module of IntuneSync and installs like IntuneSync: one update set, imported in
System Update Sets > Retrieved Update Sets > Import Update Set from XML, then Preview and Commit.
Committing needs no security_admin elevation, so this is how the ACLs get in (REST sessions cannot
insert ACLs, which is why `nim_push` only checks them).
```
node servicenow/tools/nim_build_updateset.js            # reads dev sys_ids (GET only), writes dist/
node servicenow/tools/nim_build_updateset.js --offline  # no instance: generated sys_ids (never for dev)
```
- `dist/Nimbus_addon_<version>.xml`, named "Nimbus (IntuneSync Imaging) <version>": every Nimbus
  record. Roles, tables, dictionary, labels, choice lists, the IMG number, Script Includes, business
  rules, the `nimbus` REST API and resources (technician resources enforced by the "Nimbus technician
  API" ACL), every ACL (`REST_Endpoint` type for the REST one) with its role links, and the Nimbus
  settings as names and descriptions with no value element (the built-in defaults apply, and a later
  version never overwrites a value an admin set). No credentials, variables, task sequences or lab data.
- `dist/Nimbus_acls_<version>.xml`: only the roles and the ACLs, for dev, where `nim_push` deployed
  the rest. `dist/Nimbus_addon_<version>.manifest.json` lists every record, its sys_id and whether dev has it.
- Every record keeps the sys_id it has on dev (update sets match by sys_id), so committing on dev
  updates in place; anything new gets `md5('nimbus|' + natural key)`. The builder refuses any record
  that is not Nimbus's own (`u_intune_img_*`, `IntuneImaging*`, `x_intune_imaging*`, the `nimbus` API,
  `Nimbus:` business rules, `nimbus.*` settings), and checks well-formed, ASCII-only XML and that
  every script round-trips byte for byte. Bump `addon.json` version when the records change.
- Before committing, read every Preview problem. Stop on any problem that touches a record that is
  not Nimbus's. On a fresh instance no Nimbus role is held: an admin grants `x_intune_imaging_admin`
  by hand afterwards.
- Fallback where an update set is not possible: `acl_background_script.js` (generated from
  `acls.json` by `--acl-script`), run in Scripts - Background after elevating to security_admin. It
  creates or repairs the ACLs, points the technician REST resources at their ACL, and grants
  `x_intune_imaging_admin` to the person running it and to the deploy account in `nimbus.deploy.user`.

Until the ACLs are in, the tables fall back to the instance's `*` rules (on dev
`glide.sm.default_mode` is `allow`, so any signed-in user can read and write them; dev credentials
are TEST values only).

## Roles and what the ACLs say
Three roles (architecture 4a). Nimbus Admin contains the other two, so it passes every ACL below.
- **Nimbus Technician** `x_intune_imaging`: reads, plus job, claim and assignment actions through
  the tech REST resources (server side).
- **Nimbus Sequence Builder** `x_intune_imaging_builder`: creates and edits task sequences, draft
  sequence versions, variables, Windows versions, driver packs and media details. Moves a Windows
  version between New and Testing and submits a version for approval (Draft to Awaiting approval,
  and back).
- **Nimbus Admin** `x_intune_imaging_admin`: approves and retires sequence and Windows versions;
  the only one who changes settings, credentials, access, sites, the boot media state, a sequence's
  current version and its lab flag, and who deletes rows.

Every ACL (`acls.json`) names Nimbus roles only, with admin overrides off, so a ServiceNow admin
without a Nimbus role is refused. Value rules an ACL cannot see (the state being saved) are in the
business rule `business_rules/roleLimits.js` ("Nimbus: only admins ..."), which lets only a Nimbus
Admin approve or retire, keeps new versions in Draft, and blocks edits to anything approved,
retired or Current; the frozen rule still applies to everyone.
- Technicians read jobs, events, assignments, claims, releases, sequences, versions, Windows
  builds, driver packs, sites, access, agents, media, settings and variables. Builders read
  sequences, versions, Windows builds, driver packs, media, settings and variables. Writes to
  everything else are Nimbus Admin only.
- Timeline events and secret releases: nobody writes or deletes them (server code only).
- Credentials: Nimbus Admin only, and a field ACL denies reading `u_value` to everyone (set a value
  with the Table API or a background script; server code still decrypts it). Token and code hashes:
  admins may read, nobody writes.

**Contract test** (from either machine):
```
node servicenow/tools/nim_tech.js assign NIMCONTRACT01 "Contract skeleton" --countdown 0
powershell -File lab\tests\Test-NimbusContract.ps1 -ApiBase https://<instance>.service-now.com/api/<namespace>/nimbus/v1 -SkipUpload -Serial NIMCONTRACT01
```
Assign the serial first (as above: `POST tech/assignments`, signed in with x_intune_imaging) so the test
takes the assigned path, or leave it unassigned and claim the printed code while the test waits:
`node servicenow/tools/nim_tech.js claim K7Q-4MP` (`POST tech/claims/{code}/claim`). An assignment
is used by one hello, so assign again before each assigned-path run.

## What is here
| File | What |
|---|---|
| `roles.json` | `x_intune_imaging` (Nimbus Technician), `x_intune_imaging_builder` (Nimbus Sequence Builder) and `x_intune_imaging_admin` (Nimbus Admin, contains both) |
| `addon.json` | The add-on update set's name and version |
| `tables.json` | 16 `u_intune_img_*` tables and their fields; the IMG job number |
| `acls.json` | Every Nimbus ACL: tables, fields and the technician REST resources (see ACLs above) |
| `script_includes/` | `IntuneImagingUtil` (tokens, hashes, settings, variables, SAS), `IntuneImagingNaming`, `IntuneImagingPlan`, `IntuneImagingProcessor` (every handler), `IntuneImagingRest` (HTTP glue) |
| `rest/api.json`, `rest/resources/` | The Scripted REST API `nimbus` and one tiny script per resource |
| `seed/` | Settings, global variables, credential names (no values), the two lab task sequences |
| `acl_background_script.js` | Generated; the security_admin fallback (see the add-on update set) |
| `business_rules/` | "Nimbus: approved versions are frozen" (before update on sequence versions); `roleLimits.js`, the three "Nimbus: only admins ..." rules on versions, Windows versions and media |
| `tools/nim_push.js`, `tools/nim_tech.js` | Deploy and verify; technician actions from the command line (assign, claim, job, control) |
| `tools/nim_build_updateset.js`, `tools/nim_defs.js` | The add-on update set; the record definitions it shares with `nim_push` |

## The API
Base: `https://<instance>.service-now.com/api/<namespace>/nimbus/v1` (dev: namespace `contoso`, the
instance's company code). ServiceNow's own versioning puts the version before the API id, so the
contract's `/nimbus/v1` comes from a `v1` prefix on every resource path; a v2 adds `/v2/...`.

Device resources (no ServiceNow sign-in; the script checks the contract's tokens):
`POST boot/hello`, `GET boot/claim/{code}`, `GET job/{jobId}/plan`, `POST job/{jobId}/event`,
`GET job/{jobId}/secret/{name}`, `POST job/{jobId}/logsas`, `GET job/{jobId}/control`.

Technician resources (signed in and holding `x_intune_imaging` exactly: `IntuneImagingUtil.requireRole`
queries `sys_user_has_role`, the way IntuneSync's page gate does, and never uses `gs.hasRole()`,
which passes every ServiceNow admin; nothing a device can call creates, claims or approves a job.
Future pages use `IntuneImagingUtil.pageAllowed('tech' | 'admin')`): `POST tech/assignments`, `GET tech/claims?serial=`
(open claims; codes are stored as hashes, so never listed), `POST tech/claims/{code}/claim`,
`GET tech/jobs/{jobId or IMG number}` (job and timeline), `POST tech/jobs/{jobId}/control`
(`retry`, `skip`, `abort` in Needs attention). These replace the mock's `/lab/...` routes.

## Security model (architecture 3 and 7)
- Claim token and job token: 256 bits from SecureRandom, only SHA-256 hashes stored, compared in
  constant time. Claim codes: 6 characters from the unambiguous alphabet, stored as HMAC-SHA256 with
  the pepper credential, 15 minutes, single use (`410 expired` after hand-over), one open code per
  serial, an unknown code answers 401 like a wrong token. Hello budget: all hellos, per address,
  per serial and address (`429` with `Retry-After`). Job token: 4 hours (`nimbus.job_token.hours`),
  cut to 15 minutes by the final event, 10 minutes after an abort, cleared on cancel.
- Assigned path (`IntuneImagingProcessor.handoverFor`): the token goes out only for an office
  address in `nimbus.hello.assigned_sources`, a hardware UUID ServiceNow already knows for the
  serial (`cmdb_serial_number` type uuid, or `u_intune_img_agent.u_uuid`), or a lab serial with the
  lab on. Otherwise a claim code and a timeline event. The caller's address is
  `GlideTransaction.get().getRemoteAddr()`: in a guest REST session `gs.getSession().getClientIP()`
  is null, and True-Client-IP and X-Real-IP pass through from the caller, so headers are never read.
  Assignments last at most 8 hours (`nimbus.assignment.hours`).
- Secrets: released only when a step of the job's own plan copy names them (`secret`, `passwordSecret`,
  `currentPasswordSecret`, a `secret-check` step's `name`; `bios-settings` only for the device's
  maker) and the credential row is marked Release to devices; lab jobs get TEST values only, other
  jobs never do; once per job (`410 already_released`), proven against six parallel requests; the
  timeline records the name only, and released values are scrubbed from device events.
- Task sequence versions: approved and retired versions are frozen by the business rule
  `business_rules/frozenVersions.js`; change a sequence with a new version.
- Errors are the contract's shape, `{"error": {"code", "message"}}` with the HTTP status; unexpected
  failures answer `500 server_error` without detail. Nothing logs tokens, codes, secrets or SAS.
- Naming (architecture 4a): `{SITE}-{L|D|T}{last 10 of serial}`; site from the tech's choice, the
  owner's location, then the hello's IPv4 /24 in `u_intune_img_site`; otherwise `site_required`
  (UNK). Lab serials (`NIMTEST*`, `NIMCONTRACT*`) use site `LAB` and may take a lab name; lab task
  sequences only run on lab serials. Site scope from `u_intune_img_access`.

## Waiting on Azure (Nick)
Set `nimbus.azure.account` (and `nimbus.azure.blob_endpoint` if not the public endpoint) in
`u_intune_img_setting`, put the storage account key in the `azure-storage-key` credential, and
register the engine the publisher uploaded (`connector/NimbusPublish.psm1` returns version,
manifest blob path and SHA-256) as a `u_intune_img_media` row: type Engine, state Current. Then:
- `POST job/{jobId}/logsas` returns a create and write (`cw`) directory SAS (`sr=d`) on the job's
  own folder, which needs hierarchical namespace on the logs account; until then it answers
  `409 not_configured` (a 4xx, so devices do not retry and slow the job).
- `plan.engine.manifestUrl` becomes a read-only SAS URL on `nimbus-engine` (engine files only); until
  then it is null.
- SAS signing is the 2022-11-02 service SAS, HTTPS only, HMAC-SHA256 with the account key. It can be
  proved before Azure against Azurite (well-known dev key) by pointing `nimbus.azure.blob_endpoint`
  at an HTTPS Azurite.

Windows builds come from `u_intune_img_windows_version` (registered by the connector from the OSD
catalog; New, Testing, Approved). The seeded "Lab Entra skeleton" needs a 24H2 row before it can
be assigned. Driver packs: `u_intune_img_driver_pack` by maker and model.
