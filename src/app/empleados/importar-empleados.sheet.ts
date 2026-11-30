import { Component, computed, inject, signal } from '@angular/core';
import { IonButton, IonContent, ModalController } from '@ionic/angular';
import { CkIconComponent, ChecadorApi, Modalidad, NuevoEmpleado, TipoJornada, Turno, fechaLocal } from '@checador/shared';
import { FilaBruta, leerArchivo } from './lector-archivo';

type Campo = 'numero' | 'nombre' | 'correo' | 'puesto' | 'departamento' | 'sede' | 'modalidad' | 'jornada' | 'turno' | 'ingreso';

/** Un error de la fila y la columna donde está, para marcar esa celda. */
interface ErrorFila { campo: Campo; texto: string }
/** `crudo` es lo que trae el archivo, tal cual; `datos` es lo que se manda a importar. */
interface Fila { linea: number; crudo: Record<Campo, string>; datos: Partial<NuevoEmpleado>; turno: string; errores: ErrorFila[] }

/** [2, 5, 9] → "2, 5 y 9". */
const lista = (n: number[]) => (n.length < 2 ? `${n[0] ?? ''}` : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`);

/** Columnas en el orden de la plantilla, con los nombres con que se reconocen en la fila de encabezados. */
const COLUMNAS: { campo: Campo; titulo: string; encabezado: string; ayuda: string; alias: string[] }[] = [
  { campo: 'numero', titulo: 'numero', encabezado: 'Número', ayuda: 'Número de colaborador, único.', alias: ['numero', 'no', 'num', 'numerodeempleado', 'id'] },
  { campo: 'nombre', titulo: 'nombre', encabezado: 'Nombre', ayuda: 'Nombre completo.', alias: ['nombre', 'nombrecompleto'] },
  { campo: 'correo', titulo: 'correo', encabezado: 'Correo', ayuda: 'Correo donde llegará la invitación.', alias: ['correo', 'email', 'correoelectronico', 'correocorporativo'] },
  { campo: 'puesto', titulo: 'puesto', encabezado: 'Puesto', ayuda: 'Puesto o cargo.', alias: ['puesto', 'cargo'] },
  { campo: 'departamento', titulo: 'departamento', encabezado: 'Área', ayuda: 'Área o departamento.', alias: ['departamento', 'area'] },
  { campo: 'sede', titulo: 'sede', encabezado: 'Sede', ayuda: 'Sede donde trabaja, tal como está en Lugares.', alias: ['sede', 'planta'] },
  { campo: 'modalidad', titulo: 'modalidad', encabezado: 'Modalidad', ayuda: 'Presencial, HomeOffice, Hibrido o Itinerante.', alias: ['modalidad'] },
  { campo: 'jornada', titulo: 'jornada', encabezado: 'Jornada', ayuda: 'Diurna, Nocturna o Mixta.', alias: ['jornada', 'tipodejornada', 'tipojornada'] },
  { campo: 'turno', titulo: 'turno', encabezado: 'Turno', ayuda: 'Nombre del turno, tal como está en Turnos. Varias personas pueden tener el mismo.', alias: ['turno'] },
  { campo: 'ingreso', titulo: 'ingreso', encabezado: 'Ingreso', ayuda: 'Fecha de ingreso (AAAA-MM-DD o fecha de Excel).', alias: ['ingreso', 'fechadeingreso', 'fechaingreso'] },
];

const CABECERA = COLUMNAS.map((c) => c.titulo).join(',');
/** Una celda de CSV: entre comillas solo si trae separadores o comillas. */
const celdaCsv = (s: string) => (/[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

const MODALIDADES: Record<string, Modalidad> = { presencial: 'Presencial', homeoffice: 'HomeOffice', hibrido: 'Hibrido', itinerante: 'Itinerante' };
const JORNADAS: Record<string, TipoJornada> = { diurna: 'Diurna', nocturna: 'Nocturna', mixta: 'Mixta' };

/** Minúsculas, sin acentos, espacios ni signos: "Home Office" → "homeoffice". */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Las fechas de Excel llegan como número de serie (días desde 1899-12-30). */
function aFecha(v: string): string {
  if (/^\d{4,5}(\.\d+)?$/.test(v) && +v > 20000 && +v < 80000) return new Date(Math.round((+v - 25569) * 86_400_000)).toISOString().slice(0, 10);
  const m = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v;
}

@Component({
  selector: 'app-importar-empleados',
  imports: [CkIconComponent, IonContent, IonButton],
  template: `
    <ion-content>
      <div class="ck-sheet ck-import">
        <header>
          <h2 class="ck-sheet__title">Importar colaboradores</h2>
          <p class="ck-text-muted ck-text-sm">Sube tu plantilla en Excel o CSV. Cada persona recibirá una invitación por correo para activar su cuenta.</p>
        </header>

        <ol class="ck-import__pasos">
          <li class="ck-import__paso">
            <span class="ck-import__num" aria-hidden="true">1</span>
            <div class="ck-import__cuerpo">
              <strong>Descarga la plantilla</strong>
              <span class="ck-text-sm ck-text-muted">Llénala con una fila por persona. Puedes abrirla y guardarla desde Excel.</span>
              <div class="ck-row">
                <ion-button size="small" fill="outline" (click)="plantilla()"><ck-icon slot="start" name="download" />Descargar plantilla</ion-button>
                <button type="button" class="ck-link" [attr.aria-expanded]="ayuda()" (click)="ayuda.set(!ayuda())">¿Qué lleva cada columna?</button>
              </div>
              @if (ayuda()) {
                <dl class="ck-import__columnas">
                  @for (c of columnas; track c.campo) {
                    <div>
                      <dt>{{ c.titulo }}</dt>
                      <dd>
                        {{ c.ayuda }}
                        @if (c.campo === 'turno' && turnos().length) { <br />Opciones: {{ nombresTurnos() }}. }
                        @if (c.campo === 'sede') { <br />{{ sedes().length ? 'Opciones: ' + sedes().join(', ') + '.' : 'Todavía no hay sedes: agrégalas primero en Lugares.' }} }
                      </dd>
                    </div>
                  }
                </dl>
              }
            </div>
          </li>

          <li class="ck-import__paso">
            <span class="ck-import__num" aria-hidden="true">2</span>
            <div class="ck-import__cuerpo">
              <strong>Sube tu archivo</strong>
              <input #entrada type="file" hidden accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" (change)="elegido($event)" />
              <div class="ck-drop" role="button" tabindex="0" [class.is-over]="sobre()" [class.is-lleno]="!!archivo()" aria-label="Elegir archivo de Excel o CSV"
                (click)="entrada.click()" (keydown.enter)="entrada.click()" (keydown.space)="$event.preventDefault(); entrada.click()"
                (dragover)="$event.preventDefault(); sobre.set(true)" (dragleave)="sobre.set(false)" (drop)="soltar($event)">
                @if (archivo(); as a) {
                  <ck-icon class="ck-drop__icono" name="file-lines" />
                  <span class="ck-drop__texto"><strong>{{ a.nombre }}</strong><small>{{ filas().length }} fila(s) leída(s)</small></span>
                  <button type="button" class="ck-link" (click)="$event.stopPropagation(); entrada.click()">Cambiar</button>
                  <button type="button" class="ck-link" (click)="$event.stopPropagation(); quitar()">Quitar</button>
                } @else {
                  <ck-icon class="ck-drop__icono" name="cloud-arrow-up" />
                  <span class="ck-drop__texto"><strong>Arrastra tu archivo aquí</strong><small>o toca para elegirlo · Excel (.xlsx) o CSV</small></span>
                }
              </div>
              @if (errorLectura()) { <p class="ck-notice ck-notice--error" role="alert">{{ errorLectura() }}</p> }
            </div>
          </li>

          @if (filas().length || faltantes().length) {
            <li class="ck-import__paso">
              <span class="ck-import__num" aria-hidden="true">3</span>
              <div class="ck-import__cuerpo">
                <strong>Revisa antes de importar</strong>
                @if (faltantes().length) {
                  <p class="ck-notice ck-notice--error" role="alert">Al archivo le faltan estas columnas: <strong>{{ faltantes().join(', ') }}</strong>. Usa la plantilla para ver los nombres correctos.</p>
                } @else {
                  <div class="ck-import__resumen" role="status">
                    <button type="button" class="ck-chip" role="radio" [attr.aria-checked]="filtro() === 'todas'" [attr.aria-pressed]="filtro() === 'todas'" (click)="filtro.set('todas')">Todas ({{ filas().length }})</button>
                    <span class="ck-import__ok"><ck-icon name="circle-check" /> {{ validas().length }} lista(s)</span>
                    @if (invalidas()) {
                      <button type="button" class="ck-chip ck-chip--alerta" role="radio" [attr.aria-checked]="filtro() === 'errores'" [attr.aria-pressed]="filtro() === 'errores'" (click)="filtro.set(filtro() === 'errores' ? 'todas' : 'errores')">
                        <ck-icon name="circle-exclamation" /> {{ invalidas() }} con errores
                      </button>
                    }
                  </div>
                  @if (aviso()) { <p class="ck-notice ck-notice--ok" role="status">{{ aviso() }}</p> }
                  @if (invalidas()) {
                    <div class="ck-import__errores">
                      <p class="ck-text-sm ck-text-muted">
                        {{ aviso() ? 'Estas filas no se importaron.' : 'Las filas con errores no se importarán.' }}
                        Descárgalas en un archivo aparte, corrígelas ahí y súbelo de nuevo: ya no llevan a las personas que sí entraron.
                      </p>
                      <ion-button size="small" fill="outline" (click)="descargarErrores()">
                        <ck-icon slot="start" name="download" />Descargar {{ invalidas() === 1 ? 'la fila' : 'las ' + invalidas() + ' filas' }} con errores
                      </ion-button>
                    </div>
                  }
                  <div class="ck-table-wrap ck-import__tabla">
                    <table class="ck-table">
                      <thead>
                        <tr>
                          <th>Fila</th><th>Revisión</th>
                          @for (c of columnas; track c.campo) { <th>{{ c.encabezado }}</th> }
                        </tr>
                      </thead>
                      <tbody>
                        @for (f of visibles(); track f.linea) {
                          <tr [class.is-error]="f.errores.length">
                            <td>{{ f.linea }}</td>
                            <td class="ck-import__revision">
                              @if (f.errores.length) {
                                <ul class="ck-text-danger">@for (e of f.errores; track $index) { <li><ck-icon name="circle-exclamation" /> {{ e.texto }}</li> }</ul>
                              } @else { <span class="ck-text-success"><ck-icon name="circle-check" /> Lista</span> }
                            </td>
                            @for (c of columnas; track c.campo) {
                              <td [class.ck-import__celda-error]="conError(f, c.campo)">{{ c.campo === 'turno' ? f.turno : f.crudo[c.campo] }}</td>
                            }
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </div>
            </li>
          }
        </ol>

        @if (error()) { <p class="ck-notice ck-notice--error" role="alert">{{ error() }}</p> }
        <div class="ck-import__acciones">
          <ion-button expand="block" [disabled]="validas().length === 0 || ocupado()" (click)="importar()">
            {{ validas().length ? 'Importar ' + validas().length + ' colaborador(es) y enviar invitaciones' : 'Importar colaboradores' }}
          </ion-button>
          <ion-button expand="block" fill="clear" (click)="cerrar()">{{ importados ? 'Listo' : 'Cancelar' }}</ion-button>
        </div>
      </div>
    </ion-content>
  ` })
export class ImportarEmpleadosSheet {
  private readonly api = inject(ChecadorApi);
  protected readonly ctrl = inject(ModalController);
  protected readonly columnas = COLUMNAS;

  protected readonly bruto = signal<FilaBruta[]>([]);
  protected readonly archivo = signal<{ nombre: string } | null>(null);
  protected readonly errorLectura = signal('');
  protected readonly error = signal('');
  protected readonly ocupado = signal(false);
  protected readonly sobre = signal(false);
  protected readonly ayuda = signal(false);
  protected readonly filtro = signal<'todas' | 'errores'>('todas');
  protected readonly aviso = signal('');
  /** Número de colaborador → nombre de quien ya lo tiene. */
  protected readonly numerosExistentes = signal(new Map<string, string>());
  /** Correo → de quién es (colaborador o cuenta del portal). */
  protected readonly correosExistentes = signal(new Map<string, string>());
  protected readonly turnos = signal<Turno[]>([]);
  /** Sedes de Lugares: la API rechaza la carga completa si una fila trae una sede que no existe. */
  protected readonly sedes = signal<string[]>([]);
  protected readonly nombresTurnos = computed(() => this.turnos().map((t) => t.nombre).join(', '));
  /** Personas importadas mientras la hoja estuvo abierta (puede haber varias cargas). */
  protected importados = 0;

  constructor() {
    void this.cargarExistentes();
    this.api.turnos().then((t) => this.turnos.set(t));
    this.api.lugares().then((l) => this.sedes.set(l.filter((x) => x.tipo === 'Sede').map((x) => x.nombre).sort((a, b) => a.localeCompare(b, 'es'))));
  }

  private async cargarExistentes(): Promise<void> {
    const [empleados, cuentas] = await Promise.all([this.api.empleados(), this.api.usuariosAdmin().catch(() => [])]);
    this.numerosExistentes.set(new Map(empleados.map((e) => [e.numero.toLowerCase(), e.nombre])));
    const correos = new Map<string, string>(cuentas.map((u) => [u.correo.toLowerCase(), `la cuenta del portal de ${u.nombre}`]));
    for (const e of empleados) correos.set(e.correo.toLowerCase(), e.nombre);
    this.correosExistentes.set(correos);
  }

  /** Columna de cada campo: por nombre si hay fila de encabezados, o por posición si no la hay. */
  private readonly estructura = computed(() => {
    const filas = this.bruto();
    const primera = filas[0]?.celdas.map(norm) ?? [];
    const hayEncabezado = primera.includes('correo') || primera.includes('nombre') || primera.includes('email');
    const indice = {} as Record<Campo, number>;
    const faltantes: string[] = [];
    COLUMNAS.forEach((c, pos) => {
      if (!hayEncabezado) { indice[c.campo] = pos; return; }
      const i = primera.findIndex((h) => c.alias.includes(h));
      if (i < 0) faltantes.push(c.titulo); else indice[c.campo] = i;
    });
    return { encabezado: hayEncabezado ? filas[0] ?? null : null, datos: hayEncabezado ? filas.slice(1) : filas, indice, faltantes };
  });

  protected readonly faltantes = computed(() => this.estructura().faltantes);

  protected readonly filas = computed<Fila[]>(() => {
    const { datos, indice, faltantes } = this.estructura();
    if (faltantes.length) return [];
    const crudos = datos.map(({ linea, celdas }) => ({
      linea, crudo: Object.fromEntries(COLUMNAS.map((c) => [c.campo, (celdas[indice[c.campo]] ?? '').trim()])) as Record<Campo, string>,
    }));
    // Número y correo no se repiten; el turno y la sede sí: muchas personas comparten turno y sede.
    // Se anota en qué filas aparece cada número y cada correo, para decir dónde está el repetido.
    const filasDe = (campo: Campo) => {
      const m = new Map<string, number[]>();
      for (const { linea, crudo } of crudos) if (crudo[campo]) m.set(crudo[campo].toLowerCase(), [...(m.get(crudo[campo].toLowerCase()) ?? []), linea]);
      return m;
    };
    const numerosEnArchivo = filasDe('numero');
    const correosEnArchivo = filasDe('correo');
    const turnos = this.turnos();
    const sedes = this.sedes();

    return crudos.map(({ linea, crudo }) => {
      const errores: ErrorFila[] = [];
      const falla = (campo: Campo, texto: string) => errores.push({ campo, texto });
      const numero = crudo.numero, nombre = crudo.nombre, correo = crudo.correo.toLowerCase();
      const modalidad = MODALIDADES[norm(crudo.modalidad)];
      const jornada = JORNADAS[norm(crudo.jornada)];
      // Por nombre, tal como se ve en Turnos (sin importar mayúsculas ni acentos).
      const turno = turnos.find((t) => norm(t.nombre) === norm(crudo.turno) || norm(t.id) === norm(crudo.turno));
      const sede = sedes.find((s) => norm(s) === norm(crudo.sede));
      const ingreso = aFecha(crudo.ingreso);

      if (!numero) falla('numero', 'Falta el número');
      else {
        const duenio = this.numerosExistentes().get(numero.toLowerCase());
        if (duenio) falla('numero', `El número ${numero} ya es de ${duenio}, colaborador registrado`);
        const otras = (numerosEnArchivo.get(numero.toLowerCase()) ?? []).filter((l) => l !== linea);
        if (otras.length) falla('numero', `El número ${numero} se repite en este archivo (también en la fila ${lista(otras)})`);
      }
      if (!nombre) falla('nombre', 'Falta el nombre');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) falla('correo', 'Correo inválido');
      else {
        const duenio = this.correosExistentes().get(correo);
        if (duenio) falla('correo', `El correo ya es de ${duenio}`);
        const otras = (correosEnArchivo.get(correo) ?? []).filter((l) => l !== linea);
        if (otras.length) falla('correo', `El correo se repite en este archivo (también en la fila ${lista(otras)})`);
      }
      if (!crudo.sede) falla('sede', 'Falta la sede');
      else if (!sede) falla('sede', `La sede “${crudo.sede}” no está en Lugares`);
      if (!modalidad) falla('modalidad', crudo.modalidad ? `La modalidad “${crudo.modalidad}” no existe` : 'Falta la modalidad');
      if (!jornada) falla('jornada', crudo.jornada ? `La jornada “${crudo.jornada}” no existe` : 'Falta la jornada');
      if (!crudo.turno) falla('turno', 'Falta el turno');
      else if (!turno) falla('turno', `No hay un turno “${crudo.turno}”`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ingreso)) falla('ingreso', 'Fecha de ingreso inválida');
      return {
        linea, crudo, errores, turno: turno?.nombre ?? crudo.turno,
        datos: { numero, nombre, correo, puesto: crudo.puesto, departamento: crudo.departamento, sede: sede ?? crudo.sede, modalidad, tipoJornada: jornada, turnoId: turno?.id ?? '', fechaIngreso: ingreso } };
    });
  });

  protected readonly validas = computed(() => this.filas().filter((f) => f.errores.length === 0));
  protected readonly invalidas = computed(() => this.filas().length - this.validas().length);
  protected readonly visibles = computed(() => (this.filtro() === 'errores' ? this.filas().filter((f) => f.errores.length) : this.filas()));

  protected conError(f: Fila, campo: Campo): boolean { return f.errores.some((e) => e.campo === campo); }

  /** Encabezados y una fila de ejemplo con un turno y una sede que sí existen. */
  protected plantilla() {
    const ejemplo = ['9001', 'Ana Torres', 'ana.torres@empresa.mx', 'Analista de Costos', 'Finanzas', this.sedes()[0] ?? 'Sede Centro', 'Presencial',
      this.turnos()[0]?.tipo ?? 'Diurna', this.turnos()[0]?.nombre ?? 'Administrativo', fechaLocal()].map(celdaCsv).join(',');
    this.descargar('plantilla-colaboradores.csv', CABECERA + '\n' + ejemplo);
  }

  /**
   * Solo las filas con errores, con las mismas columnas que la plantilla y una al final con lo que hay que corregir.
   * Se corrige ahí y se vuelve a subir tal cual: la columna de errores se ignora al leerlo.
   */
  protected descargarErrores() {
    const conErrores = this.filas().filter((f) => f.errores.length);
    const filas = conErrores.map((f) => [
      ...COLUMNAS.map((c) => (c.campo === 'ingreso' ? aFecha(f.crudo.ingreso) : f.crudo[c.campo])),
      f.errores.map((e) => e.texto).join(' · '),
    ].map(celdaCsv).join(','));
    const base = (this.archivo()?.nombre ?? 'colaboradores').replace(/\.(csv|xlsx|txt)$/i, '');
    this.descargar(`${base}-con-errores.csv`, [CABECERA + ',errores', ...filas].join('\n'));
  }

  private descargar(nombre: string, contenido: string) {
    const blob = new Blob(['﻿' + contenido], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  protected cerrar(): Promise<boolean> {
    return this.importados ? this.ctrl.dismiss(this.importados, 'importado') : this.ctrl.dismiss(null, 'cancelada');
  }

  protected elegido(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) this.leer(f);
  }

  protected soltar(e: DragEvent) {
    e.preventDefault();
    this.sobre.set(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) this.leer(f);
  }

  protected quitar() {
    this.archivo.set(null);
    this.bruto.set([]);
    this.errorLectura.set('');
    this.filtro.set('todas');
    this.aviso.set('');
  }

  private async leer(f: File) {
    this.errorLectura.set('');
    this.filtro.set('todas');
    this.aviso.set('');
    try {
      const filas = await leerArchivo(f);
      if (!filas.length) throw new Error('El archivo no tiene filas. Usa la plantilla para llenarlo.');
      this.bruto.set(filas);
      this.archivo.set({ nombre: f.name });
    } catch (x) {
      this.quitar();
      this.errorLectura.set((x as Error).message);
    }
  }

  protected async importar() {
    this.ocupado.set(true);
    this.error.set('');
    try {
      const conErrores = new Set(this.filas().filter((f) => f.errores.length).map((f) => f.linea));
      const n = await this.api.importarEmpleados(this.validas().map((f) => f.datos as NuevoEmpleado));
      this.importados += n;
      if (!conErrores.size) { await this.ctrl.dismiss(this.importados, 'importado'); return; }

      // Los que ya entraron salen de la lista: quedan solo las filas por corregir, listas para descargarse.
      const { encabezado } = this.estructura();
      await this.cargarExistentes();
      this.bruto.set(this.bruto().filter((b) => b === encabezado || conErrores.has(b.linea)));
      this.filtro.set('todas');
      this.aviso.set(`Se importaron ${n} colaborador(es) y cada uno recibió su invitación. Faltan ${conErrores.size} fila(s) por corregir.`);
    } catch (e) { this.error.set((e as Error).message); } finally { this.ocupado.set(false); }
  }
}
