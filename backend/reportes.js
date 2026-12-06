'use strict';
/**
 * λ partner-reportes  ->  API Gateway: /reportes/{proxy+}
 * HU-05 Auditoría de cierre del día   POST /reportes/auditoria   { "fecha": "AAAA-MM-DD" }
 *       (también se ejecuta sola si una regla de Amazon EventBridge invoca la Lambda)
 * HU-10 Reporte consolidado           GET  /reportes/asistencia?area_id=&tipo_jornada=&estado=&desde=&hasta=
 * HU-11 Indicadores / KPIs            GET  /reportes/indicadores?rol_objetivo=&supervisor_id=&usuario_id=&desde=&hasta=
 */
const { crearHandler, ROLES_GESTION } = require('./lib/router');
const { sql, ejecutar } = require('./lib/db');
const v = require('./lib/validacion');

/** Fecha de Lima (UTC-5, sin horario de verano) desplazada n días. */
function fechaLima(desplazamientoDias = 0) {
  const d = new Date(Date.now() - 5 * 3600 * 1000 + desplazamientoDias * 86400000);
  return d.toISOString().slice(0, 10);
}

async function auditar(fecha) {
  const filas = await ejecutar('dbo.usp_Asistencia_AuditarCierreDia', { fecha: [sql.VarChar(10), fecha] });
  return filas[0];
}

async function asistencia({ usuario, query }) {
  return ejecutar('dbo.usp_Reporte_Asistencia', {
    solicitante_id: [sql.Int, usuario.usuario_id],
    area_id: [sql.Int, v.entero(query.area_id, 'area_id', { min: 1, opcional: true })],
    tipo_jornada: [sql.VarChar(10), v.enumeracion(query.tipo_jornada, 'tipo_jornada', ['FULL_TIME', 'SEMI_FULL', 'PART_TIME'], { opcional: true })],
    estado: [sql.VarChar(12), v.enumeracion(query.estado, 'estado', ['PUNTUAL', 'TARDANZA', 'FALTA', 'DESCANSO', 'JUSTIFICADO'], { opcional: true })],
    fecha_desde: [sql.VarChar(10), v.fecha(query.desde, 'desde', { opcional: true })],
    fecha_hasta: [sql.VarChar(10), v.fecha(query.hasta, 'hasta', { opcional: true })]
  });
}

async function indicadores({ usuario, query }) {
  const detalle = await ejecutar('dbo.usp_Reporte_Indicadores', {
    solicitante_id: [sql.Int, usuario.usuario_id],
    rol_objetivo: [sql.VarChar(25), v.enumeracion(query.rol_objetivo || 'ASESOR', 'rol_objetivo', ['ASESOR', 'SUPERVISOR'])],
    supervisor_id: [sql.Int, v.entero(query.supervisor_id, 'supervisor_id', { min: 1, opcional: true })],
    usuario_id: [sql.Int, v.entero(query.usuario_id, 'usuario_id', { min: 1, opcional: true })],
    fecha_desde: [sql.VarChar(10), v.fecha(query.desde, 'desde', { opcional: true })],
    fecha_hasta: [sql.VarChar(10), v.fecha(query.hasta, 'hasta', { opcional: true })]
  });
  const suma = campo => detalle.reduce((acc, f) => acc + (Number(f[campo]) || 0), 0);
  const registros = suma('registros');
  const justificados = suma('justificados');
  const base = registros - justificados;
  const kpis = {
    colaboradores: detalle.length,
    registros,
    puntuales: suma('puntuales'),
    tardanzas: suma('tardanzas'),
    faltas: suma('faltas'),
    justificados,
    minutos_tardanza: suma('minutos_tardanza'),
    permisos_aprobados: suma('permisos_aprobados')
  };
  kpis.porcentaje_puntualidad = base > 0 ? Math.round((kpis.puntuales / base) * 100) : 0;
  kpis.efectividad = base > 0 ? Math.round(((kpis.puntuales + kpis.tardanzas) / base) * 100) : 0;
  const h = Math.floor(kpis.minutos_tardanza / 60), m = kpis.minutos_tardanza % 60;
  kpis.tiempo_deuda = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return { kpis, detalle };
}

const handlerHttp = crearHandler('reportes', [
  {
    metodo: 'POST', ruta: 'auditoria', roles: ROLES_GESTION,
    fn: ({ body }) => auditar(v.fecha(body.fecha, 'fecha', { opcional: true }) || fechaLima())
  },
  { metodo: 'GET', ruta: 'asistencia', roles: ROLES_GESTION, fn: asistencia },
  { metodo: 'GET', ruta: 'indicadores', roles: ROLES_GESTION, fn: indicadores }
]);

exports.handler = async (event) => {
  // Invocación programada (EventBridge): audita el día anterior completo
  if (event && event.source === 'aws.events') {
    const resultado = await auditar(fechaLima(-1));
    console.log(JSON.stringify({ modulo: 'reportes', tarea: 'auditoria-programada', resultado }));
    return resultado;
  }
  return handlerHttp(event);
};
