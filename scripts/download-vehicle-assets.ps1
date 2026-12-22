$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Windows PowerShell 5.1 compatible; ASCII-only source with UTF-8 BOM.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$TargetDirectory = Join-Path $ProjectRoot 'apps\client\public\assets\vehicles'
New-Item -ItemType Directory -Force -Path $TargetDirectory | Out-Null

$Assets = @(
    @{
        Name = 'Dacia Duster I'
        File = 'dacia-duster-i-front34.jpg'
        MinimumBytes = 250000
        Urls = @(
            'https://upload.wikimedia.org/wikipedia/commons/7/7e/Dacia_Duster_Urban_Explorer_Altai_Gruen.JPG',
            'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7e/Dacia_Duster_Urban_Explorer_Altai_Gruen.JPG/1280px-Dacia_Duster_Urban_Explorer_Altai_Gruen.JPG'
        )
    },
    @{
        Name = 'Mercedes-Benz W202'
        File = 'mercedes-w202-front34.jpg'
        MinimumBytes = 100000
        Urls = @(
            'https://upload.wikimedia.org/wikipedia/commons/d/db/Mercedes-Benz_W202_-_C_class.jpg',
            'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/db/Mercedes-Benz_W202_-_C_class.jpg/1280px-Mercedes-Benz_W202_-_C_class.jpg'
        )
    },
    @{
        Name = 'BMW 520i E39'
        File = 'bmw-e39-front34.jpg'
        MinimumBytes = 250000
        Urls = @(
            'https://upload.wikimedia.org/wikipedia/commons/6/6b/BMW_520i_E39_silver_%281%29.jpg',
            'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/BMW_520i_E39_silver_%281%29.jpg/1280px-BMW_520i_E39_silver_%281%29.jpg'
        )
    },
    @{
        Name = 'Toyota Corolla E120 Hatchback'
        File = 'toyota-corolla-e120-front34.jpg'
        MinimumBytes = 250000
        Urls = @(
            'https://upload.wikimedia.org/wikipedia/commons/9/98/2006_Toyota_Corolla_SR_VVTi_-_1598cc_1.6_%28110PS%29_Petrol_-_Silver_-_01-2024%2C_Front.jpg',
            'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/2006_Toyota_Corolla_SR_VVTi_-_1598cc_1.6_%28110PS%29_Petrol_-_Silver_-_01-2024%2C_Front.jpg/1280px-2006_Toyota_Corolla_SR_VVTi_-_1598cc_1.6_%28110PS%29_Petrol_-_Silver_-_01-2024%2C_Front.jpg'
        )
    }
)

$UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
$Headers = @{
    'Accept' = 'image/avif,image/webp,image/apng,image/jpeg,image/*,*/*;q=0.8'
    'Cache-Control' = 'no-cache'
    'Referer' = 'https://commons.wikimedia.org/'
}

function Test-JpegFile {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][int]$MinimumBytes
    )
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    $stream = $null
    try {
        $stream = [System.IO.File]::OpenRead($Path)
        if ($stream.Length -lt $MinimumBytes -or $stream.Length -lt 3) { return $false }
        $signature = New-Object byte[] 3
        [void]$stream.Read($signature, 0, 3)
        return ($signature[0] -eq 0xFF -and $signature[1] -eq 0xD8 -and $signature[2] -eq 0xFF)
    }
    catch { return $false }
    finally { if ($null -ne $stream) { $stream.Dispose() } }
}

Write-Host 'Downloading front three-quarter vehicle photographs...' -ForegroundColor Cyan
$FailedAssets = New-Object System.Collections.Generic.List[string]

foreach ($Asset in $Assets) {
    $Destination = Join-Path $TargetDirectory $Asset.File
    $Downloaded = $false

    if (Test-JpegFile -Path $Destination -MinimumBytes $Asset.MinimumBytes) {
        Write-Host (" - {0}: already present" -f $Asset.Name) -ForegroundColor Green
        continue
    }

    Write-Host (" - {0}" -f $Asset.Name) -ForegroundColor White
    for ($i = 0; $i -lt $Asset.Urls.Count; $i++) {
        $Temporary = Join-Path $TargetDirectory ($Asset.File + '.download')
        if (Test-Path -LiteralPath $Temporary) { Remove-Item -LiteralPath $Temporary -Force }
        try {
            Write-Host ("   Source {0}/{1}: {2}" -f ($i + 1), $Asset.Urls.Count, ([uri]$Asset.Urls[$i]).Host) -NoNewline
            Invoke-WebRequest -Uri $Asset.Urls[$i] -OutFile $Temporary -Headers $Headers -UserAgent $UserAgent -UseBasicParsing -TimeoutSec 90 -ErrorAction Stop
            if (-not (Test-JpegFile -Path $Temporary -MinimumBytes $Asset.MinimumBytes)) {
                throw 'Downloaded response is not a valid JPEG or is too small.'
            }
            Move-Item -LiteralPath $Temporary -Destination $Destination -Force
            $sizeMb = [Math]::Round((Get-Item -LiteralPath $Destination).Length / 1MB, 2)
            Write-Host (" OK ({0} MB)" -f $sizeMb) -ForegroundColor Green
            $Downloaded = $true
            break
        }
        catch {
            if (Test-Path -LiteralPath $Temporary) { Remove-Item -LiteralPath $Temporary -Force }
            Write-Host (" FAILED: {0}" -f $_.Exception.Message) -ForegroundColor Yellow
        }
    }

    if (-not $Downloaded) {
        Write-Host '   All sources failed for this vehicle.' -ForegroundColor Red
        $FailedAssets.Add($Asset.Name)
    }
}

Write-Host ''
if ($FailedAssets.Count -gt 0) {
    Write-Host ('Could not download: ' + ($FailedAssets -join ', ')) -ForegroundColor Red
    Write-Host 'Open the corresponding source pages in ASSET-CREDITS-RU.txt and save the original JPEGs into the vehicles folder using the exact filenames listed there.' -ForegroundColor Yellow
    exit 1
}

Write-Host ("Done. Front three-quarter photos saved to: {0}" -f $TargetDirectory) -ForegroundColor Green
Write-Host 'Run npm run dev and open the garage.' -ForegroundColor Cyan
