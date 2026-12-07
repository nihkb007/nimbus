#Requires -Version 5.1
<#
    The test machine's hands on ServiceNow dev (Nick, 2026-10-08: "I want you to be able to run tests
    and build the task sequences for me without input"). Builds Nimbus task sequences and runs lab
    jobs through the Nimbus REST API, the same calls the Builder and the technician pages make,
    signed in as the deploy account from <root>\IntuneSync-Dev\.env (loaded, never printed).

    Rules kept here, not left to the caller:
    - ServiceNow dev only: an instance whose name does not contain "dev" is refused.
    - Lab serials only (NIMTEST*, NIMCONTRACT*) for assignments.
    - Nothing is ever deleted; a sequence only gains versions.
    - Lab sequences (Lab only on) may be approved here, so tests run unattended. A sequence for real
      devices is built and submitted, then waits for Nick's approval in the Builder.
    Windows PowerShell 5.1.
#>
$ErrorActionPreference = 'Stop'
$script:Dev = $null

function Get-NimDevConnection {
    # The instance, the Nimbus API base (read from the instance) and the sign-in header, once per session.
    param([string] $EnvFile = (Join-Path (Split-Path (Split-Path (Split-Path $PSScriptRoot))) 'IntuneSync-Dev\.env'))
    if ($script:Dev) { return $script:Dev }
    if (-not (Test-Path $EnvFile)) { throw "No ServiceNow credentials file at $EnvFile" }
    $vars = @{}
    foreach ($line in [IO.File]::ReadAllLines($EnvFile)) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') { $vars[$Matches[1]] = $Matches[2] -replace '^(["''])(.*)\1$', '$2' }
    }
    $hostName = ([string]$vars.SN_INSTANCE -replace '^https?://', '' -replace '/.*$', '')
    if ($hostName -notmatch '\.') { $hostName += '.service-now.com' }
    if ($hostName -notmatch 'dev') { throw "Refused: $hostName is not a ServiceNow dev instance" }
    $auth = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$($vars.SN_USER):$($vars.SN_PASS)"))
    $vars = $null
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $def = Invoke-RestMethod -Uri "https://$hostName/api/now/table/sys_ws_definition?sysparm_query=service_id%3Dnimbus&sysparm_fields=base_uri" -Headers @{ Authorization = $auth; Accept = 'application/json' } -UseBasicParsing
    $baseUri = @($def.result)[0].base_uri
    if (-not $baseUri) { throw "The Nimbus REST API is not on $hostName" }
    $script:Dev = [pscustomobject]@{ Host = $hostName; ApiBase = "https://$hostName$baseUri/v1"; Auth = $auth }
    return $script:Dev
}

function Invoke-NimDev {
    # One call to the Nimbus API on dev. Errors carry ServiceNow's message and the HTTP status.
    param([string] $Method = 'GET', [Parameter(Mandatory)] [string] $Path, $Body)
    $c = Get-NimDevConnection
    $p = @{ Method = $Method; Uri = "$($c.ApiBase)/$($Path.TrimStart('/'))"; Headers = @{ Authorization = $c.Auth; Accept = 'application/json' }; UseBasicParsing = $true; TimeoutSec = 60 }
    if ($null -ne $Body) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 20 -Compress)); $p.ContentType = 'application/json; charset=utf-8' }
    try { $r = Invoke-RestMethod @p }
    catch {
        $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
        $msg = $_.Exception.Message
        $body = $_.ErrorDetails.Message
        # Windows PowerShell 5.1 often leaves the error body in the response stream.
        if (-not $body -and $_.Exception.Response) { try { $st = $_.Exception.Response.GetResponseStream(); if ($st.CanSeek) { $st.Position = 0 }; $body = (New-Object IO.StreamReader($st)).ReadToEnd() } catch { } }
        try { $e = $body | ConvertFrom-Json; if ($e.result) { $e = $e.result }; if ($e.error.message) { $msg = [string]$e.error.message } } catch { }
        $ex = New-Object Exception("ServiceNow dev: $msg (HTTP $status)"); $ex.Data['Status'] = $status; throw $ex
    }
    if ($null -ne $r -and $r.PSObject.Properties['result']) { return $r.result }
    return $r
}

function Get-NimDevSequence {
    # Every task sequence, or the one with this exact name (with its versions).
    param([string] $Name)
    $all = @(Invoke-NimDev -Path 'sequences')
    $list = @($all | ForEach-Object { if ($_.sequences) { $_.sequences } else { $_ } })
    if (-not $Name) { return $list }
    $s = $list | Where-Object { $_.name -eq $Name } | Select-Object -First 1
    if (-not $s) { return $null }
    return (Invoke-NimDev -Path "sequences/$($s.id)")
}

