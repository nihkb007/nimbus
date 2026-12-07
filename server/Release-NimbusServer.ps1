#Requires -Version 5.1
<#
.SYNOPSIS
    Releases Nimbus Server from the test machine: bumps the version, builds and signs the kit (Build-NimbusServer.ps1, the
    Nimbus release certificate on this machine), runs the update suite against it, puts the kit in server\kit, commits,
    pushes, and creates the GitHub release server-v<version> with the notes from server\release-notes.json (the same notes
    the console's What's New page and ServiceNow's server card show). Stops at the first failure; nothing is pushed or
    released unless every step passed. The kit's engine and bootstrap versions are checked against -Engine and -Bootstrap.
.EXAMPLE
    powershell -File server\Release-NimbusServer.ps1 -Version 0.1.14 -Engine 0.13.1 -Bootstrap 0.9.1
#>
param(
    [Parameter(Mandatory)] [string] $Version,
    [Parameter(Mandatory)] [string] $Engine,
    [Parameter(Mandatory)] [string] $Bootstrap,
    [string] $BuildRoot = 'C:\Users\you\Documents\Nimbus\Build',
    [string] $Repo = 'your-account/nimbus'
)
$ErrorActionPreference = 'Stop'
$r = Split-Path $PSScriptRoot
Set-Location $r
function Step([string] $t) { Write-Host "[$((Get-Date).ToString('HH:mm:ss'))] $t" }

# A clean start: no rebase or merge under way and nothing uncommitted (a release once started while a pull was mid-rebase).
if ((Test-Path (Join-Path $r '.git\rebase-merge')) -or (Test-Path (Join-Path $r '.git\rebase-apply')) -or (Test-Path (Join-Path $r '.git\MERGE_HEAD'))) { throw 'A rebase or merge is under way; finish it first' }
$dirty = @(& git status --porcelain)
if ($dirty.Count) { throw "Commit or stash these first: $(($dirty | Select-Object -First 5) -join '; ')" }
& git pull --rebase -q; if ($LASTEXITCODE -ne 0) { throw 'git pull failed' }

# The notes come first: no notes, no release (Nick: What's New with every update).
$notes = @([IO.File]::ReadAllText((Join-Path $r 'server\release-notes.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json | ForEach-Object { $_ })
$entry = $notes | Where-Object { $_.version -eq $Version } | Select-Object -First 1
if (-not $entry -or -not $entry.title -or -not @($entry.changes).Count) { throw "server\release-notes.json has no notes for $Version" }
if ($notes[0].version -ne $Version) { throw "The newest entry in release-notes.json is $($notes[0].version), not $Version" }

# Version bump (module and program).
$mod = Join-Path $r 'server\NimbusServer.psm1'
$text = [IO.File]::ReadAllText($mod); $bom = ([IO.File]::ReadAllBytes($mod)[0] -eq 0xEF)
$previous = [regex]::Match($text, "\`$script:ServerVersion = '([\d.]+)'").Groups[1].Value
if (-not $previous) { throw 'No ServerVersion in NimbusServer.psm1' }
if (($Version -as [version]) -le ($previous -as [version])) { throw "Version $Version is not newer than $previous" }
[IO.File]::WriteAllText($mod, $text.Replace("`$script:ServerVersion = '$previous'", "`$script:ServerVersion = '$Version'"), (New-Object Text.UTF8Encoding($bom)))
$proj = Join-Path $r 'server\app\NimbusServer.csproj'
[IO.File]::WriteAllText($proj, [regex]::Replace([IO.File]::ReadAllText($proj), '<Version>[\d.]+</Version>', "<Version>$Version</Version>"), (New-Object Text.UTF8Encoding($false)))
Step "Version $previous -> $Version"

# Build and sign the kit.
$log = Join-Path $BuildRoot "lab\release-$Version"
$b = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$r\server\Build-NimbusServer.ps1" -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$log-build.log" -RedirectStandardError "$log-build.err"
$zip = Join-Path $BuildRoot "server\NimbusServer-$Version.zip"
if ($b.ExitCode -ne 0 -or -not (Test-Path $zip)) { throw "The build failed; see $log-build.log and .err" }
$kit = Join-Path $BuildRoot "server\NimbusServer-$Version"
$kitEngine = [IO.File]::ReadAllText("$kit\app\engine\engine.json").TrimStart([char]0xFEFF) | ConvertFrom-Json
if ($kitEngine.version -ne $Engine -or $kitEngine.bootstrap -ne $Bootstrap) { throw "The kit carries engine $($kitEngine.version) with bootstrap $($kitEngine.bootstrap), not $Engine with $Bootstrap" }
if (-not (Test-Path "$kit\app\server\release-notes.json")) { throw 'The kit has no release notes' }
Step "Built and signed: engine $Engine, bootstrap $Bootstrap"

# The update suite against the new kit.
$u = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$r\lab\tests\Test-NimbusServerUpdate.ps1", '-KitDir', $kit -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$log-update.log" -RedirectStandardError "$log-update.err"
$line = (Select-String -Path "$log-update.log" -Pattern 'checks passed' | Select-Object -Last 1).Line
if ($u.ExitCode -ne 0) { throw "The update suite failed ($line); see $log-update.log" }
Step "Update suite: $line"

# Into the repo and onto GitHub.
Copy-Item $zip (Join-Path $r 'server\kit\') -Force
Get-ChildItem (Join-Path $r 'server\kit') -Filter 'NimbusServer-*.zip' | Where-Object { $_.Name -ne "NimbusServer-$Version.zip" } | ForEach-Object { & git rm -q "server/kit/$($_.Name)" }
& git add -A server engine connector lab boot
$msg = "Nimbus Server $Version`: $($entry.title)`n`n" + ((@($entry.changes) | ForEach-Object { "- $_" }) -join "`n") + "`n`nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
# Through a file: Windows PowerShell 5.1 splits a -m argument at its double quotes (0.1.141's notes quote Nick), and git then reads
# the pieces as file names.
$msgFile = "$log-commit.txt"
[IO.File]::WriteAllText($msgFile, $msg, (New-Object Text.UTF8Encoding($false)))
& git commit -q -F $msgFile
if ($LASTEXITCODE -ne 0) { throw 'git commit failed' }
& git pull --rebase -q; if ($LASTEXITCODE -ne 0) { throw 'git pull failed' }
& git push -q; if ($LASTEXITCODE -ne 0) { throw 'git push failed' }
$notesFile = "$log-notes.md"
[IO.File]::WriteAllText($notesFile, ((@($entry.title, '') + @(@($entry.changes) | ForEach-Object { "- $_" })) -join "`n"), (New-Object Text.UTF8Encoding($false)))
& gh release create "server-v$Version" $zip -R $Repo --title "Nimbus Server $Version" --notes-file $notesFile
if ($LASTEXITCODE -ne 0) { throw 'gh release create failed' }
& gh release view "server-v$Version" -R $Repo --json tagName -q .tagName | Out-Null
if ($LASTEXITCODE -ne 0) { throw "The release server-v$Version is not on GitHub" }
Step "RELEASED $Version (https://github.com/$Repo/releases/tag/server-v$Version)"
