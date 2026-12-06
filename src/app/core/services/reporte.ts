import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../config/api.config';
import { FilaReporteAsistencia, ReporteIndicadores } from '../models/asistencia';

export interface FiltrosReporte {
  area_id?: number | null;
  tipo_jornada?: string | null;
  estado?: string | null;
  desde?: string | null;
  hasta?: string | null;
}

export interface FiltrosIndicadores {
  rol_objetivo: 'ASESOR' | 'SUPERVISOR';
  supervisor_id?: number | null;
  usuario_id?: number | null;
  desde?: string | null;
  hasta?: string | null;
}

function aParametros(filtros: object): HttpParams {
  let params = new HttpParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor !== null && valor !== undefined && valor !== '' && valor !== 'TODOS' && valor !== 'TODAS') {
      params = params.set(clave, String(valor));
    }
  }
  return params;
}

/** HU-05 / HU-10 / HU-11: λ partner-reportes. */
@Injectable({ providedIn: 'root' })
export class ReporteService {
  private http = inject(HttpClient);
  private url = `${API_URL}/reportes`;

  auditarCierre(fecha?: string): Observable<{ fecha_auditada: string; faltas_sin_salida: number; registros_sin_ingreso: number }> {
    return this.http.post<{ fecha_auditada: string; faltas_sin_salida: number; registros_sin_ingreso: number }>(
      `${this.url}/auditoria`, fecha ? { fecha } : {});
  }

  asistencia(filtros: FiltrosReporte): Observable<FilaReporteAsistencia[]> {
    return this.http.get<FilaReporteAsistencia[]>(`${this.url}/asistencia`, { params: aParametros(filtros) });
  }

  indicadores(filtros: FiltrosIndicadores): Observable<ReporteIndicadores> {
    return this.http.get<ReporteIndicadores>(`${this.url}/indicadores`, { params: aParametros(filtros) });
  }
}
