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
Write-Host '  FOOTBRAS ONLINE - Servidor via Tailscale (Rede Privada)' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green

$tsIp = (& $tsPath ip -4 2>$null | Select-Object -First 1)
if (-not $tsIp -or $tsIp -notmatch '^100\.') {
  Write-Host ''
  Write-Host '[ATENCAO] Voce ainda precisa fazer login no Tailscale!' -ForegroundColor Yellow
  Write-Host '1. Clique no icone do Tailscale na bandeja do Windows (perto do relogio)' -ForegroundColor White
  Write-Host '   ou abra o aplicativo "Tailscale" no Menu Iniciar.' -ForegroundColor White
  Write-Host '2. Faca login com Google/GitHub/Microsoft.' -ForegroundColor White
  Write-Host '3. Assim que conectar, este script continuara automaticamente...' -ForegroundColor Cyan
  Write-Host ''

  # Try launching the Tailscale tray app to prompt sign-in
  $tsGui = "$env:ProgramFiles\Tailscale\tailscale-ipn.exe"
  if (Test-Path $tsGui) {
    Start-Process -FilePath $tsGui -ErrorAction SilentlyContinue
  }

  for ($i = 0; $i -lt 120; $i++) {
    Start-Sleep -Seconds 2
    $tsIp = (& $tsPath ip -4 2>$null | Select-Object -First 1)
    if ($tsIp -and $tsIp -match '^100\.') { break }
  }
}

if (-not $tsIp -or $tsIp -notmatch '^100\.') {
  Write-Host '[ERRO] Tailscale nao conectado. Faca login no Tailscale e execute novamente.' -ForegroundColor Red
  exit 1
}

$url = "http://${tsIp}:${port}"
try { Set-Clipboard -Value $url } catch { }

Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host "  LINK PARA SEUS AMIGOS (Tailscale):  $url" -ForegroundColor Yellow
Write-Host "  LINK NO SEU PC:                     http://localhost:$port" -ForegroundColor White
Write-Host '  (Link ja copiado para o Ctrl+V!)' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Green
Write-Host 'Mantenha esta janela aberta enquanto estiverem jogando.' -ForegroundColor DarkGray
Write-Host 'Pressione Ctrl+C para encerrar.' -ForegroundColor DarkGray
Write-Host ''

# Run server in foreground so Ctrl+C / closing window shuts it down cleanly
& node "$PSScriptRoot\apps\server\dist\index.js"
