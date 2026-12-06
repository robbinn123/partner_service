'use strict';
/**
 * λ partner-programacion  ->  API Gateway: /programacion/{proxy+}
 *       Catálogo de turnos           GET  /programacion/rangos
 *       Colaboradores gestionables   GET  /programacion/colaboradores
 *       Programación del equipo      GET  /programacion/equipo?inicio_semana=
 * HU-08 Asignación individual        PUT  /programacion/asignacion
 * HU-09 Plantilla CSV prellenada     GET  /programacion/plantilla?inicio_semana=
 *       Carga masiva CSV             POST /programacion/carga-masiva   { "csv": "<contenido>" }
 */
const { crearHandler, ROLES_GESTION } = require('./lib/router');
const { HttpError } = require('./lib/http');
const { sql, ejecutar } = require('./lib/db');
const v = require('./lib/validacion');

const COLUMNAS = ['dni', 'inicio_semana', 'rango_id', 'dia_descanso'];
const MAX_FILAS = 500;

/** Acepta AAAA-MM-DD o DD/MM/AAAA (formato con el que Excel guarda los CSV en Perú). */
function normalizarFecha(texto) {
  const t = String(texto || '').trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t;
}

/** Convierte el texto CSV a filas { fila, dni, inicio_semana, rango_id, dia_descanso }. */
function parsearCsv(contenido) {
  if (typeof contenido !== 'string' || !contenido.trim()) throw new HttpError(400, 'El archivo CSV está vacío.');
  if (contenido.length > 200000) throw new HttpError(400, 'El archivo CSV supera el tamaño máximo permitido (200 KB).');

  const lineas = contenido.replace(/^﻿/, '').split(/\r?\n/);
  const encabezado = lineas[0] || '';
  const separador = encabezado.includes(';') ? ';' : ',';
  const columnas = encabezado.split(separador).map(c => c.trim().toLowerCase());
  const faltantes = COLUMNAS.filter(c => !columnas.includes(c));
  if (faltantes.length) {
    throw new HttpError(400, `Encabezado inválido. Faltan columnas: ${faltantes.join(', ')}. Use: ${COLUMNAS.join(separador)}`);
  }

  const filas = [];
  for (let i = 1; i < lineas.length; i++) {
    if (!lineas[i].trim()) continue;
    const celdas = lineas[i].split(separador).map(c => c.trim());
    const valor = nombre => celdas[columnas.indexOf(nombre)] ?? '';
    filas.push({
      fila: i + 1,
      dni: valor('dni'),
      inicio_semana: normalizarFecha(valor('inicio_semana')),
      rango_id: valor('rango_id'),
      dia_descanso: valor('dia_descanso')
    });
  }
  if (!filas.length) throw new HttpError(400, 'El archivo CSV solo contiene encabezados.');
  if (filas.length > MAX_FILAS) throw new HttpError(400, `Máximo ${MAX_FILAS} filas por carga.`);
  return filas;
}

async function asignar({ usuario, body }) {
  const filas = await ejecutar('dbo.usp_Programacion_Asignar', {
    solicitante_id: [sql.Int, usuario.usuario_id],
    usuario_id: [sql.Int, v.entero(body.usuario_id, 'usuario_id', { min: 1 })],
    rango_id: [sql.Int, v.entero(body.rango_id, 'rango_id', { min: 1 })],
    fecha_inicio_semana: [sql.VarChar(10), v.fecha(body.fecha_inicio_semana, 'fecha_inicio_semana')],
    dia_descanso: [sql.TinyInt, v.entero(body.dia_descanso, 'dia_descanso', { min: 1, max: 7 })]
  });
  const p = filas[0];
  return {
    mensaje: p && p.accion === 'ACTUALIZA_PROGRAMACION'
      ? 'Programación semanal actualizada correctamente.'
      : 'Programación semanal asignada correctamente.',
    programacion: p
  };
}

async function plantilla({ usuario, query }) {
  const inicio = v.fecha(query.inicio_semana, 'inicio_semana');
  const filas = await ejecutar('dbo.usp_Programacion_PlantillaEquipo', {
    solicitante_id: [sql.Int, usuario.usuario_id],
    fecha_inicio_semana: [sql.VarChar(10), inicio]
  });
  const csv = [COLUMNAS.join(','), ...filas.map(f => [f.dni, f.inicio_semana, f.rango_id, f.dia_descanso].join(','))].join('\n');
  return { nombre_archivo: 'plantilla_programacion_semanal.csv', csv, filas };
}

async function cargaMasiva({ usuario, body }) {
  const filas = parsearCsv(body.csv);
  const resultado = await ejecutar('dbo.usp_Programacion_CargaMasiva', {
    solicitante_id: [sql.Int, usuario.usuario_id],
    filas_json: [sql.NVarChar(sql.MAX), JSON.stringify(filas)]
  });
  const aplicadas = resultado.filter(r => r.resultado === 'OK').length;
  return {
    mensaje: `Carga masiva completada: ${aplicadas} turnos asignados, ${resultado.length - aplicadas} filas con observaciones.`,
    aplicadas,
    con_error: resultado.length - aplicadas,
    detalle: resultado
  };
}

exports.handler = crearHandler('programacion', [
  { metodo: 'GET', ruta: 'rangos', fn: () => ejecutar('dbo.usp_RangoHorario_Listar') },
  {
    metodo: 'GET', ruta: 'colaboradores', roles: ROLES_GESTION,
    fn: ({ usuario }) => ejecutar('dbo.usp_Usuario_ListarGestionables', { solicitante_id: [sql.Int, usuario.usuario_id] })
  },
  {
    metodo: 'GET', ruta: 'equipo', roles: ROLES_GESTION,
    fn: ({ usuario, query }) => ejecutar('dbo.usp_Programacion_ListarEquipo', {
      solicitante_id: [sql.Int, usuario.usuario_id],
      fecha_inicio_semana: [sql.VarChar(10), v.fecha(query.inicio_semana, 'inicio_semana', { opcional: true })]
    })
  },
  { metodo: 'PUT', ruta: 'asignacion', roles: ROLES_GESTION, fn: asignar },
  { metodo: 'GET', ruta: 'plantilla', roles: ROLES_GESTION, fn: plantilla },
  { metodo: 'POST', ruta: 'carga-masiva', roles: ROLES_GESTION, fn: cargaMasiva }
]);

exports._parsearCsv = parsearCsv; // expuesto para pruebas unitarias
