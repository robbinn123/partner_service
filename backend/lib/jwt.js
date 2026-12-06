'use strict';
/**
 * JSON Web Token HS256 (RFC 7519) implementado con el módulo nativo crypto.
 * El secreto se lee de la variable de entorno JWT_SECRET (mínimo 32 caracteres).
 */
const crypto = require('crypto');

const EMISOR = 'partnerservice-api';

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function desdeB64url(texto) {
  const base = texto.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(base + '='.repeat((4 - (base.length % 4)) % 4), 'base64').toString('utf8');
}

function secreto() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error('JWT_SECRET no configurado o con menos de 32 caracteres.');
  return s;
}

function firmarSegmentos(header, payload) {
  return crypto.createHmac('sha256', secreto()).update(`${header}.${payload}`).digest('base64')
    .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function firmar(claims, minutos = Number(process.env.JWT_EXPIRES_MIN || 480)) {
  const ahora = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ ...claims, iss: EMISOR, iat: ahora, exp: ahora + minutos * 60 }));
  return { token: `${header}.${payload}.${firmarSegmentos(header, payload)}`, expiraEn: minutos * 60 };
}

/** Devuelve los claims si el token es válido; en otro caso, null. */
function verificar(token) {
  if (!token || typeof token !== 'string') return null;
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const [header, payload, firma] = partes;
  try {
    const h = JSON.parse(desdeB64url(header));
    if (h.alg !== 'HS256' || h.typ !== 'JWT') return null; // rechaza alg "none" u otros
    const esperada = Buffer.from(firmarSegmentos(header, payload));
    const recibida = Buffer.from(firma);
    if (esperada.length !== recibida.length || !crypto.timingSafeEqual(esperada, recibida)) return null;
    const claims = JSON.parse(desdeB64url(payload));
    if (claims.iss !== EMISOR) return null;
    if (typeof claims.exp !== 'number' || claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

module.exports = { firmar, verificar };
