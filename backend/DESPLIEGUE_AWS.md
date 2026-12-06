# PartnerService: despliegue del backend en AWS Academy Learner Lab

Arquitectura: **Angular (AWS Amplify)** → **API Gateway REST** → **5 funciones Lambda (Node.js) + 1 Lambda Layer** → **RDS SQL Server Express**.
Tiempo estimado: 40 a 60 minutos. Región: **us-east-1 (N. Virginia)**.

---

## 0. Requisitos previos

- La base de datos ya creada en RDS (según el manual del curso) y el script `PartnerServiceDB_script.sql` (carpeta `database/`) ejecutado sin errores en SSMS.
- Node.js 20 o superior instalado en su computadora (`node -v`).
- Anotar: **endpoint de RDS**, **usuario maestro** (admin) y **contraseña**.

> Si el laboratorio se cerró, al volver a iniciarlo revisen en RDS que la instancia esté en estado **Available** (si dice *Stopped*, `Actions → Start`).

---

## 1. Empaquetar el código

En la carpeta `backend`:

- **Windows (PowerShell):** `.\empaquetar.ps1`
  (si sale error de permisos: `Set-ExecutionPolicy -Scope Process Bypass` y repetir)
- **macOS / Linux:** `./empaquetar.sh`

Resultado, **dos archivos**:

| Archivo | Qué contiene | Dónde va |
|---|---|---|
| `partner-layer.zip` (≈ 4 MB) | `nodejs/node_modules/` con la librería `mssql` | **Lambda Layer** `partner-dependencias`, compartida por las 5 funciones |
| `partner-api.zip` (≈ 40 KB) | handlers (`auth.js`, `asistencia.js`…) y `lib/` | El **código** de cada una de las 5 funciones (el mismo zip; solo cambia el *Handler*) |

Separar las dependencias en una capa evita repetir `node_modules` en cada función, permite ver y editar el código en la consola y actualizar la librería en un solo lugar.

---

## 1-B. Crear la Lambda Layer (una sola vez)

1. **Lambda → Capas → Crear una capa**.
2. **Nombre:** `partner-dependencias` · **Descripción:** `mssql para PartnerService`.
3. **Cargar un archivo .zip** → `partner-layer.zip`.
4. **Arquitecturas compatibles:** `arm64` y `x86_64`.
5. **Tiempos de ejecución compatibles:** Node.js 26.x (y 24.x / 22.x si aparecen).
6. **Crear** → anotar el **ARN de la versión** (termina en `:1`).

Para conectarla a cada función: pestaña **Código** → al final, **Capas → Agregar una capa → Capas personalizadas → `partner-dependencias`, versión 1 → Agregar**.

**Atajo con CloudShell** (sube `partner-layer.zip` y `partner-api.zip` con *Acciones → Cargar archivo*): crea la capa, sube el código y conecta la capa a las 5 funciones en un solo paso:

```bash
LAYER_ARN=$(aws lambda publish-layer-version --layer-name partner-dependencias \
  --description "mssql para PartnerService" --zip-file fileb://partner-layer.zip \
  --compatible-architectures arm64 x86_64 --query LayerVersionArn --output text)
echo "Capa: $LAYER_ARN"
for f in auth asistencia permisos programacion reportes; do
  aws lambda update-function-code --function-name partner-$f --zip-file fileb://partner-api.zip --query LastUpdateStatus --output text
  aws lambda wait function-updated --function-name partner-$f
  aws lambda update-function-configuration --function-name partner-$f --layers "$LAYER_ARN" \
    --query '[FunctionName,Layers[0].Arn]' --output text
  aws lambda wait function-updated --function-name partner-$f
done
```

---

## 2. Crear las 5 funciones Lambda

Consola → **Lambda → Functions → Create function → Author from scratch**:

