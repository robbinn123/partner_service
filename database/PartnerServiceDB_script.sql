/* =====================================================================
   PARTNERSERVICE - Sistema web de control de asistencia y gestión operativa
   Curso   : Desarrollo para Entorno Web (1FIS0211) - UPC EPE - TB2
   Motor   : Microsoft SQL Server 2019 Express (Amazon RDS)
   Script  : Creación de base de datos, tablas, funciones,
             procedimientos almacenados y datos de prueba.
   Uso     : Ejecutar completo en SSMS o DBeaver conectado al endpoint RDS
             con el usuario maestro (admin). Es re-ejecutable: borra y
             vuelve a crear todos los objetos.

   Convención de errores (THROW) que las Lambdas traducen a HTTP:
     51001 -> 400 Validación de negocio
     51002 -> 404 Recurso no encontrado
     51003 -> 409 Conflicto / duplicado
     51004 -> 403 Fuera del alcance jerárquico del usuario

   Mapa HU -> Procedimientos
     HU-01 usp_Usuario_ObtenerPorCorreo, usp_Usuario_ObtenerPorId
     HU-02 usp_Usuario_Registrar, usp_Area_Listar
     HU-03 usp_Programacion_ObtenerVigente, usp_Asistencia_RegistrarIngreso,
           usp_Asistencia_RegistrarSalida, usp_Asistencia_ObtenerDelDia
     HU-04 usp_Asistencia_ListarPorUsuario
     HU-05 usp_Asistencia_AuditarCierreDia
     HU-06 usp_Permiso_Registrar, usp_Permiso_ListarPorUsuario
     HU-07 usp_Permiso_ListarGestionables, usp_Permiso_Evaluar
     HU-08 usp_Programacion_Asignar, usp_RangoHorario_Listar,
           usp_Usuario_ListarGestionables, usp_Programacion_ListarEquipo
     HU-09 usp_Programacion_PlantillaEquipo, usp_Programacion_CargaMasiva
     HU-10 usp_Reporte_Asistencia
     HU-11 usp_Reporte_Indicadores
   ===================================================================== */

IF DB_ID(N'PartnerServiceDB') IS NULL
    CREATE DATABASE PartnerServiceDB;
GO
USE PartnerServiceDB;
GO
SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   0. LIMPIEZA (permite re-ejecutar el script)
   --------------------------------------------------------------------- */
DECLARE @sql NVARCHAR(MAX) = N'';
SELECT @sql += N'DROP PROCEDURE dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.procedures WHERE name LIKE N'usp[_]%';
SELECT @sql += N'DROP FUNCTION dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.objects WHERE type IN ('FN','IF','TF') AND name LIKE N'fn[_]%';
EXEC sys.sp_executesql @sql;
GO
DROP TABLE IF EXISTS dbo.Bitacora;
DROP TABLE IF EXISTS dbo.Permiso;
DROP TABLE IF EXISTS dbo.Asistencia;
DROP TABLE IF EXISTS dbo.ProgramacionSemanal;
DROP TABLE IF EXISTS dbo.RangoHorario;
DROP TABLE IF EXISTS dbo.Usuario;
DROP TABLE IF EXISTS dbo.Area;
GO

/* ---------------------------------------------------------------------
   1. TABLAS
   --------------------------------------------------------------------- */
CREATE TABLE dbo.Area (
    area_id   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Area PRIMARY KEY,
    nombre    NVARCHAR(60)      NOT NULL CONSTRAINT UQ_Area_Nombre UNIQUE,
    activo    BIT               NOT NULL CONSTRAINT DF_Area_Activo DEFAULT (1)
);
GO

CREATE TABLE dbo.Usuario (
    usuario_id           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Usuario PRIMARY KEY,
    dni                  CHAR(8)        NOT NULL CONSTRAINT UQ_Usuario_Dni UNIQUE,
    nombres              NVARCHAR(60)   NOT NULL,
    apellidos            NVARCHAR(60)   NOT NULL,
    correo               NVARCHAR(120)  NOT NULL CONSTRAINT UQ_Usuario_Correo UNIQUE,
    password_hash        VARCHAR(200)   NOT NULL,   -- PBKDF2-SHA256 (nunca texto plano)
    area_id              INT            NOT NULL CONSTRAINT FK_Usuario_Area REFERENCES dbo.Area(area_id),
    rol                  VARCHAR(25)    NOT NULL,
    tipo_jornada         VARCHAR(10)    NOT NULL,
    supervisor_id        INT            NULL CONSTRAINT FK_Usuario_Supervisor REFERENCES dbo.Usuario(usuario_id),
    acepto_ley_datos     BIT            NOT NULL,
    fecha_aceptacion_ley DATETIME2(0)   NULL,
    activo               BIT            NOT NULL CONSTRAINT DF_Usuario_Activo DEFAULT (1),
    fecha_creacion       DATETIME2(0)   NOT NULL CONSTRAINT DF_Usuario_FechaCreacion DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_Usuario_Dni      CHECK (dni NOT LIKE '%[^0-9]%'),
    CONSTRAINT CK_Usuario_Rol      CHECK (rol IN ('ASESOR','SUPERVISOR','COORDINADOR_OPERACIONES')),
    CONSTRAINT CK_Usuario_Jornada  CHECK (tipo_jornada IN ('FULL_TIME','SEMI_FULL','PART_TIME')),
    CONSTRAINT CK_Usuario_Ley29733 CHECK (acepto_ley_datos = 1),
    CONSTRAINT CK_Usuario_Correo   CHECK (correo LIKE '%_@_%._%')
);
GO
CREATE INDEX IX_Usuario_Supervisor ON dbo.Usuario(supervisor_id) WHERE supervisor_id IS NOT NULL;
GO

CREATE TABLE dbo.RangoHorario (
    rango_id            INT           NOT NULL CONSTRAINT PK_RangoHorario PRIMARY KEY,
    etiqueta            NVARCHAR(60)  NOT NULL,
    tipo_jornada        VARCHAR(10)   NOT NULL,
    hora_inicio         TIME(0)       NOT NULL,
    hora_fin            TIME(0)       NOT NULL,
    tolerancia_minutos  TINYINT       NOT NULL,
    max_minutos_entrada SMALLINT      NOT NULL,
    max_minutos_salida  SMALLINT      NOT NULL,
    CONSTRAINT CK_Rango_Horas   CHECK (hora_fin > hora_inicio),
    CONSTRAINT CK_Rango_Jornada CHECK (tipo_jornada IN ('FULL_TIME','SEMI_FULL','PART_TIME'))
);
GO

CREATE TABLE dbo.ProgramacionSemanal (
    programacion_id     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ProgramacionSemanal PRIMARY KEY,
    usuario_id          INT          NOT NULL CONSTRAINT FK_Prog_Usuario REFERENCES dbo.Usuario(usuario_id),
    rango_id            INT          NOT NULL CONSTRAINT FK_Prog_Rango   REFERENCES dbo.RangoHorario(rango_id),
    fecha_inicio_semana DATE         NOT NULL,
    fecha_fin_semana    AS DATEADD(DAY, 6, fecha_inicio_semana) PERSISTED,
    dia_descanso        TINYINT      NOT NULL,                -- 1 = Lunes ... 7 = Domingo
    asignado_por        INT          NULL CONSTRAINT FK_Prog_AsignadoPor REFERENCES dbo.Usuario(usuario_id),
    fecha_registro      DATETIME2(0) NOT NULL CONSTRAINT DF_Prog_FechaRegistro DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_Prog_UsuarioSemana UNIQUE (usuario_id, fecha_inicio_semana),
    CONSTRAINT CK_Prog_Descanso CHECK (dia_descanso BETWEEN 1 AND 7),
    -- 1900-01-01 fue lunes: la semana siempre debe iniciar en lunes
    CONSTRAINT CK_Prog_InicioLunes CHECK (DATEDIFF(DAY, CONVERT(DATE, '19000101', 112), fecha_inicio_semana) % 7 = 0)
);
GO

CREATE TABLE dbo.Asistencia (
    asistencia_id       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Asistencia PRIMARY KEY,
    usuario_id          INT           NOT NULL CONSTRAINT FK_Asis_Usuario REFERENCES dbo.Usuario(usuario_id),
    programacion_id     INT           NULL CONSTRAINT FK_Asis_Prog REFERENCES dbo.ProgramacionSemanal(programacion_id),
    fecha               DATE          NOT NULL,
    hora_ingreso        TIME(0)       NULL,
    hora_salida         TIME(0)       NULL,
    minutos_tardanza    SMALLINT      NOT NULL CONSTRAINT DF_Asis_Minutos DEFAULT (0),
    estado              VARCHAR(12)   NOT NULL,
    observacion_sistema NVARCHAR(250) NULL,
    fecha_registro      DATETIME2(0)  NOT NULL CONSTRAINT DF_Asis_FechaRegistro DEFAULT (SYSUTCDATETIME()),
    fecha_actualizacion DATETIME2(0)  NULL,
    CONSTRAINT UQ_Asis_UsuarioFecha UNIQUE (usuario_id, fecha),
    CONSTRAINT CK_Asis_Estado  CHECK (estado IN ('PUNTUAL','TARDANZA','FALTA','DESCANSO','JUSTIFICADO')),
    CONSTRAINT CK_Asis_Minutos CHECK (minutos_tardanza >= 0),
    CONSTRAINT CK_Asis_Horas   CHECK (hora_salida IS NULL OR hora_ingreso IS NULL OR hora_salida > hora_ingreso)
);
GO
CREATE INDEX IX_Asistencia_Fecha ON dbo.Asistencia(fecha) INCLUDE (usuario_id, estado, minutos_tardanza);
GO

