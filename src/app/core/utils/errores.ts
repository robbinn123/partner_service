import { HttpErrorResponse } from '@angular/common/http';

/** Traduce el error HTTP de la API a un mensaje legible para el usuario. */
export function mensajeDeError(error: unknown, porDefecto = 'No se pudo completar la operación.'): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'No se pudo conectar con el servidor. Verifique su conexión a internet.';
    const mensaje = error.error && typeof error.error === 'object' ? error.error.mensaje : null;
    if (mensaje) return mensaje;
    if (error.status === 401) return 'Su sesión expiró. Inicie sesión nuevamente.';
    if (error.status === 403) return 'No tiene permisos para realizar esta operación.';
    if (error.status >= 500) return 'El servicio no está disponible en este momento. Intente nuevamente.';
  }
  return porDefecto;
}
