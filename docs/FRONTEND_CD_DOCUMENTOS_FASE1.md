# Contratación Directa — Documentos de la Fase 1

**Para:** frontend
**Rama backend:** `feat/cd-documentos` (sale de `feat/contratacion-directa`)
**Base:** `/contratacion-directa/expedientes/{expedienteId}`

Los documentos de la Fase 1 dejan de ser listas de "rótulo: valor" y salen de las **plantillas de documentación**, con sus marcadores, bloques condicionales y bucles. Están en `src/generador-documentos/templates/directa/`.

---

## 1. Qué cambia en la API

| Cambio                             | Antes                         | Ahora                                                     |
| ---------------------------------- | ----------------------------- | --------------------------------------------------------- |
| Documentos de la Fase 1            | 5                             | **7**: se suman `PUNTO_CUENTA` y `OPINION_COMISION`       |
| Invitación por proveedor           | PDF                           | **Word**, uno por proveedor                               |
| Descarga de todas las invitaciones | `GET fase-1/invitaciones.pdf` | **`GET fase-1/invitaciones.zip`** (un Word por proveedor) |

La ruta `invitaciones.pdf` ya no existe.

### 1.1 Documentos nuevos

Se generan con la misma ruta de siempre, `POST fase-1/documentos/{tipo}`.

| Tipo               | Cuándo se habilita (`puede.*` en `GET fase-1`)                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `PUNTO_CUENTA`     | `puede.puntoCuenta`: Actividades Previas completado                                                                                     |
| `OPINION_COMISION` | `puede.opinion`: Intervención de la Comisión completada y el oficio de remisión vigente. Solo existe si el expediente requiere Comisión |

### 1.2 Qué deja desactualizado cada cambio

| Cambio                      | Documentos que se marcan                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| Invitados o presupuesto     | Actividades Previas, Punto de Cuenta, Opinión de la Comisión, Condiciones, Acta e Invitaciones |
| Actividades Previas         | Además: Punto de Cuenta, Remisión y Opinión de la Comisión                                     |
| Intervención de la Comisión | Opinión de la Comisión (y la Remisión si cambió su número, fecha o anexos)                     |

**Importante:** el Requerimiento (Actividades Previas) y el Punto de Cuenta listan a los proveedores y el presupuesto. Si se cargan después de generarlos, hay que **regenerarlos**. Condiciones exige que el Requerimiento esté vigente.

### 1.3 Dato opcional nuevo

En el módulo `acta-inicio-invitacion` se puede enviar `fechaEnvioInvitacion` (`YYYY-MM-DD`). Si no viene, la invitación sale con la fecha del acta.

---

## 2. Cómo se llenan las plantillas

- **Presupuesto:** subtotal sin IVA, IVA del 16 % y total con IVA. Los renglones van numerados.
- **Partidas:** sin repetir, separadas por coma ("4.04.01, 4.02.06").
- **Firmas:** la Máxima Autoridad o su delegado, según el expediente. La Opinión la firman los miembros de la Comisión por área.
- **Recaudos y criterios:** los predeterminados se reconocen por su `id` o por su nombre (RIF, RNC, carta de manifestación, solvencia, declaraciones; integridad del capital, suficiencia; correspondencia, experiencia, capacidad operativa). **Los que no se reconocen salen como adicionales.**
- **Razonabilidad:** los niveles personalizados admiten `nivel`, `criterio`, `parametro` y `dictamen` en cada elemento de `criterios`.
- **Cláusulas:** en mayúscula, numeradas en ordinal y con el dato del expediente. Lo que solo existe en la Fase 4 (monto del contrato) queda como línea.
- **Dato que falte:** sale como `________` para llenarlo a mano.

---

## 3. Verificación

| Qué                                    | Resultado                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| Pruebas unitarias                      | 386 (33 nuevas de estos documentos)                                                        |
| Recorrido HTTP de Contratación Directa | 227 llamadas, con los documentos de la Fase 1 generados por la API y sin marcas sin llenar |
| Build                                  | Las 7 plantillas se copian a `dist`                                                        |

**Sin probar:** el aspecto visual en Word. Conviene que documentación revise los documentos generados.
