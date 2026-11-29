import { Component, Input, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ChecadorApi, CkInputComponent, CkOpcionComponent, CkSelectComponent, ETQ_MODALIDAD, fechaLocal } from '@checador/shared';
import type { Empleado, Modalidad, Turno } from '@checador/shared';
import { IonButton, ModalController } from '@ionic/angular';

/** Valor de la opción que abre un campo para escribir un área o una sede que todavía no existe. */
const OTRA = '__otra';

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const sinMayusculas = (s: string) => s.trim().toLowerCase();

type Campo = 'numero' | 'ingreso' | 'nombre' | 'correo' | 'puesto' | 'area' | 'areaNueva' | 'sede' | 'sedeNueva' | 'turno';
const SIN_ERRORES: Record<Campo, string> = { numero: '', ingreso: '', nombre: '', correo: '', puesto: '', area: '', areaNueva: '', sede: '', sedeNueva: '', turno: '' };

/** Alta manual de un colaborador: los mismos datos que una fila de la importación. */
@Component({
  selector: 'app-nuevo-empleado-sheet',
  imports: [CkInputComponent, CkSelectComponent, CkOpcionComponent, IonButton],
  template: `
    <form class="ck-form-sheet" novalidate (submit)="$event.preventDefault(); guardar()">
      <header class="ck-form-sheet__head">
        <h2 class="ck-sheet__title">Nuevo colaborador</h2>
        <span class="ck-text-sm ck-text-muted">Recibirá una invitación por correo para activar su cuenta en la app.</span>
      </header>

      <div class="ck-grid">
        <ck-input label="Número de colaborador" helper="Con él inicia sesión en la app." [maxlength]="20" autocomplete="off"
          [value]="numero()" [error]="err().numero" (cambio)="numero.set($event)" />
        <ck-input label="Fecha de ingreso" type="date" [max]="hoy" [value]="ingreso()" [error]="err().ingreso" (cambio)="ingreso.set($event)" />
      </div>
      <ck-input label="Nombre completo" placeholder="Ej. Rosa Méndez Aguilar" [maxlength]="150" autocapitalize="words" autocomplete="off"
        [value]="nombre()" [error]="err().nombre" (cambio)="nombre.set($event)" />
      <ck-input label="Correo" type="email" placeholder="nombre@empresa.mx" [maxlength]="150" autocomplete="off" autocapitalize="off"
        [value]="correo()" [error]="err().correo" (cambio)="correo.set($event)" />

      <div class="ck-grid">
        <ck-input label="Puesto" placeholder="Ej. Auxiliar contable" [maxlength]="100" [value]="puesto()" [error]="err().puesto" (cambio)="puesto.set($event)" />
        <ck-select label="Área" placeholder="Elige el área" [value]="area()" [error]="err().area" (cambio)="area.set($event)">
          @for (a of areas(); track a) { <ck-opcion [valor]="a" [etiqueta]="a" /> }
          <ck-opcion [valor]="otra" etiqueta="Otra área…" />
        </ck-select>
        @if (area() === otra) {
          <ck-input label="Nombre del área" [maxlength]="100" [value]="areaNueva()" [error]="err().areaNueva" (cambio)="areaNueva.set($event)" />
        }
        <ck-select label="Sede" placeholder="Elige la sede" [value]="sede()" [error]="err().sede" (cambio)="sede.set($event)">
          @for (s of sedes(); track s) { <ck-opcion [valor]="s" [etiqueta]="s" /> }
          <ck-opcion [valor]="otra" etiqueta="Otra sede…" />
        </ck-select>
        @if (sede() === otra) {
          <ck-input label="Nombre de la sede" helper="Agrégala también en Lugares para que pueda checar ahí." [maxlength]="100"
            [value]="sedeNueva()" [error]="err().sedeNueva" (cambio)="sedeNueva.set($event)" />
        }
        <ck-select label="Modalidad" [value]="modalidad()" (cambio)="modalidad.set($any($event))">
          @for (m of modalidades; track m[0]) { <ck-opcion [valor]="m[0]" [etiqueta]="m[1]" /> }
        </ck-select>
        <ck-select label="Turno" placeholder="Elige el turno" [value]="turnoId()" [error]="err().turno" (cambio)="turnoId.set($event)">
          @for (t of turnos(); track t.id) { <ck-opcion [valor]="t.id" etiqueta="{{ t.nombre }} · {{ t.entrada }} – {{ t.salida }}" /> }
        </ck-select>
      </div>
      @if (turno(); as t) {
        <p class="ck-text-sm ck-text-muted">Jornada {{ t.tipo.toLowerCase() }} · {{ t.diasLaborales }} · comida de {{ t.comidaMin }} min · tolerancia de {{ t.toleranciaMin }} min.</p>
      }

      @if (error()) { <p class="ck-notice ck-notice--error" role="alert">{{ error() }}</p> }
      <footer class="ck-form-sheet__actions">
        <ion-button fill="clear" color="medium" (click)="cancelar()">Cancelar</ion-button>
        <ion-button type="submit" [disabled]="guardando()">Dar de alta y enviar invitación</ion-button>
      </footer>
    </form>
  ` })