CREATE TABLE dbo.Permiso (
    permiso_id       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Permiso PRIMARY KEY,
    usuario_id       INT           NOT NULL CONSTRAINT FK_Permiso_Usuario   REFERENCES dbo.Usuario(usuario_id),
    tipo             VARCHAR(15)   NOT NULL,
    fecha_inicio     DATE          NOT NULL,
    fecha_fin        DATE          NOT NULL,
    motivo           NVARCHAR(500) NOT NULL,
    estado           VARCHAR(10)   NOT NULL CONSTRAINT DF_Permiso_Estado DEFAULT ('PENDIENTE'),
    observacion_rrhh NVARCHAR(300) NULL,
    evaluado_por     INT           NULL CONSTRAINT FK_Permiso_Evaluador REFERENCES dbo.Usuario(usuario_id),
    fecha_solicitud  DATETIME2(0)  NOT NULL CONSTRAINT DF_Permiso_FechaSolicitud DEFAULT (SYSUTCDATETIME()),
    fecha_evaluacion DATETIME2(0)  NULL,
    CONSTRAINT CK_Permiso_Tipo      CHECK (tipo IN ('MEDICO','PERSONAL','JUSTIFICACION')),
    CONSTRAINT CK_Permiso_Estado    CHECK (estado IN ('PENDIENTE','APROBADO','RECHAZADO')),
    CONSTRAINT CK_Permiso_Fechas    CHECK (fecha_fin >= fecha_inicio),
    CONSTRAINT CK_Permiso_Evaluador CHECK (estado = 'PENDIENTE' OR evaluado_por IS NOT NULL),
    CONSTRAINT CK_Permiso_Rechazo   CHECK (estado <> 'RECHAZADO' OR LEN(LTRIM(RTRIM(ISNULL(observacion_rrhh, N'')))) > 0)
);
GO
CREATE INDEX IX_Permiso_Usuario_Estado ON dbo.Permiso(usuario_id, estado);
GO

-- Trazabilidad de operaciones sensibles (ISO/IEC 27001 A.8.15 / Ley 29733)
CREATE TABLE dbo.Bitacora (
    bitacora_id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Bitacora PRIMARY KEY,
    usuario_id  INT           NULL,
    accion      VARCHAR(40)   NOT NULL,
    entidad     VARCHAR(30)   NOT NULL,
    entidad_id  INT           NULL,
    detalle     NVARCHAR(400) NULL,
    fecha       DATETIME2(0)  NOT NULL CONSTRAINT DF_Bitacora_Fecha DEFAULT (SYSUTCDATETIME())
);
GO

/* ---------------------------------------------------------------------
   2. FUNCIONES
   --------------------------------------------------------------------- */
-- Hora oficial de Lima (RDS trabaja en UTC)
CREATE FUNCTION dbo.fn_AhoraLima()
RETURNS DATETIME2(0)
AS
BEGIN
    RETURN CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SA Pacific Standard Time' AS DATETIME2(0));
END;
GO

-- Día de la semana ISO (1 = Lunes ... 7 = Domingo), independiente de SET DATEFIRST
CREATE FUNCTION dbo.fn_DiaSemanaISO(@fecha DATE)
RETURNS TINYINT
AS
BEGIN
    RETURN CAST(DATEDIFF(DAY, CONVERT(DATE, '19000101', 112), @fecha) % 7 + 1 AS TINYINT);
END;
GO

-- Alcance jerárquico: colaboradores que un usuario puede gestionar
--   Coordinador -> todos los supervisores y asesores activos
--   Supervisor  -> solo los asesores de su equipo
--   Asesor      -> nadie
CREATE FUNCTION dbo.fn_EquipoGestionable(@solicitante_id INT)
RETURNS TABLE
AS
RETURN
    SELECT u.usuario_id
    FROM dbo.Usuario u
    INNER JOIN dbo.Usuario s ON s.usuario_id = @solicitante_id AND s.activo = 1
    WHERE u.activo = 1
      AND u.usuario_id <> s.usuario_id
      AND (
            (s.rol = 'COORDINADOR_OPERACIONES' AND u.rol IN ('SUPERVISOR','ASESOR'))
         OR (s.rol = 'SUPERVISOR' AND u.rol = 'ASESOR' AND u.supervisor_id = s.usuario_id)
      );
GO

/* ---------------------------------------------------------------------
   3. PROCEDIMIENTOS - ACCESO Y USUARIOS (HU-01, HU-02)
   --------------------------------------------------------------------- */
-- HU-01: la Lambda obtiene el hash y lo verifica (PBKDF2) antes de emitir el JWT
CREATE OR ALTER PROCEDURE dbo.usp_Usuario_ObtenerPorCorreo
    @correo NVARCHAR(120)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT u.usuario_id, u.dni, u.nombres, u.apellidos, u.correo, u.password_hash,
           u.area_id, a.nombre AS area, u.rol, u.tipo_jornada, u.supervisor_id,
           u.acepto_ley_datos, u.activo
    FROM dbo.Usuario u
    INNER JOIN dbo.Area a ON a.area_id = u.area_id
    WHERE u.correo = LOWER(LTRIM(RTRIM(@correo))) AND u.activo = 1;
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_Usuario_ObtenerPorId
    @usuario_id INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT u.usuario_id, u.dni, u.nombres, u.apellidos, u.correo,
           u.area_id, a.nombre AS area, u.rol, u.tipo_jornada, u.supervisor_id,
           CONCAT(s.nombres, N' ', s.apellidos) AS supervisor_nombre,
           u.acepto_ley_datos, u.activo
    FROM dbo.Usuario u
    INNER JOIN dbo.Area a ON a.area_id = u.area_id
    LEFT  JOIN dbo.Usuario s ON s.usuario_id = u.supervisor_id
    WHERE u.usuario_id = @usuario_id AND u.activo = 1;
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_Area_Listar
AS
BEGIN
    SET NOCOUNT ON;
    SELECT area_id, nombre FROM dbo.Area WHERE activo = 1 ORDER BY nombre;
END;
GO

-- HU-02: registro de asesores (rol ASESOR y supervisor asignado automáticamente)
CREATE OR ALTER PROCEDURE dbo.usp_Usuario_Registrar
    @dni              CHAR(8),
    @nombres          NVARCHAR(60),
    @apellidos        NVARCHAR(60),
    @correo           NVARCHAR(120),
    @password_hash    VARCHAR(200),
    @area_id          INT,
    @tipo_jornada     VARCHAR(10),
    @acepto_ley_datos BIT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @correo    = LOWER(LTRIM(RTRIM(@correo)));
    SET @nombres   = LTRIM(RTRIM(@nombres));
    SET @apellidos = LTRIM(RTRIM(@apellidos));

    IF @dni IS NULL OR LEN(@dni) <> 8 OR @dni LIKE '%[^0-9]%'
        THROW 51001, N'El DNI debe tener exactamente 8 dígitos.', 1;
    IF LEN(ISNULL(@nombres, N'')) < 2 OR LEN(ISNULL(@apellidos, N'')) < 2
        THROW 51001, N'Nombres y apellidos deben tener al menos 2 caracteres.', 1;
    IF @correo IS NULL OR @correo NOT LIKE '%_@_%._%'
        THROW 51001, N'El correo corporativo no tiene un formato válido.', 1;
    IF ISNULL(@acepto_ley_datos, 0) = 0
        THROW 51001, N'Debe aceptar la política de tratamiento de datos personales (Ley N.° 29733).', 1;
    IF @tipo_jornada NOT IN ('FULL_TIME','SEMI_FULL','PART_TIME')
        THROW 51001, N'Modalidad de jornada no válida.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Area WHERE area_id = @area_id AND activo = 1)
        THROW 51001, N'El área seleccionada no existe.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Usuario WHERE dni = @dni)
        THROW 51003, N'El DNI ingresado ya se encuentra registrado.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Usuario WHERE correo = @correo)
        THROW 51003, N'El correo corporativo ya está registrado.', 1;

    -- Supervisor por defecto: el del área con menos asesores; si el área no tiene, el de menor carga general
    DECLARE @supervisor_id INT;
    SELECT TOP (1) @supervisor_id = s.usuario_id
    FROM dbo.Usuario s
    OUTER APPLY (SELECT COUNT(*) AS carga FROM dbo.Usuario a
                 WHERE a.supervisor_id = s.usuario_id AND a.rol = 'ASESOR' AND a.activo = 1) c
    WHERE s.rol = 'SUPERVISOR' AND s.activo = 1
    ORDER BY CASE WHEN s.area_id = @area_id THEN 0 ELSE 1 END, c.carga, s.usuario_id;

    INSERT INTO dbo.Usuario (dni, nombres, apellidos, correo, password_hash, area_id, rol,
                             tipo_jornada, supervisor_id, acepto_ley_datos, fecha_aceptacion_ley)
    VALUES (@dni, @nombres, @apellidos, @correo, @password_hash, @area_id, 'ASESOR',
            @tipo_jornada, @supervisor_id, 1, SYSUTCDATETIME());

    DECLARE @nuevo_id INT = SCOPE_IDENTITY();
    INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, entidad_id, detalle)
    VALUES (@nuevo_id, 'REGISTRO_USUARIO', 'Usuario', @nuevo_id, N'Alta de asesor con aceptación de Ley 29733');

    EXEC dbo.usp_Usuario_ObtenerPorId @usuario_id = @nuevo_id;
END;
GO

-- Lista de colaboradores que el usuario puede gestionar (selects del panel)
CREATE OR ALTER PROCEDURE dbo.usp_Usuario_ListarGestionables
    @solicitante_id INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT u.usuario_id, u.dni, u.nombres, u.apellidos, u.correo, u.area_id, a.nombre AS area,
           u.rol, u.tipo_jornada, u.supervisor_id,
           CONCAT(s.nombres, N' ', s.apellidos) AS supervisor_nombre
    FROM dbo.fn_EquipoGestionable(@solicitante_id) g
    INNER JOIN dbo.Usuario u ON u.usuario_id = g.usuario_id
    INNER JOIN dbo.Area a    ON a.area_id = u.area_id
    LEFT  JOIN dbo.Usuario s ON s.usuario_id = u.supervisor_id
    ORDER BY u.rol DESC, u.apellidos, u.nombres;
END;
GO

