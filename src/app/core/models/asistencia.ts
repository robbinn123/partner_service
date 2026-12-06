export type EstadoAsistencia = 'PUNTUAL' | 'TARDANZA' | 'FALTA' | 'DESCANSO' | 'JUSTIFICADO';

export interface Asistencia {
  asistencia_id: number;
  usuario_id: number;
  programacion_id: number | null;
  fecha: string;
  hora_ingreso: string | null;
  hora_salida: string | null;
  minutos_tardanza: number;
  estado: EstadoAsistencia;
  observacion_sistema: string | null;
  turno?: string | null;
  mensaje?: string;
}

/** Fila del reporte consolidado (HU-10). */
export interface FilaReporteAsistencia extends Asistencia {
  dni: string;
  colaborador: string;
  rol: string;
  area_id: number;
  area: string;
  tipo_jornada: string;
  supervisor_id: number | null;
  supervisor_nombre: string | null;
}

/** Indicadores por colaborador (HU-11). */
export interface IndicadorColaborador {
  usuario_id: number;
  dni: string;
  nombres: string;
  apellidos: string;
  rol: string;
  area: string;
  tipo_jornada: string;
  supervisor_id: number | null;
  supervisor_nombre: string | null;
  registros: number;
  puntuales: number;
  tardanzas: number;
  faltas: number;
  justificados: number;
  minutos_tardanza: number;
  tiempo_deuda: string;
  permisos_aprobados: number;
  porcentaje_puntualidad: number;
  efectividad: number;
}

export interface KpisResumen {
  colaboradores: number;
  registros: number;
  puntuales: number;
  tardanzas: number;
  faltas: number;
  justificados: number;
  minutos_tardanza: number;
  permisos_aprobados: number;
  porcentaje_puntualidad: number;
  efectividad: number;
  tiempo_deuda: string;
}

export interface ReporteIndicadores {
  kpis: KpisResumen;
  detalle: IndicadorColaborador[];
}