function Set-NimDevSequence {
    # Creates the task sequence if needed, writes the steps into a Draft version (the open Draft,
    # or a new version copied from the current one), and submits it. A Lab sequence is also
    # approved here; anything else is left awaiting Nick's approval. Returns what happened.
    param(
        [Parameter(Mandatory)] [string] $Name,
        [Parameter(Mandatory)] [object[]] $Steps,
        [hashtable] $Variables = @{},
        [string] $Description = '',
        [ValidateSet('entra', 'hybrid')] [string] $Finish = 'entra',
        [string] $WindowsRelease = '25H2',
        $Gate,
        [switch] $Lab,
        [string] $Notes = 'Built from the test machine'
    )
    $got = Get-NimDevSequence $Name
    if (-not $got) {
        $id = (Invoke-NimDev -Method POST -Path 'sequences' -Body @{ name = $Name; description = $Description; finish = $Finish; template = 'empty' }).id
        $got = Invoke-NimDev -Path "sequences/$id"
    }
    $sid = $got.sequence.id
    $update = @{ description = $Description; finish = $Finish }
    if ($Lab -and -not $got.sequence.lab) { $update.lab = $true }
    Invoke-NimDev -Method POST -Path "sequences/$sid" -Body $update | Out-Null
    $open = @($got.versions) | Where-Object { $_.state -in 'draft', 'awaiting_approval' } | Select-Object -First 1
    if ($open -and $open.state -eq 'awaiting_approval') { Invoke-NimDev -Method POST -Path "versions/$($open.id)/state" -Body @{ state = 'draft' } | Out-Null }
    $vid = if ($open) { $open.id } else { (Invoke-NimDev -Method POST -Path "sequences/$sid/versions" -Body @{}).id }
    $save = @{ steps = @($Steps); variables = $Variables; windowsRelease = $WindowsRelease; notes = $Notes }
    if ($PSBoundParameters.ContainsKey('Gate')) { $save.gate = $Gate }
    $v = (Invoke-NimDev -Method POST -Path "versions/$vid" -Body $save).version
    Invoke-NimDev -Method POST -Path "versions/$vid/state" -Body @{ state = 'awaiting_approval'; notes = $Notes } | Out-Null
    $state = 'awaiting_approval'
    if ($Lab) { Invoke-NimDev -Method POST -Path "versions/$vid/state" -Body @{ state = 'approved'; notes = "$Notes (lab sequence, approved by the test machine)" } | Out-Null; $state = 'approved' }
    [pscustomobject]@{ Sequence = $Name; Id = $sid; Version = $v.version; State = $state; Lab = [bool]$Lab; Steps = @($Steps).Count }
}

function Test-NimDevLabSerial([string] $Serial) { $Serial -match '^(NIMTEST|NIMCONTRACT)[A-Z0-9-]*$' }

function New-NimDevAssignment {
    # What a technician does before a walk-up boot: assign a lab serial to a sequence.
    param([Parameter(Mandatory)] [string] $Serial, [Parameter(Mandatory)] [string] $Sequence, [int] $CountdownSeconds = -1, [string] $Site)
    if (-not (Test-NimDevLabSerial $Serial)) { throw "Refused: $Serial is not a lab serial (NIMTEST*, NIMCONTRACT*)" }
    $b = @{ serial = $Serial; sequence = $Sequence }
    if ($CountdownSeconds -ge 0) { $b.countdownSeconds = $CountdownSeconds }
    if ($Site) { $b.site = $Site }
    # A wipe needs the serial's last four characters on every start path (ServiceNow answers 409 confirm_serial without them).
    $b.confirmSerial = $Serial.Substring([math]::Max(0, $Serial.Length - 4))
    Invoke-NimDev -Method POST -Path 'tech/assignments' -Body $b
}

function Invoke-NimDevClaim {
    # What a technician does on the Claim page: claim a code a lab device shows.
    param([Parameter(Mandatory)] [string] $Code, [Parameter(Mandatory)] [string] $Sequence, [string] $Site)
    $b = @{ sequence = $Sequence }
    if ($Site) { $b.site = $Site }
    Invoke-NimDev -Method POST -Path "tech/claims/$([Uri]::EscapeDataString(($Code -replace '-', '')))/claim" -Body $b
}

function Get-NimDevClaims([string] $Serial) { Invoke-NimDev -Path ('tech/claims' + $(if ($Serial) { '?serial=' + [Uri]::EscapeDataString($Serial) } else { '' })) }
function Get-NimDevJob([Parameter(Mandatory)] [string] $Job) { Invoke-NimDev -Path "tech/jobs/$([Uri]::EscapeDataString($Job))" }
function Stop-NimDevJob {
    # Cancel Job (laptop, 2026-10-09): a job its device has not started (Scheduled, Awaiting approval) ends and its
    # assignment is released. Lab serials only, so the test machine never touches a real device's job.
    param([Parameter(Mandatory)] [string] $Job)
    $j = Get-NimDevJob $Job
    if (-not (Test-NimDevLabSerial ([string]$j.serial))) { throw "Refused: $($j.serial) is not a lab serial" }
    Invoke-NimDev -Method POST -Path "tech/jobs/$([Uri]::EscapeDataString($j.jobId))/cancel" -Body @{}
}