/* ---------------------------------------------------------------------
   4. PROCEDIMIENTOS - PROGRAMACIÓN HORARIA (HU-03, HU-08, HU-09)
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.usp_RangoHorario_Listar
AS
BEGIN
    SET NOCOUNT ON;
    SELECT rango_id, etiqueta, tipo_jornada,
           CONVERT(CHAR(8), hora_inicio, 108) AS hora_inicio,
           CONVERT(CHAR(8), hora_fin, 108)    AS hora_fin,
           tolerancia_minutos, max_minutos_entrada, max_minutos_salida
    FROM dbo.RangoHorario ORDER BY rango_id;
END;
GO

-- HU-03: turno vigente del colaborador para una fecha (por defecto, hoy en Lima)
CREATE OR ALTER PROCEDURE dbo.usp_Programacion_ObtenerVigente
    @usuario_id INT,
    @fecha      DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @fecha = ISNULL(@fecha, CAST(dbo.fn_AhoraLima() AS DATE));

    IF NOT EXISTS (SELECT 1 FROM dbo.ProgramacionSemanal
                   WHERE usuario_id = @usuario_id AND @fecha BETWEEN fecha_inicio_semana AND fecha_fin_semana)
        THROW 51002, N'No tienes una programación asignada para esta semana. Comunícate con tu supervisor.', 1;

    SELECT p.programacion_id, p.usuario_id, p.rango_id,
           CONVERT(CHAR(10), p.fecha_inicio_semana, 23) AS fecha_inicio_semana,
           CONVERT(CHAR(10), p.fecha_fin_semana, 23)    AS fecha_fin_semana,
           p.dia_descanso,
           CONVERT(CHAR(10), @fecha, 23) AS fecha_consulta,
           dbo.fn_DiaSemanaISO(@fecha)   AS dia_semana_actual,
           CAST(CASE WHEN p.dia_descanso = dbo.fn_DiaSemanaISO(@fecha) THEN 1 ELSE 0 END AS BIT) AS es_dia_descanso,
           r.etiqueta, r.tipo_jornada,
           CONVERT(CHAR(8), r.hora_inicio, 108) AS hora_inicio,
           CONVERT(CHAR(8), r.hora_fin, 108)    AS hora_fin,
           r.tolerancia_minutos, r.max_minutos_entrada, r.max_minutos_salida
    FROM dbo.ProgramacionSemanal p
    INNER JOIN dbo.RangoHorario r ON r.rango_id = p.rango_id
    WHERE p.usuario_id = @usuario_id
      AND @fecha BETWEEN p.fecha_inicio_semana AND p.fecha_fin_semana;
END;
GO

-- HU-08: asignación / actualización individual (sin duplicados por semana)
CREATE OR ALTER PROCEDURE dbo.usp_Programacion_Asignar
    @solicitante_id      INT,
    @usuario_id          INT,
    @rango_id            INT,
    @fecha_inicio_semana DATE,
    @dia_descanso        TINYINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.fn_EquipoGestionable(@solicitante_id) WHERE usuario_id = @usuario_id)
        THROW 51004, N'El colaborador no pertenece a tu equipo gestionable.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.RangoHorario WHERE rango_id = @rango_id)
        THROW 51001, N'El rango horario indicado no existe.', 1;
    IF @dia_descanso NOT BETWEEN 1 AND 7
        THROW 51001, N'El día de descanso debe estar entre 1 (Lunes) y 7 (Domingo).', 1;
    IF @fecha_inicio_semana IS NULL OR dbo.fn_DiaSemanaISO(@fecha_inicio_semana) <> 1
        THROW 51001, N'La semana debe iniciar en lunes (formato AAAA-MM-DD).', 1;

    DECLARE @accion VARCHAR(40);
    IF EXISTS (SELECT 1 FROM dbo.ProgramacionSemanal
               WHERE usuario_id = @usuario_id AND fecha_inicio_semana = @fecha_inicio_semana)
    BEGIN
        UPDATE dbo.ProgramacionSemanal
           SET rango_id = @rango_id, dia_descanso = @dia_descanso,
               asignado_por = @solicitante_id, fecha_registro = SYSUTCDATETIME()
         WHERE usuario_id = @usuario_id AND fecha_inicio_semana = @fecha_inicio_semana;
        SET @accion = 'ACTUALIZA_PROGRAMACION';
    END
    ELSE
    BEGIN
        INSERT INTO dbo.ProgramacionSemanal (usuario_id, rango_id, fecha_inicio_semana, dia_descanso, asignado_por)
        VALUES (@usuario_id, @rango_id, @fecha_inicio_semana, @dia_descanso, @solicitante_id);
        SET @accion = 'ASIGNA_PROGRAMACION';
    END;

    DECLARE @prog_id INT = (SELECT programacion_id FROM dbo.ProgramacionSemanal
                            WHERE usuario_id = @usuario_id AND fecha_inicio_semana = @fecha_inicio_semana);
    INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, entidad_id, detalle)
    VALUES (@solicitante_id, @accion, 'ProgramacionSemanal', @prog_id,
            CONCAT(N'Usuario ', @usuario_id, N' | rango ', @rango_id, N' | descanso ', @dia_descanso));

    SELECT p.programacion_id, p.usuario_id, p.rango_id,
           CONVERT(CHAR(10), p.fecha_inicio_semana, 23) AS fecha_inicio_semana,
           CONVERT(CHAR(10), p.fecha_fin_semana, 23)    AS fecha_fin_semana,
           p.dia_descanso, @accion AS accion
    FROM dbo.ProgramacionSemanal p WHERE p.programacion_id = @prog_id;
END;
GO

-- Programación del equipo para una semana (tabla del panel)
CREATE OR ALTER PROCEDURE dbo.usp_Programacion_ListarEquipo
    @solicitante_id      INT,
    @fecha_inicio_semana DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT u.usuario_id, u.dni, u.nombres, u.apellidos, u.rol, u.tipo_jornada,
           p.programacion_id, p.rango_id, r.etiqueta,
           CONVERT(CHAR(10), p.fecha_inicio_semana, 23) AS fecha_inicio_semana,
           CONVERT(CHAR(10), p.fecha_fin_semana, 23)    AS fecha_fin_semana,
           p.dia_descanso
    FROM dbo.fn_EquipoGestionable(@solicitante_id) g
    INNER JOIN dbo.Usuario u ON u.usuario_id = g.usuario_id
    LEFT  JOIN dbo.ProgramacionSemanal p ON p.usuario_id = u.usuario_id
          AND (@fecha_inicio_semana IS NULL OR p.fecha_inicio_semana = @fecha_inicio_semana)
    LEFT  JOIN dbo.RangoHorario r ON r.rango_id = p.rango_id
    ORDER BY p.fecha_inicio_semana DESC, u.apellidos;
END;
GO

-- HU-09: datos para la plantilla CSV prellenada con los DNI del equipo
CREATE OR ALTER PROCEDURE dbo.usp_Programacion_PlantillaEquipo
    @solicitante_id      INT,
    @fecha_inicio_semana DATE
AS
BEGIN
    SET NOCOUNT ON;
    SELECT u.dni,
           CONVERT(CHAR(10), @fecha_inicio_semana, 23) AS inicio_semana,
           ISNULL(ult.rango_id, CASE u.tipo_jornada WHEN 'SEMI_FULL' THEN 2 WHEN 'PART_TIME' THEN 3 ELSE 1 END) AS rango_id,
           ISNULL(ult.dia_descanso, 7) AS dia_descanso,
           CONCAT(u.nombres, N' ', u.apellidos) AS colaborador
    FROM dbo.fn_EquipoGestionable(@solicitante_id) g
    INNER JOIN dbo.Usuario u ON u.usuario_id = g.usuario_id
    OUTER APPLY (SELECT TOP (1) p.rango_id, p.dia_descanso
                 FROM dbo.ProgramacionSemanal p
                 WHERE p.usuario_id = u.usuario_id
                 ORDER BY p.fecha_inicio_semana DESC) ult
    ORDER BY u.apellidos;
END;
GO

-- HU-09: carga masiva. La Lambda convierte el CSV a JSON:
--   [{"fila":2,"dni":"72345678","inicio_semana":"2026-12-07","rango_id":"1","dia_descanso":"7"}, ...]
-- Devuelve el resultado por fila (OK / ERROR) y aplica solo las filas válidas.
CREATE OR ALTER PROCEDURE dbo.usp_Programacion_CargaMasiva
    @solicitante_id INT,
    @filas_json     NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF ISJSON(@filas_json) <> 1
        THROW 51001, N'El contenido enviado no es un JSON válido.', 1;

    CREATE TABLE #carga (
        fila          INT,
        dni           NVARCHAR(20),
        inicio_txt    NVARCHAR(20),
        rango_txt     NVARCHAR(10),
        descanso_txt  NVARCHAR(10),
        usuario_id    INT NULL,
        inicio_semana DATE NULL,
        rango_id      INT NULL,
        dia_descanso  INT NULL,
        error         NVARCHAR(200) NULL
    );

    INSERT INTO #carga (fila, dni, inicio_txt, rango_txt, descanso_txt)
    SELECT fila, LTRIM(RTRIM(dni)), LTRIM(RTRIM(inicio_semana)), LTRIM(RTRIM(rango_id)), LTRIM(RTRIM(dia_descanso))
    FROM OPENJSON(@filas_json)
    WITH (fila INT '$.fila', dni NVARCHAR(20) '$.dni', inicio_semana NVARCHAR(20) '$.inicio_semana',
          rango_id NVARCHAR(10) '$.rango_id', dia_descanso NVARCHAR(10) '$.dia_descanso');

    UPDATE c SET
        inicio_semana = TRY_CONVERT(DATE, c.inicio_txt, 23),
        rango_id      = TRY_CONVERT(INT, c.rango_txt),
        dia_descanso  = TRY_CONVERT(INT, c.descanso_txt),
        usuario_id    = (SELECT u.usuario_id FROM dbo.Usuario u
                         INNER JOIN dbo.fn_EquipoGestionable(@solicitante_id) g ON g.usuario_id = u.usuario_id
                         WHERE u.dni = c.dni)
    FROM #carga c;

    UPDATE c SET error =
        CASE
            WHEN c.dni IS NULL OR c.dni = N'' OR c.inicio_txt IS NULL OR c.rango_txt IS NULL OR c.descanso_txt IS NULL
                THEN N'Columnas incompletas.'
            WHEN c.usuario_id IS NULL
                THEN CONCAT(N'DNI ', c.dni, N' no pertenece a tu equipo o no es programable.')
            WHEN c.inicio_semana IS NULL
                THEN N'Fecha inválida: use el formato AAAA-MM-DD.'
            WHEN dbo.fn_DiaSemanaISO(c.inicio_semana) <> 1
                THEN N'La fecha de inicio de semana debe ser lunes.'
            WHEN c.rango_id IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.RangoHorario r WHERE r.rango_id = c.rango_id)
                THEN N'rango_id inválido (use 1, 2 o 3).'
            WHEN c.dia_descanso IS NULL OR c.dia_descanso NOT BETWEEN 1 AND 7
                THEN N'dia_descanso inválido (1 = Lunes ... 7 = Domingo).'
        END
    FROM #carga c;

    -- DNI repetido para la misma semana dentro del archivo: se aplica solo la última fila
    UPDATE c SET error = N'Fila duplicada en el archivo para el mismo DNI y semana (se aplicó la última).'
    FROM #carga c
    WHERE c.error IS NULL
      AND EXISTS (SELECT 1 FROM #carga d WHERE d.error IS NULL AND d.usuario_id = c.usuario_id
                  AND d.inicio_semana = c.inicio_semana AND d.fila > c.fila);

    BEGIN TRANSACTION;
        MERGE dbo.ProgramacionSemanal AS t
        USING (SELECT usuario_id, rango_id, inicio_semana, dia_descanso FROM #carga WHERE error IS NULL) AS s
           ON t.usuario_id = s.usuario_id AND t.fecha_inicio_semana = s.inicio_semana
        WHEN MATCHED THEN
            UPDATE SET rango_id = s.rango_id, dia_descanso = s.dia_descanso,
                       asignado_por = @solicitante_id, fecha_registro = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN
            INSERT (usuario_id, rango_id, fecha_inicio_semana, dia_descanso, asignado_por)
            VALUES (s.usuario_id, s.rango_id, s.inicio_semana, s.dia_descanso, @solicitante_id);

        INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, detalle)
        SELECT @solicitante_id, 'CARGA_MASIVA_CSV', 'ProgramacionSemanal',
               CONCAT(N'Filas aplicadas: ', SUM(CASE WHEN error IS NULL THEN 1 ELSE 0 END),
                      N' | con error: ', SUM(CASE WHEN error IS NULL THEN 0 ELSE 1 END))
        FROM #carga;
    COMMIT TRANSACTION;

    SELECT fila, dni,
           CASE WHEN error IS NULL THEN 'OK' ELSE 'ERROR' END AS resultado,
           ISNULL(error, N'Programación aplicada correctamente.') AS mensaje
    FROM #carga ORDER BY fila;
END;
GO

/* ---------------------------------------------------------------------
   5. PROCEDIMIENTOS - MARCACIÓN Y ASISTENCIA (HU-03, HU-04, HU-05)
   --------------------------------------------------------------------- */
