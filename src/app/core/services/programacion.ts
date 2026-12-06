import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../config/api.config';
import { RangoHorario } from '../models/rango-horario';
import { ProgramacionEquipo, ProgramacionSemanal, ResultadoCargaMasiva } from '../models/programacion-semanal';
import { Usuario } from '../models/usuario';

/** HU-08 / HU-09: λ partner-programacion. */
@Injectable({ providedIn: 'root' })
export class ProgramacionService {
  private http = inject(HttpClient);
  private url = `${API_URL}/programacion`;

  rangos(): Observable<RangoHorario[]> {
    return this.http.get<RangoHorario[]>(`${this.url}/rangos`);
  }

  colaboradores(): Observable<Usuario[]> {
    return this.http.get<Usuario[]>(`${this.url}/colaboradores`);
  }

  equipo(inicioSemana?: string): Observable<ProgramacionEquipo[]> {
    const params = inicioSemana ? new HttpParams().set('inicio_semana', inicioSemana) : undefined;
    return this.http.get<ProgramacionEquipo[]>(`${this.url}/equipo`, { params });
  }

  asignar(datos: { usuario_id: number; rango_id: number; fecha_inicio_semana: string; dia_descanso: number }):
    Observable<{ mensaje: string; programacion: ProgramacionSemanal }> {
    return this.http.put<{ mensaje: string; programacion: ProgramacionSemanal }>(`${this.url}/asignacion`, datos);
  }

  plantilla(inicioSemana: string): Observable<{ nombre_archivo: string; csv: string }> {
    return this.http.get<{ nombre_archivo: string; csv: string }>(`${this.url}/plantilla`, {
      params: new HttpParams().set('inicio_semana', inicioSemana)
    });
  }

  cargaMasiva(csv: string): Observable<ResultadoCargaMasiva> {
    return this.http.post<ResultadoCargaMasiva>(`${this.url}/carga-masiva`, { csv });
  }
}
