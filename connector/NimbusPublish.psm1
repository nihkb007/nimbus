#Requires -Version 5.1
<#
    Publishes Nimbus media to Azure Blob (container nimbus-media) for Nimbus Server (nimbus-srv01):
    the engine (engine/<version>/...) and boot media (boot/<version>/...). Uploads go through a
    container SAS URL with write permission, or a plain container URL with -BearerToken (managed
    identity or app registration); nothing here holds an account key.
    Engine layout matches what the boot bootstrap expects (docs/03-api-contract.md, "Engine
    manifest"): files next to manifest.json, and ServiceNow pins the manifest's SHA-256.
    Windows PowerShell 5.1.
#>
$ErrorActionPreference = 'Stop'
$script:BlockSize = 8MB

function Get-NimbusBlobUrl {
    <# Builds https://account/container/<blob path>?<sas> from a container SAS URL. #>
    param([Parameter(Mandatory)] [string] $ContainerSasUrl, [Parameter(Mandatory)] [string] $BlobPath, [string] $Extra)
    $u = [Uri]$ContainerSasUrl
    if ($u.Scheme -ne 'https') { throw 'The container URL must be HTTPS' }
    # Lab: Azurite serves the account as the first path segment (127.0.0.1:10000/devstoreaccount1/<container>).
    $base = $u.GetLeftPart([UriPartial]::Path).TrimEnd('/')
    $escaped = ($BlobPath -split '/' | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
    $query = $u.Query.TrimStart('?')
    if ($Extra) { $query = if ($query) { "$query&$Extra" } else { $Extra } }
    return "$base/$escaped" + $(if ($query) { "?$query" } else { '' })
}

function Invoke-NimbusBlobPut([string] $Url, [byte[]] $Body, [int] $Count, [hashtable] $Headers, [string] $BearerToken, [int] $Attempts = 6) {
    # Put Block and Put Block List are idempotent, so a dropped connection (nimbus-srv01, 2026-10-09: "An
    # existing connection was forcibly closed" halfway through a boot image) or a busy service (408,
    # 429, 5xx) is tried again after a growing pause, up to about a minute in all. Any other answer
    # (403 a wrong link, 404) is final at once.
    for ($i = 1; ; $i++) {
        try { Invoke-NimbusBlobPutOnce -Url $Url -Body $Body -Count $Count -Headers $Headers -BearerToken $BearerToken; return }
        catch {
            $status = $_.Exception.Data['Status']
            if (($status -and $status -lt 500 -and $status -notin 408, 429) -or $i -ge $Attempts) { throw }
            Start-Sleep -Seconds ([math]::Min(20, [math]::Pow(2, $i)))
        }
    }
}

function Invoke-NimbusBlobPutOnce([string] $Url, [byte[]] $Body, [int] $Count, [hashtable] $Headers, [string] $BearerToken) {
    $req = [Net.HttpWebRequest]::Create($Url)
    $req.Method = 'PUT'
    if ($BearerToken) { $req.Headers.Add('Authorization', "Bearer $BearerToken") }
    $req.Timeout = 300000
    $req.ReadWriteTimeout = 300000
    $req.ContentLength = $Count
    $req.Headers.Add('x-ms-version', '2021-08-06')
    foreach ($k in $Headers.Keys) {
        if ($k -eq 'Content-Type') { $req.ContentType = $Headers[$k] } else { $req.Headers.Add($k, $Headers[$k]) }
    }
    try {
        $s = $req.GetRequestStream()
        try { $s.Write($Body, 0, $Count) } finally { $s.Dispose() }
        $resp = $req.GetResponse(); $resp.Dispose()
    }
    catch {
        # A WebException with an answer carries its status; a cut connection has none (worth a retry).
        $we = $_.Exception; while ($we -and -not ($we -is [Net.WebException])) { $we = $we.InnerException }
        $status = $null; $detail = ''
        if ($we -and $we.Response) {
            $status = [int]$we.Response.StatusCode
            try { $detail = (New-Object IO.StreamReader($we.Response.GetResponseStream())).ReadToEnd() } catch { }
        }
        $ex = New-Object Exception ("Blob PUT failed: $($_.Exception.Message) $detail".Trim())
        $ex.Data['Status'] = $status
        throw $ex
    }
}

function Send-NimbusBlob {
    <#
        Uploads a file (or -Bytes) as a block blob in 8 MB blocks, then commits the block list.
        Returns the blob's SHA-256 and size, computed while uploading. -OnProgress gets the bytes sent every 32 blocks
        (256 MB), so a caller can show a long upload moving.
    #>
    param([Parameter(Mandatory)] [Alias('ContainerUrl')] [string] $ContainerSasUrl, [Parameter(Mandatory)] [string] $BlobPath,
          [string] $File, [byte[]] $Bytes, [string] $ContentType = 'application/octet-stream', [string] $BearerToken, [scriptblock] $OnProgress)
    $sha = [Security.Cryptography.SHA256]::Create()
    $ids = New-Object System.Collections.Generic.List[string]
    $stream = if ($File) { [IO.File]::OpenRead($File) } else { New-Object IO.MemoryStream(, $Bytes) }
    $buffer = New-Object byte[] $script:BlockSize
    $size = [long]0
    try {
        $n = 0
        while (($read = $stream.Read($buffer, 0, $buffer.Length)) -gt 0) {
            $id = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(('{0:d8}' -f $n)))
            $url = Get-NimbusBlobUrl -ContainerSasUrl $ContainerSasUrl -BlobPath $BlobPath -Extra ('comp=block&blockid=' + [Uri]::EscapeDataString($id))
            Invoke-NimbusBlobPut -Url $url -Body $buffer -Count $read -Headers @{} -BearerToken $BearerToken
            [void]$sha.TransformBlock($buffer, 0, $read, $null, 0)
            $ids.Add($id)
            $size += $read
            $n++
            if ($OnProgress -and ($n % 32) -eq 0) { & $OnProgress $size }
        }
        [void]$sha.TransformFinalBlock($buffer, 0, 0)
    }
    finally { $stream.Dispose() }
    $xml = '<?xml version="1.0" encoding="utf-8"?><BlockList>' + (($ids | ForEach-Object { "<Latest>$_</Latest>" }) -join '') + '</BlockList>'
    $body = [Text.Encoding]::UTF8.GetBytes($xml)
    $url = Get-NimbusBlobUrl -ContainerSasUrl $ContainerSasUrl -BlobPath $BlobPath -Extra 'comp=blocklist'
    Invoke-NimbusBlobPut -Url $url -Body $body -Count $body.Length -Headers @{ 'x-ms-blob-content-type' = $ContentType; 'Content-Type' = 'application/xml' } -BearerToken $BearerToken
    return [pscustomobject]@{ BlobPath = $BlobPath; Size = $size; Sha256 = ([BitConverter]::ToString($sha.Hash) -replace '-', '').ToLowerInvariant() }
}

function Test-NimbusBlobExists {
    <# True when the blob is there (HEAD 200); false on 404 (or 403, which a write-only SAS answers). #>
    param([Parameter(Mandatory)] [string] $ContainerSasUrl, [Parameter(Mandatory)] [string] $BlobPath, [string] $BearerToken)
    try {
        $head = [Net.HttpWebRequest]::Create((Get-NimbusBlobUrl -ContainerSasUrl $ContainerSasUrl -BlobPath $BlobPath))
        $head.Method = 'HEAD'
        $head.Headers.Add('x-ms-version', '2021-08-06')
        if ($BearerToken) { $head.Headers.Add('Authorization', "Bearer $BearerToken") }
        $head.GetResponse().Dispose()
        return $true
    }
    catch [Net.WebException] { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -in 403, 404) { return $false }; throw }
}

