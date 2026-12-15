$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

function Find-Tailscale {
  $cmd = Get-Command tailscale -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    "$env:ProgramFiles\Tailscale\tailscale.exe",
    "${env:ProgramFiles(x86)}\Tailscale\tailscale.exe"
  )
  foreach ($p in $candidates) {
    if (Test-Path $p) { return $p }
  }
  return $null
}

$tsPath = Find-Tailscale
if (-not $tsPath) {
  Write-Host '[ERRO] Tailscale nao encontrado. Instale com:' -ForegroundColor Red
  Write-Host '  winget install --id Tailscale.Tailscale' -ForegroundColor Yellow
  exit 1
}

if (-not (Test-Path "$PSScriptRoot\apps\server\dist\index.js") -or -not (Test-Path "$PSScriptRoot\apps\web\dist\index.html")) {
  Write-Host 'Compilando o Footbras...' -ForegroundColor Cyan
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$port = 3001
if (Test-Path "$PSScriptRoot\.env") {
  $portLine = Get-Content "$PSScriptRoot\.env" | Where-Object { $_ -match '^\s*PORT\s*=\s*(\d+)' } | Select-Object -First 1
  if ($portLine -and $portLine -match '(\d+)') { $port = [int]$Matches[1] }
}

Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host '  FOOTBRAS ONLINE - Servidor + Tailscale Funnel (HTTPS Fixo)' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green

$funnelOut = (& $tsPath funnel --bg $port 2>&1 | Out-String)
$publicUrl = $null
if ($funnelOut -match '(https://[a-z0-9.-]+\.ts\.net)') {
  $publicUrl = $Matches[1]
} else {
  $statusJson = (& $tsPath status --json 2>$null | Out-String)
  if ($statusJson -match '"DNSName"\s*:\s*"([a-z0-9.-]+\.ts\.net)\."') {
    $publicUrl = "https://$($Matches[1])"
  }
}

if ($publicUrl) {
  try { Set-Clipboard -Value $publicUrl } catch { }
}

Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
if ($publicUrl) {
  Write-Host "  LINK FIXO P/ SEUS AMIGOS:  $publicUrl" -ForegroundColor Yellow
  Write-Host '  (Sem precisar instalar nada! Ja copiado para o Ctrl+V!)' -ForegroundColor Cyan
}
Write-Host "  LINK NO SEU PC:            http://localhost:$port" -ForegroundColor White
Write-Host '============================================================' -ForegroundColor Green
Write-Host 'Mantenha esta janela aberta enquanto estiverem jogando.' -ForegroundColor DarkGray
Write-Host 'Ao fechar ou apertar Ctrl+C, o servidor e o Funnel serao desligados.' -ForegroundColor DarkGray
Write-Host ''

try {
  & node "$PSScriptRoot\apps\server\dist\index.js"
} finally {
  Write-Host 'Desligando Tailscale Funnel...' -ForegroundColor DarkGray
  try { & $tsPath funnel --https=443 off 2>$null | Out-Null } catch { }
  Write-Host 'Footbras encerrado com seguranca.' -ForegroundColor DarkGray
}
