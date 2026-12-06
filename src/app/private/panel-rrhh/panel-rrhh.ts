import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { ProgramacionService } from '../../core/services/programacion';
import { PermisoService } from '../../core/services/permiso';
import { ReporteService } from '../../core/services/reporte';
import { Area, Usuario } from '../../core/models/usuario';
import { RangoHorario } from '../../core/models/rango-horario';
import { FilaReporteAsistencia, ReporteIndicadores } from '../../core/models/asistencia';
import { Permiso } from '../../core/models/permiso';
import { ProgramacionEquipo, ResultadoCargaMasiva } from '../../core/models/programacion-semanal';
import { DIAS_SEMANA, esLunes, hoyLima, proximoLunes } from '../../core/utils/fechas';
import { celdaCsv, descargarTexto } from '../../core/utils/archivos';
import { mensajeDeError } from '../../core/utils/errores';
import { refrescarVista } from '../../core/utils/vista';

type Pestana = 'REPORTE' | 'PROGRAMACION' | 'PERMISOS' | 'INDICADORES';
type TipoMensaje = 'info' | 'success' | 'warning' | 'danger';

const INDICADORES_VACIOS: ReporteIndicadores = {
  kpis: { colaboradores: 0, registros: 0, puntuales: 0, tardanzas: 0, faltas: 0, justificados: 0, minutos_tardanza: 0,
          permisos_aprobados: 0, porcentaje_puntualidad: 0, efectividad: 0, tiempo_deuda: '00:00' },
  detalle: []
};

/**
 * Panel de Operaciones (Supervisor / Coordinador).
 * HU-05 auditoría al abrir · HU-07 permisos · HU-08/09 programación · HU-10 reporte · HU-11 indicadores
 */
@Component({
  selector: 'app-panel-rrhh',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './panel-rrhh.html'
})
export class PanelRrhh implements OnInit {
  private cdr = inject(ChangeDetectorRef);
  private authService = inject(AuthService);
  private programacionService = inject(ProgramacionService);
  private permisoService = inject(PermisoService);
  private reporteService = inject(ReporteService);

  pestanaActiva: Pestana = 'REPORTE';
  usuarioSesion: Usuario | null = this.authService.getUsuarioActual();
  diasSemana = DIAS_SEMANA;

  mensaje = '';
  tipoMensaje: TipoMensaje = 'info';

  // Catálogos
  colaboradores: Usuario[] = [];
  areas: Area[] = [];
  rangos: RangoHorario[] = [];

  // HU-10 Reporte consolidado
  reporte: FilaReporteAsistencia[] = [];
  filtroArea: number | 'TODAS' = 'TODAS';
  filtroJornada = 'TODAS';
  filtroEstado = 'TODOS';
  filtroDesde = '';
  filtroHasta = '';
  cargandoReporte = false;

  // HU-08 / HU-09 Programación
  progUsuarioId: number | null = null;
  progRangoId = 1;
  progInicioSemana = proximoLunes();
  progDiaDescanso = 7;
  programacionEquipo: ProgramacionEquipo[] = [];
  resultadoCarga: ResultadoCargaMasiva | null = null;
  guardando = false;

  // HU-07 Permisos
  permisos: Permiso[] = [];
  filtroPermisos: 'PENDIENTE' | 'TODOS' = 'PENDIENTE';
  observaciones: Record<number, string> = {};
  evaluando: number | null = null;

  // HU-11 Indicadores
  filtroIndSupervisorId: number | 'TODOS' = 'TODOS';
  filtroIndAsesorId: number | 'TODOS' = 'TODOS';
  indicadoresSupervisores: ReporteIndicadores = INDICADORES_VACIOS;
  indicadoresAsesores: ReporteIndicadores = INDICADORES_VACIOS;
  cargandoIndicadores = false;

  get esCoordinador(): boolean {
    return this.usuarioSesion?.rol === 'COORDINADOR_OPERACIONES';
  }

  ngOnInit(): void {
    // HU-05: auditoría silenciosa del día al abrir el panel
    this.reporteService.auditarCierre().pipe(refrescarVista(this.cdr)).subscribe({
      next: r => {
        const total = (r?.faltas_sin_salida || 0) + (r?.registros_sin_ingreso || 0);
        if (total > 0) this.mostrar(`Auditoría del ${r.fecha_auditada}: se registraron ${total} faltas automáticas.`, 'warning');
        this.cargarReporte();
      },
      error: () => this.cargarReporte()
    });

    forkJoin({
      colaboradores: this.programacionService.colaboradores(),
      areas: this.authService.areas(),
      rangos: this.programacionService.rangos()
    }).pipe(refrescarVista(this.cdr)).subscribe({
      next: ({ colaboradores, areas, rangos }) => {
        this.colaboradores = colaboradores;
        this.areas = areas;
        this.rangos = rangos;
        this.progUsuarioId = colaboradores[0]?.usuario_id ?? null;
      },
      error: err => this.mostrar(mensajeDeError(err, 'No se pudieron cargar los catálogos.'), 'danger')
    });

    this.cargarPermisos();
    this.cargarIndicadores();
    this.cargarProgramacionEquipo();
  }