-- Devuelve el registro de asistencia de una fecha con datos del turno (uso interno y de la vista)
CREATE OR ALTER PROCEDURE dbo.usp_Asistencia_ObtenerDelDia
    @usuario_id INT,
    @fecha      DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @fecha = ISNULL(@fecha, CAST(dbo.fn_AhoraLima() AS DATE));
    SELECT a.asistencia_id, a.usuario_id, a.programacion_id,
           CONVERT(CHAR(10), a.fecha, 23) AS fecha,
           CONVERT(CHAR(8), a.hora_ingreso, 108) AS hora_ingreso,
           CONVERT(CHAR(8), a.hora_salida, 108)  AS hora_salida,
           a.minutos_tardanza, a.estado, a.observacion_sistema
    FROM dbo.Asistencia a
    WHERE a.usuario_id = @usuario_id AND a.fecha = @fecha;
END;
GO

-- HU-03: marcación de ingreso.
--   @hora / @fecha NULL -> se usa la hora oficial de Lima del servidor (producción).
--   La Lambda solo envía @hora cuando MODO_DEMO=true (simulación para la exposición).
CREATE OR ALTER PROCEDURE dbo.usp_Asistencia_RegistrarIngreso
    @usuario_id INT,
    @hora       TIME(0) = NULL,
    @fecha      DATE    = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ahora DATETIME2(0) = dbo.fn_AhoraLima();
    SET @fecha = ISNULL(@fecha, CAST(@ahora AS DATE));
    SET @hora  = ISNULL(@hora,  CAST(@ahora AS TIME(0)));

    DECLARE @prog_id INT, @descanso TINYINT, @inicio TIME(0), @tolerancia INT, @max_entrada INT;
    SELECT @prog_id = p.programacion_id, @descanso = p.dia_descanso, @inicio = r.hora_inicio,
           @tolerancia = r.tolerancia_minutos, @max_entrada = r.max_minutos_entrada
    FROM dbo.ProgramacionSemanal p
    INNER JOIN dbo.RangoHorario r ON r.rango_id = p.rango_id
    WHERE p.usuario_id = @usuario_id AND @fecha BETWEEN p.fecha_inicio_semana AND p.fecha_fin_semana;

    IF @prog_id IS NULL
        THROW 51002, N'No tienes una programación asignada para esta semana. Comunícate con tu supervisor.', 1;
    IF @descanso = dbo.fn_DiaSemanaISO(@fecha)
        THROW 51001, N'Hoy es tu día de descanso programado. Marcación bloqueada.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Asistencia WHERE usuario_id = @usuario_id AND fecha = @fecha)
        THROW 51003, N'Ya existe un registro de asistencia para hoy. No se permite doble marcación.', 1;

    DECLARE @diff INT = DATEDIFF(MINUTE, @inicio, @hora);
    DECLARE @estado VARCHAR(12), @minutos INT = 0, @obs NVARCHAR(250) = NULL, @mensaje NVARCHAR(200);

    IF @diff > @max_entrada
    BEGIN
        SET @estado  = 'FALTA';
        SET @obs     = N'Superó el límite máximo de +1 hora para registrar entrada.';
        SET @mensaje = N'Límite de +1 hora superado. Se ha registrado como FALTA automática.';
        INSERT INTO dbo.Asistencia (usuario_id, programacion_id, fecha, hora_ingreso, hora_salida, minutos_tardanza, estado, observacion_sistema)
        VALUES (@usuario_id, @prog_id, @fecha, NULL, NULL, 0, @estado, @obs);
    END
    ELSE
    BEGIN
        IF @diff > @tolerancia
        BEGIN
            SET @estado = 'TARDANZA'; SET @minutos = @diff;
            SET @mensaje = CONCAT(N'Ingreso registrado con TARDANZA (', @diff, N' min).');
        END
        ELSE
        BEGIN
            SET @estado = 'PUNTUAL';
            SET @mensaje = N'Ingreso PUNTUAL registrado correctamente.';
        END;
        INSERT INTO dbo.Asistencia (usuario_id, programacion_id, fecha, hora_ingreso, hora_salida, minutos_tardanza, estado, observacion_sistema)
        VALUES (@usuario_id, @prog_id, @fecha, @hora, NULL, @minutos, @estado, NULL);
    END;

    DECLARE @asis_id INT = SCOPE_IDENTITY();
    INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, entidad_id, detalle)
    VALUES (@usuario_id, 'MARCA_INGRESO', 'Asistencia', @asis_id,
            CONCAT(N'Hora ', CONVERT(CHAR(8), @hora, 108), N' | estado ', @estado));

    SELECT a.asistencia_id, a.usuario_id, a.programacion_id,
           CONVERT(CHAR(10), a.fecha, 23) AS fecha,
           CONVERT(CHAR(8), a.hora_ingreso, 108) AS hora_ingreso,
           CONVERT(CHAR(8), a.hora_salida, 108)  AS hora_salida,
           a.minutos_tardanza, a.estado, a.observacion_sistema, @mensaje AS mensaje
    FROM dbo.Asistencia a WHERE a.asistencia_id = @asis_id;
END;
GO