function Set-NimDevJobControl([Parameter(Mandatory)] [string] $Job, [ValidateSet('none', 'retry', 'skip', 'abort')] [string] $Command) {
    Invoke-NimDev -Method POST -Path "tech/jobs/$([Uri]::EscapeDataString($Job))/control" -Body @{ command = $Command }
}

function Test-NimDevEngineProof {
    <# The release gate's evidence (Nick, 2026-11-19: "We have to becareful going forward to NOT break imaging with changes in
       production"; engines 0.14.19 and 0.14.20 went Current with no lab job through Windows, and two real devices were lost at the
       hand-over that day): a lab job (lab serial) that ran engine -Version in the boot image AND in Windows, and reached Ready.
       Returns @{ ok; why }. -Job is the job record (Get-NimDevJob), so tests can hand one in. #>
    param([Parameter(Mandatory)] $Job, [Parameter(Mandatory)] [string] $Version)
    if (-not (Test-NimDevLabSerial ([string]$Job.serial))) { return @{ ok = $false; why = "$($Job.jobNumber) is not a lab job (serial $($Job.serial))" } }
    $ev = @($Job.events | Where-Object { $_ })
    $v = [regex]::Escape($Version)
    if (-not @($ev | Where-Object { [string]$_.message -match "^Engine $v started \(winpe\)" }).Count) { return @{ ok = $false; why = "$($Job.jobNumber) did not run engine $Version in the boot image" } }
    if (-not @($ev | Where-Object { [string]$_.message -match "^Engine $v started \(firstboot\)" }).Count) { return @{ ok = $false; why = "$($Job.jobNumber) did not run engine $Version in Windows" } }
    if (@($ev | Where-Object { [string]$_.message -match '^Engine (\d+\.\d+\.\d+) started' -and $Matches[1] -ne $Version }).Count) { return @{ ok = $false; why = "$($Job.jobNumber) also ran another engine" } }
    $ready = @($ev | Where-Object { [string]$_.status -eq 'succeeded' -and [string]$_.message -like 'Ready:*' }).Count -or [string]$Job.state -in 'ready'
    if (-not $ready) { return @{ ok = $false; why = "$($Job.jobNumber) did not reach Ready (state $($Job.state))" } }
    return @{ ok = $true; why = "$($Job.jobNumber) ran engine $Version through Windows to Ready" }
}

function Set-NimDevEngineCurrent {
    <# Makes an available engine Current on dev, only with a lab job that proves it (Test-NimDevEngineProof). Prints the rollback line
       (the engine Current before) and writes it to -RollbackFile. Refuses without proof: there is no switch to skip the gate. #>
    param([Parameter(Mandatory)] [string] $Version, [Parameter(Mandatory)] [string] $ProofJob, [string] $RollbackFile)
    $proof = Test-NimDevEngineProof -Job (Get-NimDevJob $ProofJob) -Version $Version
    if (-not $proof.ok) { throw "Refused: engine $Version is not proven: $($proof.why)" }
    $rows = @((Invoke-NimDev -Path 'media').rows | Where-Object { $_.type -eq 'engine' })
    $row = $rows | Where-Object { [string]$_.version -eq $Version -and $_.state -in 'available', 'current' } | Select-Object -First 1
    if (-not $row) { throw "No available engine $Version on dev" }
    $was = $rows | Where-Object { $_.state -eq 'current' } | Select-Object -First 1
    if ($row.state -eq 'current') { return "Engine $Version is already Current ($($proof.why))" }
    $back = "rollback: POST media/$($was.id)/state current (engine $($was.version))"
    if ($RollbackFile) { Set-Content -Path $RollbackFile -Value $back -Encoding ASCII }
    Invoke-NimDev -Method POST -Path "media/$($row.id)/state" -Body @{ state = 'current' } | Out-Null
    $now = @((Invoke-NimDev -Path 'media').rows | Where-Object { $_.type -eq 'engine' -and $_.state -eq 'current' }) | Select-Object -First 1
    if ([string]$now.version -ne $Version) { throw "Engine $Version did not become Current (Current: $($now.version)); $back" }
    return "Engine $Version is Current ($($proof.why)); $back"
}

Export-ModuleMember -Function Get-NimDevConnection, Invoke-NimDev, Get-NimDevSequence, Set-NimDevSequence, Test-NimDevLabSerial, Stop-NimDevJob,
    New-NimDevAssignment, Invoke-NimDevClaim, Get-NimDevClaims, Get-NimDevJob, Set-NimDevJobControl, Test-NimDevEngineProof, Set-NimDevEngineCurrent
