import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AsistenciaService } from '../../core/services/asistencia';
import { Asistencia } from '../../core/models/asistencia';
import { aHorasMinutos } from '../../core/utils/fechas';
import { mensajeDeError } from '../../core/utils/errores';
import { refrescarVista } from '../../core/utils/vista';

/** HU-04: historial personal cronológico con indicadores propios. */
@Component({
  selector: 'app-mi-asistencia',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './mi-asistencia.html'
})
export class MiAsistencia implements OnInit {
  private cdr = inject(ChangeDetectorRef);
  private asistenciaService = inject(AsistenciaService);

  misRegistros: Asistencia[] = [];
  filtroEstado = 'TODOS';
  desde = '';
  hasta = '';
  cargando = false;
  error = '';

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.asistenciaService.historial(this.desde || undefined, this.hasta || undefined).pipe(refrescarVista(this.cdr)).subscribe({
      next: r => {
        this.misRegistros = r;
        this.cargando = false;
      },
      error: err => {
        this.cargando = false;
        this.error = mensajeDeError(err, 'No se pudo cargar tu historial.');
      }
    });
  }

  get registrosFiltrados(): Asistencia[] {
    if (this.filtroEstado === 'TODOS') return this.misRegistros;
    return this.misRegistros.filter(r => r.estado === this.filtroEstado);
  }

  contar(estado: string): number {
    return this.misRegistros.filter(r => r.estado === estado).length;
  }

  get minutosTardanzaAcumulados(): number {
    return this.misRegistros.filter(r => r.estado === 'TARDANZA').reduce((acc, r) => acc + (r.minutos_tardanza || 0), 0);
  }

  get deudaHoraria(): string {
    return aHorasMinutos(this.minutosTardanzaAcumulados);
  }
}
