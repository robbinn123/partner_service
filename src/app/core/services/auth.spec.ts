import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { API_URL } from '../config/api.config';

function tokenFalso(segundosVigencia: number): string {
  const payload = btoa(JSON.stringify({ sub: '1', rol: 'ASESOR', exp: Math.floor(Date.now() / 1000) + segundosVigencia }));
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.firma`;
}

const USUARIO = {
  usuario_id: 1, dni: '72345678', nombres: 'Robin', apellidos: 'Gutierrez', correo: 'robin.asesor@asiscorp.pe',
  area_id: 1, area: 'Operaciones', rol: 'ASESOR', tipo_jornada: 'FULL_TIME', supervisor_id: 2
};

describe('AuthService + authInterceptor (HU-01)', () => {
  let servicio: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])]
    });
    servicio = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('inicia sesión contra /auth/login y guarda la sesión', () => {
    servicio.login('robin.asesor@asiscorp.pe', '123456').subscribe();
    const req = http.expectOne(`${API_URL}/auth/login`);
    expect(req.request.method).toBe('POST');
    req.flush({ token: tokenFalso(3600), tipo: 'Bearer', expira_en: 3600, usuario: USUARIO });

    expect(servicio.estaAutenticado()).toBe(true);
    expect(servicio.usuarioActual()?.nombres).toBe('Robin');
    expect(servicio.rutaInicio()).toBe('/marcacion');
  });

  it('el interceptor envía el token como Bearer', () => {
    const token = tokenFalso(3600);
    sessionStorage.setItem('ps_token', token);
    TestBed.inject(HttpClient).get(`${API_URL}/asistencia/historial`).subscribe();
    const req = http.expectOne(`${API_URL}/asistencia/historial`);
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    req.flush([]);
  });

  it('descarta un token vencido', () => {
    sessionStorage.setItem('ps_token', tokenFalso(-10));
    expect(servicio.getToken()).toBeNull();
  });

  it('cierra la sesión si la API responde 401', () => {
    sessionStorage.setItem('ps_token', tokenFalso(3600));
    sessionStorage.setItem('ps_usuario', JSON.stringify(USUARIO));
    TestBed.inject(HttpClient).get(`${API_URL}/auth/me`).subscribe({ error: () => undefined });
    http.expectOne(`${API_URL}/auth/me`).flush({ mensaje: 'expirado' }, { status: 401, statusText: 'Unauthorized' });
    expect(sessionStorage.getItem('ps_token')).toBeNull();
  });
});
