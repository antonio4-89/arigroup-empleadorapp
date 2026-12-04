import { Component, Input, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import {
  CLR_ESTADO_INCIDENCIA, CLR_RESULTADO_INCIDENCIA, ChecadorApi, CkIconComponent, CkInputComponent, CkOpcionComponent, CkSelectComponent, ETQ_ESTADO_INCIDENCIA,
  ETQ_INCIDENCIA, ETQ_RESULTADO_INCIDENCIA, FechaPipe, HoraPipe, ICO_INCIDENCIA, PuedeDirective, SessionService,
} from '@checador/shared';
import type { Incidencia, ResultadoIncidencia } from '@checador/shared';
import { IonBadge, IonButton, IonContent, ModalController } from '@ionic/angular';

/**
 * La ficha de un caso de incidencia: quién lo atiende, el hilo con la persona (y las notas internas de RH),
 * las acciones sobre su jornada o su equipo, y el cierre con resultado. Al cerrar devuelve 'cambio' si algo cambió.
 */
@Component({
  selector: 'app-caso-sheet',
  imports: [CkIconComponent, CkInputComponent, CkSelectComponent, CkOpcionComponent, IonBadge, IonButton, IonContent, FechaPipe, HoraPipe, PuedeDirective],
  template: `
    @let c = caso();
    <ion-content>
      <div class="ck-form-sheet ck-caso">
        <header class="ck-form-sheet__head">
          <div class="ck-row ck-row--between">
            <h2 class="ck-sheet__title"><ck-icon [name]="ico[c.tipo]" /> {{ etq[c.tipo] }} · {{ c.empleado }}</h2>
            <span class="ck-row">
              @if (c.requiereAyuda && c.estado !== 'Atendida') { <ion-badge color="danger">Urgente</ion-badge> }
              <ion-badge [color]="clrEstado[c.estado]">{{ etqEstado[c.estado] }}</ion-badge>
            </span>
          </div>
          <span class="ck-text-sm ck-text-muted">{{ c.creada | ckFecha }} {{ c.creada | ckHora }} · {{ c.lugar }}</span>
        </header>
        <p class="ck-caso__descripcion">{{ c.descripcion }}</p>

        <div class="ck-caso__responsable">
          @if (c.responsable) {
            <span><ck-icon name="user" /> Lo atiende <strong>{{ c.responsableId === yo() ? 'tú' : c.responsable }}</strong>@if (c.tomadaEl) { <small class="ck-text-muted"> · desde {{ c.tomadaEl | ckFecha }} {{ c.tomadaEl | ckHora }}</small> }</span>
          } @else {
            <span class="ck-text-muted"><ck-icon name="user" /> Sin responsable</span>
          }
          @if (abierto() && c.responsableId !== yo()) {
            <ion-button *ckPuede="'resolver'" size="small" [disabled]="ocupado()" (click)="tomar()">{{ c.responsable ? 'Tomar el caso' : 'Tomar caso' }}</ion-button>
          }
        </div>

        @if (c.resultado) {
          <p class="ck-notice" role="status">
            Cerrado@if (c.cerradaEl) { el {{ c.cerradaEl | ckFecha }} } con resultado <span [class]="'ck-pill ck-pill--' + clrResultado[c.resultado]">{{ etqResultado[c.resultado] }}</span>
          </p>
        }

        <section class="ck-caso__hilo" aria-label="Seguimiento del caso">
          @for (m of c.mensajes ?? []; track m.id) {
            <article class="ck-caso__msg" [class.is-rh]="m.deRh && !m.interna" [class.is-persona]="!m.deRh" [class.is-interna]="m.interna">
              <header>
                <strong>{{ m.autor }}</strong>
                @if (m.interna) { <span class="ck-caso__etiqueta">Nota interna</span> }
                <small>{{ m.fecha | ckFecha }} {{ m.fecha | ckHora }}</small>
              </header>
              <p>{{ m.texto }}</p>
            </article>
          } @empty {
            <p class="ck-text-sm ck-text-muted">Todavía no hay seguimiento. Toma el caso o escríbele a la persona.</p>
          }
        </section>

        @if (error()) { <p class="ck-notice ck-notice--error" role="alert">{{ error() }}</p> }
        @if (aviso()) { <p class="ck-notice ck-notice--ok" role="status">{{ aviso() }}</p> }

        @if (abierto()) {
          <div class="ck-stack" *ckPuede="'resolver'">
            @if (!cerrando()) {
              <form class="ck-stack ck-caso__escribir" (submit)="$event.preventDefault(); enviar()">
                <div class="ck-chips" role="group" aria-label="Tipo de mensaje">
                  <button type="button" class="ck-chip" [attr.aria-pressed]="!interna()" (click)="interna.set(false)">Mensaje a {{ primerNombre() }}</button>
                  <button type="button" class="ck-chip" [attr.aria-pressed]="interna()" (click)="interna.set(true)">Nota interna</button>
                </div>
                <ck-input [label]="interna() ? 'Nota para RH (la persona no la ve)' : 'Mensaje (le llega un aviso)'" rows="3" [maxlength]="1000" [value]="texto()" (cambio)="texto.set($event)" />
                <div class="ck-row ck-caso__acciones">
                  <ion-button type="submit" size="small" [disabled]="ocupado() || texto().trim().length < 3">{{ interna() ? 'Guardar nota' : 'Enviar' }}</ion-button>
                  <span class="ck-grow"></span>
                  <ion-button size="small" fill="outline" [disabled]="ocupado()" (click)="justificarRetardo()">Justificar retardo del día</ion-button>
                  @if (c.tipo === 'FallaDispositivo') {
                    <ion-button size="small" fill="outline" [disabled]="ocupado()" (click)="vincularEquipo()">Vincular su equipo</ion-button>
                  }
                  <ion-button size="small" color="dark" fill="outline" [disabled]="ocupado()" (click)="cerrando.set(true)">Cerrar caso</ion-button>
                </div>
              </form>
            } @else {
              <form class="ck-stack ck-caso__cierre" (submit)="$event.preventDefault(); cerrar()">
                <strong>Cerrar el caso</strong>
                <ck-select label="Resultado" placeholder="Elige el resultado" [value]="resultado()" (cambio)="resultado.set($any($event))">
                  <ck-opcion valor="Justificado" etiqueta="Justificado: se justifica a la persona" />
                  <ck-opcion valor="NoProcede" etiqueta="No procede" />
                  <ck-opcion valor="Canalizado" etiqueta="Canalizado a otra área (médico, seguridad, sistemas…)" />
                </ck-select>
                <ck-input label="Nota para la persona" rows="3" [maxlength]="1000" [value]="nota()" (cambio)="nota.set($event)" />
                <div class="ck-row">
                  <ion-button fill="clear" color="medium" (click)="cerrando.set(false)">Volver</ion-button>
                  <span class="ck-grow"></span>
                  <ion-button type="submit" [disabled]="ocupado() || !resultado() || nota().trim().length < 5">Cerrar caso</ion-button>
                </div>
              </form>
            }
          </div>
        }

        <footer class="ck-form-sheet__actions">
          <ion-button (click)="salir()">Listo</ion-button>
        </footer>
      </div>
    </ion-content>
  `,
})
export class CasoSheet implements OnInit {
  @Input({ required: true }) incidencia!: Incidencia;
  private readonly api = inject(ChecadorApi);
  private readonly ctrl = inject(ModalController);
  private readonly sesion = inject(SessionService);

  protected readonly caso = signal<Incidencia>(null!);
  protected readonly texto = signal('');
  protected readonly interna = signal(false);
  protected readonly cerrando = signal(false);
  protected readonly resultado = signal<ResultadoIncidencia | ''>('');
  protected readonly nota = signal('');
  protected readonly ocupado = signal(false);
  protected readonly error = signal('');
  protected readonly aviso = signal('');
  private cambio = false;

  protected readonly etq = ETQ_INCIDENCIA;
  protected readonly ico = ICO_INCIDENCIA;
  protected readonly etqEstado = ETQ_ESTADO_INCIDENCIA;
  protected readonly clrEstado = CLR_ESTADO_INCIDENCIA;
  protected readonly etqResultado = ETQ_RESULTADO_INCIDENCIA;
  protected readonly clrResultado = CLR_RESULTADO_INCIDENCIA;
  protected readonly yo = computed(() => this.sesion.usuario()?.id);
  protected readonly abierto = computed(() => this.caso().estado !== 'Atendida');
  protected readonly primerNombre = computed(() => this.caso().empleado.split(' ')[0] ?? 'la persona');

  ngOnInit(): void { this.caso.set(this.incidencia); }

  protected salir(): Promise<boolean> { return this.ctrl.dismiss(this.caso(), this.cambio ? 'cambio' : 'sin-cambio'); }

  protected tomar(): Promise<void> { return this.ejecutar(() => this.api.tomarIncidencia(this.caso().id), 'Tomaste el caso.'); }

  protected async enviar(): Promise<void> {
    const interna = this.interna();
    await this.ejecutar(() => this.api.mensajeIncidencia(this.caso().id, this.texto(), interna), interna ? 'Nota guardada.' : 'Mensaje enviado: le llegó un aviso.');
    if (!this.error()) this.texto.set('');
  }

  protected justificarRetardo(): Promise<void> {
    return this.ejecutar(() => this.api.justificarRetardoIncidencia(this.caso().id), 'Retardo justificado: ya no cuenta en sus reportes.');
  }

  protected vincularEquipo(): Promise<void> {
    return this.ejecutar(() => this.api.vincularEquipoIncidencia(this.caso().id), 'Equipo vinculado: ya puede checar con él.');
  }

  protected async cerrar(): Promise<void> {
    const r = this.resultado();
    if (!r) return;
    await this.ejecutar(() => this.api.cerrarIncidencia(this.caso().id, r, this.nota()), 'Caso cerrado. La persona recibió la nota.');
    if (!this.error()) this.cerrando.set(false);
  }

  private async ejecutar(accion: () => Promise<Incidencia>, mensaje: string): Promise<void> {
    this.ocupado.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      this.caso.set(await accion());
      this.aviso.set(mensaje);
      this.cambio = true;
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.ocupado.set(false);
    }
  }
}
