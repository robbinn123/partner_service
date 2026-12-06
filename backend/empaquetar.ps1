# Empaqueta el backend en DOS archivos (Windows 10/11, PowerShell):
#   partner-layer.zip  -> Lambda Layer "partner-dependencias" (node_modules compartido: mssql)
#   partner-api.zip    -> codigo de las 5 funciones (handlers + lib/), sin node_modules
# Uso: abrir PowerShell en la carpeta backend y ejecutar:  .\empaquetar.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host "1/4 Preparando la capa (Lambda Layer)..."
if (Test-Path build) { Remove-Item -Recurse -Force build }
New-Item -ItemType Directory -Path build\layer\nodejs | Out-Null
Copy-Item package.json build\layer\nodejs\
Push-Location build\layer\nodejs
npm install --omit=dev --no-audit --no-fund
Remove-Item package-lock.json -ErrorAction SilentlyContinue
Pop-Location

Write-Host "2/4 Generando partner-layer.zip..."
if (Test-Path partner-layer.zip) { Remove-Item partner-layer.zip }
# La capa debe tener la carpeta nodejs/ en la raiz del zip: Lambda la monta en /opt/nodejs/node_modules
tar.exe -a -c -f partner-layer.zip -C build\layer nodejs

Write-Host "3/4 Generando partner-api.zip (solo codigo)..."
if (Test-Path partner-api.zip) { Remove-Item partner-api.zip }
tar.exe -a -c -f partner-api.zip auth.js asistencia.js permisos.js programacion.js reportes.js package.json lib

Write-Host "4/4 Limpiando..."
Remove-Item -Recurse -Force build
$capa = [math]::Round((Get-Item partner-layer.zip).Length / 1MB, 1)
$api = [math]::Round((Get-Item partner-api.zip).Length / 1KB, 0)
Write-Host "Listo: partner-layer.zip ($capa MB) y partner-api.zip ($api KB)"