function Invoke-NimbusBlobGet([string] $Url, [string] $BearerToken) {
    # GET with the headers Azure Storage wants; the body as UTF-8 text, or $null on 404.
    $req = [Net.HttpWebRequest]::Create($Url)
    $req.Method = 'GET'; $req.Timeout = 60000
    $req.Headers.Add('x-ms-version', '2021-08-06')
    if ($BearerToken) { $req.Headers.Add('Authorization', "Bearer $BearerToken") }
    try {
        $resp = $req.GetResponse()
        try { return (New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)).ReadToEnd() } finally { $resp.Dispose() }
    }
    catch [Net.WebException] {
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return $null }
        $detail = ''
        if ($_.Exception.Response) { $detail = (New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())).ReadToEnd() -replace '(?s)^.*<Message>([^<]*)</Message>.*$', '$1' }
        throw "Blob GET failed: $($_.Exception.Message) $detail".Trim()
    }
}

function Get-NimbusBlobText {
    <# A blob's content as text, or $null when there is no such blob. #>
    param([Parameter(Mandatory)] [Alias('ContainerUrl')] [string] $ContainerSasUrl, [Parameter(Mandatory)] [string] $BlobPath, [string] $BearerToken)
    $t = Invoke-NimbusBlobGet -Url (Get-NimbusBlobUrl -ContainerSasUrl $ContainerSasUrl -BlobPath $BlobPath) -BearerToken $BearerToken
    if ($null -ne $t) { $t = $t.TrimStart([char]0xFEFF) }
    return $t
}

