export type RolUsuario = 'ASESOR' | 'SUPERVISOR' | 'COORDINADOR_OPERACIONES';
export type TipoJornada = 'FULL_TIME' | 'PART_TIME' | 'SEMI_FULL';

export interface Usuario {
  usuario_id: number;
  dni: string;
  nombres: string;
  apellidos: string;
  correo: string;
  area_id: number;
  area: string;
  rol: RolUsuario;
  tipo_jornada: TipoJornada;
  supervisor_id: number | null;
  supervisor_nombre?: string | null;
  acepto_ley_datos?: boolean;
  activo?: boolean;
}

export interface Area {
  area_id: number;
  nombre: string;
}

export interface RegistroUsuario {
  dni: string;
  nombres: string;
  apellidos: string;
  correo: string;
  password: string;
  area_id: number;
  tipo_jornada: TipoJornada;
  acepto_ley_datos: boolean;
}

export interface RespuestaLogin {
  token: string;
  tipo: 'Bearer';
  expira_en: number;
  usuario: Usuario;
}
