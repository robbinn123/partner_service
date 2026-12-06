'use strict';
/**
 * Validaciones de entrada (primera línea de defensa antes de la base de datos).
 * Cada función devuelve el valor normalizado o lanza HttpError 400.
 */
const { HttpError } = require('./http');

function falla(mensaje) { throw new HttpError(400, mensaje); }

function texto(valor, campo, { min = 1, max = 500, opcional = false } = {}) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (opcional) return null;
    falla(`El campo "${campo}" es obligatorio.`);
  }
  const v = String(valor).trim();
  if (v.length < min) falla(`El campo "${campo}" debe tener al menos ${min} caracteres.`);
  if (v.length > max) falla(`El campo "${campo}" admite como máximo ${max} caracteres.`);
  return v;
}

function entero(valor, campo, { min = -2147483648, max = 2147483647, opcional = false } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    falla(`El campo "${campo}" es obligatorio.`);
  }
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) falla(`El campo "${campo}" debe ser un entero entre ${min} y ${max}.`);
  return n;
}

function fecha(valor, campo, { opcional = false } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    falla(`El campo "${campo}" es obligatorio (AAAA-MM-DD).`);
  }
  const v = String(valor).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) {
    falla(`El campo "${campo}" debe ser una fecha válida con formato AAAA-MM-DD.`);
  }
  return v;
}

function hora(valor, campo, { opcional = false } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    falla(`El campo "${campo}" es obligatorio (HH:MM).`);
  }
  const v = String(valor).trim();
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(v);
  if (!m) falla(`El campo "${campo}" debe tener el formato HH:MM.`);
  return `${m[1]}:${m[2]}:${m[3] || '00'}`;
}

function enumeracion(valor, campo, permitidos, { opcional = false } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    falla(`El campo "${campo}" es obligatorio.`);
  }
  const v = String(valor).trim().toUpperCase();
  if (!permitidos.includes(v)) falla(`El campo "${campo}" debe ser uno de: ${permitidos.join(', ')}.`);
  return v;
}

function correo(valor) {
  const v = texto(valor, 'correo', { max: 120 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) falla('El correo no tiene un formato válido.');
  return v;
}

function dni(valor) {
  const v = texto(valor, 'dni', { min: 8, max: 8 });
  if (!/^\d{8}$/.test(v)) falla('El DNI debe tener exactamente 8 dígitos.');
  return v;
}

module.exports = { texto, entero, fecha, hora, enumeracion, correo, dni, falla };
