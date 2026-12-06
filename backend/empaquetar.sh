#!/usr/bin/env bash
# Empaqueta el backend en partner-layer.zip (Lambda Layer) y partner-api.zip (codigo de las funciones)
set -euo pipefail
cd "$(dirname "$0")"
rm -rf build partner-layer.zip partner-api.zip
mkdir -p build/layer/nodejs
cp package.json build/layer/nodejs/
(cd build/layer/nodejs && npm install --omit=dev --no-audit --no-fund && rm -f package-lock.json)
(cd build/layer && zip -rq ../../partner-layer.zip nodejs)
zip -rq partner-api.zip auth.js asistencia.js permisos.js programacion.js reportes.js package.json lib
rm -rf build
echo "Listo: partner-layer.zip ($(du -h partner-layer.zip | cut -f1)) y partner-api.zip ($(du -h partner-api.zip | cut -f1))"
