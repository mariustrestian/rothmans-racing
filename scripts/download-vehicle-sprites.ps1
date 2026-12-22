$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$TargetDirectory = Join-Path $ProjectRoot 'apps\client\public\assets\vehicles\racing'
New-Item -ItemType Directory -Force -Path $TargetDirectory | Out-Null

$Assets = @(
    @{ Name = 'Dacia Duster I'; File = 'dacia-duster-i.png'; Url = 'https://i.ibb.co/k2xTYH2Q/Dacia-Duster-2011-Side-Profile-5ebd4cdf.png'; Page = 'https://ibb.co/r2mhn724' },
    @{ Name = 'Mercedes W202'; File = 'mercedes-w202.png'; Url = 'https://i.ibb.co/MDt0mqws/w202.png'; Page = 'https://ibb.co/tMvr9yj4' },
    @{ Name = 'BMW E39'; File = 'bmw-e39.png'; Url = 'https://i.ibb.co/zTZwmnb0/original.png'; Page = 'https://ibb.co/cSQdygt7' },
    @{ Name = 'Toyota Corolla E120'; File = 'toyota-corolla-e120.png'; Url = 'https://i.ibb.co/cKtBhyxG/images.png'; Page = 'https://ibb.co/twcGpH37' }
)

$UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'

function Test-PngFile {
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    $stream = $null
    try {
        $stream = [System.IO.File]::OpenRead($Path)
        if ($stream.Length -lt 1000) { return $false }
        $signature = New-Object byte[] 8
        [void]$stream.Read($signature, 0, 8)
        $expected = @(137, 80, 78, 71, 13, 10, 26, 10)
        for ($i = 0; $i -lt 8; $i++) { if ($signature[$i] -ne $expected[$i]) { return $false } }
        return $true
    }
    catch { return $false }
    finally { if ($null -ne $stream) { $stream.Dispose() } }
}

Write-Host 'Downloading user-provided racing sprites...' -ForegroundColor Cyan
$Failed = New-Object System.Collections.Generic.List[string]

foreach ($Asset in $Assets) {
    $Destination = Join-Path $TargetDirectory $Asset.File
    if (Test-PngFile -Path $Destination) {
        Write-Host (' - {0}: already present' -f $Asset.Name) -ForegroundColor Green
        continue
    }

    $Temporary = $Destination + '.download'
    if (Test-Path -LiteralPath $Temporary) { Remove-Item -LiteralPath $Temporary -Force }
    $Downloaded = $false
    Write-Host (' - {0}' -f $Asset.Name) -ForegroundColor White

    try {
        Invoke-WebRequest -Uri $Asset.Url -OutFile $Temporary -UserAgent $UserAgent -Headers @{ Referer = $Asset.Page; Accept = 'image/png,image/*,*/*;q=0.8' } -UseBasicParsing -TimeoutSec 60 -ErrorAction Stop
        if (-not (Test-PngFile -Path $Temporary)) { throw 'The server response is not a valid PNG file.' }
        Move-Item -LiteralPath $Temporary -Destination $Destination -Force
        $Downloaded = $true
    }
    catch {
        Write-Host ('   Invoke-WebRequest failed: {0}' -f $_.Exception.Message) -ForegroundColor Yellow
        if (Test-Path -LiteralPath $Temporary) { Remove-Item -LiteralPath $Temporary -Force }
    }

    if (-not $Downloaded) {
        $Curl = Get-Command curl.exe -ErrorAction SilentlyContinue
        if ($null -ne $Curl) {
            try {
                & curl.exe -L --fail --retry 2 --connect-timeout 20 --max-time 90 -A $UserAgent -e $Asset.Page -o $Temporary $Asset.Url
                if ($LASTEXITCODE -ne 0 -or -not (Test-PngFile -Path $Temporary)) { throw 'curl.exe could not retrieve a valid PNG.' }
                Move-Item -LiteralPath $Temporary -Destination $Destination -Force
                $Downloaded = $true
            }
            catch {
                Write-Host ('   curl.exe failed: {0}' -f $_.Exception.Message) -ForegroundColor Yellow
                if (Test-Path -LiteralPath $Temporary) { Remove-Item -LiteralPath $Temporary -Force }
            }
        }
    }

    if ($Downloaded) {
        $sizeKb = [Math]::Round((Get-Item -LiteralPath $Destination).Length / 1KB)
        Write-Host ('   OK ({0} KB)' -f $sizeKb) -ForegroundColor Green
    }
    else {
        Write-Host ('   FAILED: open {0} and save the original PNG as {1}' -f $Asset.Page, $Asset.File) -ForegroundColor Red
        $Failed.Add($Asset.Name)
    }
}

Write-Host ''
if ($Failed.Count -gt 0) {
    Write-Host ('Could not download: ' + ($Failed -join ', ')) -ForegroundColor Red
    Write-Host ('Save missing PNG files into: ' + $TargetDirectory) -ForegroundColor Yellow
    exit 1
}

Write-Host ('All racing sprites are ready in: ' + $TargetDirectory) -ForegroundColor Green
Write-Host 'Run npm run dev and open the SPRITES item in the main menu.' -ForegroundColor Cyan
