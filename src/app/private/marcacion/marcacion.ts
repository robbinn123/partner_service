import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth';
import { AsistenciaService } from '../../core/services/asistencia';
import { Usuario } from '../../core/models/usuario';
import { TurnoVigente } from '../../core/models/programacion-semanal';
import { Asistencia } from '../../core/models/asistencia';
import { DIAS_SEMANA, hoyLima } from '../../core/utils/fechas';
import { mensajeDeError } from '../../core/utils/errores';
import { refrescarVista } from '../../core/utils/vista';

type TipoAlerta = 'success' | 'warning' | 'danger' | 'info';

/** HU-03: consulta del turno vigente y marcación de ingreso / salida. */
@Component({
  selector: 'app-marcacion',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './marcacion.html'
})
export class Marcacion implements OnInit {
  private cdr = inject(ChangeDetectorRef);
  private authService = inject(AuthService);
  private asistenciaService = inject(AsistenciaService);

  usuario: Usuario | null = this.authService.getUsuarioActual();
  turno: TurnoVigente | null = null;
  asistenciaHoy: Asistencia | null = null;

  fechaHoy = hoyLima();
  horaSimulada = '08:32';
  cargando = true;
  procesando = false;
  sinProgramacion = '';
  mensajeAlerta = '';
  tipoAlerta: TipoAlerta = 'success';
  diasSemana = DIAS_SEMANA;

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.asistenciaService.turnoVigente().pipe(refrescarVista(this.cdr)).subscribe({
      next: turno => {
        this.turno = turno;
        this.fechaHoy = turno.fecha_consulta || this.fechaHoy;
        this.horaSimulada = (turno.hora_inicio || '08:30').slice(0, 5);
        this.cargarAsistenciaHoy();
      },
      error: err => {
        this.cargando = false;
        this.sinProgramacion = mensajeDeError(err, 'No se pudo obtener tu programación.');
      }
    });
  }

  cargarAsistenciaHoy(): void {
    this.asistenciaService.asistenciaDeHoy().pipe(refrescarVista(this.cdr)).subscribe({
      next: a => {
        this.asistenciaHoy = a;
        this.cargando = false;
      },
      error: err => {
        this.cargando = false;
        this.mostrarMensaje(mensajeDeError(err), 'danger');
      }
    });
  }

  get esDiaDescanso(): boolean {
    return !!this.turno?.es_dia_descanso;
  }

  get modoDemo(): boolean {
    return !!this.turno?.modo_demo;
  }

  get puedeMarcarSalida(): boolean {
    const a = this.asistenciaHoy;
    return !!a && !!a.hora_ingreso && !a.hora_salida && a.estado !== 'FALTA' && a.estado !== 'JUSTIFICADO';
  }

  marcarIngreso(): void {
    this.procesando = true;
    this.asistenciaService.marcarIngreso(this.modoDemo ? this.horaSimulada : undefined).pipe(refrescarVista(this.cdr)).subscribe({
      next: a => this.alMarcar(a),
      error: err => this.alFallar(err)
    });
  }

  marcarSalida(): void {
    this.procesando = true;
    this.asistenciaService.marcarSalida(this.modoDemo ? this.horaSimulada : undefined).pipe(refrescarVista(this.cdr)).subscribe({
      next: a => this.alMarcar(a),
      error: err => this.alFallar(err)
    });
  }

  private alMarcar(a: Asistencia): void {
    this.procesando = false;
    this.asistenciaHoy = a;
    const tipo: TipoAlerta = a.estado === 'FALTA' ? 'danger' : a.estado === 'TARDANZA' ? 'warning' : 'success';
    this.mostrarMensaje(a.mensaje || 'Marcación registrada.', tipo);
  }

  private alFallar(err: unknown): void {
    this.procesando = false;
    this.mostrarMensaje(mensajeDeError(err), 'danger');
    this.cargarAsistenciaHoy();
  }

  private mostrarMensaje(texto: string, tipo: TipoAlerta): void {
    this.mensajeAlerta = texto;
    this.tipoAlerta = tipo;
  }
}
