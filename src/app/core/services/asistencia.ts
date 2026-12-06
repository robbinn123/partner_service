import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../config/api.config';
import { Asistencia } from '../models/asistencia';
import { TurnoVigente } from '../models/programacion-semanal';

/** HU-03 / HU-04: λ partner-asistencia. */
@Injectable({ providedIn: 'root' })
export class AsistenciaService {
  private http = inject(HttpClient);
  private url = `${API_URL}/asistencia`;

  turnoVigente(): Observable<TurnoVigente> {
    return this.http.get<TurnoVigente>(`${this.url}/turno`);
  }

  asistenciaDeHoy(): Observable<Asistencia | null> {
    return this.http.get<Asistencia | null>(`${this.url}/hoy`);
  }

  /** horaSimulada solo es considerada por la API cuando MODO_DEMO=true. */
  marcarIngreso(horaSimulada?: string): Observable<Asistencia> {
    return this.http.post<Asistencia>(`${this.url}/ingreso`, horaSimulada ? { hora: horaSimulada } : {});
  }

  marcarSalida(horaSimulada?: string): Observable<Asistencia> {
    return this.http.post<Asistencia>(`${this.url}/salida`, horaSimulada ? { hora: horaSimulada } : {});
  }

  historial(desde?: string, hasta?: string): Observable<Asistencia[]> {
    let params = new HttpParams();
    if (desde) params = params.set('desde', desde);
    if (hasta) params = params.set('hasta', hasta);
    return this.http.get<Asistencia[]>(`${this.url}/historial`, { params });
  }
}
