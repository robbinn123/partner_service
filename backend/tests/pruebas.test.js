'use strict';
/**
 * Pruebas unitarias sin base de datos (node --test).
 * Se reemplaza lib/db.js por un doble de prueba que registra las llamadas.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

process.env.JWT_SECRET = 'clave-de-pruebas-con-mas-de-32-caracteres!!';
process.env.MODO_DEMO = 'true';

// ---- Doble de prueba de la capa de datos ----
const llamadas = [];
let respuestas = {};
const tipo = n => ({ tipo: n });
require.cache[path.resolve(__dirname, '../lib/db.js')] = {
  id: 'db', filename: 'db', loaded: true,
  exports: {
    sql: new Proxy({}, { get: (_, k) => (k === 'MAX' ? -1 : Object.assign((...a) => tipo(k), { tipo: k })) }),
    ejecutar: async (proc, params) => {
      llamadas.push({ proc, params });
      const r = respuestas[proc];
      if (r instanceof Error) throw r;
      return typeof r === 'function' ? r(params) : (r || []);
    }
  }
};

const jwt = require('../lib/jwt');
const password = require('../lib/password');
const auth = require('../auth');
const asistencia = require('../asistencia');
const permisos = require('../permisos');
const programacion = require('../programacion');
const reportes = require('../reportes');

const evento = (metodo, proxy, { body, token, query } = {}) => ({
  httpMethod: metodo,
  pathParameters: { proxy },
  headers: token ? { Authorization: `Bearer ${token}` } : {},
  queryStringParameters: query || null,
  body: body === undefined ? null : JSON.stringify(body)
});
const tokenDe = (id, rol) => jwt.firmar({ sub: String(id), rol, nombres: 'X', apellidos: 'Y', correo: 'x@y.pe' }).token;
const json = r => JSON.parse(r.body);

// Hash de la base de datos generado con Python (hashlib) para la clave 123456
const HASH_SEED = 'pbkdf2_sha256$600000$HlGA84Ol3PMa4jnlmZ+Oaw==$+dahnhlBrZOWMzMgdNDhvaHdlyDBSHfeTLZKPlB5VNs=';

test('PBKDF2: verifica hashes generados para los usuarios demo', async () => {
  assert.strictEqual(await password.verificar('123456', HASH_SEED), true);
  assert.strictEqual(await password.verificar('654321', HASH_SEED), false);
  assert.strictEqual(await password.verificar('123456', null), false); // hash ficticio
  const h = await password.hashear('Clave2026');
  assert.strictEqual(await password.verificar('Clave2026', h), true);
});

test('Política de contraseñas para nuevas cuentas', () => {
  assert.strictEqual(password.cumplePolitica('123456'), false);
  assert.strictEqual(password.cumplePolitica('abcdefgh'), false);
  assert.strictEqual(password.cumplePolitica('Partner2026'), true);
});

test('JWT: firma, verifica, rechaza manipulación y alg none', () => {
  const t = tokenDe(1, 'ASESOR');
  assert.strictEqual(jwt.verificar(t).rol, 'ASESOR');
  const [h, p, f] = t.split('.');
  const pAlterado = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64').toString()), rol: 'COORDINADOR_OPERACIONES' })).toString('base64url');
  assert.strictEqual(jwt.verificar(`${h}.${pAlterado}.${f}`), null);
  const none = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url');
  assert.strictEqual(jwt.verificar(`${none}.${p}.`), null);
  const vencido = jwt.firmar({ sub: '1', rol: 'ASESOR' }, -1).token;
  assert.strictEqual(jwt.verificar(vencido), null);
});

test('HU-01 login correcto devuelve token Bearer y no expone el hash', async () => {
  respuestas['dbo.usp_Usuario_ObtenerPorCorreo'] = [{ usuario_id: 1, rol: 'ASESOR', nombres: 'Robin', apellidos: 'Gutierrez', correo: 'robin.asesor@asiscorp.pe', password_hash: HASH_SEED }];
  const r = await auth.handler(evento('POST', 'login', { body: { correo: 'Robin.Asesor@asiscorp.pe', password: '123456' } }));
  assert.strictEqual(r.statusCode, 200);
  const b = json(r);
  assert.strictEqual(b.tipo, 'Bearer');
  assert.strictEqual(b.usuario.password_hash, undefined);
  assert.strictEqual(jwt.verificar(b.token).sub, '1');
  assert.strictEqual(r.headers['Access-Control-Allow-Origin'], '*');
});

test('HU-01 login incorrecto -> 401 con mensaje genérico', async () => {
  const r = await auth.handler(evento('POST', 'login', { body: { correo: 'robin.asesor@asiscorp.pe', password: 'malo' } }));
  assert.strictEqual(r.statusCode, 401);
  respuestas['dbo.usp_Usuario_ObtenerPorCorreo'] = [];
  const r2 = await auth.handler(evento('POST', 'login', { body: { correo: 'noexiste@asiscorp.pe', password: 'malo' } }));
  assert.strictEqual(json(r2).mensaje, json(r).mensaje);
});

test('HU-02 registro valida DNI, ley 29733 y contraseña; envía hash al SP', async () => {
  const base = { dni: '70000001', nombres: 'Ana', apellidos: 'Ríos', correo: 'ana@asiscorp.pe', password: 'Partner2026', area_id: 1, tipo_jornada: 'full_time', acepto_ley_datos: true };
  assert.strictEqual((await auth.handler(evento('POST', 'registro', { body: { ...base, dni: '123' } }))).statusCode, 400);
  assert.strictEqual((await auth.handler(evento('POST', 'registro', { body: { ...base, acepto_ley_datos: false } }))).statusCode, 400);
  assert.strictEqual((await auth.handler(evento('POST', 'registro', { body: { ...base, password: '123456' } }))).statusCode, 400);
  respuestas['dbo.usp_Usuario_Registrar'] = [{ usuario_id: 7 }];
  const r = await auth.handler(evento('POST', 'registro', { body: base }));
  assert.strictEqual(r.statusCode, 201);
  const ultima = llamadas.at(-1);
  assert.match(ultima.params.password_hash[1], /^pbkdf2_sha256\$600000\$/);
  assert.strictEqual(ultima.params.tipo_jornada[1], 'FULL_TIME');
});

test('Error de negocio del SP (THROW 51003) -> HTTP 409', async () => {
  const e = new Error('El DNI ingresado ya se encuentra registrado.'); e.number = 51003;
  respuestas['dbo.usp_Usuario_Registrar'] = e;
  const r = await auth.handler(evento('POST', 'registro', { body: { dni: '70000001', nombres: 'Ana', apellidos: 'Ríos', correo: 'ana@asiscorp.pe', password: 'Partner2026', area_id: 1, tipo_jornada: 'FULL_TIME', acepto_ley_datos: true } }));
  assert.strictEqual(r.statusCode, 409);
  assert.match(json(r).mensaje, /DNI/);
});

test('Error inesperado -> 500 sin filtrar detalles internos', async () => {
  respuestas['dbo.usp_Area_Listar'] = new Error('Login failed for user admin at 10.0.0.1');
  const r = await auth.handler(evento('GET', 'areas'));
  assert.strictEqual(r.statusCode, 500);
  assert.doesNotMatch(r.body, /10\.0\.0\.1/);
});

test('Rutas protegidas exigen Bearer JWT (401) y respetan roles (403)', async () => {
  assert.strictEqual((await asistencia.handler(evento('GET', 'historial'))).statusCode, 401);
  assert.strictEqual((await asistencia.handler(evento('GET', 'historial', { token: 'abc.def.ghi' }))).statusCode, 401);
  assert.strictEqual((await permisos.handler(evento('GET', 'bandeja', { token: tokenDe(1, 'ASESOR') }))).statusCode, 403);
  assert.strictEqual((await reportes.handler(evento('GET', 'indicadores', { token: tokenDe(1, 'ASESOR') }))).statusCode, 403);
  assert.strictEqual((await auth.handler(evento('GET', 'no-existe'))).statusCode, 404);
});

test('CORS: OPTIONS responde 204 sin autenticación', async () => {
  const r = await permisos.handler(evento('OPTIONS', 'bandeja'));
  assert.strictEqual(r.statusCode, 204);
  assert.match(r.headers['Access-Control-Allow-Headers'], /Authorization/);
});

test('HU-03 marcación usa el usuario del token y valida la hora simulada', async () => {
  respuestas['dbo.usp_Asistencia_RegistrarIngreso'] = p => [{ usuario_id: p.usuario_id[1], hora_ingreso: p.hora[1], estado: 'TARDANZA' }];
  const r = await asistencia.handler(evento('POST', 'ingreso', { token: tokenDe(4, 'ASESOR'), body: { hora: '14:12', usuario_id: 99 } }));
  assert.strictEqual(r.statusCode, 201);
  assert.strictEqual(json(r).usuario_id, 4); // ignora usuario_id enviado en el cuerpo
  assert.strictEqual(json(r).hora_ingreso, '14:12:00');
  assert.strictEqual((await asistencia.handler(evento('POST', 'ingreso', { token: tokenDe(4, 'ASESOR'), body: { hora: '25:00' } }))).statusCode, 400);
});

test('HU-07 rechazo sin observación -> 400 antes de llegar a la BD', async () => {
  const n = llamadas.length;
  const r = await permisos.handler(evento('PUT', '5/evaluacion', { token: tokenDe(2, 'SUPERVISOR'), body: { estado: 'RECHAZADO' } }));
  assert.strictEqual(r.statusCode, 400);
  assert.strictEqual(llamadas.length, n);
  respuestas['dbo.usp_Permiso_Evaluar'] = [{ permiso_id: 5, estado: 'APROBADO' }];
  const ok = await permisos.handler(evento('PUT', '5/evaluacion', { token: tokenDe(2, 'SUPERVISOR'), body: { estado: 'aprobado' } }));
  assert.strictEqual(ok.statusCode, 200);
  assert.strictEqual(llamadas.at(-1).params.permiso_id[1], 5);
});

test('HU-09 parser CSV: separador ; o , , fechas de Excel y encabezado', () => {
  const filas = programacion._parsearCsv('﻿dni;inicio_semana;rango_id;dia_descanso\r\n72345678;7/12/2026;1;7\r\n\r\n74561238;2026-12-07;2;7');
  assert.strictEqual(filas.length, 2);
  assert.strictEqual(filas[0].inicio_semana, '2026-12-07');
  assert.strictEqual(filas[1].fila, 4);
  assert.throws(() => programacion._parsearCsv('dni,fecha\n1,2'), /Faltan columnas/);
  assert.throws(() => programacion._parsearCsv('dni,inicio_semana,rango_id,dia_descanso\n'), /solo contiene encabezados/);
});

test('HU-11 indicadores calcula totales, efectividad y deuda horaria', async () => {
  respuestas['dbo.usp_Reporte_Indicadores'] = [
    { registros: 10, puntuales: 6, tardanzas: 2, faltas: 1, justificados: 1, minutos_tardanza: 75, permisos_aprobados: 1 },
    { registros: 5, puntuales: 5, tardanzas: 0, faltas: 0, justificados: 0, minutos_tardanza: 0, permisos_aprobados: 0 }
  ];
  const r = await reportes.handler(evento('GET', 'indicadores', { token: tokenDe(3, 'COORDINADOR_OPERACIONES') }));
  const { kpis } = json(r);
  assert.strictEqual(kpis.registros, 15);
  assert.strictEqual(kpis.tiempo_deuda, '01:15');
  assert.strictEqual(kpis.efectividad, 93); // (11+2)/14
  assert.strictEqual(kpis.porcentaje_puntualidad, 79);
});

test('HU-05 auditoría programada por EventBridge', async () => {
  respuestas['dbo.usp_Asistencia_AuditarCierreDia'] = p => [{ fecha_auditada: p.fecha[1] }];
  const r = await reportes.handler({ source: 'aws.events' });
  assert.match(r.fecha_auditada, /^\d{4}-\d{2}-\d{2}$/);
});

test('HU-02 consulta RENIEC (Decolecta): token del servidor y solo nombres', async () => {
  process.env.DECOLECTA_TOKEN = 'token-de-prueba';
  const original = global.fetch;
  let cabecera = null;
  global.fetch = async (url, opciones) => {
    cabecera = opciones.headers.Authorization;
    if (url.endsWith('=00000000')) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ first_name: 'ANA MARIA', first_last_name: 'RIOS', second_last_name: 'PAZ', full_name: 'RIOS PAZ ANA MARIA', document_number: '70000001' }) };
  };
  try {
    const r = await auth.handler(evento('GET', 'dni/70000001'));
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(json(r), { dni: '70000001', nombres: 'ANA MARIA', apellidos: 'RIOS PAZ' });
    assert.strictEqual(cabecera, 'Bearer token-de-prueba');
    assert.strictEqual((await auth.handler(evento('GET', 'dni/00000000'))).statusCode, 404);
    assert.strictEqual((await auth.handler(evento('GET', 'dni/123'))).statusCode, 400);
  } finally {
    global.fetch = original;
  }
});