  cambiarPestana(p: Pestana): void {
    this.pestanaActiva = p;
    this.mensaje = '';
  }

  // ---------------- HU-10 Reporte consolidado ----------------
  cargarReporte(): void {
    this.cargandoReporte = true;
    this.reporteService.asistencia({
      area_id: this.filtroArea === 'TODAS' ? null : Number(this.filtroArea),
      tipo_jornada: this.filtroJornada,
      estado: this.filtroEstado,
      desde: this.filtroDesde || null,
      hasta: this.filtroHasta || null
    }).pipe(refrescarVista(this.cdr)).subscribe({
      next: filas => {
        this.reporte = filas;
        this.cargandoReporte = false;
      },
      error: err => {
        this.cargandoReporte = false;
        this.mostrar(mensajeDeError(err), 'danger');
      }
    });
  }

  exportarReporteCSV(): void {
    const encabezado = 'DNI;Colaborador;Rol;Area;Modalidad;Supervisor;Fecha;Ingreso;Salida;Min_Tardanza;Estado;Observacion';
    const filas = this.reporte.map(r => [r.dni, r.colaborador, r.rol, r.area, r.tipo_jornada, r.supervisor_nombre,
      r.fecha, r.hora_ingreso, r.hora_salida, r.minutos_tardanza, r.estado, r.observacion_sistema].map(celdaCsv).join(';'));
    descargarTexto('﻿' + [encabezado, ...filas].join('\n'), `reporte_asistencia_${hoyLima()}.csv`);
  }

  // ---------------- HU-08 Programación individual ----------------
  cargarProgramacionEquipo(): void {
    if (!esLunes(this.progInicioSemana)) return;
    this.programacionService.equipo(this.progInicioSemana).pipe(refrescarVista(this.cdr)).subscribe({
      next: e => (this.programacionEquipo = e),
      error: () => (this.programacionEquipo = [])
    });
  }

  guardarProgramacion(): void {
    if (!this.progUsuarioId) {
      this.mostrar('Seleccione un colaborador.', 'warning');
      return;
    }
    if (!esLunes(this.progInicioSemana)) {
      this.mostrar('La semana debe iniciar en lunes.', 'warning');
      return;
    }
    this.guardando = true;
    this.programacionService.asignar({
      usuario_id: Number(this.progUsuarioId),
      rango_id: Number(this.progRangoId),
      fecha_inicio_semana: this.progInicioSemana,
      dia_descanso: Number(this.progDiaDescanso)
    }).pipe(refrescarVista(this.cdr)).subscribe({
      next: r => {
        this.guardando = false;
        this.mostrar(r.mensaje, 'success');
        this.cargarProgramacionEquipo();
      },
      error: err => {
        this.guardando = false;
        this.mostrar(mensajeDeError(err), 'danger');
      }
    });
  }

  etiquetaRango(id: number | null): string {
    return this.rangos.find(r => r.rango_id === id)?.etiqueta ?? '-';
  }

  // ---------------- HU-09 Plantilla y carga masiva ----------------
  descargarPlantillaCSV(): void {
    if (!esLunes(this.progInicioSemana)) {
      this.mostrar('Seleccione un lunes como inicio de semana para generar la plantilla.', 'warning');
      return;
    }
    this.programacionService.plantilla(this.progInicioSemana).pipe(refrescarVista(this.cdr)).subscribe({
      next: r => descargarTexto(r.csv, r.nombre_archivo),
      error: err => this.mostrar(mensajeDeError(err), 'danger')
    });
  }

