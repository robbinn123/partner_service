import { Routes } from '@angular/router';
import { Login } from './public/login/login';
import { Registro } from './public/registro/registro';
import { Marcacion } from './private/marcacion/marcacion';
import { MiAsistencia } from './private/mi-asistencia/mi-asistencia';
import { Permisos } from './private/permisos/permisos';
import { PanelRrhh } from './private/panel-rrhh/panel-rrhh';
import { authGuard, invitadoGuard } from './core/guards/auth.guard';

const OPERATIVOS = ['ASESOR', 'SUPERVISOR'];
const GESTION = ['SUPERVISOR', 'COORDINADOR_OPERACIONES'];

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: Login, canActivate: [invitadoGuard], title: 'Iniciar sesión | PartnerService' },
  { path: 'registro', component: Registro, canActivate: [invitadoGuard], title: 'Registro | PartnerService' },
  { path: 'marcacion', component: Marcacion, canActivate: [authGuard], data: { roles: OPERATIVOS }, title: 'Marcación | PartnerService' },
  { path: 'mi-asistencia', component: MiAsistencia, canActivate: [authGuard], data: { roles: OPERATIVOS }, title: 'Mi historial | PartnerService' },
  { path: 'permisos', component: Permisos, canActivate: [authGuard], data: { roles: OPERATIVOS }, title: 'Permisos | PartnerService' },
  { path: 'panel-rrhh', component: PanelRrhh, canActivate: [authGuard], data: { roles: GESTION }, title: 'Panel de operaciones | PartnerService' },
  { path: '**', redirectTo: 'login' }
];
