import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular';
import {
  CLR_CONTROL, ChecadorApi, CkInputComponent, CkPageComponent, ControlCumplimiento, EstadoControl, ETQ_CONTROL, fechaLocal, sha256Hex,
} from '@checador/shared';

interface Entrega { registros: number; desde: string; hasta: string; sha256: string }

@Component({
  selector: 'app-cumplimiento',
  imports: [CkPageComponent, CkInputComponent, IonButton, RouterLink],
  templateUrl: './cumplimiento.page.html',
})
export class CumplimientoPage {
  private readonly api = inject(ChecadorApi);
  protected readonly controles = signal<ControlCumplimiento[]>([]);
  protected readonly etq = ETQ_CONTROL;

  // Expediente para la autoridad: por omisión, los últimos 30 días.
  protected readonly hoy = fechaLocal();
  protected readonly desde = signal(fechaLocal(new Date(Date.now() - 29 * 86_400_000)));
  protected readonly hasta = signal(this.hoy);
  protected readonly referencia = signal('');
  protected readonly descargando = signal(false);
  protected readonly error = signal('');
  protected readonly entrega = signal<Entrega | null>(null);
  protected readonly clr = CLR_CONTROL;

  protected readonly cuenta = computed(() => ({
    cumple: this.controles().filter((c) => c.estado === 'Cumple').length,
    atencion: this.controles().filter((c) => c.estado === 'Atencion').length,
    pendiente: this.controles().filter((c) => c.estado === 'Pendiente').length,
  }));

  protected readonly porcentaje = computed(() => (this.controles().length ? Math.round((this.cuenta().cumple / this.controles().length) * 100) : 0));

  protected readonly filtro = signal<EstadoControl | 'Todos'>('Todos');
  protected readonly filtros: { valor: EstadoControl | 'Todos'; etiqueta: string }[] = [
    { valor: 'Todos', etiqueta: 'Todos' }, { valor: 'Atencion', etiqueta: 'Requieren atención' }, { valor: 'Pendiente', etiqueta: 'Pendientes' }, { valor: 'Cumple', etiqueta: 'Cumplen' },
  ];
  protected readonly conteo = computed<Record<EstadoControl | 'Todos', number>>(() => ({
    Todos: this.controles().length, Cumple: this.cuenta().cumple, Atencion: this.cuenta().atencion, Pendiente: this.cuenta().pendiente,
  }));

  /** Por área; dentro de cada una, primero lo que necesita acción. */
  protected readonly areas = computed(() => {
    const prioridad: Record<EstadoControl, number> = { Pendiente: 0, Atencion: 1, Cumple: 2 };
    const mapa = new Map<string, ControlCumplimiento[]>();
    for (const c of this.controles().filter((x) => this.filtro() === 'Todos' || x.estado === this.filtro())) mapa.set(c.area, [...(mapa.get(c.area) ?? []), c]);
    return [...mapa.entries()].map(([area, items]) => ({ area, items: items.sort((a, b) => prioridad[a.estado] - prioridad[b.estado]) }));
  });

  constructor() { this.cargar(); }
  ionViewWillEnter() { this.cargar(); }
  private async cargar() { this.controles.set(await this.api.cumplimiento()); }

  /**
   * El servidor arma el CSV con todas las checadas del periodo y anota la entrega en la bitácora con la huella SHA-256 del archivo.
   * Aquí se calcula la misma huella para mostrarla: con ella se puede comprobar después qué archivo exacto se entregó.
   */
  protected async descargarExpediente(): Promise<void> {
    const desde = this.desde();
    const hasta = this.hasta();
    if (!desde || !hasta) { this.error.set('Indica las dos fechas del periodo.'); return; }
    if (hasta < desde) { this.error.set('La fecha final no puede ser anterior a la inicial.'); return; }
    this.error.set('');
    this.entrega.set(null);
    this.descargando.set(true);
    try {
      const archivo = await this.api.descargarExpediente(desde, hasta, this.referencia());
      const [sha256, texto] = await Promise.all([sha256Hex(archivo), archivo.text()]);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(archivo);
      a.download = `expediente-${desde.replace(/-/g, '')}-${hasta.replace(/-/g, '')}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      // Renglones del archivo menos el encabezado.
      this.entrega.set({ registros: texto.split('\r\n').filter((l) => l.length > 0).length - 1, desde, hasta, sha256 });
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.descargando.set(false);
    }
  }

  protected imprimir() { window.print(); }
}
