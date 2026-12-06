'use strict';
/**
 * λ partner-auth  ->  API Gateway: /auth/{proxy+}
 * HU-01 Inicio de sesión (JWT)   POST /auth/login
 * HU-02 Registro de asesores     POST /auth/registro
 *       Catálogo de áreas        GET  /auth/areas
 *       Consulta RENIEC del DNI  GET  /auth/dni/:numero   (API Decolecta, autocompleta el registro)
 *       Perfil de la sesión      GET  /auth/me
 */
const { crearHandler } = require('./lib/router');
const { HttpError } = require('./lib/http');
const { sql, ejecutar } = require('./lib/db');
const v = require('./lib/validacion');
const password = require('./lib/password');
const jwt = require('./lib/jwt');

function sinHash(u) {
  const { password_hash, ...resto } = u;
  return resto;
}

async function login({ body }) {
  const correo = v.correo(body.correo);
  const clave = v.texto(body.password, 'password', { max: 64 });

  const filas = await ejecutar('dbo.usp_Usuario_ObtenerPorCorreo', { correo: [sql.NVarChar(120), correo] });
  const usuario = filas[0];
  // Siempre se calcula el hash (aunque el correo no exista) para no revelar qué cuentas existen
  const valido = await password.verificar(clave, usuario ? usuario.password_hash : null);
  if (!usuario || !valido) throw new HttpError(401, 'Correo o contraseña incorrectos.');

  const { token, expiraEn } = jwt.firmar({
    sub: String(usuario.usuario_id),
    rol: usuario.rol,
    nombres: usuario.nombres,
    apellidos: usuario.apellidos,
    correo: usuario.correo
  });
  return { token, tipo: 'Bearer', expira_en: expiraEn, usuario: sinHash(usuario) };
}

async function registro({ body }) {
  const datos = {
    dni: v.dni(body.dni),
    nombres: v.texto(body.nombres, 'nombres', { min: 2, max: 60 }),
    apellidos: v.texto(body.apellidos, 'apellidos', { min: 2, max: 60 }),
    correo: v.correo(body.correo),
    area_id: v.entero(body.area_id, 'area_id', { min: 1 }),
    tipo_jornada: v.enumeracion(body.tipo_jornada, 'tipo_jornada', ['FULL_TIME', 'SEMI_FULL', 'PART_TIME'])
  };
  if (body.acepto_ley_datos !== true) {
    v.falla('Debe aceptar la política de tratamiento de datos personales (Ley N.° 29733).');
  }
  if (!password.cumplePolitica(body.password)) {
    v.falla('La contraseña debe tener entre 8 y 64 caracteres e incluir letras y números.');
  }
  const hash = await password.hashear(body.password);

  const filas = await ejecutar('dbo.usp_Usuario_Registrar', {
    dni: [sql.Char(8), datos.dni],
    nombres: [sql.NVarChar(60), datos.nombres],
    apellidos: [sql.NVarChar(60), datos.apellidos],
    correo: [sql.NVarChar(120), datos.correo],
    password_hash: [sql.VarChar(200), hash],
    area_id: [sql.Int, datos.area_id],
    tipo_jornada: [sql.VarChar(10), datos.tipo_jornada],
    acepto_ley_datos: [sql.Bit, true]
  });
  return { mensaje: 'Asesor registrado correctamente.', usuario: filas[0] };
}

/**
 * HU-02: consulta de nombres en RENIEC mediante la API de Decolecta.
 * El token vive solo en la variable de entorno DECOLECTA_TOKEN (nunca en el frontend)
 * y se devuelven únicamente nombres y apellidos (minimización de datos, Ley 29733).
 */
async function consultarDni({ params }) {
  const numero = v.dni(params.numero);
  const token = process.env.DECOLECTA_TOKEN;
  if (!token) throw new HttpError(503, 'La consulta de DNI no está disponible. Complete sus datos manualmente.');

  const controlador = new AbortController();
  const limite = setTimeout(() => controlador.abort(), 6000);
  let respuesta;
  try {
    respuesta = await fetch(`https://api.decolecta.com/v1/reniec/dni?numero=${numero}`, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: controlador.signal
    });
  } catch {
    throw new HttpError(503, 'El servicio de RENIEC no respondió. Complete sus datos manualmente.');
  } finally {
    clearTimeout(limite);
  }

  if (respuesta.status === 400 || respuesta.status === 404 || respuesta.status === 422) {
    throw new HttpError(404, 'No se encontraron datos en RENIEC para el DNI ingresado.');
  }
  if (!respuesta.ok) {
    console.error(JSON.stringify({ nivel: 'ERROR', servicio: 'decolecta', status: respuesta.status }));
    throw new HttpError(503, 'La consulta de DNI no está disponible. Complete sus datos manualmente.');
  }

  const d = await respuesta.json();
  if (!d || !d.first_name) throw new HttpError(404, 'No se encontraron datos en RENIEC para el DNI ingresado.');
  return {
    dni: numero,
    nombres: d.first_name,
    apellidos: [d.first_last_name, d.second_last_name].filter(Boolean).join(' ')
  };
}

async function perfil({ usuario }) {
  const filas = await ejecutar('dbo.usp_Usuario_ObtenerPorId', { usuario_id: [sql.Int, usuario.usuario_id] });
  if (!filas[0]) throw new HttpError(401, 'La cuenta ya no está activa.');
  return filas[0];
}

exports.handler = crearHandler('auth', [
  { metodo: 'POST', ruta: 'login', publico: true, fn: login },
  { metodo: 'POST', ruta: 'registro', publico: true, status: 201, fn: registro },
  { metodo: 'GET', ruta: 'areas', publico: true, fn: () => ejecutar('dbo.usp_Area_Listar') },
  { metodo: 'GET', ruta: 'dni/:numero', publico: true, fn: consultarDni },
  { metodo: 'GET', ruta: 'me', fn: perfil }
]);
