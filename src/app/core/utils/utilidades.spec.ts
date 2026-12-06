import { HttpErrorResponse } from '@angular/common/http';
import { aHorasMinutos, esLunes, proximoLunes } from './fechas';
import { mensajeDeError } from './errores';
import { celdaCsv } from './archivos';

describe('Utilidades', () => {
  it('calcula el próximo lunes y valida lunes (HU-08)', () => {
    expect(proximoLunes('2026-12-03')).toBe('2026-12-07');
    expect(proximoLunes('2026-12-07')).toBe('2026-12-14');
    expect(esLunes('2026-12-07')).toBe(true);
    expect(esLunes('2026-12-08')).toBe(false);
  });

  it('convierte minutos a hh:mm (HU-11)', () => {
    expect(aHorasMinutos(75)).toBe('01:15');
    expect(aHorasMinutos(0)).toBe('00:00');
  });

  it('muestra el mensaje de negocio devuelto por la API', () => {
    const e = new HttpErrorResponse({ status: 409, error: { mensaje: 'El DNI ingresado ya se encuentra registrado.' } });
    expect(mensajeDeError(e)).toContain('DNI');
    expect(mensajeDeError(new HttpErrorResponse({ status: 0 }))).toContain('conectar');
  });

  it('escapa valores para CSV', () => {
    expect(celdaCsv('a;b')).toBe('"a;b"');
    expect(celdaCsv(null)).toBe('');
  });
});
