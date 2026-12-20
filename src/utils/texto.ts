/** "A", "A o B", "A, B o C". */
export function unirConO(partes: string[]): string {
  return partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} o ${partes[partes.length - 1]}`;
}
