'use strict';
/**
 * Acceso a datos: Amazon RDS for SQL Server mediante la librería mssql.
 * El pool se reutiliza entre invocaciones de la misma instancia de Lambda.
 * Toda operación se realiza por procedimientos almacenados (sin SQL dinámico),
 * lo que previene inyección SQL (OWASP A03).
 */
const sql = require('mssql');

let poolPromise = null;

function configuracion() {
  const requeridas = ['DB_SERVER', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  const faltantes = requeridas.filter(v => !process.env[v]);
  if (faltantes.length) throw new Error(`Variables de entorno faltantes: ${faltantes.join(', ')}`);
  return {
    server: process.env.DB_SERVER,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    connectionTimeout: 15000,
    requestTimeout: 15000,
    pool: { max: 2, min: 0, idleTimeoutMillis: 30000 },
    options: { encrypt: true, trustServerCertificate: true }
  };
}

function obtenerPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(configuracion()).connect().catch(err => {
      poolPromise = null; // permite reintentar en la siguiente invocación
      throw err;
    });
  }
  return poolPromise;
}

/**
 * Ejecuta un procedimiento almacenado.
 * @param {string} procedimiento  p.ej. 'dbo.usp_Asistencia_RegistrarIngreso'
 * @param {Object<string, [any, any]>} parametros  { nombre: [tipoMssql, valor] }
 * @returns {Promise<object[]>} primer result set
 */
async function ejecutar(procedimiento, parametros = {}) {
  const pool = await obtenerPool();
  const request = pool.request();
  for (const [nombre, [tipo, valor]] of Object.entries(parametros)) {
    request.input(nombre, tipo, valor === undefined || valor === '' ? null : valor);
  }
  const resultado = await request.execute(procedimiento);
  return resultado.recordset || [];
}

module.exports = { sql, ejecutar };
