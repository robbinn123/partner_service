import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, filter, switchMap, tap, catchError, of } from 'rxjs';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth';
import { Area, TipoJornada } from '../../core/models/usuario';
import { mensajeDeError } from '../../core/utils/errores';
import { refrescarVista } from '../../core/utils/vista';

/** Política de contraseña: 8 a 64 caracteres con letras y números (igual que la API). */
function politicaPassword(control: AbstractControl): ValidationErrors | null {
  const v = String(control.value || '');
  return v.length >= 8 && v.length <= 64 && /[A-Za-z]/.test(v) && /\d/.test(v) ? null : { politica: true };
}

@Component({
  selector: 'app-registro',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './registro.html'
})
export class Registro implements OnInit {
  private cdr = inject(ChangeDetectorRef);
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  areas: Area[] = [];
  consultandoDni = false;
  estadoDni: 'validado' | 'no-encontrado' | 'error' | null = null;
  mensajeDni = '';
  mensajeError = '';
  mensajeExito = '';
  cargando = false;

  form = this.fb.group({
    dni: ['', [Validators.required, Validators.pattern(/^\d{8}$/)]],
    nombres: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    apellidos: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(120)]],
    password: ['', [Validators.required, politicaPassword]],
    area_id: [null as number | null, Validators.required],
    tipo_jornada: ['FULL_TIME' as TipoJornada, Validators.required],
    acepto_ley_datos: [false, Validators.requiredTrue]
  });

  ngOnInit(): void {
    this.authService.areas().pipe(refrescarVista(this.cdr)).subscribe({
      next: areas => {
        this.areas = areas;
        if (areas.length && !this.form.value.area_id) this.form.patchValue({ area_id: areas[0].area_id });
      },
      error: err => (this.mensajeError = mensajeDeError(err, 'No se pudo cargar el catálogo de áreas.'))
    });

    // Autocompletado con RENIEC al ingresar los 8 dígitos del DNI
    this.form.controls.dni.valueChanges.pipe(
      debounceTime(400),
      distinctUntilChanged(),
      tap(() => { this.estadoDni = null; this.mensajeDni = ''; }),
      filter(dni => /^\d{8}$/.test(dni || '')),
      tap(() => { this.consultandoDni = true; this.cdr.markForCheck(); }),
      switchMap(dni => this.authService.consultarDni(dni!).pipe(
        catchError(err => {
          this.estadoDni = err?.status === 404 ? 'no-encontrado' : 'error';
          this.mensajeDni = mensajeDeError(err, 'No se pudo consultar el DNI. Complete sus datos manualmente.');
          return of(null);
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(datos => {
      this.consultandoDni = false;
      if (datos) {
        this.form.patchValue({ nombres: datos.nombres, apellidos: datos.apellidos });
        this.estadoDni = 'validado';
        this.mensajeDni = 'Datos obtenidos de RENIEC. Verifique que sean correctos.';
      }
      this.cdr.markForCheck();
    });
  }

  invalido(campo: string): boolean {
    const c = this.form.get(campo);
    return !!c && c.touched && c.invalid;
  }

  registrar(): void {
    this.mensajeError = '';
    this.mensajeExito = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.cargando = true;
    this.authService.registrar({
      dni: v.dni!,
      nombres: v.nombres!.trim(),
      apellidos: v.apellidos!.trim(),
      correo: v.correo!.trim().toLowerCase(),
      password: v.password!,
      area_id: Number(v.area_id),
      tipo_jornada: v.tipo_jornada as TipoJornada,
      acepto_ley_datos: v.acepto_ley_datos === true
    }).pipe(refrescarVista(this.cdr)).subscribe({
      next: () => {
        this.cargando = false;
        this.mensajeExito = 'Registro exitoso. Redirigiendo al inicio de sesión...';
        setTimeout(() => this.router.navigate(['/login']), 1500);
      },
      error: err => {
        this.cargando = false;
        this.mensajeError = mensajeDeError(err, 'No se pudo completar el registro.');
      }
    });
  }
}
