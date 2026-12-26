import React, { useState } from 'react';
import { Platform, TextInput, TextInputProps } from 'react-native';

/** Campo de una línea. En Android, sin tocarlo, un texto largo se ve desde el principio y no desde el final. */
export function EntradaTexto({ accessibilityLabel, onFocus, onBlur, ...props }: TextInputProps & { accessibilityLabel: string }) {
  const [enfocado, setEnfocado] = useState(false);
  return (
    <TextInput
      {...props}
      accessibilityLabel={accessibilityLabel}
      selection={Platform.OS === 'android' && !enfocado ? { start: 0, end: 0 } : undefined}
      onFocus={e => { setEnfocado(true); onFocus?.(e); }}
      onBlur={e => { setEnfocado(false); onBlur?.(e); }}
    />
  );
}