  cargarProgramacionMasiva(event: Event): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;
    if (archivo.size > 200 * 1024) {
      this.mostrar('El archivo supera 200 KB.', 'warning');
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.guardando = true;
      this.programacionService.cargaMasiva(String(reader.result || '')).pipe(refrescarVista(this.cdr)).subscribe({
        next: r => {
          this.guardando = false;
          this.resultadoCarga = r;
          this.mostrar(r.mensaje, r.con_error > 0 ? 'warning' : 'success');
          this.cargarProgramacionEquipo();
          input.value = '';
        },
        error: err => {
          this.guardando = false;
          this.resultadoCarga = null;
          this.mostrar(mensajeDeError(err), 'danger');
          input.value = '';
        }
      });
    };
    reader.readAsText(archivo, 'UTF-8');
  }

  // ---------------- HU-07 Evaluación de permisos ----------------
  cargarPermisos(): void {
    this.permisoService.bandeja(this.filtroPermisos === 'PENDIENTE' ? 'PENDIENTE' : undefined).pipe(refrescarVista(this.cdr)).subscribe({
      next: p => (this.permisos = p),
      error: err => this.mostrar(mensajeDeError(err), 'danger')
    });
  }

  get pendientes(): number {
    return this.permisos.filter(p => p.estado === 'PENDIENTE').length;
  }

  decidirPermiso(permiso: Permiso, decision: 'APROBADO' | 'RECHAZADO'): void {
    const obs = (this.observaciones[permiso.permiso_id] || '').trim();
    if (decision === 'RECHAZADO' && !obs) {
      this.mostrar('Para rechazar un permiso es obligatorio escribir una observación.', 'warning');
      return;
    }
    this.evaluando = permiso.permiso_id;
    this.permisoService.evaluar(permiso.permiso_id, decision, obs).pipe(refrescarVista(this.cdr)).subscribe({
      next: r => {
        this.evaluando = null;
        const justificados = (r.permiso as Permiso & { registros_justificados?: number }).registros_justificados || 0;
        this.mostrar(justificados > 0 ? `${r.mensaje} Se justificaron ${justificados} registro(s) de asistencia.` : r.mensaje, 'success');
        this.cargarPermisos();
        this.cargarReporte();
        this.cargarIndicadores();
      },
      error: err => {
        this.evaluando = null;
        this.mostrar(mensajeDeError(err), 'danger');
      }
    });
  }

  // ---------------- HU-11 Indicadores ----------------
  get listaSupervisores(): Usuario[] {
    return this.colaboradores.filter(u => u.rol === 'SUPERVISOR');
  }

  get listaAsesores(): Usuario[] {
    const asesores = this.colaboradores.filter(u => u.rol === 'ASESOR');
    return this.filtroIndSupervisorId === 'TODOS'
      ? asesores
      : asesores.filter(u => u.supervisor_id === Number(this.filtroIndSupervisorId));
  }

  onCambioSupervisorIndicador(): void {
    this.filtroIndAsesorId = 'TODOS';
    this.cargarIndicadores();
  }

  cargarIndicadores(): void {
    this.cargandoIndicadores = true;
    const supervisorId = this.filtroIndSupervisorId === 'TODOS' ? null : Number(this.filtroIndSupervisorId);
    this.reporteService.indicadores({
      rol_objetivo: 'ASESOR',
      supervisor_id: supervisorId,
      usuario_id: this.filtroIndAsesorId === 'TODOS' ? null : Number(this.filtroIndAsesorId)
    }).pipe(refrescarVista(this.cdr)).subscribe({
      next: r => {
        this.indicadoresAsesores = r;
        this.cargandoIndicadores = false;
      },
      error: err => {
        this.cargandoIndicadores = false;
        this.mostrar(mensajeDeError(err), 'danger');
      }
    });
    if (this.esCoordinador) {
      this.reporteService.indicadores({ rol_objetivo: 'SUPERVISOR', usuario_id: supervisorId }).pipe(refrescarVista(this.cdr)).subscribe({
        next: r => (this.indicadoresSupervisores = r),
        error: () => (this.indicadoresSupervisores = INDICADORES_VACIOS)
      });
    }
  }

  claseEfectividad(valor: number): string {
    return valor >= 90 ? 'bg-success' : valor >= 75 ? 'bg-warning text-dark' : 'bg-danger';
  }

  descargarIndicadoresCSV(): void {
    const encabezado = 'Rol;DNI;Colaborador;Area;Modalidad;Supervisor;Puntuales;Tardanzas;Minutos_Tardanza;Deuda_hh_mm;Faltas;Justificados;Permisos_Aprobados;Porcentaje_Asistencia';
    const filas = [...(this.esCoordinador ? this.indicadoresSupervisores.detalle : []), ...this.indicadoresAsesores.detalle]
      .map(i => [i.rol, i.dni, `${i.nombres} ${i.apellidos}`, i.area, i.tipo_jornada, i.supervisor_nombre || 'N/A',
        i.puntuales, i.tardanzas, i.minutos_tardanza, i.tiempo_deuda, i.faltas, i.justificados, i.permisos_aprobados,
        `${i.efectividad}%`].map(celdaCsv).join(';'));
    descargarTexto('﻿' + [encabezado, ...filas].join('\n'), `indicadores_asistencia_${hoyLima()}.csv`);
  }

  private mostrar(texto: string, tipo: TipoMensaje): void {
    this.mensaje = texto;
    this.tipoMensaje = tipo;
  }
}
