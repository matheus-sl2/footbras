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

# Check if Footbras server is already running on $port
$serverProc = $null
$alreadyRunning = $false
try {
  $existing = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 2
  if ($existing.ok) {
    $alreadyRunning = $true
    Write-Host "Servidor Footbras ja estava rodando na porta $port (reutilizando)." -ForegroundColor Cyan
  }
} catch { }

if (-not $alreadyRunning) {
  Write-Host "Iniciando servidor local na porta $port..." -ForegroundColor Cyan
  $serverProc = Start-Process -FilePath 'node' -ArgumentList "$PSScriptRoot\apps\server\dist\index.js" -WorkingDirectory $PSScriptRoot -NoNewWindow -PassThru
}

$cfProc = $null
try {
  if (-not $alreadyRunning) {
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
  }

  Write-Host "Servidor pronto em http://localhost:$port !" -ForegroundColor Green
  Write-Host 'Abrindo Cloudflare Tunnel (HTTP/2)... aguarde a confirmacao do link.' -ForegroundColor Yellow
  Write-Host 'Pressione Ctrl+C ou feche esta janela para encerrar.' -ForegroundColor DarkGray
  Write-Host ''

  # Only redirect stderr (cloudflared logs to stderr); use --protocol http2 for reliability on BR ISPs
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $cloudflaredPath
  $psi.Arguments = "tunnel --protocol http2 --url http://127.0.0.1:$port --no-autoupdate"
  $psi.UseShellExecute = $false
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardOutput = $false

  $cfProc = New-Object System.Diagnostics.Process
  $cfProc.StartInfo = $psi
  [void]$cfProc.Start()

  $url = $null
  $announced = $false

  while (-not $cfProc.HasExited) {
    $line = $cfProc.StandardError.ReadLine()
    if ($null -eq $line) { break }

    if (-not $url -and $line -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
      $url = $Matches[1]
      Write-Host "Link gerado ($url) - aguardando DNS da Cloudflare propagar..." -ForegroundColor Cyan
    }

    if ($url -and -not $announced -and $line -match 'Registered tunnel connection') {
      # Wait until DNS resolves & /health responds before copying/printing so browser never caches NXDOMAIN!
      $dnsReady = $false
      for ($attempt = 0; $attempt -lt 15; $attempt++) {
        Start-Sleep -Seconds 1
        try {
          $h = Invoke-RestMethod -Uri "$url/health" -TimeoutSec 3
          if ($h.ok) { $dnsReady = $true; break }
        } catch { }
      }

      $announced = $true
      try { Set-Clipboard -Value $url } catch { }
      Write-Host ''
      Write-Host '============================================================' -ForegroundColor Green
      Write-Host "  LINK PARA SEUS AMIGOS:  $url" -ForegroundColor Yellow
      Write-Host "  LINK NO SEU PC:         http://localhost:$port" -ForegroundColor White
      if ($dnsReady) {
        Write-Host '  STATUS: ONLINE E VERIFICADO! (Ja copiado p/ Ctrl+V)' -ForegroundColor Green
      } else {
        Write-Host '  STATUS: Tunel conectado! Se der "Servidor nao encontrado",' -ForegroundColor Yellow
        Write-Host '  aguarde 10s e recarregue (ou use DNS 1.1.1.1 / 8.8.8.8).' -ForegroundColor Yellow
      }
      Write-Host '============================================================' -ForegroundColor Green
      Write-Host ''
    }

    if ($line -match 'ERR|failed|error') {
      Write-Host "[cloudflared] $line" -ForegroundColor DarkYellow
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
