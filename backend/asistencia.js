// Bloque B - Marcación e historial de asistencia
'use strict';
/**
 * λ partner-asistencia  ->  API Gateway: /asistencia/{proxy+}
 * HU-03 Turno vigente y marcación   GET  /asistencia/turno?fecha=
 *                                    GET  /asistencia/hoy?fecha=
 *                                    POST /asistencia/ingreso
 *                                    POST /asistencia/salida
 * HU-04 Historial personal           GET  /asistencia/historial?desde=&hasta=
 *
 * La hora de marcación la fija el servidor (hora de Lima). Solo si MODO_DEMO=true
 * se acepta "hora" y "fecha" en el cuerpo para simular escenarios en la exposición.
 */
const { crearHandler } = require('./lib/router');
const { sql, ejecutar } = require('./lib/db');
const v = require('./lib/validacion');

const modoDemo = () => String(process.env.MODO_DEMO).toLowerCase() === 'true';

function parametrosMarcacion(usuario, body) {
  const demo = modoDemo();
  return {
    usuario_id: [sql.Int, usuario.usuario_id],
    hora: [sql.VarChar(8), demo ? v.hora(body.hora, 'hora', { opcional: true }) : null],
    fecha: [sql.VarChar(10), demo ? v.fecha(body.fecha, 'fecha', { opcional: true }) : null]
  };
}

async function turno({ usuario, query }) {
  const filas = await ejecutar('dbo.usp_Programacion_ObtenerVigente', {
    usuario_id: [sql.Int, usuario.usuario_id],
    fecha: [sql.VarChar(10), v.fecha(query.fecha, 'fecha', { opcional: true })]
  });
  return { ...filas[0], modo_demo: modoDemo() };
}

async function hoy({ usuario, query }) {
  const filas = await ejecutar('dbo.usp_Asistencia_ObtenerDelDia', {
    usuario_id: [sql.Int, usuario.usuario_id],
    fecha: [sql.VarChar(10), v.fecha(query.fecha, 'fecha', { opcional: true })]
  });
  return filas[0] || null;
}

async function ingreso({ usuario, body }) {
  const filas = await ejecutar('dbo.usp_Asistencia_RegistrarIngreso', parametrosMarcacion(usuario, body));
  return filas[0];
}

async function salida({ usuario, body }) {
  const filas = await ejecutar('dbo.usp_Asistencia_RegistrarSalida', parametrosMarcacion(usuario, body));
  return filas[0];
}

async function historial({ usuario, query }) {
  return ejecutar('dbo.usp_Asistencia_ListarPorUsuario', {
    usuario_id: [sql.Int, usuario.usuario_id],
    fecha_desde: [sql.VarChar(10), v.fecha(query.desde, 'desde', { opcional: true })],
    fecha_hasta: [sql.VarChar(10), v.fecha(query.hasta, 'hasta', { opcional: true })]
  });
}

exports.handler = crearHandler('asistencia', [
  { metodo: 'GET', ruta: 'turno', fn: turno },
  { metodo: 'GET', ruta: 'hoy', fn: hoy },
  { metodo: 'POST', ruta: 'ingreso', status: 201, fn: ingreso },
  { metodo: 'POST', ruta: 'salida', fn: salida },
  { metodo: 'GET', ruta: 'historial', fn: historial }
]);
