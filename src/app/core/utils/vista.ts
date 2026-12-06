import { ChangeDetectorRef } from '@angular/core';
import { MonoTypeOperatorFunction, finalize } from 'rxjs';

/**
 * La aplicación usa detección de cambios sin zone.js (zoneless, predeterminado en Angular 21+).
 * Al terminar una petición (con éxito o con error) se marca el componente para repintarse,
 * de modo que la vista refleje los datos y estados de carga actualizados en subscribe().
 */
export function refrescarVista<T>(cdr: ChangeDetectorRef): MonoTypeOperatorFunction<T> {
  return finalize(() => cdr.markForCheck());
}
