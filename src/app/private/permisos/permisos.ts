import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { PermisoService } from '../../core/services/permiso';
import { Permiso, TipoPermiso } from '../../core/models/permiso';
import { mensajeDeError } from '../../core/utils/errores';
import { refrescarVista } from '../../core/utils/vista';

/** HU-06: registro de descansos médicos, permisos y justificaciones. */
@Component({
  selector: 'app-permisos',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './permisos.html'
})
export class Permisos implements OnInit {
  private cdr = inject(ChangeDetectorRef);
  private fb = inject(FormBuilder);
  private permisoService = inject(PermisoService);

  misPermisos: Permiso[] = [];
  mensajeExito = '';
  mensajeError = '';
  enviando = false;

  form = this.fb.group(
    {
      tipo: ['JUSTIFICACION' as TipoPermiso, Validators.required],
      fecha_inicio: ['', Validators.required],
      fecha_fin: ['', Validators.required],
      motivo: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(500)]]
    },
    { validators: Permisos.validarRangoFechas }
  );

  static validarRangoFechas(group: AbstractControl): ValidationErrors | null {
    const inicio = group.get('fecha_inicio')?.value;
    const fin = group.get('fecha_fin')?.value;
    return inicio && fin && fin < inicio ? { rangoInvalido: true } : null;
  }

  ngOnInit(): void {
    this.cargarPermisos();
  }

  cargarPermisos(): void {
    this.permisoService.misSolicitudes().pipe(refrescarVista(this.cdr)).subscribe({
      next: p => (this.misPermisos = p),
      error: err => (this.mensajeError = mensajeDeError(err, 'No se pudieron cargar tus solicitudes.'))
    });
  }

  enviarSolicitud(): void {
    this.mensajeExito = '';
    this.mensajeError = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.enviando = true;
    this.permisoService.registrar({
      tipo: v.tipo as TipoPermiso,
      fecha_inicio: v.fecha_inicio!,
      fecha_fin: v.fecha_fin!,
      motivo: v.motivo!.trim()
    }).pipe(refrescarVista(this.cdr)).subscribe({
      next: r => {
        this.enviando = false;
        this.mensajeExito = r.mensaje;
        this.form.reset({ tipo: 'JUSTIFICACION', fecha_inicio: '', fecha_fin: '', motivo: '' });
        this.cargarPermisos();
      },
      error: err => {
        this.enviando = false;
        this.mensajeError = mensajeDeError(err, 'No se pudo registrar la solicitud.');
      }
    });
  }
}
