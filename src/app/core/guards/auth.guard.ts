import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';
import { RolUsuario } from '../models/usuario';

/** Protege las rutas privadas: exige sesión vigente y, opcionalmente, un rol (data.roles). */
export const authGuard: CanActivateFn = route => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.estaAutenticado()) {
    return router.createUrlTree(['/login']);
  }
  const roles = route.data?.['roles'] as RolUsuario[] | undefined;
  const usuario = auth.getUsuarioActual();
  if (roles && usuario && !roles.includes(usuario.rol)) {
    return router.createUrlTree([auth.rutaInicio(usuario)]);
  }
  return true;
};

/** Evita que un usuario con sesión activa vuelva a ver login/registro. */
export const invitadoGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.estaAutenticado() ? router.createUrlTree([auth.rutaInicio()]) : true;
};
