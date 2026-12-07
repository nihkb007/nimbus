#Requires -Version 5.1
<#
.SYNOPSIS
    Contract test for the Nimbus device API (docs/03-api-contract.md): plays a device's whole
    conversation against any implementation (the lab mock or a ServiceNow instance) and prints a
    PASS or FAIL per rule, with what was expected. Exit code 0 only when every check passed.
.DESCRIPTION
    Says hello as a walk-up device with a test serial (never a real one), checks the claim, then
    waits for the claim: the lab mock is claimed automatically (-Lab); on ServiceNow a technician
    claims the printed code (or assigns the serial first: the test then takes the assigned path).
    Then the plan, the engine manifest and its hash, events (including a repeated seq), the
    secrets the steps name (values never printed), the log upload URL, control, and a wrong token.
    The job ends with a final succeeded 100 event, so it closes as a test job.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusContract.ps1 -ApiBase https://127.0.0.1:8787/api/nimbus/v1 -Lab -TrustCert <root>\Build\lab\certs\nimbus-lab.cer
.EXAMPLE
    powershell -File lab\tests\Test-NimbusContract.ps1 -ApiBase https://<instance>.service-now.com/api/<namespace>/nimbus/v1
#>
param(
    [Parameter(Mandatory)] [string] $ApiBase,
    [string] $Serial = ('NIMCONTRACT' + (Get-Date -Format 'HHmmss')),
    # Lab mock only: claim through its /lab endpoints instead of waiting for a technician.
    [switch] $Lab,
    [string] $TrustCert,
    [int] $ClaimWaitMinutes = 10,
    [switch] $SkipUpload
)
$ErrorActionPreference = 'Stop'
$ApiBase = $ApiBase.TrimEnd('/')
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
if ($TrustCert) {
    Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusLab.psm1') -Force
    Initialize-NimLabTrust -CertFile $TrustCert
}

$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Rule, [scriptblock] $Test) {
    try { $r = & $Test; $ok = ($r -eq $true); $why = if ($ok) { '' } elseif ($r -is [string]) { $r } else { 'returned false' } }
    catch { $ok = $false; $why = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Result = $(if ($ok) { 'PASS' } else { 'FAIL' }); Rule = $Rule; Detail = $why })
    Write-Host ('{0}  {1}{2}' -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $Rule, $(if ($why) { "  ($why)" } else { '' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}
function Call([string] $Method, [string] $Path, $Body, [string] $Token) {
    # Returns @{ Status; Body } for any answer; never throws on an HTTP error.
    $headers = @{ Accept = 'application/json' }
    if ($Token) { $headers.Authorization = "Bearer $Token" }
    $p = @{ Method = $Method; Uri = "$ApiBase/$($Path.TrimStart('/'))"; Headers = $headers; UseBasicParsing = $true; TimeoutSec = 60 }
    if ($null -ne $Body) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 10 -Compress)); $p.ContentType = 'application/json; charset=utf-8' }
    try {
        $r = Invoke-WebRequest @p
        $b = if ($r.Content) { $r.Content | ConvertFrom-Json } else { $null }
        if ($b -and $b.PSObject.Properties.Name -contains 'result') { $b = $b.result }
        return @{ Status = [int]$r.StatusCode; Body = $b }
    }
    catch {
        $resp = $_.Exception.Response
        if (-not $resp) { throw }
        $text = ''
        try { $s = $resp.GetResponseStream(); if ($s.CanSeek) { $s.Position = 0 }; $text = (New-Object IO.StreamReader($s)).ReadToEnd() } catch { }
        $b = $null; try { $b = $text | ConvertFrom-Json; if ($b.result) { $b = $b.result } } catch { }
        return @{ Status = [int]$resp.StatusCode; Body = $b }
    }
}
function Has($Object, [string[]] $Names) {
    $missing = @($Names | Where-Object { $null -eq $Object -or $null -eq $Object.$_ -or [string]$Object.$_ -eq '' })
    if ($missing.Count) { return "missing: $($missing -join ', ')" }
    return $true
}
function IsUtc([string] $Text) { return [bool]($Text -match '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]00:00)$') }

