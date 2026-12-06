'use strict';
/**
 * Hash de contraseñas con PBKDF2-HMAC-SHA256 (OWASP Password Storage Cheat Sheet).
 * Formato almacenado: pbkdf2_sha256$<iteraciones>$<salt base64>$<hash base64>
 */
const crypto = require('crypto');
const { promisify } = require('util');
const pbkdf2 = promisify(crypto.pbkdf2);

const ITERACIONES = 600000;
const LONGITUD = 32;
// Hash ficticio para igualar tiempos cuando el correo no existe (evita enumeración de usuarios)
const HASH_FICTICIO = 'pbkdf2_sha256$600000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

async function hashear(password) {
  const salt = crypto.randomBytes(16);
  const hash = await pbkdf2(password, salt, ITERACIONES, LONGITUD, 'sha256');
  return `pbkdf2_sha256$${ITERACIONES}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verificar(password, almacenado) {
  const partes = String(almacenado || HASH_FICTICIO).split('$');
  if (partes.length !== 4 || partes[0] !== 'pbkdf2_sha256') return false;
  const iteraciones = Number(partes[1]);
  const salt = Buffer.from(partes[2], 'base64');
  const esperado = Buffer.from(partes[3], 'base64');
  const calculado = await pbkdf2(String(password), salt, iteraciones, esperado.length, 'sha256');
  return calculado.length === esperado.length && crypto.timingSafeEqual(calculado, esperado);
}

/** Política mínima para nuevas cuentas: 8+ caracteres con letras y números. */
function cumplePolitica(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 64
    && /[A-Za-z]/.test(password) && /\d/.test(password);
}

module.exports = { hashear, verificar, cumplePolitica, HASH_FICTICIO };
