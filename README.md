# PartnerService: sistema web de control de asistencia y gestión operativa

Proyecto del curso **Desarrollo para Entorno Web (1FIS0211), UPC EPE**, trabajo final (TB2).

Aplicación web para Partner Service (BPO / call center) que centraliza la programación semanal de turnos, la marcación de ingreso y salida, las justificaciones y permisos, y los reportes e indicadores de asistencia, con tres perfiles: **Asesor**, **Supervisor** y **Coordinador de Operaciones**.

## Arquitectura

```
Angular 22 + Bootstrap 5 (AWS Amplify Hosting)
        │  HTTPS + Authorization: Bearer <JWT>
        ▼
Amazon API Gateway (REST, stage v1, https://w69hf6czmc.execute-api.us-east-1.amazonaws.com/v1): /auth  /asistencia  /permisos  /programacion  /reportes
        │  Lambda proxy integration
        ▼
AWS Lambda (Node.js 26): partner-auth · partner-asistencia · partner-permisos · partner-programacion · partner-reportes
        │  + Lambda Layer partner-dependencias (node_modules: mssql), compartida por las 5
        │  mssql (TLS) · solo procedimientos almacenados
        ▼
Amazon RDS for SQL Server 2019 Express: PartnerServiceDB (7 tablas, 22 procedimientos almacenados)
```

| Carpeta | Contenido |
|---|---|
| `src/` | Frontend Angular (componentes standalone, servicios HttpClient, interceptor JWT, guards por rol) |
| `backend/` | Backend serverless: 5 handlers Lambda + `lib/` (router, JWT, PBKDF2, validaciones, acceso a datos) + pruebas. `empaquetar.ps1` genera `partner-layer.zip` (Lambda Layer) y `partner-api.zip` (código) |
| `database/` | Script SQL Server: tablas, funciones, procedimientos almacenados y datos de prueba |

Integración externa: **API Decolecta (RENIEC)** para autocompletar nombres por DNI en el registro (HU-02). El token se configura solo como variable de entorno `DECOLECTA_TOKEN` de la Lambda `partner-auth`.

## Puesta en marcha

1. **Base de datos:** ejecutar `database/PartnerServiceDB_script.sql` en la instancia RDS (SSMS o DBeaver).
2. **Backend:** seguir `backend/DESPLIEGUE_AWS.md` (empaquetar, crear la Lambda Layer, las 5 Lambdas y la API REST).
3. **Frontend:**
   - Colocar la Invoke URL de API Gateway en `src/app/core/config/api.config.ts`.
   - `npm install` y luego `npm start`, y abrir `http://localhost:4200`.
   - Producción: `npm run build` genera `dist/partner_service/browser` (sitio estático).
4. **AWS Amplify:** `npm run build` y publicar el contenido de `dist/partner_service/browser` con *Implementar sin Git* (o conectar el repositorio, que usa `amplify.yml`). Agregar en *Reescrituras y redireccionamientos* la regla SPA:
   - Source: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`
   - Target: `/index.html` · Type: `200 (Rewrite)`

## Usuarios de prueba (clave `123456`)

| Rol | Correo |
|---|---|
| Coordinador | `ricardo.coordinador@asiscorp.pe` |
| Supervisor | `laura.supervisor@asiscorp.pe` · `diana.supervisor@asiscorp.pe` |
| Asesor | `robin.asesor@asiscorp.pe` · `carlos.quispe@asiscorp.pe` · `andrea.torres@asiscorp.pe` |

Las cuentas nuevas exigen una contraseña de 8 o más caracteres con letras y números.

## Pruebas

- Backend: `cd backend && npm test` (16 pruebas, `node:test`).
- Frontend: `npm test` (Vitest con Angular TestBed).

## Seguridad y cumplimiento

- JWT HS256 con expiración y control de acceso por rol en API y frontend (guards).
- Contraseñas con PBKDF2-SHA256 (600 000 iteraciones) y mensaje genérico de error en el login.
- Solo procedimientos almacenados parametrizados (prevención de inyección SQL), validación de entradas en frontend, Lambda y base de datos.
- Bitácora de operaciones sensibles. Consentimiento de la Ley N.° 29733 y control de asistencia según el D.S. N.° 004-2006-TR.
- Accesibilidad WCAG 2.1 AA: etiquetas asociadas, `aria-live`, foco visible, enlace para saltar al contenido, estados con texto y color.
