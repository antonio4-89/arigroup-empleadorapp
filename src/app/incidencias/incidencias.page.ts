import { Component, computed, inject, signal } from '@angular/core';
import {
  CLR_ESTADO_INCIDENCIA, CLR_RESULTADO_INCIDENCIA, ChecadorApi, CkIconComponent, CkPageComponent, CkPaginadorComponent, ETQ_ESTADO_INCIDENCIA, ETQ_INCIDENCIA,
  ETQ_RESULTADO_INCIDENCIA, FechaPipe, HoraPipe, ICO_INCIDENCIA, PuedeDirective, SessionService, crearPaginacion,
} from '@checador/shared';
import type { Incidencia, MensajeIncidencia } from '@checador/shared';
import { IonBadge, IonButton, IonSearchbar, ModalController } from '@ionic/angular';

import { CasoSheet } from './caso.sheet';

type Filtro = 'atender' | 'atencion' | 'mios' | 'cerrados';

/** Las incidencias como casos: quién atiende cada uno, en qué va y cómo se cerró. */
@Component({
  selector: 'app-incidencias',
  imports: [IonSearchbar, CkPageComponent, CkIconComponent, CkPaginadorComponent, IonBadge, IonButton, FechaPipe, HoraPipe, PuedeDirective],
  templateUrl: './incidencias.page.html',
})
export class IncidenciasPage {
  private readonly api = inject(ChecadorApi);
  private readonly modales = inject(ModalController);
  private readonly sesion = inject(SessionService);
  protected readonly lista = signal<Incidencia[]>([]);
  protected readonly filtro = signal<Filtro>('atender');
  protected readonly busqueda = signal('');
  protected readonly aviso = signal('');
  protected readonly error = signal('');
  protected readonly etq = ETQ_INCIDENCIA;
  protected readonly ico = ICO_INCIDENCIA;
  protected readonly etqEstado = ETQ_ESTADO_INCIDENCIA;
  protected readonly clrEstado = CLR_ESTADO_INCIDENCIA;
  protected readonly etqResultado = ETQ_RESULTADO_INCIDENCIA;
  protected readonly clrResultado = CLR_RESULTADO_INCIDENCIA;
  protected readonly yo = computed(() => this.sesion.usuario()?.id);

  private readonly cumple: Record<Filtro, (i: Incidencia) => boolean> = {
    atender: (i) => i.estado === 'Reportada',
    atencion: (i) => i.estado === 'EnAtencion',
    mios: (i) => i.estado !== 'Atendida' && i.responsableId === this.yo(),
    cerrados: (i) => i.estado === 'Atendida',
  };
  protected readonly cuentas = computed(() => ({
    atender: this.lista().filter(this.cumple.atender).length,
    atencion: this.lista().filter(this.cumple.atencion).length,
    mios: this.lista().filter(this.cumple.mios).length,
  }));

  protected readonly filtradas = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    const casos = this.lista().filter((i) => this.cumple[this.filtro()](i) && (!q || `${i.empleado} ${i.descripcion} ${i.lugar} ${i.responsable ?? ''}`.toLowerCase().includes(q)));
    // Los abiertos llegan con los urgentes primero; en los cerrados la urgencia ya no importa: el último cerrado va arriba.
    if (this.filtro() !== 'cerrados') return casos;
    const cierre = (i: Incidencia): number => Date.parse(i.cerradaEl ?? i.creada);
    return [...casos].sort((a, b) => cierre(b) - cierre(a));
  });
  protected readonly pag = crearPaginacion(() => this.filtradas(), 12);

  constructor() { this.cargar(); }
  ionViewWillEnter(): void { this.cargar(); }
  private async cargar(): Promise<void> { this.lista.set(await this.api.incidencias()); }

  protected cambiar(f: Filtro): void { this.filtro.set(f); this.pag.reiniciar(); }
  protected buscar(v: string): void { this.busqueda.set(v); this.pag.reiniciar(); }
  protected urgente(i: Incidencia): boolean { return i.requiereAyuda && i.estado !== 'Atendida'; }

  /** El último mensaje del hilo, para ver de un vistazo en qué va el caso. */
  protected ultimo(i: Incidencia): MensajeIncidencia | undefined { return i.mensajes?.[i.mensajes.length - 1]; }

  /** La persona escribió después del último mensaje de RH: el caso espera respuesta de RH. */
  protected esperaRh(i: Incidencia): boolean {
    const u = this.ultimo(i);
    return i.estado !== 'Atendida' && !!u && !u.deRh;
  }

  protected async abrir(i: Incidencia): Promise<void> {
    const m = await this.modales.create({ component: CasoSheet, componentProps: { incidencia: i }, cssClass: 'ck-modal-full' });
    await m.present();
    const { role } = await m.onDidDismiss();
    if (role === 'cambio') await this.cargar();
  }

  protected async tomar(i: Incidencia): Promise<void> {
    this.error.set('');
    try {
      await this.api.tomarIncidencia(i.id);
      this.aviso.set(`Tomaste el caso de ${i.empleado}.`);
      await this.cargar();
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
