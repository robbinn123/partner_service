import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../config/api.config';
import { EstadoPermiso, NuevaSolicitudPermiso, Permiso } from '../models/permiso';

/** HU-06 / HU-07: λ partner-permisos. */
@Injectable({ providedIn: 'root' })
export class PermisoService {
  private http = inject(HttpClient);
  private url = `${API_URL}/permisos`;

  registrar(solicitud: NuevaSolicitudPermiso): Observable<{ mensaje: string; permiso: Permiso }> {
    return this.http.post<{ mensaje: string; permiso: Permiso }>(`${this.url}/solicitudes`, solicitud);
  }

  misSolicitudes(): Observable<Permiso[]> {
    return this.http.get<Permiso[]>(`${this.url}/mis-solicitudes`);
  }

  bandeja(estado?: EstadoPermiso): Observable<Permiso[]> {
    const params = estado ? new HttpParams().set('estado', estado) : undefined;
    return this.http.get<Permiso[]>(`${this.url}/bandeja`, { params });
  }

  evaluar(permisoId: number, estado: 'APROBADO' | 'RECHAZADO', observacion: string): Observable<{ mensaje: string; permiso: Permiso }> {
    return this.http.put<{ mensaje: string; permiso: Permiso }>(`${this.url}/${permisoId}/evaluacion`, {
      estado,
      observacion: observacion || null
    });
  }
}