| Function name | Handler | Integrante responsable | HU |
|---|---|---|---|
| `partner-auth` | `auth.handler` | _(completar)_ | HU-01, HU-02 |
| `partner-asistencia` | `asistencia.handler` | _(completar)_ | HU-03, HU-04 |
| `partner-permisos` | `permisos.handler` | _(completar)_ | HU-06, HU-07 |
| `partner-programacion` | `programacion.handler` | _(completar)_ | HU-08, HU-09 |
| `partner-reportes` | `reportes.handler` | _(completar)_ | HU-05, HU-10, HU-11 |

Para **cada** función:

1. **Runtime:** `Node.js 22.x` (o 20.x) · **Architecture:** `x86_64`
2. **Permissions → Change default execution role → Use an existing role → `LabRole`** → *Create function*.
3. Pestaña **Code → Upload from → .zip file** → seleccionar `partner-api.zip` → *Save*. Luego **Capas → Agregar una capa → `partner-dependencias`** (sección 1-B).
4. **Code → Runtime settings → Edit → Handler**: el de la tabla (p. ej. `auth.handler`) → *Save*.
5. **Configuration → General configuration → Edit**: Memory **512 MB**, Timeout **30 sec** → *Save*.
6. **Configuration → Environment variables → Edit**: agregar (iguales en las 5 funciones):

| Key | Value |
|---|---|
| `DB_SERVER` | endpoint de RDS, p. ej. `partnerdb.xxxxxxxx.us-east-1.rds.amazonaws.com` |
| `DB_NAME` | `PartnerServiceDB` |
| `DB_USER` | `admin` |
| `DB_PASSWORD` | contraseña maestra de RDS |
| `JWT_SECRET` | una frase larga **idéntica en las 5** (mín. 32 caracteres), p. ej. `PartnerService-UPC-2026-clave-jwt-grupo-ultra-secreta` |
| `JWT_EXPIRES_MIN` | `480` |
| `CORS_ORIGIN` | `http://localhost:4200,https://main.XXXX.amplifyapp.com` (su dominio de Amplify) |
| `MODO_DEMO` | `true` (permite simular la hora de marcación en la exposición) |
| `DECOLECTA_TOKEN` | token de api.decolecta.com (solo en `partner-auth`; autocompleta nombres por DNI en el registro) |

### Prueba rápida dentro de Lambda (partner-auth)

Pestaña **Test → Create new event** → pegar y ejecutar:

```json
{
  "httpMethod": "POST",
  "pathParameters": { "proxy": "login" },
  "headers": {},
  "body": "{\"correo\":\"robin.asesor@asiscorp.pe\",\"password\":\"123456\"}"
}
```

Debe responder `"statusCode": 200` con un `token`. Si responde 500, revisen **Monitor → View CloudWatch logs** (ver sección 6).

---

## 3. Crear la API REST en API Gateway

1. **API Gateway → Create API → REST API → Build** → *New API*, nombre `partner-service-api`, tipo **Regional** → *Create API*.
2. Para cada módulo (`auth`, `asistencia`, `permisos`, `programacion`, `reportes`):
   1. Con `/` seleccionado → **Create resource** → Resource name: `auth` → *Create resource*. (No marcar CORS: lo resuelve la Lambda.)
   2. Con `/auth` seleccionado → **Create resource** → activar **Proxy resource** → Resource name: `{proxy+}` → *Create resource*.
   3. Seleccionar el método **ANY** creado bajo `/auth/{proxy+}` → **Edit integration**:
      - Integration type: **Lambda function**
      - **Lambda proxy integration: ON**
      - Lambda function: `partner-auth` → *Save* (aceptar el permiso de invocación).
3. Repetir para los 5 módulos con su función correspondiente.
4. **Deploy API** → *New stage* → nombre `v1` → *Deploy*.
5. Copiar la **Invoke URL**, p. ej. `https://abc123.execute-api.us-east-1.amazonaws.com/v1`.
6. (Recomendado, control de seguridad) **Stages → v1 → Edit → Throttling**: Rate `50`, Burst `100`.
7. (Recomendado) **Gateway responses → Default 4XX y Default 5XX → Edit → Response headers**: `Access-Control-Allow-Origin` = `'*'`, para que los errores del propio API Gateway no aparezcan como error de CORS en el navegador.

