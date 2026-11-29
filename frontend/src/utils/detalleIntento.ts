/**
 * Detalle corto de un intento de ingreso para las listas del reporte: solo la primera oración, que tiene el dato
 * concreto (en qué examen y aula estaba, desde qué hora…). Lo demás (la instrucción que vio el personal de control
 * en ese momento) queda detrás de «Ver más» en pantalla y completo en el PDF y el Excel.
 * «que se cruza en horario con este examen» se quita: la etiqueta «Rinde otro examen a la misma hora» ya lo dice.
 */
export function detalleCortoIntento(detalle: string): string {
  const texto = detalle.trim()
  const primera = texto.match(/^.+?[.!?](?=\s|$)/s)?.[0] ?? texto
  return primera.replace(/,\s*que se cruza en horario con este examen(?=[.!?]?$)/, '').trim()
}