-- HU-03: marcación de salida
CREATE OR ALTER PROCEDURE dbo.usp_Asistencia_RegistrarSalida
    @usuario_id INT,
    @hora       TIME(0) = NULL,
    @fecha      DATE    = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ahora DATETIME2(0) = dbo.fn_AhoraLima();
    SET @fecha = ISNULL(@fecha, CAST(@ahora AS DATE));
    SET @hora  = ISNULL(@hora,  CAST(@ahora AS TIME(0)));

    DECLARE @asis_id INT, @ingreso TIME(0), @salida TIME(0), @estado VARCHAR(12), @fin TIME(0), @max_salida INT;
    SELECT @asis_id = a.asistencia_id, @ingreso = a.hora_ingreso, @salida = a.hora_salida, @estado = a.estado,
           @fin = r.hora_fin, @max_salida = r.max_minutos_salida
    FROM dbo.Asistencia a
    INNER JOIN dbo.ProgramacionSemanal p ON p.programacion_id = a.programacion_id
    INNER JOIN dbo.RangoHorario r ON r.rango_id = p.rango_id
    WHERE a.usuario_id = @usuario_id AND a.fecha = @fecha;

    IF @asis_id IS NULL OR @ingreso IS NULL
        THROW 51001, N'Primero debes registrar tu ingreso del día.', 1;
    IF @salida IS NOT NULL
        THROW 51003, N'La salida de hoy ya fue registrada.', 1;
    IF @estado = 'FALTA'
        THROW 51001, N'El registro de hoy ya fue cerrado como FALTA por el sistema.', 1;
    IF @hora <= @ingreso
        THROW 51001, N'La hora de salida debe ser posterior a la hora de ingreso.', 1;

    DECLARE @mensaje NVARCHAR(200), @diff INT = DATEDIFF(MINUTE, @fin, @hora);
    IF @diff > @max_salida
    BEGIN
        UPDATE dbo.Asistencia
           SET estado = 'FALTA', observacion_sistema = N'No marcó salida dentro del límite permitido (1 hora)',
               fecha_actualizacion = SYSUTCDATETIME()
         WHERE asistencia_id = @asis_id;
        SET @mensaje = N'Excediste +1 hora después de tu horario de salida. Se considera FALTA.';
    END
    ELSE
    BEGIN
        UPDATE dbo.Asistencia
           SET hora_salida = @hora,
               observacion_sistema = CASE WHEN @diff < 0
                                          THEN CONCAT(N'Salida anticipada (', -@diff, N' min antes del fin de turno).')
                                          ELSE observacion_sistema END,
               fecha_actualizacion = SYSUTCDATETIME()
         WHERE asistencia_id = @asis_id;
        SET @mensaje = N'Hora de salida registrada correctamente. ¡Buen descanso!';
    END;

    INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, entidad_id, detalle)
    VALUES (@usuario_id, 'MARCA_SALIDA', 'Asistencia', @asis_id, CONCAT(N'Hora ', CONVERT(CHAR(8), @hora, 108)));

    SELECT a.asistencia_id, a.usuario_id, a.programacion_id,
           CONVERT(CHAR(10), a.fecha, 23) AS fecha,
           CONVERT(CHAR(8), a.hora_ingreso, 108) AS hora_ingreso,
           CONVERT(CHAR(8), a.hora_salida, 108)  AS hora_salida,
           a.minutos_tardanza, a.estado, a.observacion_sistema, @mensaje AS mensaje
    FROM dbo.Asistencia a WHERE a.asistencia_id = @asis_id;
END;
GO

-- HU-04: historial personal cronológico
CREATE OR ALTER PROCEDURE dbo.usp_Asistencia_ListarPorUsuario
    @usuario_id  INT,
    @fecha_desde DATE = NULL,
    @fecha_hasta DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.asistencia_id, a.usuario_id, a.programacion_id,
           CONVERT(CHAR(10), a.fecha, 23) AS fecha,
           CONVERT(CHAR(8), a.hora_ingreso, 108) AS hora_ingreso,
           CONVERT(CHAR(8), a.hora_salida, 108)  AS hora_salida,
           a.minutos_tardanza, a.estado, a.observacion_sistema, r.etiqueta AS turno
    FROM dbo.Asistencia a
    LEFT JOIN dbo.ProgramacionSemanal p ON p.programacion_id = a.programacion_id
    LEFT JOIN dbo.RangoHorario r        ON r.rango_id = p.rango_id
    WHERE a.usuario_id = @usuario_id
      AND (@fecha_desde IS NULL OR a.fecha >= @fecha_desde)
      AND (@fecha_hasta IS NULL OR a.fecha <= @fecha_hasta)
    ORDER BY a.fecha DESC;
END;
GO

-- HU-05: auditoría de cierre del día (idempotente).
--   1) Registros con ingreso y sin salida, vencido el límite de salida -> FALTA
--   2) Colaboradores programados sin registro, vencido el límite de entrada -> FALTA
--      (si tienen un permiso APROBADO que cubre la fecha -> JUSTIFICADO)
--   Se invoca al abrir el panel y puede programarse diariamente con Amazon EventBridge.
CREATE OR ALTER PROCEDURE dbo.usp_Asistencia_AuditarCierreDia
    @fecha DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ahora DATETIME2(0) = dbo.fn_AhoraLima();
    DECLARE @hoy DATE = CAST(@ahora AS DATE), @hora TIME(0) = CAST(@ahora AS TIME(0));
    SET @fecha = ISNULL(@fecha, @hoy);
    IF @fecha > @hoy
        THROW 51001, N'No se puede auditar una fecha futura.', 1;

    DECLARE @sin_salida INT = 0, @sin_ingreso INT = 0, @justificados INT = 0;

    BEGIN TRANSACTION;
        UPDATE a
           SET estado = 'FALTA',
               observacion_sistema = N'No marcó salida dentro del límite permitido (1 hora)',
               fecha_actualizacion = SYSUTCDATETIME()
        FROM dbo.Asistencia a
        INNER JOIN dbo.ProgramacionSemanal p ON p.programacion_id = a.programacion_id
        INNER JOIN dbo.RangoHorario r ON r.rango_id = p.rango_id
        WHERE a.fecha = @fecha
          AND a.hora_ingreso IS NOT NULL AND a.hora_salida IS NULL
          AND a.estado IN ('PUNTUAL','TARDANZA')
          AND (@fecha < @hoy OR @hora > DATEADD(MINUTE, r.max_minutos_salida, r.hora_fin));
        SET @sin_salida = @@ROWCOUNT;

        INSERT INTO dbo.Asistencia (usuario_id, programacion_id, fecha, hora_ingreso, hora_salida, minutos_tardanza, estado, observacion_sistema)
        SELECT p.usuario_id, p.programacion_id, @fecha, NULL, NULL, 0,
               CASE WHEN pe.permiso_id IS NOT NULL THEN 'JUSTIFICADO' ELSE 'FALTA' END,
               CASE WHEN pe.permiso_id IS NOT NULL
                    THEN CONCAT(N'Justificado por permiso #', pe.permiso_id, N' (', pe.tipo, N').')
                    ELSE N'No registró ingreso dentro del límite permitido (1 hora)' END
        FROM dbo.ProgramacionSemanal p
        INNER JOIN dbo.Usuario u      ON u.usuario_id = p.usuario_id AND u.activo = 1
                                     AND u.rol IN ('ASESOR','SUPERVISOR')
        INNER JOIN dbo.RangoHorario r ON r.rango_id = p.rango_id
        OUTER APPLY (SELECT TOP (1) x.permiso_id, x.tipo FROM dbo.Permiso x
                     WHERE x.usuario_id = p.usuario_id AND x.estado = 'APROBADO'
                       AND @fecha BETWEEN x.fecha_inicio AND x.fecha_fin) pe
        WHERE @fecha BETWEEN p.fecha_inicio_semana AND p.fecha_fin_semana
          AND p.dia_descanso <> dbo.fn_DiaSemanaISO(@fecha)
          AND NOT EXISTS (SELECT 1 FROM dbo.Asistencia a WHERE a.usuario_id = p.usuario_id AND a.fecha = @fecha)
          AND (@fecha < @hoy OR @hora > DATEADD(MINUTE, r.max_minutos_entrada, r.hora_inicio));
        SET @sin_ingreso = @@ROWCOUNT;

        SELECT @justificados = COUNT(*) FROM dbo.Asistencia
        WHERE fecha = @fecha AND estado = 'JUSTIFICADO';

        IF @sin_salida + @sin_ingreso > 0
            INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, detalle)
            VALUES (NULL, 'AUDITORIA_CIERRE', 'Asistencia',
                    CONCAT(N'Fecha ', CONVERT(CHAR(10), @fecha, 23), N' | sin salida: ', @sin_salida,
                           N' | sin ingreso: ', @sin_ingreso));
    COMMIT TRANSACTION;

    SELECT CONVERT(CHAR(10), @fecha, 23) AS fecha_auditada,
           @sin_salida AS faltas_sin_salida,
           @sin_ingreso AS registros_sin_ingreso,
           @justificados AS justificados_en_fecha;
END;
GO

