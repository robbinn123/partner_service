/** Descarga un texto como archivo (CSV) desde el navegador. */
export function descargarTexto(contenido: string, nombre: string, tipo = 'text/csv;charset=utf-8;'): void {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}

/** Escapa un valor para CSV con separador punto y coma (Excel en español). */
export function celdaCsv(valor: unknown): string {
  const texto = valor === null || valor === undefined ? '' : String(valor);
  return /[;"\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}