Write-Host "Nimbus contract test against $ApiBase as serial $Serial"
$facts = [ordered]@{ serial = $Serial; uuid = [guid]::NewGuid().ToString(); manufacturer = 'Nimbus Contract'; model = 'NIMCONTRACT'
    chassisTypes = @(10); mac = @('00-00-5E-00-53-01'); network = @{ ip = '10.20.30.40'; prefixLength = 24; gateway = '10.20.30.1' }
    bootImageVersion = 'contract'; mode = 'walkup'; agentTicket = $null }

#region Hello and claim
Check 'hello without a serial is refused with 400' { $r = Call 'POST' 'boot/hello' @{ mode = 'walkup' }; if ($r.Status -eq 400) { $true } else { "got $($r.Status)" } }
$hello = Call 'POST' 'boot/hello' $facts
Check 'hello answers 200 with status assigned or claim' { if ($hello.Status -eq 200 -and $hello.Body.status -in 'assigned', 'claim') { $true } else { "got $($hello.Status) $($hello.Body.status)" } }
Check 'hello carries the global variables (an object, may be empty)' { if ($null -ne $hello.Body -and $hello.Body.PSObject.Properties.Name -contains 'variables') { $true } else { 'no variables' } }
if ($Lab) {
    # ServiceNow must do the same (lab endpoints make the assignment here).
    Check 'hello: a placeholder serial (serialQuality junk) never gets an assignment, only a claim code' {
        $junk = 'To be filled by O.E.M.'
        Invoke-WebRequest -Method Post -Uri (($ApiBase -replace '/api/.*$', '') + '/lab/assignments') -Body (@{ serial = $junk; countdownSeconds = 5 } | ConvertTo-Json) -ContentType 'application/json' -UseBasicParsing | Out-Null
        $r = Call 'POST' 'boot/hello' @{ serial = $junk; serialQuality = 'junk'; mode = 'walkup'; uuid = '03000200-0400-0500-0006-000700080009' }
        if ($r.Status -eq 200 -and $r.Body.status -eq 'claim') { $true } else { "got $($r.Status) $($r.Body.status)" }
    }
}
$job = $null
if ($hello.Body.status -eq 'claim') {
    $c = $hello.Body
    Check 'claim: code XXX-XXX from the unambiguous alphabet' { if ($c.claimCode -cmatch '^[ACDEFGHJKMNPQRTUVWXY34679]{3}-[ACDEFGHJKMNPQRTUVWXY34679]{3}$') { $true } else { "code '$($c.claimCode)'" } }
    Check 'claim: claimToken, claimUrl (HTTPS), expiresInSeconds, pollSeconds' {
        $h = Has $c 'claimToken', 'claimUrl', 'expiresInSeconds', 'pollSeconds'; if ($h -ne $true) { return $h }
        if ($c.claimUrl -notmatch '^https://') { return "claimUrl not HTTPS: $($c.claimUrl)" }
        if ([int]$c.expiresInSeconds -lt 60) { return "expiresInSeconds $($c.expiresInSeconds)" }
        $true
    }
    Check 'claim: the QR link stays scannable (under 120 characters)' { if ($c.claimUrl.Length -lt 120) { $true } else { "$($c.claimUrl.Length) characters" } }
    $code = ($c.claimCode -replace '-', '')
    Check 'claim poll with a wrong claim token is refused with 401' { $r = Call 'GET' "boot/claim/$code" $null ('0' * 64); if ($r.Status -eq 401) { $true } else { "got $($r.Status)" } }
    Check 'claim poll with the right token says waiting' { $r = Call 'GET' "boot/claim/$code" $null $c.claimToken; if ($r.Status -eq 200 -and $r.Body.status -eq 'waiting') { $true } else { "got $($r.Status) $($r.Body.status)" } }
    if ($Lab) {
        $root = $ApiBase -replace '/api/.*$', ''
        Invoke-WebRequest -Method Post -Uri "$root/lab/claims/$code/claim" -Body '{"sequence":"skeleton"}' -ContentType 'application/json' -UseBasicParsing | Out-Null
    }
    else {
        Write-Host ''
        Write-Host "  Claim code $($c.claimCode): claim it in ServiceNow now (any task sequence). Waiting up to $ClaimWaitMinutes min..." -ForegroundColor Yellow
        Write-Host ''
    }
    $deadline = (Get-Date).AddMinutes($ClaimWaitMinutes)
    while ((Get-Date) -lt $deadline) {
        $r = Call 'GET' "boot/claim/$code" $null $c.claimToken
        if ($r.Body.status -eq 'claimed') { $job = $r.Body; break }
        Start-Sleep -Seconds ([math]::Max(2, [int]$c.pollSeconds))
    }
    Check 'claimed: jobId, jobToken, assignment (sequence, deviceName, jobNumber, claimedBy)' {
        if (-not $job) { return 'not claimed in time' }
        $h = Has $job 'jobId', 'jobToken'; if ($h -ne $true) { return $h }
        Has $job.assignment 'sequence', 'deviceName', 'jobNumber', 'claimedBy'
    }
    Check 'the claim works once: polling again is refused with 410' { $r = Call 'GET' "boot/claim/$code" $null $c.claimToken; if ($r.Status -eq 410) { $true } else { "got $($r.Status)" } }
}
else {
    $job = $hello.Body
    Check 'assigned: jobId, jobToken, assignment (sequence, deviceName, jobNumber, assignedBy, countdownSeconds)' {
        $h = Has $job 'jobId', 'jobToken'; if ($h -ne $true) { return $h }
        Has $job.assignment 'sequence', 'deviceName', 'jobNumber', 'assignedBy', 'countdownSeconds'
    }
}
if (-not $job -or -not $job.jobToken) {
    $results | Format-Table -AutoSize | Out-String -Width 200 | Write-Host
    Write-Host 'Stopped: no job to test further.' -ForegroundColor Red
    exit 1
}
$token = $job.jobToken; $id = $job.jobId
#endregion

