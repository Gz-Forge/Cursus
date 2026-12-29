// Cursus/src/screens/TarjetaConfigScreen.tsx
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../store/useStore';
import { useTema } from '../theme/ThemeContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import { MateriaCard } from '../components/MateriaCard';
import { Materia } from '../types';
import { estadoA11y } from '../utils/estadoA11y';
import { rielApagado, textoSobre } from '../theme/contraste';
import { COLUMNA } from '../utils/anchoPantalla';

type SegOpt<T extends string> = { valor: T; label: string };

function Segmentado<T extends string>({
  opciones, valor, onChange,
}: { opciones: SegOpt<T>[]; valor: T; onChange: (v: T) => void }) {
  const tema = useTema();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: tema.tarjeta, borderRadius: 8, overflow: 'hidden', marginBottom: 14 }}>
      {opciones.map(o => (
        <TouchableOpacity
          accessibilityRole="button" {...estadoA11y({ selected: valor === o.valor })}
          key={o.valor}
          onPress={() => onChange(o.valor)}
          style={{ flex: 1, paddingVertical: 9, alignItems: 'center',
            backgroundColor: valor === o.valor ? (tema.acentoFondo ?? tema.acento) : 'transparent' }}
        >
          <Text style={{ color: valor === o.valor ? tema.sobreAcento : tema.textoSecundario, fontSize: 13, fontWeight: '600' }}>
            {o.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function ToggleFila({ label, valor, onChange, descripcion }: {
  label: string; valor: boolean; onChange: (v: boolean) => void; descripcion?: string;
}) {
  const tema = useTema();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
      <View style={{ flex: 1, marginRight: 12 }}>
        <Text style={{ color: tema.texto, fontSize: 14 }}>{label}</Text>
        {descripcion && <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 2 }}>{descripcion}</Text>}
      </View>
      <TouchableOpacity
        accessibilityRole="switch"
        accessibilityLabel={label}
        {...estadoA11y({ checked: valor })}
        onPress={() => onChange(!valor)}
        style={{ width: 50, height: 28, borderRadius: 14,
          backgroundColor: valor ? (tema.acentoFondo ?? tema.acento) : rielApagado(tema.borde),
          justifyContent: 'center', paddingHorizontal: 3 }}
      >
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: valor ? textoSobre(tema.acentoFondo ?? tema.acento) : '#fff',
          alignSelf: valor ? 'flex-end' : 'flex-start' }} />
      </TouchableOpacity>
    </View>
  );
}

type Panel = 'colapsada' | 'extendida';

function materiaEjemplo(p: Partial<Materia> & Pick<Materia, 'id' | 'numero' | 'nombre'>): Materia {
  return {
    semestre: 1, creditosQueDA: 6, creditosNecesarios: 0,
    previasNecesarias: [], esPreviaDe: [], cursando: false,
    usarNotaManual: false, notaManual: null, tipoNotaManual: 'porcentaje',
    evaluaciones: [], oportunidadesExamen: 3,
    ...p,
  };
}

const MATERIAS_EJEMPLO: Materia[] = [
  materiaEjemplo({ id: 'ej-1', numero: 1, nombre: 'Cálculo I', semestre: 1, usarNotaManual: true, notaManual: 90, tipoFormacion: 'Básica', esPreviaDe: [] }),
  materiaEjemplo({ id: 'ej-5', numero: 5, nombre: 'Física II', semestre: 2, usarNotaManual: true, notaManual: 50, oportunidadesExamen: 2 }),
  materiaEjemplo({ id: 'ej-9', numero: 9, nombre: 'Mecánica', semestre: 3, creditosQueDA: 8, creditosNecesarios: 120, previasNecesarias: [5] }),
];

