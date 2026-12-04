import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { IonButton, ModalController } from '@ionic/angular';
import { ChecadorApi, CkInputComponent, CkOpcionComponent, CkSelectComponent, Festivo, fechaLocal } from '@checador/shared';

/** Alta o cambio de un festivo de la empresa. Los obligatorios por ley no pasan por aquí: los calcula el sistema. */
@Component({
  selector: 'app-festivo-sheet',
  imports: [CkInputComponent, CkSelectComponent, CkOpcionComponent, IonButton],
  template: `
    <form class="ck-form-sheet" (submit)="$event.preventDefault(); guardar()">
      <header class="ck-form-sheet__head">
        <h2 class="ck-sheet__title">{{ festivo ? 'Editar festivo' : 'Nuevo festivo de la empresa' }}</h2>
        <span class="ck-text-sm ck-text-muted">Los descansos obligatorios por ley (art. 74 LFT) ya están en el calendario y no hace falta agregarlos.</span>
      </header>
      <div class="ck-grid">
        <ck-input label="Fecha" type="date" [min]="hoy" [value]="fecha()" (cambio)="fecha.set($event)" />
        <ck-select label="¿Se repite?" [value]="cadaAnio() ? 'si' : 'no'" (cambio)="cadaAnio.set($event === 'si')">
          <ck-opcion valor="si" etiqueta="Cada año, mismo día" />
          <ck-opcion valor="no" etiqueta="Solo esa fecha" />
        </ck-select>
      </div>
      <ck-input label="Nombre" placeholder="Ej. Aniversario de la empresa" [maxlength]="80" [value]="nombre()" (cambio)="nombre.set($event)" />
      <ck-input label="Nota" placeholder="Ej. Descanso por contrato colectivo" [maxlength]="120" [value]="nota()" (cambio)="nota.set($event)" />
      @if (festivo?.cadaAnio) {
        <p class="ck-text-sm ck-text-muted">Los cambios aplican de esta fecha en adelante; los días que ya pasaron se conservan como estaban.</p>
      }
      @if (error()) { <p class="ck-notice ck-notice--error" role="alert">{{ error() }}</p> }
      <footer class="ck-form-sheet__actions">
        <ion-button fill="clear" color="medium" (click)="cancelar()">Cancelar</ion-button>
        <ion-button type="submit" [disabled]="guardando()">{{ festivo ? 'Guardar cambios' : 'Agregar festivo' }}</ion-button>
      </footer>
    </form>
  ` })
export class FestivoSheet implements OnInit {
  @Input() festivo: Festivo | null = null;
  @Input() fechaInicial = '';
  private readonly api = inject(ChecadorApi);
  private readonly ctrl = inject(ModalController);
  /** No se agregan festivos en fechas que ya pasaron. */
  protected readonly hoy = fechaLocal();
  protected readonly fecha = signal('');
  protected readonly nombre = signal('');
  protected readonly nota = signal('');
  protected readonly cadaAnio = signal(true);
  protected readonly error = signal('');
  protected readonly guardando = signal(false);

  ngOnInit(): void {
    this.fecha.set(this.festivo?.fecha ?? (this.fechaInicial >= this.hoy ? this.fechaInicial : ''));
    this.nombre.set(this.festivo?.nombre ?? '');
    this.nota.set(this.festivo?.nota ?? '');
    this.cadaAnio.set(this.festivo ? !!this.festivo.cadaAnio : true);
  }

  protected cancelar(): Promise<boolean> { return this.ctrl.dismiss(null, 'cancelada'); }

  protected async guardar(): Promise<void> {
    this.error.set('');
    if (!this.fecha()) { this.error.set('Elige la fecha del festivo.'); return; }
    if (this.fecha() < this.hoy) { this.error.set('Elige un día de hoy en adelante: no se agregan festivos en fechas que ya pasaron.'); return; }
    this.guardando.set(true);
    const datos: Festivo = { fecha: this.fecha(), nombre: this.nombre(), nota: this.nota(), cadaAnio: this.cadaAnio() };
    try {
      if (this.festivo) await this.api.modificarFestivo(this.festivo.registro ?? this.festivo.fecha, datos); else await this.api.crearFestivo(datos);
      await this.ctrl.dismiss({ fecha: datos.fecha, nombre: datos.nombre.trim(), nuevo: !this.festivo }, 'ok');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.guardando.set(false);
    }
  }
}