#region Plan
Check 'plan without the job token is refused with 401' { $r = Call 'GET' "job/$id/plan" $null $null; if ($r.Status -eq 401) { $true } else { "got $($r.Status)" } }
Check 'plan with a wrong job token is refused with 401' { $r = Call 'GET' "job/$id/plan" $null ('f' * 64); if ($r.Status -eq 401) { $true } else { "got $($r.Status)" } }
$planR = Call 'GET' "job/$id/plan" $null $token
$plan = $planR.Body
Check 'plan answers 200' { if ($planR.Status -eq 200) { $true } else { "got $($planR.Status)" } }
Check 'plan: jobId, jobNumber, device (serial, name), sequence (id, name, version), engine, steps' {
    $h = Has $plan 'jobId', 'jobNumber', 'device', 'sequence', 'engine', 'steps'; if ($h -ne $true) { return $h }
    $h = Has $plan.device 'serial', 'name'; if ($h -ne $true) { return "device $h" }
    Has $plan.sequence 'id', 'name', 'version'
}
Check 'plan: startedAt and serverTime in UTC (devices work out elapsed time from them)' { if ((IsUtc $plan.startedAt) -and (IsUtc $plan.serverTime)) { $true } else { "startedAt '$($plan.startedAt)', serverTime '$($plan.serverTime)'" } }
Check 'plan: variables is an object' { if ($plan.PSObject.Properties.Name -contains 'variables' -and $plan.variables -isnot [string] -and $plan.variables -isnot [array]) { $true } else { 'no variables object' } }
$known = 'facts', 'partition', 'windows-apply', 'drivers', 'bios-settings', 'provisioning-package', 'unattend', 'stage-firstboot', 'restart',
    'local-admin', 'branding', 'sign-in-screen', 'gate', 'registry', 'run-script', 'appx-remove', 'wait', 'secret-check', 'log-upload'