/* ---------------------------------------------------------------------
   6. PROCEDIMIENTOS - PERMISOS Y JUSTIFICACIONES (HU-06, HU-07)
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.usp_Permiso_Registrar
    @usuario_id   INT,
    @tipo         VARCHAR(15),
    @fecha_inicio DATE,
    @fecha_fin    DATE,
    @motivo       NVARCHAR(500)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @motivo = LTRIM(RTRIM(@motivo));
    DECLARE @hoy DATE = CAST(dbo.fn_AhoraLima() AS DATE);

    IF @tipo NOT IN ('MEDICO','PERSONAL','JUSTIFICACION')
        THROW 51001, N'Tipo de permiso no válido.', 1;
    IF @fecha_inicio IS NULL OR @fecha_fin IS NULL OR @fecha_fin < @fecha_inicio
        THROW 51001, N'La fecha fin debe ser igual o posterior a la fecha de inicio.', 1;
    IF DATEDIFF(DAY, @fecha_inicio, @fecha_fin) > 30
        THROW 51001, N'Un permiso no puede exceder 31 días; registre solicitudes separadas.', 1;
    IF @fecha_inicio < DATEADD(DAY, -30, @hoy)
        THROW 51001, N'Solo se pueden justificar incidencias de los últimos 30 días.', 1;
    IF LEN(ISNULL(@motivo, N'')) < 10
        THROW 51001, N'Describa el motivo o sustento con al menos 10 caracteres.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Permiso
               WHERE usuario_id = @usuario_id AND estado IN ('PENDIENTE','APROBADO')
                 AND fecha_inicio <= @fecha_fin AND fecha_fin >= @fecha_inicio)
        THROW 51003, N'Ya tienes una solicitud pendiente o aprobada que se cruza con esas fechas.', 1;

    INSERT INTO dbo.Permiso (usuario_id, tipo, fecha_inicio, fecha_fin, motivo, estado)
    VALUES (@usuario_id, @tipo, @fecha_inicio, @fecha_fin, @motivo, 'PENDIENTE');
    DECLARE @id INT = SCOPE_IDENTITY();

    INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, entidad_id, detalle)
    VALUES (@usuario_id, 'REGISTRA_PERMISO', 'Permiso', @id, CONCAT(@tipo, N' ', @fecha_inicio, N' a ', @fecha_fin));

    SELECT permiso_id, usuario_id, tipo,
           CONVERT(CHAR(10), fecha_inicio, 23) AS fecha_inicio,
           CONVERT(CHAR(10), fecha_fin, 23)    AS fecha_fin,
           motivo, estado, observacion_rrhh, evaluado_por
    FROM dbo.Permiso WHERE permiso_id = @id;
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_Permiso_ListarPorUsuario
    @usuario_id INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT p.permiso_id, p.usuario_id, p.tipo,
           CONVERT(CHAR(10), p.fecha_inicio, 23) AS fecha_inicio,
           CONVERT(CHAR(10), p.fecha_fin, 23)    AS fecha_fin,
           p.motivo, p.estado, p.observacion_rrhh, p.evaluado_por,
           CONCAT(e.nombres, N' ', e.apellidos) AS evaluador_nombre,
           CONVERT(VARCHAR(19), p.fecha_solicitud, 120) AS fecha_solicitud
    FROM dbo.Permiso p
    LEFT JOIN dbo.Usuario e ON e.usuario_id = p.evaluado_por
    WHERE p.usuario_id = @usuario_id
    ORDER BY p.fecha_solicitud DESC, p.permiso_id DESC;
END;
GO

-- HU-07: bandeja jerárquica de solicitudes
CREATE OR ALTER PROCEDURE dbo.usp_Permiso_ListarGestionables
    @solicitante_id INT,
    @estado         VARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT p.permiso_id, p.usuario_id, p.tipo,
           CONVERT(CHAR(10), p.fecha_inicio, 23) AS fecha_inicio,
           CONVERT(CHAR(10), p.fecha_fin, 23)    AS fecha_fin,
           p.motivo, p.estado, p.observacion_rrhh, p.evaluado_por,
           u.dni, CONCAT(u.nombres, N' ', u.apellidos) AS colaborador, u.rol, a.nombre AS area,
           CONCAT(s.nombres, N' ', s.apellidos) AS supervisor_nombre,
           CONVERT(VARCHAR(19), p.fecha_solicitud, 120) AS fecha_solicitud
    FROM dbo.Permiso p
    INNER JOIN dbo.fn_EquipoGestionable(@solicitante_id) g ON g.usuario_id = p.usuario_id
    INNER JOIN dbo.Usuario u ON u.usuario_id = p.usuario_id
    INNER JOIN dbo.Area a    ON a.area_id = u.area_id
    LEFT  JOIN dbo.Usuario s ON s.usuario_id = u.supervisor_id
    WHERE (@estado IS NULL OR p.estado = @estado)
    ORDER BY CASE p.estado WHEN 'PENDIENTE' THEN 0 ELSE 1 END, p.fecha_solicitud DESC;
END;
GO

-- HU-07: aprobar / rechazar. Al aprobar, las FALTAS y TARDANZAS del rango pasan a JUSTIFICADO.
CREATE OR ALTER PROCEDURE dbo.usp_Permiso_Evaluar
    @permiso_id   INT,
    @estado       VARCHAR(10),
    @observacion  NVARCHAR(300),
    @evaluador_id INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @observacion = NULLIF(LTRIM(RTRIM(@observacion)), N'');

    DECLARE @usuario_id INT, @estado_actual VARCHAR(10), @inicio DATE, @fin DATE, @tipo VARCHAR(15);
    SELECT @usuario_id = usuario_id, @estado_actual = estado, @inicio = fecha_inicio, @fin = fecha_fin, @tipo = tipo
    FROM dbo.Permiso WHERE permiso_id = @permiso_id;

    IF @usuario_id IS NULL
        THROW 51002, N'La solicitud no existe.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.fn_EquipoGestionable(@evaluador_id) WHERE usuario_id = @usuario_id)
        THROW 51004, N'No puedes evaluar solicitudes de colaboradores fuera de tu equipo.', 1;
    IF @estado NOT IN ('APROBADO','RECHAZADO')
        THROW 51001, N'La decisión debe ser APROBADO o RECHAZADO.', 1;
    IF @estado_actual <> 'PENDIENTE'
        THROW 51003, N'La solicitud ya fue evaluada anteriormente.', 1;
    IF @estado = 'RECHAZADO' AND @observacion IS NULL
        THROW 51001, N'Para rechazar un permiso es obligatorio escribir una observación.', 1;

    DECLARE @justificados INT = 0;
    BEGIN TRANSACTION;
        UPDATE dbo.Permiso
           SET estado = @estado,
               observacion_rrhh = ISNULL(@observacion, N'Aprobado por Operaciones.'),
               evaluado_por = @evaluador_id,
               fecha_evaluacion = SYSUTCDATETIME()
         WHERE permiso_id = @permiso_id;

        IF @estado = 'APROBADO'
        BEGIN
            UPDATE dbo.Asistencia
               SET estado = 'JUSTIFICADO',
                   observacion_sistema = CONCAT(N'Justificado por permiso #', @permiso_id, N' (', @tipo, N'). ',
                                                ISNULL(observacion_sistema, N'')),
                   fecha_actualizacion = SYSUTCDATETIME()
             WHERE usuario_id = @usuario_id
               AND fecha BETWEEN @inicio AND @fin
               AND estado IN ('FALTA','TARDANZA');
            SET @justificados = @@ROWCOUNT;
        END;

        INSERT INTO dbo.Bitacora (usuario_id, accion, entidad, entidad_id, detalle)
        VALUES (@evaluador_id, CONCAT('EVALUA_PERMISO_', @estado), 'Permiso', @permiso_id,
                CONCAT(N'Registros justificados: ', @justificados));
    COMMIT TRANSACTION;

    SELECT p.permiso_id, p.usuario_id, p.tipo,
           CONVERT(CHAR(10), p.fecha_inicio, 23) AS fecha_inicio,
           CONVERT(CHAR(10), p.fecha_fin, 23)    AS fecha_fin,
           p.motivo, p.estado, p.observacion_rrhh, p.evaluado_por,
           @justificados AS registros_justificados
    FROM dbo.Permiso p WHERE p.permiso_id = @permiso_id;
END;
GO

/* ---------------------------------------------------------------------
   7. PROCEDIMIENTOS - REPORTES E INDICADORES (HU-10, HU-11)
   --------------------------------------------------------------------- */
-- HU-10: reporte consolidado con alcance jerárquico y filtros
CREATE OR ALTER PROCEDURE dbo.usp_Reporte_Asistencia
    @solicitante_id INT,
    @area_id        INT         = NULL,
    @tipo_jornada   VARCHAR(10) = NULL,
    @estado         VARCHAR(12) = NULL,
    @fecha_desde    DATE        = NULL,
    @fecha_hasta    DATE        = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.asistencia_id, a.usuario_id, u.dni,
           CONCAT(u.nombres, N' ', u.apellidos) AS colaborador, u.rol,
           u.area_id, ar.nombre AS area, u.tipo_jornada,
           u.supervisor_id, CONCAT(s.nombres, N' ', s.apellidos) AS supervisor_nombre,
           CONVERT(CHAR(10), a.fecha, 23) AS fecha,
           CONVERT(CHAR(8), a.hora_ingreso, 108) AS hora_ingreso,
           CONVERT(CHAR(8), a.hora_salida, 108)  AS hora_salida,
           a.minutos_tardanza, a.estado, a.observacion_sistema, r.etiqueta AS turno
    FROM dbo.Asistencia a
    INNER JOIN dbo.fn_EquipoGestionable(@solicitante_id) g ON g.usuario_id = a.usuario_id
    INNER JOIN dbo.Usuario u  ON u.usuario_id = a.usuario_id
    INNER JOIN dbo.Area ar    ON ar.area_id = u.area_id
    LEFT  JOIN dbo.Usuario s  ON s.usuario_id = u.supervisor_id
    LEFT  JOIN dbo.ProgramacionSemanal p ON p.programacion_id = a.programacion_id
    LEFT  JOIN dbo.RangoHorario r        ON r.rango_id = p.rango_id
    WHERE (@area_id      IS NULL OR u.area_id = @area_id)
      AND (@tipo_jornada IS NULL OR u.tipo_jornada = @tipo_jornada)
      AND (@estado       IS NULL OR a.estado = @estado)
      AND (@fecha_desde  IS NULL OR a.fecha >= @fecha_desde)
      AND (@fecha_hasta  IS NULL OR a.fecha <= @fecha_hasta)
    ORDER BY a.fecha DESC, colaborador;
END;
GO

