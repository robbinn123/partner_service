import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { API_URL } from '../config/api.config';
import { Area, RegistroUsuario, RespuestaLogin, RolUsuario, Usuario } from '../models/usuario';

const CLAVE_TOKEN = 'ps_token';
const CLAVE_USUARIO = 'ps_usuario';
export const ROLES_GESTION: RolUsuario[] = ['SUPERVISOR', 'COORDINADOR_OPERACIONES'];

/**
 * HU-01 / HU-02: autenticación con JWT emitido por la Lambda partner-auth.
 * El token se guarda en sessionStorage (se elimina al cerrar el navegador) y
 * el interceptor lo envía como "Authorization: Bearer <token>".
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);

  readonly usuarioActual = signal<Usuario | null>(this.leerUsuario());
  readonly esGestor = computed(() => {
    const u = this.usuarioActual();
    return !!u && ROLES_GESTION.includes(u.rol);
  });

  login(correo: string, password: string): Observable<Usuario> {
    return this.http.post<RespuestaLogin>(`${API_URL}/auth/login`, { correo, password }).pipe(
      tap(r => this.guardarSesion(r.token, r.usuario)),
      map(r => r.usuario)
    );
  }

  registrar(datos: RegistroUsuario): Observable<{ mensaje: string; usuario: Usuario }> {
    return this.http.post<{ mensaje: string; usuario: Usuario }>(`${API_URL}/auth/registro`, datos);
  }

  /** Consulta RENIEC (Decolecta) a través de la Lambda: el token nunca llega al navegador. */
  consultarDni(dni: string): Observable<{ dni: string; nombres: string; apellidos: string }> {
    return this.http.get<{ dni: string; nombres: string; apellidos: string }>(`${API_URL}/auth/dni/${dni}`);
  }

  areas(): Observable<Area[]> {
    return this.http.get<Area[]>(`${API_URL}/auth/areas`);
  }

  logout(): void {
    this.almacen()?.removeItem(CLAVE_TOKEN);
    this.almacen()?.removeItem(CLAVE_USUARIO);
    this.usuarioActual.set(null);
  }

  getUsuarioActual(): Usuario | null {
    return this.usuarioActual();
  }

  getToken(): string | null {
    const token = this.almacen()?.getItem(CLAVE_TOKEN) ?? null;
    if (token && this.tokenExpirado(token)) {
      this.logout();
      return null;
    }
    return token;
  }

  estaAutenticado(): boolean {
    return !!this.getToken() && !!this.usuarioActual();
  }

  rutaInicio(usuario: Usuario | null = this.usuarioActual()): string {
    return usuario && ROLES_GESTION.includes(usuario.rol) ? '/panel-rrhh' : '/marcacion';
  }

  private guardarSesion(token: string, usuario: Usuario): void {
    this.almacen()?.setItem(CLAVE_TOKEN, token);
    this.almacen()?.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    this.usuarioActual.set(usuario);
  }

  private leerUsuario(): Usuario | null {
    try {
      const texto = this.almacen()?.getItem(CLAVE_USUARIO);
      return texto ? (JSON.parse(texto) as Usuario) : null;
    } catch {
      return null;
    }
  }

  private tokenExpirado(token: string): boolean {
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now();
    } catch {
      return true;
    }
  }

  private almacen(): Storage | null {
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
      return null;
    }
  }
}