function Get-NimbusBlobNames {
    <# The names of the blobs under a prefix (List Blobs, every page). Needs list permission. #>
    param([Parameter(Mandatory)] [Alias('ContainerUrl')] [string] $ContainerSasUrl, [string] $Prefix = '', [string] $BearerToken)
    $u = [Uri]$ContainerSasUrl
    $base = $u.GetLeftPart([UriPartial]::Path).TrimEnd('/')
    $sas = $u.Query.TrimStart('?')
    $names = New-Object System.Collections.Generic.List[string]
    $marker = ''
    do {
        $q = 'restype=container&comp=list&prefix=' + [Uri]::EscapeDataString($Prefix)
        if ($marker) { $q += '&marker=' + [Uri]::EscapeDataString($marker) }
        if ($sas) { $q += "&$sas" }
        $x = [xml](Invoke-NimbusBlobGet -Url "$base`?$q" -BearerToken $BearerToken).TrimStart([char]0xFEFF)
        foreach ($b in @($x.EnumerationResults.Blobs.Blob)) { if ($b -and $b.Name) { $names.Add([string]$b.Name) } }
        $marker = [string]$x.EnumerationResults.NextMarker
    } while ($marker)
    return $names.ToArray()
}

function Get-NimbusEngineSource {
    <#
        Where an engine file comes from on disk. engine.json "sources" maps a path prefix to a folder
        relative to the engine folder ("Splash/" is boot\splash, so the repo keeps one copy).
    #>
    param([Parameter(Mandatory)] [string] $EngineDir, [Parameter(Mandatory)] $Spec, [Parameter(Mandatory)] [string] $Path)
    $rel = $Path
    if ($Spec.sources) {
        foreach ($prefix in $Spec.sources.PSObject.Properties.Name) {
            if ($Path.StartsWith($prefix, [StringComparison]::Ordinal)) { $rel = [string]$Spec.sources.$prefix + $Path.Substring($prefix.Length); break }
        }
    }
    return [IO.Path]::GetFullPath((Join-Path $EngineDir ($rel -replace '/', '\')))
}

function Get-NimbusPublishedEngine {
    <#
        The engine already at engine/<version>/, as Publish-NimbusEngine returns it, only when its manifest names this
        engine.json's version, entry and bootstrap and the same files in the same order, each with this folder's SHA-256 and
        size. $null when anything differs. manifestSha256 is over the manifest's own bytes, the hash devices check.
    #>
    param([Parameter(Mandatory)] [string] $EngineDir, [Parameter(Mandatory)] $Spec, [Parameter(Mandatory)] [string] $ContainerSasUrl, [string] $BearerToken)
    $blob = "engine/$($Spec.version)/manifest.json"
    $req = [Net.HttpWebRequest]::Create((Get-NimbusBlobUrl -ContainerSasUrl $ContainerSasUrl -BlobPath $blob))
    $req.Method = 'GET'; $req.Timeout = 60000
    $req.Headers.Add('x-ms-version', '2021-08-06')
    if ($BearerToken) { $req.Headers.Add('Authorization', "Bearer $BearerToken") }
    try {
        $resp = $req.GetResponse()
        try { $ms = New-Object IO.MemoryStream; $resp.GetResponseStream().CopyTo($ms); $bytes = $ms.ToArray() } finally { $resp.Dispose() }
    } catch [Net.WebException] { return $null }
    try { $m = [Text.Encoding]::UTF8.GetString($bytes).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { return $null }
    if ([string]$m.version -ne [string]$Spec.version -or [string]$m.entry -ne [string]$Spec.entry -or [string]$m.bootstrap -ne [string]$Spec.bootstrap) { return $null }
    $have = @($m.files); $want = @($Spec.files)
    if ($have.Count -ne $want.Count -or $have.Count -eq 0) { return $null }
    for ($i = 0; $i -lt $want.Count; $i++) {
        if ([string]$have[$i].path -ne [string]$want[$i]) { return $null }
        $src = Get-NimbusEngineSource -EngineDir $EngineDir -Spec $Spec -Path ([string]$want[$i])
        if (-not [IO.File]::Exists($src)) { return $null }
        if ([long]$have[$i].size -ne (Get-Item -LiteralPath $src).Length) { return $null }
        if ([string]$have[$i].sha256 -ne (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash.ToLowerInvariant()) { return $null }
    }
    $sha = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
    return [pscustomobject]@{ version = [string]$Spec.version; manifestBlob = $blob; manifestSha256 = $sha; files = $have.Count; features = @($Spec.features | Where-Object { $_ }); adopted = $true }
}

function Publish-NimbusEngine {
    <#
        Uploads the engine listed in <EngineDir>\engine.json to engine/<version>/ with its
        manifest. Returns what ServiceNow registers: version, manifest blob path and SHA-256.
        Refuses to overwrite a published version unless -Force: a pinned version must never change.
        A version already published with exactly these files (the dev and Prod Nimbus Servers share
        the media container and run the same signed kits) is registered as it is (adopted = true):
        nothing is uploaded, and Prod points at the very bytes the dev gate ran.
    #>
    param([Parameter(Mandatory)] [string] $EngineDir, [Parameter(Mandatory)] [Alias('ContainerUrl')] [string] $ContainerSasUrl, [switch] $Force, [string] $BearerToken)
    $spec = [IO.File]::ReadAllText((Join-Path $EngineDir 'engine.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json
    $prefix = "engine/$($spec.version)"
    if (-not $Force -and (Test-NimbusBlobExists -ContainerSasUrl $ContainerSasUrl -BlobPath "$prefix/manifest.json" -BearerToken $BearerToken)) {
        $same = Get-NimbusPublishedEngine -EngineDir $EngineDir -Spec $spec -ContainerSasUrl $ContainerSasUrl -BearerToken $BearerToken
        if ($same) { return $same }
        throw "Engine $($spec.version) is already published with different files; bump the version in engine.json"
    }
    $files = foreach ($p in $spec.files) {
        $r = Send-NimbusBlob -ContainerSasUrl $ContainerSasUrl -BlobPath "$prefix/$p" -File (Get-NimbusEngineSource -EngineDir $EngineDir -Spec $spec -Path $p) -ContentType $(if ($p -match '\.jpe?g$') { 'image/jpeg' } else { 'text/plain' }) -BearerToken $BearerToken
        [ordered]@{ path = $p; sha256 = $r.Sha256; size = $r.Size }
    }
    # bootstrap: the boot image bootstrap this engine carries; sticks with an older one fetch it (Update-NimbusBootstrap).
    $manifest = [ordered]@{ version = $spec.version; entry = $spec.entry; bootstrap = $spec.bootstrap; files = @($files) } | ConvertTo-Json -Depth 5
    $bytes = (New-Object Text.UTF8Encoding($false)).GetBytes($manifest)
    $m = Send-NimbusBlob -ContainerSasUrl $ContainerSasUrl -BlobPath "$prefix/manifest.json" -Bytes $bytes -ContentType 'application/json' -BearerToken $BearerToken
    return [pscustomobject]@{ version = $spec.version; manifestBlob = "$prefix/manifest.json"; manifestSha256 = $m.Sha256; files = @($files).Count; features = @($spec.features | Where-Object { $_ }) }
}

function Publish-NimbusBootMedia {
    <#
        Uploads an ISO and boot.wim with their build manifest (from Build-NimbusBootImage.ps1).
        A published boot image never changes: an existing manifest at its path refuses the upload.
    #>
    param([Parameter(Mandatory)] [string] $ManifestFile, [Parameter(Mandatory)] [Alias('ContainerUrl')] [string] $ContainerSasUrl, [string] $BearerToken)
    $dir = Split-Path $ManifestFile
    $m = [IO.File]::ReadAllText($ManifestFile).TrimStart([char]0xFEFF) | ConvertFrom-Json
    $prefix = "boot/$($m.version)/$($m.environment)-$($m.bootSigning)"
    if (Test-NimbusBlobExists -ContainerSasUrl $ContainerSasUrl -BlobPath "$prefix/$(Split-Path $ManifestFile -Leaf)" -BearerToken $BearerToken) {
        throw "Boot image $($m.version) ($($m.environment), Secure Boot $($m.bootSigning)) is already in Azure, and a published version never changes"
    }
    $out = [ordered]@{ version = $m.version; environment = $m.environment; bootSigning = $m.bootSigning }
    foreach ($kind in 'iso', 'wim') {
        $f = $m.$kind
        $r = Send-NimbusBlob -ContainerSasUrl $ContainerSasUrl -BlobPath "$prefix/$($f.file)" -File (Join-Path $dir $f.file) -BearerToken $BearerToken
        if ($r.Sha256 -ne $f.sha256.ToLowerInvariant()) { throw "$($f.file) changed since it was built (hash differs from its manifest)" }
        $out[$kind] = [ordered]@{ blob = $r.BlobPath; sha256 = $r.Sha256; size = $r.Size }
    }
    Send-NimbusBlob -ContainerSasUrl $ContainerSasUrl -BlobPath "$prefix/$(Split-Path $ManifestFile -Leaf)" -File $ManifestFile -ContentType 'application/json' -BearerToken $BearerToken | Out-Null
    $out.manifestBlob = "$prefix/$(Split-Path $ManifestFile -Leaf)"
    return [pscustomobject]$out
}

function Copy-NimbusBlobInAzure {
    <# Azure copies the blob inside the storage account (Copy Blob): nothing passes through this machine. Waits until it is done,
       then sets the content type (a copy keeps the source's). Returns the size in bytes. #>
    param([Parameter(Mandatory)] [string] $SourceUrl, [Parameter(Mandatory)] [string] $TargetUrl, [string] $ContentType, [int] $TimeoutMinutes = 15)
    $put = { param([string] $Url, [hashtable] $Headers)
        $r = [Net.HttpWebRequest]::Create($Url); $r.Method = 'PUT'; $r.ContentLength = 0; $r.Timeout = 60000
        $r.Headers.Add('x-ms-version', '2021-08-06')
        foreach ($k in $Headers.Keys) { $r.Headers.Add($k, $Headers[$k]) }
        $a = $r.GetResponse(); try { [string]$a.Headers['x-ms-copy-status'] } finally { $a.Close() } }
    $status = & $put $TargetUrl @{ 'x-ms-copy-source' = $SourceUrl }
    $until = (Get-Date).AddMinutes($TimeoutMinutes); $size = [long]0
    while ($true) {
        $h = [Net.HttpWebRequest]::Create($TargetUrl); $h.Method = 'HEAD'; $h.Timeout = 60000
        $h.Headers.Add('x-ms-version', '2021-08-06')
        $a = $h.GetResponse(); try { $status = [string]$a.Headers['x-ms-copy-status']; $size = [long]$a.ContentLength } finally { $a.Close() }
        if ($status -eq 'success') { break }
        if ($status -ne 'pending') { throw "Azure did not copy the blob (status '$status')" }
        if ((Get-Date) -gt $until) { throw "Azure was still copying the blob after $TimeoutMinutes minutes" }
        Start-Sleep 5
    }
    if ($ContentType) { & $put ($TargetUrl + '&comp=properties') @{ 'x-ms-blob-content-type' = $ContentType } | Out-Null }
    return $size
}

Export-ModuleMember -Function Copy-NimbusBlobInAzure, Get-NimbusBlobUrl, Test-NimbusBlobExists, Get-NimbusBlobText, Get-NimbusBlobNames, Send-NimbusBlob, Get-NimbusEngineSource, Publish-NimbusEngine, Publish-NimbusBootMedia
