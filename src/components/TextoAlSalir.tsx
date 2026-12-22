import React, { useEffect, useState } from 'react';
import { TextInput, TextInputProps } from 'react-native';

interface Props extends Omit<TextInputProps, 'value' | 'onChangeText'> {
  valor: string;
  /** Lo escrito sin espacios en las puntas; nunca vacío. */
  onValor: (texto: string) => void;
}

/**
 * Texto que se guarda sin espacios en las puntas, pero que se puede escribir con ellos: recortando lo que
 * se ve en cada tecla, "En curso" quedaba "Encurso" y no se podía vaciar el campo.
 */
export function TextoAlSalir({ valor, onValor, ...props }: Props) {
  const [escrito, setEscrito] = useState<string | null>(null);
  useEffect(() => { setEscrito(e => (e !== null && e.trim() && e.trim() !== valor ? null : e)); }, [valor]);
  return (
    <TextInput
      {...props}
      value={escrito ?? valor}
      onChangeText={t => { setEscrito(t); if (t.trim()) onValor(t.trim()); }}
      onBlur={() => setEscrito(null)}
    />
  );
}
