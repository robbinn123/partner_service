export type TipoPermiso = 'MEDICO' | 'PERSONAL' | 'JUSTIFICACION';
export type EstadoPermiso = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';

export interface Permiso {
  permiso_id: number;
  usuario_id: number;
  tipo: TipoPermiso;
  fecha_inicio: string;
  fecha_fin: string;
  motivo: string;
  estado: EstadoPermiso;
  observacion_rrhh: string | null;
  evaluado_por: number | null;
  evaluador_nombre?: string | null;
  fecha_solicitud?: string;
  // Campos de la bandeja jerárquica (HU-07)
  dni?: string;
  colaborador?: string;
  rol?: string;
  area?: string;
  supervisor_nombre?: string | null;
}

export interface NuevaSolicitudPermiso {
  tipo: TipoPermiso;
  fecha_inicio: string;
  fecha_fin: string;
  motivo: string;
}