Check 'plan: every step has id, type (a known type), name; phase is winpe or firstboot; ids unique' {
    $steps = @($plan.steps | ForEach-Object { $_ })
    if (-not $steps.Count) { return 'no steps' }
    foreach ($s in $steps) {
        if (-not $s.id -or -not $s.type -or -not $s.name) { return "step without id, type or name: $($s | ConvertTo-Json -Compress)" }
        if ($known -notcontains $s.type) { return "unknown step type '$($s.type)' (engine types: docs/03-api-contract.md)" }
        if ($s.phase -and $s.phase -notin 'winpe', 'firstboot') { return "step $($s.id) phase '$($s.phase)'" }
    }
    $dups = @($steps | Group-Object id | Where-Object Count -gt 1)
    if ($dups.Count) { return "duplicate step ids: $($dups.Name -join ', ')" }
    $true
}
Check 'plan: Windows has an HTTPS url (or HTTP on Microsoft ESD hosts), a sha256 or sha1, imageName and release' {
    if (-not (@($plan.steps | ForEach-Object { $_ }) | Where-Object type -eq 'windows-apply')) { return $true }   # no imaging steps
    $w = $plan.windows; $h = Has $w 'url', 'imageName', 'release'; if ($h -ne $true) { return $h }
    if (-not $w.sha256 -and -not $w.sha1) { return 'no sha256 or sha1' }
    $u = [Uri]$w.url
    if ($u.Scheme -ne 'https' -and -not ($u.Scheme -eq 'http' -and $u.Host -match '(^|\.)dl\.delivery\.mp\.microsoft\.com$')) { return "url not allowed: $($w.url)" }
    $true
}
Check 'plan: gate items are { key, text } and keys are known' {
    foreach ($g in @($plan.gate | ForEach-Object { $_ })) {
        if ($g -is [string]) { continue }
        if (-not $g.key -or -not $g.text) { return "gate item without key or text: $($g | ConvertTo-Json -Compress)" }
        if ($g.key -notin 'windows', 'drivers', 'bios', 'joined', 'admin', 'branding') { return "unknown gate key '$($g.key)'" }
    }
    $true
}
Check 'plan: links.job is a short HTTPS link (the Needs attention QR)' { if (-not $plan.links -or -not $plan.links.job) { return 'no links.job' }; if ($plan.links.job -match '^https://' -and $plan.links.job.Length -lt 120) { $true } else { "links.job '$($plan.links.job)'" } }
Check 'plan: the engine manifest downloads and matches manifestSha256; every file matches its hash' {
    $e = $plan.engine; $h = Has $e 'version', 'manifestUrl', 'manifestSha256'; if ($h -ne $true) { return $h }
    $m = Invoke-WebRequest -Uri $e.manifestUrl -UseBasicParsing -TimeoutSec 60
    $bytes = if ($m.RawContentStream) { $m.RawContentStream.ToArray() } else { [Text.Encoding]::UTF8.GetBytes($m.Content) }
    $hash = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') })
    if ($hash -ne $e.manifestSha256.ToLowerInvariant()) { return "manifest hash $hash" }
    $manifest = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    $uri = [Uri]$e.manifestUrl; $base = $uri.GetLeftPart([UriPartial]::Path); $base = $base.Substring(0, $base.LastIndexOf('/') + 1)
    foreach ($f in $manifest.files) {
        $r = Invoke-WebRequest -Uri ($base + (($f.path -split '/' | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/') + $uri.Query) -UseBasicParsing -TimeoutSec 120
        $fb = $r.RawContentStream.ToArray()
        $fh = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($fb) | ForEach-Object { $_.ToString('x2') })
        if ($fh -ne $f.sha256.ToLowerInvariant()) { return "file $($f.path) hash $fh" }
    }
    $true
}
#endregion

#region Events, secrets, logs, control
$seq = 1
function Event([string] $Phase, $Step, [string] $Status, $Percent, [string] $Message) {
    $script:lastEvent = @{ seq = $script:seq; time = (Get-Date).ToUniversalTime().ToString('o'); phase = $Phase; step = $Step; status = $Status; percent = $Percent; message = $Message; data = @{} }
    $script:seq++
    return Call 'POST' "job/$id/event" $script:lastEvent $token
}
Check 'event: boot started is accepted, answer has ok and control' { $r = Event 'boot' $null 'started' 0 'Contract test started'; if ($r.Status -eq 200 -and $r.Body.ok -and $r.Body.control) { $true } else { "got $($r.Status) $($r.Body | ConvertTo-Json -Compress)" } }
Check 'event: the same seq again is accepted (retries are safe)' { $r = Call 'POST' "job/$id/event" $script:lastEvent $token; if ($r.Status -eq 200) { $true } else { "got $($r.Status)" } }
Check 'event: an unknown status is refused with 400' { $bad = $script:lastEvent.Clone(); $bad.seq = 999; $bad.status = 'exploded'; $r = Call 'POST' "job/$id/event" $bad $token; if ($r.Status -eq 400) { $true } else { "got $($r.Status)" } }
Check 'event: a wrong job token is refused with 401' { $r = Call 'POST' "job/$id/event" $script:lastEvent ('e' * 64); if ($r.Status -eq 401) { $true } else { "got $($r.Status)" } }
Check 'event: step started, progress and succeeded are accepted' {
    foreach ($s in @(@('started', 0), @('progress', 50), @('succeeded', 90))) { $r = Event 'engine' 'contract-1' $s[0] $s[1] "Contract step $($s[0])"; if ($r.Status -ne 200) { return "$($s[0]) got $($r.Status)" } }
    $true
}
$secretNames = @(@($plan.steps | ForEach-Object { $_ }) | ForEach-Object { $_.params.secret; $_.params.name; $_.params.passwordSecret } | Where-Object { $_ } | Select-Object -Unique)
foreach ($n in $secretNames) {
    Check "secret '$n' (named by a step) comes back non-empty (value not shown)" { $r = Call 'GET' "job/$id/secret/$n" $null $token; if ($r.Status -eq 200 -and $r.Body.value) { $true } else { "got $($r.Status)" } }
}
Check 'secret: an unknown name is refused (404), a wrong token 401' {
    $a = Call 'GET' "job/$id/secret/no-such-secret-$Serial" $null $token; $b = Call 'GET' "job/$id/secret/x" $null ('d' * 64)
    if ($a.Status -eq 404 -and $b.Status -eq 401) { $true } else { "unknown $($a.Status), wrong token $($b.Status)" }
}
$sas = Call 'POST' "job/$id/logsas" @{} $token
Check 'logsas: an HTTPS uploadUrl with a query (SAS)' { if ($sas.Status -eq 200 -and $sas.Body.uploadUrl -match '^https://[^?]+\?.+') { $true } else { "got $($sas.Status) '$($sas.Body.uploadUrl)'" } }
if (-not $SkipUpload -and $sas.Body.uploadUrl) {
    Check 'logsas: a small log uploads as a block blob (201)' {
        $u = [Uri]$sas.Body.uploadUrl; $target = $u.GetLeftPart([UriPartial]::Path).TrimEnd('/') + '/contract-test.log' + $u.Query
        $r = Invoke-WebRequest -Method Put -Uri $target -Body ([Text.Encoding]::UTF8.GetBytes("Nimbus contract test $(Get-Date -Format o)")) -Headers @{ 'x-ms-blob-type' = 'BlockBlob' } -ContentType 'text/plain' -UseBasicParsing
        if ([int]$r.StatusCode -eq 201) { $true } else { "got $($r.StatusCode)" }
    }
}
Check 'control: answers a command none, retry, skip or abort' { $r = Call 'GET' "job/$id/control" $null $token; if ($r.Status -eq 200 -and $r.Body.command -in 'none', 'retry', 'skip', 'abort') { $true } else { "got $($r.Status) '$($r.Body.command)'" } }
Check 'event: the final succeeded 100 closes the job' { $r = Event 'engine' $null 'succeeded' 100 'Contract test finished'; if ($r.Status -eq 200) { $true } else { "got $($r.Status)" } }
#endregion

$failed = @($results | Where-Object Result -eq 'FAIL').Count
Write-Host ''
Write-Host ("{0} of {1} checks passed{2}" -f ($results.Count - $failed), $results.Count, $(if ($failed) { "; $failed failed (see above)" } else { '' })) -ForegroundColor $(if ($failed) { 'Red' } else { 'Green' })
if ($failed) { exit 1 }
