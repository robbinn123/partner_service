# Bloque D · Base de datos y programación horaria
**Responsable:** Velásquez Allende, Roberto Aarón  
**Historias de usuario:** HU-08, HU-09  
const sql=require('mssql');
const {parse}=require('csv-parse/sync');
const {response}=require('./lib/http');
const {route}=require('./lib/router');
let pool;
const db=async()=>pool ||= await sql.connect(process.env.SQL_CONNECTION_STRING);
const date=s=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s||'');const iso=m?`${m[3]}-${m[2]}-${m[1]}`:s;const d=new Date(iso);if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||'')||isNaN(d)||d.toISOString().slice(0,10)!==iso||d.getUTCDay()!==1)throw Error('Semana invalida: debe iniciar en lunes');return iso;};
const id=v=>{if(!/^\d+$/.test(String(v))||!Number.isSafeInteger(Number(v))||Number(v)<1||Number(v)>2147483647)throw Error('Identificador invalido');return Number(v);};
exports.handler=async e=>{
 const c=e.requestContext?.authorizer?.jwt?.claims || e.requestContext?.authorizer?.claims;
 if(!c)return response(401,{error:'No autorizado'});
 const key=route(e);
 if(key!=='GET /programacion/rangos'&&!['Supervisor','Coordinador'].includes(c.rol))return response(403,{error:'Acceso denegado'});
 try{
 const r=(await db()).request(); const run=async name=>(await r.execute('dbo.usp_'+name)).recordset;
 if(key==='GET /programacion/rangos')return response(200,await run('RangoHorario_Listar'));
 r.input('GestorId',sql.Int,id(c.usuarioId));
 const q=e.queryStringParameters||{}; const b=e.body?JSON.parse(e.isBase64Encoded?Buffer.from(e.body,'base64').toString():e.body):{};
 switch(key){
 case 'GET /programacion/colaboradores':return response(200,await run('Usuario_ListarGestionables'));
 case 'GET /programacion/equipo':case 'GET /programacion/plantilla':{
 r.input('Semana',sql.Date,date(q.semana));const plantilla=key.endsWith('plantilla');const rows=await run(plantilla?'Programacion_PlantillaEquipo':'Programacion_ListarEquipo');
 if(!plantilla)return response(200,rows);
 return response(200,'usuarioId;semana;rangoId\n'+rows.map(x=>`${x.UsuarioId};${q.semana};${x.RangoId??''}`).join('\n'),'text/csv');}
 case 'PUT /programacion/asignacion':{
 r.input('UsuarioId',sql.Int,id(b.usuarioId)).input('Semana',sql.Date,date(b.semana)).input('RangoId',sql.Int,id(b.rangoId));const errors=await run('Programacion_Asignar');return response(errors.length?400:200,{errors});}
 case 'POST /programacion/carga-masiva':{
 if(typeof b.csv!=='string'||b.csv.length>1000000)return response(400,{error:'CSV invalido'});
 const rows=parse(b.csv,{columns:true,bom:true,trim:true,delimiter:b.csv.split(/\r?\n/)[0].includes(';')?';':','});const errors=[];const datos=[];
 rows.forEach((x,i)=>{try{datos.push({usuarioId:id(x.usuarioId),semana:date(x.semana),rangoId:id(x.rangoId)});}catch(err){errors.push({Fila:i+2,Error:err.message});}});
 if(errors.length||!datos.length)return response(400,{errors,error:!datos.length?'Sin filas validas':undefined});
 r.input('Datos',sql.NVarChar(sql.MAX),JSON.stringify(datos));const result=await run('Programacion_CargaMasiva');return response(result.length?400:200,{errors:result});}
 default:return response(404,{error:'Ruta no encontrada'});
 }
 }catch(err){if(err.code==='EREQUEST'||err.code==='ESOCKET'||err.code==='ELOGIN'||err.code==='ETIMEOUT'){console.error(err);return response(500,{error:'Error de base de datos'});}return response(400,{error:'Solicitud invalida'});}
};
