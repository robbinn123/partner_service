export interface ProgramacionSemanal {
  programacion_id: number;
  usuario_id: number;
  rango_id: number;
  fecha_inicio_semana: string;
  fecha_fin_semana: string;
  dia_descanso: number;
}

/** Turno vigente devuelto por GET /asistencia/turno (programación + rango horario). */
export interface TurnoVigente extends ProgramacionSemanal {
  fecha_consulta: string;
  dia_semana_actual: number;
  es_dia_descanso: boolean;
  etiqueta: string;
  tipo_jornada: string;
  hora_inicio: string;
  hora_fin: string;
  tolerancia_minutos: number;
  max_minutos_entrada: number;
  max_minutos_salida: number;
  modo_demo: boolean;
}

export interface ProgramacionEquipo {
  usuario_id: number;
  dni: string;
  nombres: string;
  apellidos: string;
  rol: string;
  tipo_jornada: string;
  programacion_id: number | null;
  rango_id: number | null;
  etiqueta: string | null;
  fecha_inicio_semana: string | null;
  fecha_fin_semana: string | null;
  dia_descanso: number | null;
}

export interface ResultadoCargaMasiva {
  mensaje: string;
  aplicadas: number;
  con_error: number;
  detalle: { fila: number; dni: string; resultado: 'OK' | 'ERROR'; mensaje: string }[];
}
