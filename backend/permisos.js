'use strict';
/**
 * λ partner-permisos  ->  API Gateway: /permisos/{proxy+}
 * HU-06 Registrar solicitud           POST /permisos/solicitudes
 *       Mis solicitudes               GET  /permisos/mis-solicitudes
 * HU-07 Bandeja jerárquica            GET  /permisos/bandeja?estado=
 *       Aprobar / rechazar            PUT  /permisos/:id/evaluacion
 */
const { crearHandler, ROLES_GESTION } = require('./lib/router');
const { sql, ejecutar } = require('./lib/db');
const v = require('./lib/validacion');

async function registrar({ usuario, body }) {
  const filas = await ejecutar('dbo.usp_Permiso_Registrar', {
    usuario_id: [sql.Int, usuario.usuario_id],
    tipo: [sql.VarChar(15), v.enumeracion(body.tipo, 'tipo', ['MEDICO', 'PERSONAL', 'JUSTIFICACION'])],
    fecha_inicio: [sql.VarChar(10), v.fecha(body.fecha_inicio, 'fecha_inicio')],
    fecha_fin: [sql.VarChar(10), v.fecha(body.fecha_fin, 'fecha_fin')],
    motivo: [sql.NVarChar(500), v.texto(body.motivo, 'motivo', { min: 10, max: 500 })]
  });
  return { mensaje: 'Solicitud registrada. Quedó en estado PENDIENTE.', permiso: filas[0] };
}

async function misSolicitudes({ usuario }) {
  return ejecutar('dbo.usp_Permiso_ListarPorUsuario', { usuario_id: [sql.Int, usuario.usuario_id] });
}

async function bandeja({ usuario, query }) {
  return ejecutar('dbo.usp_Permiso_ListarGestionables', {
    solicitante_id: [sql.Int, usuario.usuario_id],
    estado: [sql.VarChar(10), v.enumeracion(query.estado, 'estado', ['PENDIENTE', 'APROBADO', 'RECHAZADO'], { opcional: true })]
  });
}

async function evaluar({ usuario, params, body }) {
  const estado = v.enumeracion(body.estado, 'estado', ['APROBADO', 'RECHAZADO']);
  const observacion = v.texto(body.observacion, 'observacion', { max: 300, opcional: estado === 'APROBADO' });
  const filas = await ejecutar('dbo.usp_Permiso_Evaluar', {
    permiso_id: [sql.Int, v.entero(params.id, 'id', { min: 1 })],
    estado: [sql.VarChar(10), estado],
    observacion: [sql.NVarChar(300), observacion],
    evaluador_id: [sql.Int, usuario.usuario_id]
  });
  return { mensaje: `Solicitud #${params.id} marcada como ${estado}.`, permiso: filas[0] };
}

exports.handler = crearHandler('permisos', [
  { metodo: 'POST', ruta: 'solicitudes', status: 201, fn: registrar },
  { metodo: 'GET', ruta: 'mis-solicitudes', fn: misSolicitudes },
  { metodo: 'GET', ruta: 'bandeja', roles: ROLES_GESTION, fn: bandeja },
  { metodo: 'PUT', ruta: ':id/evaluacion', roles: ROLES_GESTION, fn: evaluar }
]);