-- HU-11: indicadores por colaborador.
--   @rol_objetivo = 'ASESOR'     -> asesores del alcance (filtrable por supervisor y asesor)
--   @rol_objetivo = 'SUPERVISOR' -> Coordinador: todos los supervisores; Supervisor: él mismo
--   Efectividad = (puntuales + tardanzas) / (registros - justificados)
CREATE OR ALTER PROCEDURE dbo.usp_Reporte_Indicadores
    @solicitante_id INT,
    @rol_objetivo   VARCHAR(25) = 'ASESOR',
    @supervisor_id  INT  = NULL,
    @usuario_id     INT  = NULL,
    @fecha_desde    DATE = NULL,
    @fecha_hasta    DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @rol_solicitante VARCHAR(25) = (SELECT rol FROM dbo.Usuario WHERE usuario_id = @solicitante_id AND activo = 1);
    IF @rol_solicitante IS NULL OR @rol_solicitante = 'ASESOR'
        THROW 51004, N'No tienes permisos para consultar indicadores.', 1;
    IF @rol_objetivo NOT IN ('ASESOR','SUPERVISOR')
        THROW 51001, N'rol_objetivo debe ser ASESOR o SUPERVISOR.', 1;

    ;WITH alcance AS (
        SELECT u.usuario_id
        FROM dbo.Usuario u
        WHERE u.activo = 1 AND u.rol = @rol_objetivo
          AND (   u.usuario_id IN (SELECT usuario_id FROM dbo.fn_EquipoGestionable(@solicitante_id))
               OR (@rol_objetivo = 'SUPERVISOR' AND u.usuario_id = @solicitante_id) )
          AND (@supervisor_id IS NULL OR @rol_objetivo = 'SUPERVISOR' OR u.supervisor_id = @supervisor_id)
          AND (@usuario_id IS NULL OR u.usuario_id = @usuario_id)
    ),
    metricas AS (
        SELECT al.usuario_id,
               COUNT(a.asistencia_id)                                         AS registros,
               SUM(CASE WHEN a.estado = 'PUNTUAL'     THEN 1 ELSE 0 END)      AS puntuales,
               SUM(CASE WHEN a.estado = 'TARDANZA'    THEN 1 ELSE 0 END)      AS tardanzas,
               SUM(CASE WHEN a.estado = 'FALTA'       THEN 1 ELSE 0 END)      AS faltas,
               SUM(CASE WHEN a.estado = 'JUSTIFICADO' THEN 1 ELSE 0 END)      AS justificados,
               SUM(CASE WHEN a.estado = 'TARDANZA' THEN a.minutos_tardanza ELSE 0 END) AS minutos_tardanza
        FROM alcance al
        LEFT JOIN dbo.Asistencia a ON a.usuario_id = al.usuario_id
             AND (@fecha_desde IS NULL OR a.fecha >= @fecha_desde)
             AND (@fecha_hasta IS NULL OR a.fecha <= @fecha_hasta)
        GROUP BY al.usuario_id
    )
    SELECT u.usuario_id, u.dni, u.nombres, u.apellidos, u.rol, a.nombre AS area, u.tipo_jornada,
           u.supervisor_id, CONCAT(s.nombres, N' ', s.apellidos) AS supervisor_nombre,
           m.registros, m.puntuales, m.tardanzas, m.faltas, m.justificados, m.minutos_tardanza,
           CONCAT(RIGHT(CONCAT('0', m.minutos_tardanza / 60), 2), ':', RIGHT(CONCAT('0', m.minutos_tardanza % 60), 2)) AS tiempo_deuda,
           (SELECT COUNT(*) FROM dbo.Permiso pe WHERE pe.usuario_id = u.usuario_id AND pe.estado = 'APROBADO') AS permisos_aprobados,
           CASE WHEN m.registros - m.justificados > 0
                THEN CAST(ROUND(100.0 * m.puntuales / (m.registros - m.justificados), 0) AS INT) ELSE 100 END AS porcentaje_puntualidad,
           CASE WHEN m.registros - m.justificados > 0
                THEN CAST(ROUND(100.0 * (m.puntuales + m.tardanzas) / (m.registros - m.justificados), 0) AS INT) ELSE 100 END AS efectividad
    FROM metricas m
    INNER JOIN dbo.Usuario u ON u.usuario_id = m.usuario_id
    INNER JOIN dbo.Area a    ON a.area_id = u.area_id
    LEFT  JOIN dbo.Usuario s ON s.usuario_id = u.supervisor_id
    ORDER BY u.apellidos, u.nombres;
END;
GO

/* ---------------------------------------------------------------------
   8. DATOS DE PRUEBA (clave de todos los usuarios demo: 123456)
   --------------------------------------------------------------------- */
INSERT INTO dbo.Area (nombre) VALUES (N'Operaciones'), (N'Atención al Cliente'), (N'Sistemas y TI'), (N'Finanzas');
GO

INSERT INTO dbo.RangoHorario (rango_id, etiqueta, tipo_jornada, hora_inicio, hora_fin, tolerancia_minutos, max_minutos_entrada, max_minutos_salida)
VALUES (1, N'08:30 - 17:30 (Full Time)', 'FULL_TIME', '08:30', '17:30', 10, 60, 60),
       (2, N'09:00 - 15:00 (Semi Full)', 'SEMI_FULL', '09:00', '15:00', 10, 60, 60),
       (3, N'14:00 - 18:00 (Part Time)', 'PART_TIME', '14:00', '18:00',  5, 60, 60);
GO

SET IDENTITY_INSERT dbo.Usuario ON;
-- Primero el coordinador y los supervisores (los asesores referencian a su supervisor)
INSERT INTO dbo.Usuario (usuario_id, dni, nombres, apellidos, correo, password_hash, area_id, rol, tipo_jornada, supervisor_id, acepto_ley_datos, fecha_aceptacion_ley)
VALUES
 (3, '41234567', N'Ricardo', N'Salazar',  'ricardo.coordinador@asiscorp.pe', 'pbkdf2_sha256$600000$HEnRGXMC0OSvfa1QNWVAWQ==$IP0jO/EV2XIgLDrBBus/9xXVqJJXLRVyVcwlhTG5aWw=', 1, 'COORDINADOR_OPERACIONES', 'FULL_TIME', NULL, 1, '2026-11-02'),
 (2, '45678912', N'Laura',   N'Mendoza',  'laura.supervisor@asiscorp.pe',    'pbkdf2_sha256$600000$yJKM17vGxH3AxZZwPQCdFA==$yFLoKINhfuljs/XPTyBHGgWomCAfM8FCJKmzLAvR3j8=', 1, 'SUPERVISOR', 'FULL_TIME', 3, 1, '2026-11-02'),
 (5, '43987654', N'Diana',   N'Paredes',  'diana.supervisor@asiscorp.pe',    'pbkdf2_sha256$600000$Skl1JOCltLeTTwbZtV5ddg==$Z/Y/3wfErGU7UmRaHMqxH/EqucJzlM4PJEFm7wU4l7A=', 2, 'SUPERVISOR', 'FULL_TIME', 3, 1, '2026-11-02'),
 (1, '72345678', N'Robin',   N'Gutierrez','robin.asesor@asiscorp.pe',        'pbkdf2_sha256$600000$HlGA84Ol3PMa4jnlmZ+Oaw==$+dahnhlBrZOWMzMgdNDhvaHdlyDBSHfeTLZKPlB5VNs=', 1, 'ASESOR',     'FULL_TIME', 2, 1, '2026-11-03'),
 (4, '71234569', N'Carlos',  N'Quispe',   'carlos.quispe@asiscorp.pe',       'pbkdf2_sha256$600000$+v/tW85g/76DoxO5VxaOiQ==$Xq3P+TOOx/QH8IhqLE4POsdWdJ9iHxwc67lacIFR86U=', 1, 'ASESOR',     'PART_TIME', 2, 1, '2026-11-03'),
 (6, '74561238', N'Andrea',  N'Torres',   'andrea.torres@asiscorp.pe',       'pbkdf2_sha256$600000$bBdm5JWNf94dbIHNwN2Z4A==$i59GKh6R/sDMJACHDQVHhIG8DgJcSHkaLyylz9iAT64=', 2, 'ASESOR',     'SEMI_FULL', 5, 1, '2026-11-03');
SET IDENTITY_INSERT dbo.Usuario OFF;
DBCC CHECKIDENT ('dbo.Usuario', RESEED, 6) WITH NO_INFOMSGS;
GO

-- Programación de 6 semanas (09/11/2026 al 20/12/2026) para el equipo operativo
;WITH semanas AS (
    SELECT CAST('2026-11-09' AS DATE) AS lunes UNION ALL SELECT '2026-11-16' UNION ALL SELECT '2026-11-23'
    UNION ALL SELECT '2026-11-30' UNION ALL SELECT '2026-12-07' UNION ALL SELECT '2026-12-14'
), equipo AS (
    SELECT * FROM (VALUES (1, 1, 7), (2, 1, 7), (4, 3, 6), (5, 1, 7), (6, 2, 7)) v(usuario_id, rango_id, dia_descanso)
)
INSERT INTO dbo.ProgramacionSemanal (usuario_id, rango_id, fecha_inicio_semana, dia_descanso, asignado_por)
SELECT e.usuario_id, e.rango_id, s.lunes, e.dia_descanso,
       CASE WHEN e.usuario_id IN (2, 5) THEN 3 ELSE (SELECT supervisor_id FROM dbo.Usuario WHERE usuario_id = e.usuario_id) END
FROM equipo e CROSS JOIN semanas s;
GO

-- Historial de asistencia (09/11/2026 al 04/12/2026)
CREATE TABLE #SeedAsis (usuario_id INT, fecha DATE, hora_ingreso TIME(0), hora_salida TIME(0),
                        minutos_tardanza SMALLINT, estado VARCHAR(12), observacion NVARCHAR(250));
