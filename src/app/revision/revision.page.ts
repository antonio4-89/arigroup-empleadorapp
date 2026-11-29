import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonSearchbar } from '@ionic/angular';
import {
  CLR_DECISION, Checada, ChecadorApi, ClaseRetardo, CkPageComponent, CkPaginadorComponent, CkStatusComponent, DESCANSO_MINIMO_MIN, DecisionRevision, ETQ_CHECADA,
  ETQ_DECISION, ETQ_MOTIVO_RETARDO, FechaPipe, HoraPipe, PuedeDirective, RevisionChecada, TemaRevision, crearPaginacion,
} from '@checador/shared';

import { MotivoService } from '../comun/motivo.service';
import { FocoMapaService } from '../lugares/foco-mapa.service';

type Filtro = 'revisar' | 'retardos' | 'revisadas' | 'todas';
type Lugar = '' | 'casa' | 'sede';
type Clase = '' | ClaseRetardo | 'Corta';

@Component({
  selector: 'app-revision',
  imports: [NgTemplateOutlet, IonButton, IonSearchbar, CkPageComponent, CkPaginadorComponent, CkStatusComponent, HoraPipe, FechaPipe, PuedeDirective],
  templateUrl: './revision.page.html',
})
export class RevisionPage {
  private readonly api = inject(ChecadorApi);
  private readonly router = inject(Router);
  private readonly focoMapa = inject(FocoMapaService);
  private readonly motivoSrv = inject(MotivoService);
  protected readonly todas = signal<Checada[]>([]);
  protected readonly seleccion = signal<ReadonlySet<string>>(new Set());
  protected readonly ocupado = signal(false);
  protected readonly aviso = signal('');
  protected readonly error = signal('');
  protected etiquetaDecision(r: RevisionChecada): string { return ETQ_DECISION[r.decision]; }
  protected colorDecision(r: RevisionChecada): string { return CLR_DECISION[r.decision]; }
  protected readonly filtro = signal<Filtro>('revisar');
  protected readonly lugar = signal<Lugar>('');
  protected readonly clase = signal<Clase>('');
  protected readonly busqueda = signal('');
  protected readonly etqChecada = ETQ_CHECADA;
  protected readonly etqMotivo = ETQ_MOTIVO_RETARDO;

  private readonly esCorta = (c: Checada) => c.descansoMin !== undefined && c.descansoMin < DESCANSO_MINIMO_MIN;

  /** En la pestaña Retardos: entradas tarde, comidas excedidas y descansos menores al mínimo legal. */
  private readonly enRetardos = (c: Checada) => !!c.retardo || this.esCorta(c);

  protected revision(c: Checada, tema: TemaRevision): RevisionChecada | undefined { return c.revisiones?.find((r) => r.tema === tema); }

  /** No es válida y RH no ha decidido, o pidió aclaración (el caso sigue abierto hasta que decida). */
  private readonly ubicacionPendiente = (c: Checada) =>
    c.validacion !== 'Valida' && (!this.revision(c, 'Ubicacion') || this.revision(c, 'Ubicacion')!.decision === 'Aclaracion');

  /** Sobre qué decide esta pestaña: el retardo en Retardos, la ubicación en las demás. */
  protected readonly tema = computed<TemaRevision>(() => (this.filtro() === 'retardos' ? 'Retardo' : 'Ubicacion'));
  protected seleccionable(c: Checada): boolean { return this.tema() === 'Retardo' ? !!c.retardo : c.validacion !== 'Valida'; }

