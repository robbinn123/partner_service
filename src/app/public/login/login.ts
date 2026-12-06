import { ChangeDetectorRef, Component, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth';
import { mensajeDeError } from '../../core/utils/errores';
import { refrescarVista } from '../../core/utils/vista';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login.html'
})
export class Login {
  private cdr = inject(ChangeDetectorRef);
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  /** Query param ?sesion=expirada (enlazado por withComponentInputBinding). */
  sesion = input<string | undefined>();

  errorLogin = '';
  cargando = false;

  form = this.fb.group({
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(120)]],
    password: ['', [Validators.required, Validators.maxLength(64)]]
  });

  ingresar(): void {
    this.errorLogin = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { correo, password } = this.form.getRawValue();
    this.cargando = true;
    this.authService.login(correo!.trim(), password!).pipe(refrescarVista(this.cdr)).subscribe({
      next: usuario => {
        this.cargando = false;
        this.router.navigate([this.authService.rutaInicio(usuario)]);
      },
      error: err => {
        this.cargando = false;
        this.errorLogin = mensajeDeError(err, 'No se pudo iniciar sesión.');
      }
    });
  }
}
