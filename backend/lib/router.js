'use strict';
/**
 * Enrutador mínimo para una Lambda con recurso proxy /{modulo}/{proxy+}.
 * - Resuelve método + ruta (admite parámetros ":id").
 * - Exige Bearer JWT salvo en rutas marcadas como públicas.
 * - Aplica control de acceso por rol (RBAC).
 * - Centraliza el manejo de errores y el registro en CloudWatch.
 */
const { HttpError, respuesta, leerBody, leerHeader, errorAHttp } = require('./http');
const jwt = require('./jwt');

function coincide(patron, segmentos) {
  const partes = patron.split('/').filter(Boolean);
  if (partes.length !== segmentos.length) return null;
  const params = {};
  for (let i = 0; i < partes.length; i++) {
    if (partes[i].startsWith(':')) params[partes[i].slice(1)] = decodeURIComponent(segmentos[i]);
    else if (partes[i] !== segmentos[i]) return null;
  }
  return params;
}

function autenticar(event) {
  const auth = leerHeader(event, 'Authorization') || '';
  const [tipo, token] = auth.split(' ');
  if (tipo !== 'Bearer' || !token) throw new HttpError(401, 'Sesión no válida. Inicie sesión nuevamente.');
  const claims = jwt.verificar(token);
  if (!claims) throw new HttpError(401, 'La sesión expiró o el token no es válido.');
  return { usuario_id: Number(claims.sub), rol: claims.rol, nombres: claims.nombres, apellidos: claims.apellidos, correo: claims.correo };
}

/**
 * @param {string} modulo  nombre para logs
 * @param {Array<{metodo:string, ruta:string, fn:Function, publico?:boolean, roles?:string[], status?:number}>} rutas
 */
function crearHandler(modulo, rutas) {
  return async function handler(event) {
    const inicio = Date.now();
    const metodo = (event && event.httpMethod) || 'GET';
    const proxy = (event && event.pathParameters && event.pathParameters.proxy) || '';
    const segmentos = proxy.split('/').filter(Boolean);
    let status = 500;
    try {
      if (metodo === 'OPTIONS') { status = 204; return respuesta(event, 204); }

      let ruta = null, params = null;
      for (const r of rutas) {
        if (r.metodo !== metodo) continue;
        params = coincide(r.ruta, segmentos);
        if (params) { ruta = r; break; }
      }
      if (!ruta) throw new HttpError(404, `Ruta no encontrada: ${metodo} /${modulo}/${proxy}`);

      const usuario = ruta.publico ? null : autenticar(event);
      if (ruta.roles && !ruta.roles.includes(usuario.rol)) {
        throw new HttpError(403, 'Tu perfil no tiene permiso para realizar esta operación.');
      }

      const contexto = {
        event,
        usuario,
        params,
        query: (event && event.queryStringParameters) || {},
        body: ['POST', 'PUT', 'PATCH'].includes(metodo) ? leerBody(event) : {}
      };
      const data = await ruta.fn(contexto);
      status = ruta.status || 200;
      return respuesta(event, status, data);
    } catch (e) {
      const r = errorAHttp(event, e);
      status = r.statusCode;
      return r;
    } finally {
      // Los DNI se enmascaran en los registros de CloudWatch (minimización de datos, Ley 29733)
      const rutaLog = proxy.replace(/\b\d{4}(\d{4})\b/g, '****$1');
      console.log(JSON.stringify({ modulo, metodo, ruta: rutaLog, status, ms: Date.now() - inicio }));
    }
  };
}

const ROLES_GESTION = ['SUPERVISOR', 'COORDINADOR_OPERACIONES'];

module.exports = { crearHandler, ROLES_GESTION };
