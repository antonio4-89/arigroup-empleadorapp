import type { OnDestroy } from '@angular/core';
import { Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Para textos que se cortan con «…» (`overflow: hidden` + `text-overflow: ellipsis`).
 * Al pasar el cursor, enfocar o tocar el texto, si no cabe muestra el valor completo en un tooltip; si cabe, no muestra nada.
 * Sin valor (`<span ckRecorte>`) usa el texto del elemento. El tooltip es solo visual: el texto completo ya está en el elemento
 * para los lectores de pantalla.
 */
@Directive({
  selector: '[ckRecorte]',
  host: { '(mouseenter)': 'mostrar()', '(focusin)': 'mostrar()', '(mouseleave)': 'ocultar()', '(focusout)': 'ocultar()' },
})
export class CkRecorteDirective implements OnDestroy {
  readonly ckRecorte = input<string | number | null | undefined>('');
  private readonly el: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private tip: HTMLElement | null = null;
  private readonly alDesplazar = (): void => this.ocultar();

  protected mostrar(): void {
    this.ocultar();
    if (this.el.scrollWidth <= this.el.clientWidth) return;
    const v = this.ckRecorte();
    const texto = (v === '' || v == null ? this.el.textContent : String(v))?.trim();
    if (!texto) return;

    const tip = document.createElement('div');
    tip.className = 'ck-tooltip';
    tip.setAttribute('aria-hidden', 'true');
    tip.textContent = texto;
    document.body.appendChild(tip);

    const margen = 8;
    const r = this.el.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const izquierda = Math.min(Math.max(margen, r.left + r.width / 2 - t.width / 2), window.innerWidth - t.width - margen);
    const arriba = r.top - t.height - 6;
    tip.style.left = `${izquierda}px`;
    tip.style.top = `${arriba >= margen ? arriba : r.bottom + 6}px`;
    this.tip = tip;
    window.addEventListener('scroll', this.alDesplazar, true);
  }

  protected ocultar(): void {
    if (!this.tip) return;
    this.tip.remove();
    this.tip = null;
    window.removeEventListener('scroll', this.alDesplazar, true);
  }

  ngOnDestroy(): void {
    this.ocultar();
  }
}
