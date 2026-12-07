# Bloque C · Permisos y justificaciones

**Responsable:** Camavilca Lope, Cayo Manuel  
**Historias de usuario:** HU-06, HU-07  
**Lambda:** `partner-permisos` (handler `permisos.handler`) · **Ruta base:** `/permisos`

## Endpoints

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| POST | `/permisos/solicitudes` | Token | Registra una solicitud de permiso |
| GET | `/permisos/mis-solicitudes` | Token | Solicitudes del propio colaborador |
| GET | `/permisos/bandeja` | Supervisor / Coordinador | Solicitudes pendientes del equipo gestionable |
| PUT | `/permisos/:id/evaluacion` | Supervisor / Coordinador | Aprueba o rechaza; al aprobar justifica las faltas |

## Procedimientos almacenados

- `dbo.usp_Permiso_Registrar`
- `dbo.usp_Permiso_ListarPorUsuario`
- `dbo.usp_Permiso_ListarGestionables`
- `dbo.usp_Permiso_Evaluar`

## Archivos principales

- `src/app/private/permisos/`
- `src/app/core/services/permiso.ts`
- `src/app/core/utils/errores.ts`
- `backend/lib/validacion.js`

## Validaciones y control de errores

- Evaluación jerárquica: solo se evalúan permisos del equipo gestionable (error 403 si no).
- No se evalúa dos veces la misma solicitud (error 409).
- Motivo obligatorio al rechazar.
- Al aprobar, las asistencias FALTA del rango pasan a JUSTIFICADA.

## Cómo probarlo

1. Iniciar sesión en la app (Amplify) o con `POST https://w69hf6czmc.execute-api.us-east-1.amazonaws.com/v1/auth/login`.
2. Enviar el token en la cabecera `Authorization: Bearer <token>`.
3. Llamar a los endpoints de la tabla con la URL base `https://w69hf6czmc.execute-api.us-east-1.amazonaws.com/v1`.
