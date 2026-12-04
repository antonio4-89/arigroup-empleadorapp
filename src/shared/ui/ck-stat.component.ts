import { Component, input } from '@angular/core';

import { CkRecorteDirective } from './ck-recorte.directive';

/** Recuadro con un número grande y su etiqueta. Si el número no cabe se corta con «…» y el completo sale en un tooltip. */
@Component({
  selector: 'ck-stat',
  imports: [CkRecorteDirective],
  host: { class: 'ck-stat-host' },
  template: `
    <div class="ck-stat" [class]="'ck-stat ck-stat--' + tono()">
      <span class="ck-stat__value" ckRecorte>{{ valor() }}</span>
      <span class="ck-stat__label">{{ etiqueta() }}</span>
    </div>
  `,
})
export class CkStatComponent {
  readonly valor = input.required<string | number>();
  readonly etiqueta = input.required<string>();
  readonly tono = input<'neutral' | 'success' | 'warning' | 'danger' | 'primary'>('neutral');
}