> Cada vez que se cambie algo en API Gateway hay que volver a hacer **Deploy API** al stage `v1`.

---

## 4. Probar la API (Postman o terminal)

```bash
# 1) Login (HU-01)
curl -X POST "$API/auth/login" -H "Content-Type: application/json" \
     -d '{"correo":"laura.supervisor@asiscorp.pe","password":"123456"}'

# 2) Usar el token devuelto
curl "$API/permisos/bandeja?estado=PENDIENTE" -H "Authorization: Bearer <TOKEN>"
```

### Catálogo de endpoints

| Método | Ruta | Rol | HU | Procedimiento almacenado |
|---|---|---|---|---|
| POST | `/auth/login` | Público | HU-01 | `usp_Usuario_ObtenerPorCorreo` |
| POST | `/auth/registro` | Público | HU-02 | `usp_Usuario_Registrar` |
| GET | `/auth/areas` | Público | HU-02 | `usp_Area_Listar` |
| GET | `/auth/dni/{numero}` | Público | HU-02 | API externa Decolecta (RENIEC) |
| GET | `/auth/me` | Autenticado | HU-01 | `usp_Usuario_ObtenerPorId` |
| GET | `/asistencia/turno?fecha=` | Autenticado | HU-03 | `usp_Programacion_ObtenerVigente` |
| GET | `/asistencia/hoy?fecha=` | Autenticado | HU-03 | `usp_Asistencia_ObtenerDelDia` |
| POST | `/asistencia/ingreso` | Autenticado | HU-03 | `usp_Asistencia_RegistrarIngreso` |
| POST | `/asistencia/salida` | Autenticado | HU-03 | `usp_Asistencia_RegistrarSalida` |
| GET | `/asistencia/historial?desde=&hasta=` | Autenticado | HU-04 | `usp_Asistencia_ListarPorUsuario` |
| POST | `/reportes/auditoria` | Supervisor / Coordinador | HU-05 | `usp_Asistencia_AuditarCierreDia` |
| POST | `/permisos/solicitudes` | Autenticado | HU-06 | `usp_Permiso_Registrar` |
| GET | `/permisos/mis-solicitudes` | Autenticado | HU-06 | `usp_Permiso_ListarPorUsuario` |
| GET | `/permisos/bandeja?estado=` | Supervisor / Coordinador | HU-07 | `usp_Permiso_ListarGestionables` |
| PUT | `/permisos/{id}/evaluacion` | Supervisor / Coordinador | HU-07 | `usp_Permiso_Evaluar` |
| GET | `/programacion/rangos` | Autenticado | HU-08 | `usp_RangoHorario_Listar` |
| GET | `/programacion/colaboradores` | Supervisor / Coordinador | HU-08 | `usp_Usuario_ListarGestionables` |
| GET | `/programacion/equipo?inicio_semana=` | Supervisor / Coordinador | HU-08 | `usp_Programacion_ListarEquipo` |
| PUT | `/programacion/asignacion` | Supervisor / Coordinador | HU-08 | `usp_Programacion_Asignar` |
| GET | `/programacion/plantilla?inicio_semana=` | Supervisor / Coordinador | HU-09 | `usp_Programacion_PlantillaEquipo` |
| POST | `/programacion/carga-masiva` | Supervisor / Coordinador | HU-09 | `usp_Programacion_CargaMasiva` |
| GET | `/reportes/asistencia?area_id=&tipo_jornada=&estado=&desde=&hasta=` | Supervisor / Coordinador | HU-10 | `usp_Reporte_Asistencia` |
| GET | `/reportes/indicadores?rol_objetivo=&supervisor_id=&usuario_id=&desde=&hasta=` | Supervisor / Coordinador | HU-11 | `usp_Reporte_Indicadores` |

