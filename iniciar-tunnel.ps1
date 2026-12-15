$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

function Find-Cloudflared {
  $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    "$env:ProgramFiles\cloudflared\cloudflared.exe",
    "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe",
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
  )
  foreach ($p in $candidates) {
    if (Test-Path $p) { return $p }
  }
  return $null
}

$cloudflaredPath = Find-Cloudflared
if (-not $cloudflaredPath) {
  Write-Host '[ERRO] cloudflared nao encontrado. Instale com:' -ForegroundColor Red
  Write-Host '  winget install --id Cloudflare.cloudflared' -ForegroundColor Yellow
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
Write-Host '  FOOTBRAS ONLINE - Servidor + Cloudflare Tunnel' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green
Write-Host "Iniciando servidor local na porta $port..." -ForegroundColor Cyan

$serverProc = Start-Process -FilePath 'node' -ArgumentList "$PSScriptRoot\apps\server\dist\index.js" -WorkingDirectory $PSScriptRoot -NoNewWindow -PassThru

try {
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if ($serverProc.HasExited) {
      throw 'O servidor Footbras encerrou inesperadamente. Verifique seu .env ou a porta.'
    }
    try {
      $resp = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 2
      if ($resp.ok) { $ready = $true; break }
    } catch { }
  }

  if (-not $ready) {
    throw "Servidor nao respondeu em http://127.0.0.1:$port/health"
  }

  Write-Host "Servidor pronto! Abrindo Cloudflare Tunnel..." -ForegroundColor Green
  Write-Host 'Aguarde o link https://...trycloudflare.com aparecer abaixo.' -ForegroundColor Yellow
  Write-Host 'Pressione Ctrl+C para encerrar o servidor e o tunel.' -ForegroundColor DarkGray
  Write-Host ''

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $cloudflaredPath
  $psi.Arguments = "tunnel --url http://127.0.0.1:$port --no-autoupdate"
  $psi.UseShellExecute = $false
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardOutput = $true

  $cfProc = New-Object System.Diagnostics.Process
  $cfProc.StartInfo = $psi
  [void]$cfProc.Start()

  $urlFound = $false
  while (-not $cfProc.HasExited) {
    $line = $cfProc.StandardError.ReadLine()
    if ($null -eq $line) { break }
    if (-not $urlFound -and $line -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
      $url = $Matches[1]
      $urlFound = $true
      try { Set-Clipboard -Value $url } catch { }
      Write-Host ''
      Write-Host '============================================================' -ForegroundColor Green
      Write-Host "  LINK PARA SEUS AMIGOS:  $url" -ForegroundColor Yellow
      Write-Host '  (Link ja copiado para a area de transferencia - Ctrl+V!)' -ForegroundColor Cyan
      Write-Host '============================================================' -ForegroundColor Green
      Write-Host ''
    }
  }
} finally {
  if ($cfProc -and -not $cfProc.HasExited) {
    try { $cfProc.Kill() } catch { }
  }
  if ($serverProc -and -not $serverProc.HasExited) {
    try { Stop-Process -Id $serverProc.Id -Force } catch { }
  }
  Write-Host 'Footbras encerrado.' -ForegroundColor DarkGray
}
