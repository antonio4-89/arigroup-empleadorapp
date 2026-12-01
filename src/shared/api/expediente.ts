/** Columnas del expediente para la autoridad laboral, iguales a las que escribe la API (ReportesService.EscribirExpedienteAsync). */
export const ENCABEZADO_EXPEDIENTE = [
  'Folio', 'Jornada', 'Fecha', 'Hora local', 'Número', 'Colaborador', 'Registro', 'Lugar', 'Validación', 'Origen', 'Sin conexión', 'Sello', 'Sello anterior',
];

/** Una fila CSV: cada campo entre comillas; si empieza con = + - @, con un apóstrofo para que Excel no lo tome como fórmula. */
export function lineaCsv(campos: readonly string[]): string {
  return campos.map((v) => {
    const campo = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return `"${campo.replace(/"/g, '""')}"`;
  }).join(',');
}

/** Huella SHA-256 (hex) del archivo tal como se descargó: es la misma que la API deja en la bitácora. */
export async function sha256Hex(datos: Blob): Promise<string> {
  const huella = await crypto.subtle.digest('SHA-256', await datos.arrayBuffer());
  return [...new Uint8Array(huella)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
