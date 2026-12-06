'use strict';
/**
 * Utilidades HTTP para Lambda Proxy Integration (API Gateway REST).
 * - Respuestas JSON con cabeceras CORS y de seguridad.
 * - Error de negocio tipado (HttpError).
 * - Traducción de errores de SQL Server (THROW 5100x) a códigos HTTP.
 */

class HttpError extends Error {
  constructor(status, mensaje, detalles) {
    super(mensaje);
    this.status = status;
    this.detalles = detalles;
  }
}

// Códigos THROW definidos en los procedimientos almacenados
const ERRORES_SQL = {
  51001: 400, // validación de negocio
  51002: 404, // recurso no encontrado
  51003: 409, // conflicto / duplicado
  51004: 403  // fuera del alcance jerárquico
};

function origenPermitido(event) {
  const lista = (process.env.CORS_ORIGIN || '*').split(',').map(s => s.trim()).filter(Boolean);
  if (lista.includes('*')) return '*';
  const headers = (event && event.headers) || {};
  const origen = headers.origin || headers.Origin;
  return origen && lista.includes(origen) ? origen : lista[0];
}

function cabeceras(event) {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': origenPermitido(event),
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  };
}

function respuesta(event, statusCode, data) {
  return {
    statusCode,
    headers: cabeceras(event),
    body: statusCode === 204 ? '' : JSON.stringify(data === undefined ? null : data)
  };
}

function leerBody(event) {
  if (!event || event.body === null || event.body === undefined || event.body === '') return {};
  let texto = event.body;
  if (event.isBase64Encoded) texto = Buffer.from(texto, 'base64').toString('utf8');
  if (typeof texto === 'object') return texto;
  try {
    const json = JSON.parse(texto);
    if (json === null || typeof json !== 'object' || Array.isArray(json)) {
      throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto JSON.');
    }
    return json;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, 'El cuerpo de la petición no es un JSON válido.');
  }
}

function leerHeader(event, nombre) {
  const headers = (event && event.headers) || {};
  const clave = Object.keys(headers).find(k => k.toLowerCase() === nombre.toLowerCase());
  return clave ? headers[clave] : undefined;
}

/** Convierte cualquier excepción en una respuesta HTTP sin filtrar detalles internos. */
function errorAHttp(event, e) {
  if (e instanceof HttpError) {
    const body = { mensaje: e.message };
    if (e.detalles) body.detalles = e.detalles;
    return respuesta(event, e.status, body);
  }
  const numero = e && (e.number || (e.originalError && e.originalError.info && e.originalError.info.number));
  if (numero && ERRORES_SQL[numero]) {
    const mensaje = (e.originalError && e.originalError.info && e.originalError.info.message) || e.message;
    return respuesta(event, ERRORES_SQL[numero], { mensaje });
  }
  console.error(JSON.stringify({ nivel: 'ERROR', mensaje: e && e.message, codigo: numero || null, stack: e && e.stack }));
  return respuesta(event, 500, { mensaje: 'Ocurrió un error interno. Intente nuevamente en unos minutos.' });
}

module.exports = { HttpError, respuesta, leerBody, leerHeader, errorAHttp, ERRORES_SQL };
