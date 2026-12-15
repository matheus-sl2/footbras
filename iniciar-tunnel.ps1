$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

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
Write-Host '  FOOTBRAS ONLINE - Servidor + Tunel HTTPS/WebSocket' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green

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

$tunnelProc = $null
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
  Write-Host 'Abrindo tunel publico HTTPS/WebSocket (localhost.run)...' -ForegroundColor Yellow
  Write-Host 'Pressione Ctrl+C ou feche esta janela para encerrar.' -ForegroundColor DarkGray
  Write-Host ''

  $sshCmd = Get-Command ssh -ErrorAction SilentlyContinue
  if (-not $sshCmd) {
    throw 'OpenSSH (ssh.exe) nao encontrado no Windows.'
  }

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $sshCmd.Source
  $psi.Arguments = "-o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -T -R 80:127.0.0.1:$port nokey@localhost.run -- --output json"
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $false

  $tunnelProc = New-Object System.Diagnostics.Process
  $tunnelProc.StartInfo = $psi
  [void]$tunnelProc.Start()

  $currentUrl = $null
  while (-not $tunnelProc.HasExited) {
    $line = $tunnelProc.StandardOutput.ReadLine()
    if ($null -eq $line) { break }

    $newUrl = $null
    if ($line -match '"address"\s*:\s*"([a-z0-9.-]+\.lhr\.life)"') {
      $newUrl = "https://$($Matches[1])"
    } elseif ($line -match '(https://[a-z0-9.-]+\.lhr\.life)') {
      $newUrl = $Matches[1]
    }

    if ($newUrl -and $newUrl -ne $currentUrl) {
      $currentUrl = $newUrl
      $verified = $false
      for ($attempt = 0; $attempt -lt 8; $attempt++) {
        Start-Sleep -Milliseconds 700
        try {
          $h = Invoke-RestMethod -Uri "$currentUrl/health" -TimeoutSec 4
          if ($h.ok) { $verified = $true; break }
        } catch { }
      }

      try { Set-Clipboard -Value $currentUrl } catch { }
      Write-Host ''
      Write-Host '============================================================' -ForegroundColor Green
      Write-Host "  LINK PARA SEUS AMIGOS:  $currentUrl" -ForegroundColor Yellow
      Write-Host "  LINK NO SEU PC:         http://localhost:$port" -ForegroundColor White
      if ($verified) {
        Write-Host '  STATUS: ONLINE E VERIFICADO (/health OK)! Copiado p/ Ctrl+V!' -ForegroundColor Green
      } else {
        Write-Host '  STATUS: Tunel aberto! Copiado p/ Ctrl+V.' -ForegroundColor Cyan
      }
      Write-Host '============================================================' -ForegroundColor Green
      Write-Host ''
    }
  }
} finally {
  if ($tunnelProc -and -not $tunnelProc.HasExited) {
    try { $tunnelProc.Kill() } catch { }
  }
  if ($serverProc -and -not $serverProc.HasExited) {
    try { Stop-Process -Id $serverProc.Id -Force } catch { }
  }
  Write-Host 'Footbras encerrado.' -ForegroundColor DarkGray
}
