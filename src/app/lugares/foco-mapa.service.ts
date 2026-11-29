import { Injectable } from '@angular/core';
import type { TipoChecada } from '@checador/shared';

/** Una checada que RH quiere ver en el mapa de Lugares: dónde se registró y qué tan lejos quedó de su lugar. */
export interface FocoChecada {
  empleadoId: string;
  nombre: string;
  tipo: TipoChecada;
  hora: string;
  /** Lugar que quedó registrado en la checada. */
  lugar: string;
  latitud: number;
  longitud: number;
}

/**
 * Lleva la checada de Checadas por revisar al mapa de Lugares. Viaja en memoria y no en la dirección,
 * para que la ubicación de la persona no quede en el historial ni en enlaces copiados.
 */
@Injectable({ providedIn: 'root' })
export class FocoMapaService {
  private pendiente: FocoChecada | null = null;

  mostrar(foco: FocoChecada): void { this.pendiente = foco; }

  /** Entrega la checada pendiente una sola vez. */
  tomar(): FocoChecada | null {
    const foco = this.pendiente;
    this.pendiente = null;
    return foco;
  }
}