INSERT INTO #SeedAsis VALUES
    (1, N'2026-11-09', N'08:31:00', N'17:43:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-09', N'08:30:00', N'17:30:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-09', N'13:49:00', N'18:16:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-09', N'08:47:00', N'17:43:00', 17, N'TARDANZA', NULL),
    (6, N'2026-11-09', N'09:00:00', N'15:03:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-10', N'08:29:00', N'17:47:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-10', N'08:27:00', N'17:39:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-10', N'14:05:00', N'18:15:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-10', N'09:06:00', N'17:39:00', 36, N'TARDANZA', NULL),
    (6, N'2026-11-10', N'09:11:00', N'15:20:00', 11, N'TARDANZA', NULL),
    (1, N'2026-11-11', N'09:10:00', N'17:45:00', 40, N'TARDANZA', NULL),
    (2, N'2026-11-11', N'08:24:00', NULL, 0, N'FALTA', N'No marcó salida dentro del límite permitido (1 hora)'),
    (4, N'2026-11-11', N'13:51:00', N'18:15:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-11', N'08:39:00', N'17:43:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-11', N'08:46:00', N'15:10:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-12', N'08:28:00', N'17:35:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-12', N'08:40:00', N'17:46:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-12', N'13:50:00', N'18:15:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-12', N'08:58:00', N'17:41:00', 28, N'TARDANZA', NULL),
    (6, N'2026-11-12', N'09:08:00', N'15:04:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-13', N'08:48:00', N'17:32:00', 18, N'TARDANZA', NULL),
    (2, N'2026-11-13', N'08:15:00', N'17:44:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-13', N'14:01:00', N'18:03:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-13', N'08:17:00', N'17:36:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-13', N'09:04:00', N'15:02:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-14', N'08:25:00', N'17:31:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-14', N'08:20:00', N'17:40:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-14', N'08:45:00', N'17:30:00', 15, N'TARDANZA', NULL),
    (6, N'2026-11-14', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (4, N'2026-11-15', N'14:04:00', N'18:17:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-16', N'09:03:00', N'17:40:00', 33, N'TARDANZA', NULL),
    (2, N'2026-11-16', N'08:33:00', N'17:45:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-16', N'13:49:00', N'18:15:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-16', N'08:34:00', N'17:46:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-16', N'08:58:00', N'15:04:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-17', N'09:00:00', N'17:42:00', 30, N'TARDANZA', NULL),
    (2, N'2026-11-17', N'09:14:00', N'17:42:00', 44, N'TARDANZA', NULL),
    (4, N'2026-11-17', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (5, N'2026-11-17', N'08:17:00', N'17:41:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-17', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (1, N'2026-11-18', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (2, N'2026-11-18', N'08:39:00', N'17:30:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-18', N'13:55:00', N'18:14:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-18', N'08:18:00', N'17:44:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-18', N'09:10:00', N'15:18:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-19', N'08:28:00', N'17:44:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-19', N'08:36:00', N'17:47:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-19', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (5, N'2026-11-19', N'08:21:00', N'17:35:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-19', N'09:02:00', N'15:01:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-20', N'08:39:00', N'17:45:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-20', N'08:15:00', N'17:46:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-20', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (5, N'2026-11-20', N'08:31:00', N'17:34:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-20', N'08:50:00', N'15:13:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-21', N'08:17:00', N'17:35:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-21', N'08:23:00', N'17:43:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-21', N'08:20:00', N'17:45:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-21', N'09:01:00', N'15:08:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-22', N'14:19:00', N'18:02:00', 19, N'TARDANZA', NULL),
    (1, N'2026-11-23', N'09:02:00', N'17:35:00', 32, N'TARDANZA', NULL),
    (2, N'2026-11-23', N'09:03:00', N'17:41:00', 33, N'TARDANZA', NULL),
    (4, N'2026-11-23', N'14:03:00', N'18:06:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-23', N'08:37:00', N'17:48:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-23', N'09:29:00', N'15:17:00', 29, N'TARDANZA', NULL),
    (1, N'2026-11-24', N'08:40:00', N'17:43:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-24', N'08:36:00', N'17:41:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-24', N'14:17:00', N'18:03:00', 17, N'TARDANZA', NULL),
    (5, N'2026-11-24', N'08:23:00', N'17:32:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-24', N'08:55:00', N'15:08:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-25', N'08:28:00', N'17:38:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-25', N'08:15:00', N'17:37:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-25', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (5, N'2026-11-25', N'08:36:00', N'17:41:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-25', N'08:59:00', N'15:20:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-26', N'08:16:00', N'17:40:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-26', N'08:34:00', N'17:33:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-26', N'14:01:00', N'18:08:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-26', N'08:26:00', N'17:43:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-26', N'09:29:00', N'15:09:00', 29, N'TARDANZA', NULL),
    (1, N'2026-11-27', N'08:48:00', N'17:43:00', 18, N'TARDANZA', NULL),
    (2, N'2026-11-27', N'08:15:00', N'17:40:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-27', N'13:46:00', N'18:03:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-27', N'08:18:00', N'17:34:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-27', N'09:04:00', N'15:20:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-28', N'08:28:00', N'17:41:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-11-28', N'08:27:00', N'17:43:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-28', N'08:39:00', N'17:47:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-28', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (4, N'2026-11-29', N'14:02:00', N'18:12:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-11-30', N'08:50:00', N'17:30:00', 20, N'TARDANZA', NULL),
    (2, N'2026-11-30', N'08:30:00', N'17:40:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-11-30', N'14:05:00', N'18:05:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-11-30', N'08:35:00', N'17:46:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-11-30', N'09:32:00', N'15:10:00', 32, N'TARDANZA', NULL),
    (1, N'2026-12-01', N'08:15:00', N'17:37:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-12-01', N'08:22:00', N'17:34:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-12-01', N'14:31:00', N'18:11:00', 31, N'TARDANZA', NULL),
    (5, N'2026-12-01', N'08:55:00', N'17:38:00', 25, N'TARDANZA', NULL),
    (6, N'2026-12-01', N'08:51:00', N'15:14:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-12-02', N'08:32:00', N'17:48:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-12-02', N'08:20:00', N'17:34:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-12-02', N'13:45:00', N'18:16:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-12-02', N'08:40:00', N'17:35:00', 0, N'PUNTUAL', NULL),
    (6, N'2026-12-02', N'08:56:00', N'15:08:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-12-03', N'08:38:00', N'17:30:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-12-03', N'08:37:00', N'17:48:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-12-03', N'13:57:00', N'18:16:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-12-03', N'08:51:00', N'17:33:00', 21, N'TARDANZA', NULL),
    (6, N'2026-12-03', N'09:08:00', N'15:17:00', 0, N'PUNTUAL', NULL),
    (1, N'2026-12-04', N'08:16:00', N'17:36:00', 0, N'PUNTUAL', NULL),
    (2, N'2026-12-04', N'08:24:00', N'17:39:00', 0, N'PUNTUAL', NULL),
    (4, N'2026-12-04', N'13:57:00', N'18:20:00', 0, N'PUNTUAL', NULL),
    (5, N'2026-12-04', NULL, NULL, 0, N'FALTA', N'No registró ingreso dentro del límite permitido (1 hora)'),
    (6, N'2026-12-04', N'09:00:00', N'15:11:00', 0, N'PUNTUAL', NULL);

INSERT INTO dbo.Asistencia (usuario_id, programacion_id, fecha, hora_ingreso, hora_salida, minutos_tardanza, estado, observacion_sistema)
SELECT s.usuario_id, p.programacion_id, s.fecha, s.hora_ingreso, s.hora_salida, s.minutos_tardanza, s.estado, s.observacion
FROM #SeedAsis s
INNER JOIN dbo.ProgramacionSemanal p
        ON p.usuario_id = s.usuario_id AND s.fecha BETWEEN p.fecha_inicio_semana AND p.fecha_fin_semana;
DROP TABLE #SeedAsis;
GO

-- Solicitudes de permiso (las pendientes coinciden con faltas del historial para demostrar la justificación)
INSERT INTO dbo.Permiso (usuario_id, tipo, fecha_inicio, fecha_fin, motivo, estado, observacion_rrhh, evaluado_por, fecha_solicitud, fecha_evaluacion)
VALUES
 (1, 'MEDICO',        '2026-11-18', '2026-11-18', N'Descanso médico por faringitis aguda. Adjunta certificado de la clínica.', 'PENDIENTE', NULL, NULL, '2026-11-18 14:00', NULL),
 (4, 'MEDICO',        '2026-11-19', '2026-11-20', N'Extracción dental programada y reposo postoperatorio (EsSalud).',          'PENDIENTE', NULL, NULL, '2026-11-18 10:30', NULL),
 (6, 'MEDICO',        '2026-11-17', '2026-11-17', N'Control oftalmológico con dilatación pupilar.',                             'PENDIENTE', NULL, NULL, '2026-11-17 18:20', NULL),
 (1, 'MEDICO',        '2026-11-05', '2026-11-05', N'Atención de emergencia por lumbalgia. Certificado médico adjunto.',        'APROBADO',  N'Certificado médico validado por Operaciones.', 2, '2026-11-05 20:00', '2026-11-06 09:15'),
 (2, 'JUSTIFICACION', '2026-11-11', '2026-11-11', N'Corte de fluido eléctrico en la sede impidió registrar la salida a tiempo.', 'PENDIENTE', NULL, NULL, '2026-11-12 08:40', NULL);
GO

/* ---------------------------------------------------------------------
   9. PRUEBAS RÁPIDAS (descomentar y ejecutar de a una)
   ---------------------------------------------------------------------
EXEC dbo.usp_Usuario_ObtenerPorCorreo @correo = 'robin.asesor@asiscorp.pe';
EXEC dbo.usp_Programacion_ObtenerVigente @usuario_id = 1, @fecha = '2026-12-07';
EXEC dbo.usp_Asistencia_RegistrarIngreso @usuario_id = 1, @hora = '08:43', @fecha = '2026-12-07';   -- TARDANZA 13 min
EXEC dbo.usp_Asistencia_RegistrarIngreso @usuario_id = 1, @hora = '08:50', @fecha = '2026-12-07';   -- error 51003
EXEC dbo.usp_Asistencia_RegistrarSalida  @usuario_id = 1, @hora = '17:35', @fecha = '2026-12-07';
EXEC dbo.usp_Asistencia_ListarPorUsuario @usuario_id = 1;
EXEC dbo.usp_Permiso_ListarGestionables  @solicitante_id = 2, @estado = 'PENDIENTE';
EXEC dbo.usp_Permiso_Evaluar @permiso_id = 2, @estado = 'APROBADO', @observacion = NULL, @evaluador_id = 2;  -- FALTA -> JUSTIFICADO
EXEC dbo.usp_Permiso_Evaluar @permiso_id = 3, @estado = 'RECHAZADO', @observacion = NULL, @evaluador_id = 2; -- error 51004 (Andrea es de Diana)
EXEC dbo.usp_Programacion_Asignar @solicitante_id = 2, @usuario_id = 4, @rango_id = 3, @fecha_inicio_semana = '2026-12-21', @dia_descanso = 6;
EXEC dbo.usp_Programacion_CargaMasiva @solicitante_id = 2,
     @filas_json = N'[{"fila":2,"dni":"72345678","inicio_semana":"2026-12-21","rango_id":"1","dia_descanso":"7"},
                     {"fila":3,"dni":"74561238","inicio_semana":"2026-12-21","rango_id":"2","dia_descanso":"7"}]';
EXEC dbo.usp_Asistencia_AuditarCierreDia @fecha = '2026-12-05';
EXEC dbo.usp_Reporte_Asistencia  @solicitante_id = 3, @area_id = 1;
EXEC dbo.usp_Reporte_Indicadores @solicitante_id = 3, @rol_objetivo = 'ASESOR', @supervisor_id = 2;
EXEC dbo.usp_Reporte_Indicadores @solicitante_id = 3, @rol_objetivo = 'SUPERVISOR';
   --------------------------------------------------------------------- */
PRINT N'PartnerServiceDB creada correctamente.';
GO