export class NuevoEmpleadoSheet implements OnInit {
  /** Colaboradores actuales: para sugerir el siguiente número y avisar de repetidos antes de enviar. */
  @Input() empleados: Empleado[] = [];
  private readonly api = inject(ChecadorApi);
  private readonly ctrl = inject(ModalController);
  protected readonly otra = OTRA;
  protected readonly hoy = fechaLocal();
  protected readonly modalidades = Object.entries(ETQ_MODALIDAD) as [Modalidad, string][];

  protected readonly turnos = signal<Turno[]>([]);
  protected readonly areas = signal<string[]>([]);
  protected readonly sedes = signal<string[]>([]);

  protected readonly numero = signal('');
  protected readonly ingreso = signal(this.hoy);
  protected readonly nombre = signal('');
  protected readonly correo = signal('');
  protected readonly puesto = signal('');
  protected readonly area = signal('');
  protected readonly areaNueva = signal('');
  protected readonly sede = signal('');
  protected readonly sedeNueva = signal('');
  protected readonly modalidad = signal<Modalidad>('Presencial');
  protected readonly turnoId = signal('');

  protected readonly intentado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal('');

  protected readonly turno = computed(() => this.turnos().find((t) => t.id === this.turnoId()));

  /** Los errores se muestran hasta el primer intento de guardar; después se actualizan al escribir. */
  private readonly problemas = computed(() => {
    const p: Partial<Record<Campo, string>> = {};
    const numero = sinMayusculas(this.numero());
    const correo = sinMayusculas(this.correo());
    if (!numero) p.numero = 'Escribe el número de colaborador.';
    else if (this.empleados.some((e) => sinMayusculas(e.numero) === numero)) p.numero = 'Ese número ya existe.';
    if (!this.ingreso()) p.ingreso = 'Elige la fecha de ingreso.';
    else if (this.ingreso() > this.hoy) p.ingreso = 'No puede ser una fecha futura.';
    if (this.nombre().trim().length < 3) p.nombre = 'Escribe el nombre completo.';
    if (!CORREO.test(correo)) p.correo = 'Escribe un correo válido.';
    else if (this.empleados.some((e) => sinMayusculas(e.correo) === correo)) p.correo = 'Ese correo ya tiene cuenta.';
    if (!this.puesto().trim()) p.puesto = 'Escribe el puesto.';
    if (!this.area()) p.area = 'Elige el área.';
    else if (this.area() === OTRA && !this.areaNueva().trim()) p.areaNueva = 'Escribe el nombre del área.';
    if (!this.sede()) p.sede = 'Elige la sede.';
    else if (this.sede() === OTRA && !this.sedeNueva().trim()) p.sedeNueva = 'Escribe el nombre de la sede.';
    if (!this.turno()) p.turno = 'Elige el turno.';
    return p;
  });
  protected readonly err = computed<Record<Campo, string>>(() => ({ ...SIN_ERRORES, ...(this.intentado() ? this.problemas() : {}) }));

  async ngOnInit(): Promise<void> {
    const numeros = this.empleados.map((e) => Number(e.numero)).filter((n) => Number.isInteger(n) && n > 0);
    if (numeros.length) this.numero.set(String(Math.max(...numeros) + 1));
    const [turnos, catalogos, lugares] = await Promise.all([this.api.turnos(), this.api.catalogosUsuarios(), this.api.lugares()]);
    this.turnos.set(turnos);
    this.areas.set(catalogos.areas);
    const sedes = new Set([...catalogos.sedes, ...lugares.filter((l) => l.tipo === 'Sede').map((l) => l.nombre)]);
    this.sedes.set([...sedes].sort((a, b) => a.localeCompare(b, 'es')));
  }

  protected cancelar(): Promise<boolean> { return this.ctrl.dismiss(null, 'cancelada'); }

  protected async guardar(): Promise<void> {
    this.intentado.set(true);
    this.error.set('');
    if (Object.keys(this.problemas()).length) return;
    const t = this.turno()!;
    this.guardando.set(true);
    try {
      const nuevo = await this.api.altaEmpleado({
        numero: this.numero().trim(), nombre: this.nombre().trim(), correo: sinMayusculas(this.correo()), puesto: this.puesto().trim(),
        departamento: (this.area() === OTRA ? this.areaNueva() : this.area()).trim(), sede: (this.sede() === OTRA ? this.sedeNueva() : this.sede()).trim(),
        modalidad: this.modalidad(), tipoJornada: t.tipo, turnoId: t.id, fechaIngreso: this.ingreso() });
      await this.ctrl.dismiss(nuevo, 'alta');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.guardando.set(false);
    }
  }
}
