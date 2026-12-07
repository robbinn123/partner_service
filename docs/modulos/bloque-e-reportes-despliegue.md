\## Endpoints



| Método | Ruta | Acceso | Descripción |

|---|---|---|---|

| POST | `/reportes/auditoria` | Supervisor / Coordinador | Cierre del día: marca FALTA o salida pendiente |

| GET | `/reportes/asistencia` | Supervisor / Coordinador | Reporte de asistencia filtrable |

| GET | `/reportes/indicadores` | Supervisor / Coordinador | Indicadores de puntualidad y ausentismo |



\## Procedimientos almacenados



\- `dbo.usp\_Asistencia\_AuditarCierreDia`

\- `dbo.usp\_Reporte\_Asistencia`

\- `dbo.usp\_Reporte\_Indicadores`



\## Archivos principales



\- `src/app/private/panel-rrhh/`

\- `src/app/core/services/reporte.ts`

\- `src/app/core/config/api.config.ts`

\- `backend/tests/pruebas.test.js`

\- `backend/empaquetar.ps1`

\- `backend/DESPLIEGUE\_AWS.md`

\- `amplify.yml`



\## Validaciones y control de errores



\- La auditoría también puede ejecutarse sola con EventBridge (`event.source = aws.events`).

\- Dependencias (`mssql`) en la Lambda Layer `partner-dependencias`, compartida por las 5 funciones.

\- Frontend estático publicado en AWS Amplify con regla de reescritura para rutas de Angular.

\- 16 pruebas automáticas con `node:test` (`npm test` en `backend`).



\## Cómo probarlo



1\. Iniciar sesión en la app (Amplify) o con `POST https://w69hf6czmc.execute-api.us-east-1.amazonaws.com/v1/auth/login`.

2\. Enviar el token en la cabecera `Authorization: Bearer <token>`.

3\. Llamar a los endpoints de la tabla con la URL base `https://w69hf6czmc.execute-api.us-east-1.amazonaws.com/v1`.

