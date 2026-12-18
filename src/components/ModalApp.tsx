import React from 'react';
import { Modal as ModalNativo, ModalProps } from 'react-native';
import { CapaAvisos } from './AvisoBreve';
import { CapaTutorial } from '../tutorial/CapaTutorial';

/** El Modal de toda la app: igual al de React Native, pero los avisos breves y el tutorial también se ven adentro. */
export function Modal({ children, ...props }: ModalProps) {
  return (
    <ModalNativo {...props}>
      {children}
      {props.visible !== false && <CapaAvisos />}
      {props.visible !== false && <CapaTutorial />}
    </ModalNativo>
  );
}