Códigos HTTP: `200/201` éxito · `400` validación · `401` sin sesión o token vencido · `403` rol o equipo no autorizado · `404` no encontrado · `409` duplicado · `500` error interno (detalle solo en CloudWatch).

---

## 5. (Opcional) Auditoría automática diaria con EventBridge (HU-05)

**Amazon EventBridge → Rules → Create rule** → *Schedule* → expresión cron `cron(0 6 * * ? *)` (01:00 hora de Lima) → Target: Lambda `partner-reportes`. La función detecta el evento programado y audita el día anterior. Si el Learner Lab no permite crear la regla, la auditoría se ejecuta igual cada vez que un supervisor abre el panel.

---

## 6. Errores frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| `Cannot find module 'mssql'` | La función no tiene la capa, o la capa no tiene `nodejs/` en su raíz | Agregar la capa `partner-dependencias` (1-B) y regenerarla con `empaquetar.ps1` |
| `Cannot find module 'auth'` | zip del código mal armado | Regenerar `partner-api.zip` con `empaquetar.ps1` |
| `Handler 'handler' missing` / 502 | Handler mal escrito | Revisar *Runtime settings* (`auth.handler`, etc.) |
| `Task timed out` | RDS detenida o Security Group cerrado | Iniciar RDS; regla de entrada TCP 1433 en el SG |
| `Login failed for user` | Credenciales | Revisar `DB_USER` / `DB_PASSWORD` |
| 500 con `JWT_SECRET no configurado` | Variable faltante o corta | Agregar `JWT_SECRET` de 32+ caracteres en las 5 funciones |
| 401 en todo después del login | `JWT_SECRET` distinto entre funciones | Usar exactamente el mismo valor en las 5 |
| Error de CORS en el navegador | Origen no permitido | Agregar el dominio exacto en `CORS_ORIGIN` (sin `/` al final) |
| `Missing Authentication Token` | Ruta inexistente o API sin desplegar | Revisar ruta y hacer *Deploy API* |

Logs: **Lambda → Monitor → View CloudWatch logs**. Cada petición registra módulo, ruta, código HTTP y duración.

---

## 7. Publicar el frontend en AWS Amplify

1. Verificar que `src/app/core/config/api.config.ts` tenga la Invoke URL de la etapa `v1`.
2. En la carpeta raíz `partner_service_TB2` (no en `backend`): `npm run build`. Se genera `dist\partner_service\browser` con `index.html`.
3. Crear el zip del sitio: abrir `dist\partner_service\browser`, seleccionar **todos los archivos que están dentro** (Ctrl + A) → clic derecho → **Enviar a → Carpeta comprimida (en zip)** → `frontend-amplify.zip`. Así `index.html` queda en la raíz del zip.
4. **AWS Amplify → Crear nueva aplicación → Implementar sin Git → Siguiente**.
5. **Nombre de la aplicación:** `partner-service` · **Nombre de la rama:** `main` · **Método:** arrastrar y soltar → `frontend-amplify.zip` → **Guardar e implementar**.
6. **Hosting → Reescrituras y redireccionamientos → Administrar → Agregar regla** (para que Angular maneje las rutas):
   - Dirección de origen: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`
   - Dirección de destino: `/index.html` · Tipo: **200 (Reescribir)** → **Guardar**.
7. Abrir el **dominio** que muestra Amplify (`https://main.xxxxxxxx.amplifyapp.com`) e iniciar sesión.

Para publicar una nueva versión: repetir los pasos 2 y 3 y, en la rama `main`, **Implementar actualizaciones** con el zip nuevo.

---

## 8. Pruebas unitarias del backend

```bash
npm test        # 16 pruebas con node:test (no requieren base de datos)
```
