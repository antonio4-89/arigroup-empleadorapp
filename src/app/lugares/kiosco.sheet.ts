import { Component, Input, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ChecadorApi, CkIconComponent, CkInputComponent, ConfirmarService } from '@checador/shared';
import type { KioscoConfig, LugarPermitido } from '@checador/shared';
import { IonBadge, IonButton, ModalController } from '@ionic/angular';

import { environment } from '../../environments/environment';

/**
 * Alta de un kiosco en un lugar, o su ficha: clave y dirección para instalar la pantalla, nombre, clave nueva, habilitar o eliminar.
 * Al cerrar devuelve el rol 'cambio' si algo cambió, para que la lista se recargue.
 */
@Component({
  selector: 'app-kiosco-sheet',
  imports: [CkInputComponent, CkIconComponent, IonBadge, IonButton],
  template: `
    <div class="ck-form-sheet">
      @if (!kiosco()) {
        <form class="ck-stack" (submit)="$event.preventDefault(); crear()">
          <header class="ck-form-sheet__head">
            <h2 class="ck-sheet__title">Nuevo kiosco</h2>
            <span class="ck-text-sm ck-text-muted">En {{ lugar?.nombre }}. Agrega uno por cada pantalla de checada: la recepción, el almacén, un acceso…</span>
          </header>
          <ck-input label="Nombre o área" placeholder="Ej. Recepción" [maxlength]="150" [value]="nombre()" (cambio)="nombre.set($event)" />
          @if (error()) { <p class="ck-notice ck-notice--error" role="alert">{{ error() }}</p> }
          <footer class="ck-form-sheet__actions">
            <ion-button fill="clear" color="medium" (click)="cerrar()">Cancelar</ion-button>
            <ion-button type="submit" [disabled]="ocupado()">Agregar kiosco</ion-button>
          </footer>
        </form>
      } @else {
        @let k = kiosco()!;
        <header class="ck-form-sheet__head">
          <div class="ck-row ck-row--between">
            <h2 class="ck-sheet__title">{{ k.nombre }}</h2>
            <ion-badge [color]="k.enLinea ? 'success' : 'medium'">{{ k.enLinea ? 'En línea' : 'Deshabilitado' }}</ion-badge>
          </div>
          <span class="ck-text-sm ck-text-muted">Kiosco de {{ k.lugar }}</span>
        </header>

        <section class="ck-kiosco-clave" aria-label="Instalación">
          <span class="ck-text-sm ck-text-muted">Clave del kiosco</span>
          <div class="ck-row ck-row--between">
            <code class="ck-kiosco-clave__valor">{{ k.clave }}</code>
            <ion-button size="small" fill="outline" (click)="copiar(k.clave, 'clave')"><ck-icon slot="start" name="copy" />{{ copiado() === 'clave' ? 'Copiada' : 'Copiar' }}</ion-button>
          </div>
          @if (direccion(); as d) {
            <span class="ck-text-sm ck-text-muted">Dirección de instalación</span>
            <div class="ck-row ck-row--between">
              <a class="ck-kiosco-clave__url" [href]="d" target="_blank" rel="noopener">{{ d }}</a>
              <ion-button size="small" fill="outline" (click)="copiar(d, 'direccion')"><ck-icon slot="start" name="copy" />{{ copiado() === 'direccion' ? 'Copiada' : 'Copiar' }}</ion-button>
            </div>
          }
          <ol class="ck-text-sm ck-kiosco-clave__pasos">
            <li>En el equipo del kiosco, {{ direccion() ? 'abre la dirección' : 'abre la app del kiosco' }} y, si la pide, escribe la clave.</li>
            <li>La pantalla queda activada en ese equipo: no hace falta repetirlo.</li>
            <li>Si generas una clave nueva, esa pantalla deja de funcionar hasta activarla con la nueva.</li>
          </ol>
        </section>

        <form class="ck-row ck-kiosco-nombre" (submit)="$event.preventDefault(); guardarNombre()">
          <ck-input class="ck-grow" label="Nombre o área" [maxlength]="150" [value]="nombre()" (cambio)="nombre.set($event)" />
          @if (nombre().trim() !== k.nombre) { <ion-button type="submit" size="small" [disabled]="ocupado()">Guardar</ion-button> }
        </form>

        @if (error()) { <p class="ck-notice ck-notice--error" role="alert">{{ error() }}</p> }
        @if (aviso()) { <p class="ck-notice ck-notice--ok" role="status">{{ aviso() }}</p> }
        <footer class="ck-form-sheet__actions ck-kiosco-acciones">
          <ion-button fill="clear" color="danger" [disabled]="ocupado()" (click)="eliminar()">Eliminar</ion-button>
          <span class="ck-grow"></span>
          <ion-button fill="outline" [disabled]="ocupado()" (click)="nuevaClave()">Nueva clave</ion-button>
          <ion-button fill="outline" [disabled]="ocupado()" (click)="alternar()">{{ k.enLinea ? 'Deshabilitar' : 'Habilitar' }}</ion-button>
          <ion-button (click)="cerrar()">Listo</ion-button>
        </footer>
      }
    </div>
  ` })
