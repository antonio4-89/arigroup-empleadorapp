import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'ckHora' })
export class HoraPipe implements PipeTransform {
  transform(iso?: string | null): string {
    return iso ? new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '—';
  }
}

@Pipe({ name: 'ckFecha' })
export class FechaPipe implements PipeTransform {
  transform(valor?: string | null, formato: 'corta' | 'larga' = 'corta'): string {
    if (!valor) return '—';
    const d = valor.length === 10 ? new Date(`${valor}T12:00:00`) : new Date(valor);
    return formato === 'larga'
      ? d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : d.toLocaleDateString('es-MX', { weekday: 'short', day: '2-digit', month: 'short' });
  }
}

/** Redondea a dos decimales. Quita los restos de sumar decimales en el navegador (0.1 + 0.2 → 0.30000000000000004). */
export const redondear = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

const FORMATO_NUMERO = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });

/** Número para mostrar: hasta dos decimales y separador de miles (1,234.5). No sirve para CSV: la coma separa columnas. */
@Pipe({ name: 'ckNumero' })
export class NumeroPipe implements PipeTransform {
  transform(n?: number | null): string {
    return n == null || Number.isNaN(n) ? '—' : FORMATO_NUMERO.format(redondear(n));
  }
}

@Pipe({ name: 'ckHoras' })
export class HorasPipe implements PipeTransform {
  transform(h?: number | null): string {
    if (h == null) return '—';
    const t = Math.round(h * 60);
    return `${Math.floor(t / 60)}h ${String(t % 60).padStart(2, '0')}m`;
  }
}