  protected readonly filtradas = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    const f = this.filtro();
    const l = this.lugar();
    const k = this.clase();
    return this.todas()
      .filter((c) => f === 'todas' || (f === 'revisar' ? this.ubicacionPendiente(c) : f === 'revisadas' ? !!c.revisiones?.length : this.enRetardos(c)))
      .filter((c) => f !== 'retardos' || !l || (l === 'casa') === !!c.retardo?.desdeCasa)
      .filter((c) => f !== 'retardos' || !k || (k === 'Corta' ? this.esCorta(c) : c.retardo?.clase === k))
      .filter((c) => !q || `${c.empleado} ${c.lugar}`.toLowerCase().includes(q))
      .sort((a, b) => (f === 'retardos' ? Number(!!a.retardo?.motivo) - Number(!!b.retardo?.motivo) || (b.retardo?.minutos ?? 0) - (a.retardo?.minutos ?? 0) : 0));
  });
  protected readonly pag = crearPaginacion(() => this.filtradas(), 25);
  protected readonly porRevisar = computed(() => this.todas().filter(this.ubicacionPendiente).length);
  protected readonly revisadas = computed(() => this.todas().filter((c) => !!c.revisiones?.length).length);
  protected readonly todasSeleccionadas = computed(() => {
    const visibles = this.pag.visibles().filter((c) => this.seleccionable(c));
    return visibles.length > 0 && visibles.every((c) => this.seleccion().has(c.id));
  });
  protected readonly retardos = computed(() => {
    const rs = this.todas().filter((c) => !!c.retardo);
    return {
      total: this.todas().filter(this.enRetardos).length,
      entradas: rs.filter((c) => c.retardo!.clase === 'Entrada').length,
      comidas: rs.filter((c) => c.retardo!.clase === 'Comida').length,
      cortas: this.todas().filter(this.esCorta).length,
      sinJustificar: rs.filter((c) => !c.retardo!.motivo).length,
      desdeCasa: rs.filter((c) => c.retardo!.desdeCasa).length,
      equipoEmpresa: rs.filter((c) => c.retardo!.motivo === 'FallaEquipoEmpresa').length,
    };
  });

  protected cambiarClase(k: Clase) { this.clase.set(this.clase() === k ? '' : k); this.pag.reiniciar(); }

  constructor() {
    this.cargar();
  }
  ionViewWillEnter() { this.cargar(); }
  private async cargar() { this.todas.set(await this.api.checadasRecientes()); }

  protected cambiar(f: Filtro) { this.filtro.set(f); this.pag.reiniciar(); this.limpiarSeleccion(); }
  protected cambiarLugar(l: Lugar) { this.lugar.set(this.lugar() === l ? '' : l); this.pag.reiniciar(); }
  protected buscar(v: string) { this.busqueda.set(v); this.pag.reiniciar(); }

  protected motivo(c: Checada) { return c.motivos[0] || '—'; }

  /** Abre el mapa de Lugares con esta checada: dónde se registró y qué tan lejos quedó de su lugar. */
  protected async verEnMapa(c: Checada): Promise<void> {
    if (!c.posicion) return;
    this.focoMapa.mostrar({ empleadoId: c.empleadoId, nombre: c.empleado, tipo: c.tipo, hora: c.horaServidor, lugar: c.lugar, ...c.posicion });
    await this.router.navigateByUrl('/lugares');
  }

  // ── Selección y decisiones ─────────────────────────────────────

  protected alternar(c: Checada): void {
    const s = new Set(this.seleccion());
    if (!s.delete(c.id)) s.add(c.id);
    this.seleccion.set(s);
  }

  protected alternarTodas(): void {
    const visibles = this.pag.visibles().filter((c) => this.seleccionable(c));
    const s = new Set(this.seleccion());
    if (this.todasSeleccionadas()) visibles.forEach((c) => s.delete(c.id)); else visibles.forEach((c) => s.add(c.id));
    this.seleccion.set(s);
  }

  protected limpiarSeleccion(): void { this.seleccion.set(new Set()); }

  protected decidirSeleccion(decision: DecisionRevision): Promise<void> {
    return this.decidir(this.todas().filter((c) => this.seleccion().has(c.id)), decision);
  }

  /** Validar o justificar va directo; lo que no favorece a la persona, o le pide aclarar, lleva un comentario que ella verá. */
  protected async decidir(cs: Checada[], decision: DecisionRevision): Promise<void> {
    if (!cs.length) return;
    const tema = this.tema();
    let comentario: string | undefined;
    if (decision === 'NoValida' || decision === 'Injustificado' || decision === 'Aclaracion') {
      const quien = cs.length === 1 ? `${cs[0]!.empleado} · ${ETQ_CHECADA[cs[0]!.tipo]}` : `${cs.length} checadas`;
      const r = await this.motivoSrv.pedir(decision === 'Aclaracion'
        ? { titulo: 'Pedir aclaración', subtitulo: quien, etiqueta: '¿Qué necesitas que aclare?', obligatorio: true, textoPrincipal: 'Enviar pregunta',
            sugerencias: tema === 'Ubicacion' ? ['¿Desde dónde checaste?', '¿Por qué no se detectó tu ubicación?'] : ['¿Por qué llegaste tarde?', '¿Tienes comprobante?'] }
        : { titulo: decision === 'NoValida' ? 'Marcar como no válida' : 'Retardo injustificado', subtitulo: quien, etiqueta: 'Motivo (la persona lo verá)', obligatorio: true,
            textoPrincipal: 'Confirmar', colorPrincipal: 'danger',
            sugerencias: decision === 'NoValida' ? ['No estaba en un lugar autorizado', 'Ubicación simulada', 'Equipo no autorizado'] : ['Sin causa justificada', 'Motivo no comprobado'] });
      if (!r) return;
      comentario = r.texto;
    }
    this.ocupado.set(true);
    this.aviso.set('');
    this.error.set('');
    try {
      const actualizadas = await this.api.revisarChecadas(cs.map((c) => c.id), tema, decision, comentario);
      const porId = new Map(actualizadas.map((c) => [c.id, c]));
      this.todas.set(this.todas().map((c) => porId.get(c.id) ?? c));
      this.aviso.set(`${ETQ_DECISION[decision]}: ${actualizadas.length} checada(s).${decision === 'Validada' || decision === 'Justificado' ? '' : ' La persona recibió un aviso.'}`);
      this.limpiarSeleccion();
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.ocupado.set(false);
    }
  }
}