export class KioscoSheet implements OnInit {
  /** Para dar de alta uno nuevo en este lugar. */
  @Input() lugar: LugarPermitido | null = null;
  /** Para ver o administrar uno existente. */
  @Input() existente: KioscoConfig | null = null;
  private readonly api = inject(ChecadorApi);
  private readonly ctrl = inject(ModalController);
  private readonly confirmar = inject(ConfirmarService);

  protected readonly kiosco = signal<KioscoConfig | null>(null);
  protected readonly nombre = signal('');
  protected readonly error = signal('');
  protected readonly aviso = signal('');
  protected readonly ocupado = signal(false);
  protected readonly copiado = signal<'clave' | 'direccion' | ''>('');
  private cambio = false;

  /** La app del kiosco lee la clave de ?clave=… la primera vez y la guarda en el equipo. */
  protected readonly direccion = computed(() => {
    const k = this.kiosco();
    const base = environment.kioscoUrl.replace(/\/+$/, '');
    return k && base ? `${base}/?clave=${k.clave.replace(/-/g, '')}` : '';
  });

  ngOnInit(): void {
    this.kiosco.set(this.existente);
    this.nombre.set(this.existente?.nombre ?? '');
  }

  protected cerrar(): Promise<boolean> { return this.ctrl.dismiss(this.kiosco(), this.cambio ? 'cambio' : 'sin-cambio'); }

  protected async crear(): Promise<void> {
    if (!this.lugar) return;
    await this.ejecutar(async () => {
      this.kiosco.set(await this.api.crearKiosco(this.lugar!.id, this.nombre()));
      this.aviso.set('Kiosco agregado. Ya puedes instalar su pantalla con esta clave.');
    });
  }

  protected async guardarNombre(): Promise<void> {
    const k = this.kiosco()!;
    await this.ejecutar(async () => { this.kiosco.set(await this.api.modificarKiosco(k.id, this.nombre(), k.enLinea)); this.aviso.set('Nombre actualizado.'); });
  }

  protected async alternar(): Promise<void> {
    const k = this.kiosco()!;
    if (k.enLinea) {
      const ok = await this.confirmar.pedir({
        peligro: true, icono: 'desktop', titulo: '¿Deshabilitar\neste kiosco?', textoAceptar: 'Deshabilitar',
        descripcion: `La pantalla de “${k.nombre}” dejará de mostrar códigos y nadie podrá checar con ella hasta que la habilites.` });
      if (!ok) return;
    }
    await this.ejecutar(async () => {
      this.kiosco.set(await this.api.modificarKiosco(k.id, k.nombre, !k.enLinea));
      this.aviso.set(k.enLinea ? 'Kiosco deshabilitado.' : 'Kiosco habilitado.');
    });
  }

  protected async nuevaClave(): Promise<void> {
    const k = this.kiosco()!;
    const ok = await this.confirmar.pedir({
      peligro: true, icono: 'key', titulo: '¿Generar una\nclave nueva?', textoAceptar: 'Generar clave nueva',
      descripcion: `La pantalla de “${k.nombre}” dejará de funcionar hasta que la actives con la clave nueva. Úsala si se perdió o se cambió el equipo.` });
    if (!ok) return;
    await this.ejecutar(async () => { this.kiosco.set(await this.api.nuevaClaveKiosco(k.id)); this.aviso.set('Clave nueva generada: activa la pantalla con ella.'); });
  }

  protected async eliminar(): Promise<void> {
    const k = this.kiosco()!;
    const ok = await this.confirmar.pedir({
      peligro: true, titulo: '¿Eliminar\neste kiosco?', textoAceptar: 'Eliminar',
      descripcion: `Se eliminará “${k.nombre}” de ${k.lugar}. Las checadas que ya se hicieron en él no cambian.` });
    if (!ok) return;
    await this.ejecutar(async () => { await this.api.eliminarKiosco(k.id); this.kiosco.set(null); });
    if (!this.error()) await this.ctrl.dismiss(null, 'cambio');
  }

  protected async copiar(texto: string, que: 'clave' | 'direccion'): Promise<void> {
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(que);
      setTimeout(() => this.copiado.set(''), 2000);
    } catch {
      this.error.set('No se pudo copiar: selecciónalo y cópialo a mano.');
    }
  }

  private async ejecutar(accion: () => Promise<void>): Promise<void> {
    this.error.set('');
    this.aviso.set('');
    this.ocupado.set(true);
    try {
      await accion();
      this.cambio = true;
      this.nombre.set(this.kiosco()?.nombre ?? this.nombre());
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.ocupado.set(false);
    }
  }
}