export function TarjetaConfigScreen() {
  const { config, actualizarConfig } = useStore();
  const tema = useTema();
  const { getLabel } = useEstadoEstilo();
  const [panel, setPanel] = useState<Panel>('colapsada');
  const { height } = useWindowDimensions();

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: tema.fondo }}>
      {/* ── Selector de panel ── */}
      <View ref={ancla('vista-tarjeta')} collapsable={false} style={{ flexDirection: 'row', backgroundColor: tema.fondo, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
        {(['colapsada', 'extendida'] as Panel[]).map(p => (
          <TouchableOpacity
            accessibilityRole="button" {...estadoA11y({ selected: panel === p })}
            key={p}
            onPress={() => setPanel(p)}
            style={{
              flex: 1, paddingVertical: 10, alignItems: 'center',
              borderBottomWidth: 2,
              borderBottomColor: panel === p ? (tema.acentoLineas ?? tema.acento) : 'transparent',
            }}
          >
            <Text style={{ color: panel === p ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontWeight: '600', fontSize: 14 }}>
              {p === 'colapsada' ? 'Tarjeta normal' : 'Tarjeta expandida'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ height: 1, backgroundColor: tema.borde }} />

      {/* ── Vista previa fija ── */}
      <View style={{ backgroundColor: tema.fondo, borderBottomWidth: 1, borderBottomColor: tema.borde, maxHeight: Math.round(height * 0.45) }}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 }}>
          <View style={COLUMNA}>
            <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '600', marginBottom: 2 }}>Vista previa</Text>
            {MATERIAS_EJEMPLO.map(m => (
              <MateriaCard
                key={`${m.id}-${panel}`}
                abiertaAlInicio={panel === 'extendida'}
                materia={m}
                todasLasMaterias={MATERIAS_EJEMPLO}
                config={config}
                onEditar={() => {}}
                onToggleCursando={() => {}}
                mostrarToggleCursando={config.tarjetaMostrarToggleCursando ?? true}
              />
            ))}
          </View>
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={COLUMNA}>

          {panel === 'colapsada' && (
            <>
              <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 16, lineHeight: 20 }}>
                Configuración de la tarjeta cuando está cerrada.
              </Text>

              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>DISEÑO</Text>
              <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 8 }}>Diseño de la tarjeta</Text>
                <Segmentado
                  opciones={[
                    { valor: 'clasica', label: 'Clásica' },
                    { valor: 'dos_lineas', label: 'Dos líneas' },
                  ]}
                  valor={config.tarjetaDiseno ?? 'clasica'}
                  onChange={v => actualizarConfig({ tarjetaDiseno: v })}
                />
              </View>

              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>BADGE DE CRÉDITOS</Text>
              <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 8 }}>¿Qué créditos mostrar?</Text>
                <Segmentado
                  opciones={[
                    { valor: 'da', label: 'Que da' },
                    { valor: 'necesita', label: 'Necesita' },
                    { valor: 'ambos', label: 'Ambos' },
                  ]}
                  valor={config.tarjetaCreditosBadge}
                  onChange={v => actualizarConfig({ tarjetaCreditosBadge: v })}
                />
                {config.tarjetaCreditosBadge === 'ambos' && (
                  <>
                    <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 8 }}>Orden cuando muestra ambos</Text>
                    <Segmentado
                      opciones={[
                        { valor: 'da_primero', label: 'Da primero' },
                        { valor: 'necesita_primero', label: 'Necesita primero' },
                      ]}
                      valor={config.tarjetaBadgeOrden}
                      onChange={v => actualizarConfig({ tarjetaBadgeOrden: v })}
                    />
                  </>
                )}
              </View>

              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>AVISOS</Text>
              <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                <ToggleFila
                  label='Mostrar aviso "⚠️ Faltan previas"'
                  valor={config.tarjetaAvisoPrevias}
                  onChange={v => actualizarConfig({ tarjetaAvisoPrevias: v })}
                />
                <ToggleFila
                  label='Mostrar aviso "⚠️ Faltan N créditos"'
                  valor={config.tarjetaAvisoCreditos ?? true}
                  onChange={v => actualizarConfig({ tarjetaAvisoCreditos: v })}
                  descripcion="Aparece cuando los créditos acumulados no alcanzan para cursar la materia"
                />
              </View>
            </>
          )}

          {panel === 'extendida' && (
            <>
              <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 16, lineHeight: 20 }}>
                Configuración de la tarjeta cuando está abierta.
              </Text>

              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>NOTA</Text>
              <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                <ToggleFila
                  label='Mostrar nota'
                  valor={config.tarjetaMostrarNota}
                  onChange={v => actualizarConfig({ tarjetaMostrarNota: v })}
                />
                {config.tarjetaMostrarNota && (
                  <>
                    <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 8 }}>Formato de nota</Text>
                    <Segmentado
                      opciones={[
                        { valor: 'numero', label: 'Número' },
                        { valor: 'porcentaje', label: 'Porcentaje' },
                      ]}
                      valor={config.tarjetaNota}
                      onChange={v => actualizarConfig({ tarjetaNota: v })}
                    />
                  </>
                )}
              </View>

              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>PREVIAS</Text>
              <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 8 }}>¿Cuáles mostrar?</Text>
                <Segmentado
                  opciones={[
                    { valor: 'todas', label: 'Todas' },
                    { valor: 'faltantes', label: 'Faltantes' },
                    { valor: 'ninguna', label: 'Ninguna' },
                  ]}
                  valor={config.tarjetaPrevias}
                  onChange={v => actualizarConfig({ tarjetaPrevias: v })}
                />
                {config.tarjetaPrevias !== 'ninguna' && (
                  <>
                    <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 8 }}>Formato</Text>
                    <Segmentado
                      opciones={[
                        { valor: 'numero_nombre', label: 'Nº · Nombre' },
                        { valor: 'nombre', label: 'Solo nombre' },
                      ]}
                      valor={config.tarjetaPreviasFormato}
                      onChange={v => actualizarConfig({ tarjetaPreviasFormato: v })}
                    />
                  </>
                )}
              </View>

              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>AVISOS</Text>
              <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                <ToggleFila
                  label='Mostrar aviso "⚠️ Faltan N créditos"'
                  valor={config.tarjetaAvisoCreditosExtendida ?? true}
                  onChange={v => actualizarConfig({ tarjetaAvisoCreditosExtendida: v })}
                  descripcion="Aparece al inicio de la tarjeta expandida cuando faltan créditos"
                />
              </View>
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>OTROS CAMPOS</Text>
              <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                <ToggleFila
                  label='Mostrar tipo de formación'
                  valor={config.tarjetaTipoFormacion}
                  onChange={v => actualizarConfig({ tarjetaTipoFormacion: v })}
                />
                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 8 }}>Créditos a mostrar</Text>
                <Segmentado
                  opciones={[
                    { valor: 'da', label: 'Que da' },
                    { valor: 'necesita', label: 'Necesita' },
                    { valor: 'ambos', label: 'Ambos' },
                  ]}
                  valor={config.tarjetaCreditosExtendida}
                  onChange={v => actualizarConfig({ tarjetaCreditosExtendida: v })}
                />
                <ToggleFila
                  label={`Mostrar toggle "Estoy ${getLabel('cursando').toLowerCase()}"`}
                  valor={config.tarjetaMostrarToggleCursando ?? true}
                  onChange={v => actualizarConfig({ tarjetaMostrarToggleCursando: v })}
                  descripcion={`Switch rápido en la tarjeta expandida para cambiar el estado de ${getLabel('cursando').toLowerCase()}`}
                />
              </View>
            </>
          )}

        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
