# Contratación Directa — Documentos de las Fases 2 a 4 con las plantillas de Misael

**Para:** frontend (Carlos) y documentación (Misael)
**Rama backend:** `feat/cd-documentos-fases-2-4`. Sale de `staging` y va por PR a `staging`.
**Base CD:** `/contratacion-directa/expedientes/{expedienteId}`
**Base Fase 4:** `/formalizacion-fase4/expediente/{expedienteId}`

Los 14 documentos de las Fases 2 (desierto), 3 y 4 ya no salen con el formato genérico de
secciones: cada uno se arma con su plantilla Word y los datos reales del expediente. Las rutas
de emisión, vista previa y descarga **no cambian**.

**Migración nueva.** Corre sola al arrancar staging; no hace falta el seed.

| Migración                                       | Qué hace                                                                    |
| ----------------------------------------------- | --------------------------------------------------------------------------- |
| `20261205150000_decaimiento_documentos_directa` | Tres columnas en el ciclo de decaimiento (ver §2.2). No toca datos previos. |

---

## 1. Qué cambia en cada fase

| Fase | Documentos                                                                                   | Cambio para el front                                  |
| ---- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 2    | Informe, resolución y oficio del desierto (F2-1 a F2-3)                                      | **Un oficio por proveedor** (§2.1)                    |
| 3    | Informe, remisión, opinión, resolución y notificación (F3-1 a F3-5)                          | Campo opcional `plazoTipo` en el dictamen (§2.2)      |
| 4    | Contrato (F4-1), certificado, resolución, oficio, notificación subsiguiente y fin (F4-2 a 6) | Tres campos nuevos en el certificado; uno obligatorio |

El desierto de la Fase 3 sigue con su documento genérico: la documentación no le asigna plantilla.

---

## 2. Cambios que necesita el front

### 2.1 Fase 2 — un oficio de desierto por proveedor

Al declarar el desierto, el oficio de notificación (`NOTIFICACION_FIN_CD`) se genera **uno por
destinatario**, con el mismo número y fecha:

- Causal 1 (nadie ofertó): todos los invitados.
- Causales 2 y 3: los que presentaron oferta (si nadie la presentó, todos los invitados).

Cada oficio trae `invitadoId` en la lista de `documentos`. El front debe listarlos todos (por
ejemplo, «Oficio de desierto — Proveedor X») en lugar de suponer que hay uno solo. Al regenerar el
desierto, los oficios anteriores quedan `desactualizado`.

### 2.2 Campos nuevos

| Dónde                                                          | Campo                                  | Tipo                        | Regla                                                                                                                |
| -------------------------------------------------------------- | -------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Fase 3 — dictamen (`PUT …/fase-3/dictamenes/{evaluacionId}`)   | `plazoTipo`                            | `'HABILES' \| 'CONTINUOS'`  | Opcional. Sin él, los documentos dicen «días continuos» (el texto fijo que hoy muestra el front).                    |
| Fase 4 — certificado (`PUT …/decaimientos/activo/certificado`) | `numCertificacionIncumplimiento`       | `string` (máx. 50)          | **Ahora obligatorio en CD.** Sin él responde 400.                                                                    |
| Fase 4 — certificado                                           | `aplicaEjecucionGarantiaMantenimiento` | `boolean`                   | Opcional. Si la Fase 1 no exigió garantía de mantenimiento de la oferta, el backend lo guarda en `false` igualmente. |
| Fase 4 — certificado, decisión `SUBSIGUIENTE`                  | `montoManoObraSubsiguiente`            | `number` (2 decimales, ≥ 0) | **Obligatorio si la Fase 1 exige fianza laboral.** Es la base de la fianza laboral del subsiguiente.                 |
| Fase 4 — certificado, decisión `SUBSIGUIENTE`                  | `plazoTipoSubsiguiente`                | `'HABILES' \| 'CONTINUOS'`  | Opcional, por defecto continuos. Acompaña a `plazoEjecucionSubsiguiente`.                                            |

El estado de la Fase 4 devuelve los tres campos del certificado dentro de `certificado`
(`plazoTipoSubsiguiente`, `montoManoObraSubsiguiente`, `aplicaEjecucionGarantiaMantenimiento`),
para precargar el formulario al rehacerlo.

### 2.3 Etiquetas

- El monto readjudicado del subsiguiente (`montoReadjudicadoBs` / `montoReadjudicadoParcialBs`)
  se imprime como «Monto Adjudicado **(Con IVA)**»: la etiqueta del formulario debe decir «con IVA».
- Sugerencia para la casilla de la garantía: «¿Se ordena ejecutar la garantía de mantenimiento de la
  oferta del proveedor incumplidor?». Mostrarla solo si la Fase 1 exigió esa garantía.

---

## 3. Reglas que aplica el backend (para revisar con QA)

- **Firmas.** Certificado (F4-2) y aviso de fin (F4-6): responsable de la Unidad Contratante.
  Resolución, oficio al infractor y notificación al subsiguiente (F4-3 a F4-5): la Máxima
  Autoridad, o el delegado si el expediente firma como delegado. Contrato: la misma autoridad y el
  representante legal de la contratista.
- **Resolución de adjudicación del infractor.** Si el infractor había asumido la adjudicación por un
  decaimiento anterior, se cita la resolución de ese decaimiento, no la de la Fase 3.
- **Renglones afectados (parcial).** Los renglones del infractor en números (1, 3…), más lo que haya
  asumido por readjudicación. Si en un desierto parcial se capturó `renglonesAfectadosDecaimiento`,
  manda ese texto.
- **Numeración del RESUELVE (F4-3).** Con garantía de mantenimiento: SEGUNDO es su ejecución y lo
  demás corre de TERCERO a SEXTO; sin ella, de SEGUNDO a QUINTO. En el oficio al infractor (F4-4) el
  reporte al SNC pasa a ser el punto «1.» cuando no hay garantía que ejecutar.
- **Garantías del subsiguiente.** Fiel cumplimiento = monto readjudicado (con IVA) × % de la Fase 1.
  Fianza laboral = `montoManoObraSubsiguiente` × % laboral. Ambas en cifras y en letras.
- **Contrato.** Las cláusulas que quedan vacías (por ejemplo, un bloque de garantía que no aplica)
  no se imprimen ni consumen número. `es_contrato_marco_cd` va siempre en `false`: CD no lo pregunta.
  Nueva píldora `tipo_plazo_cd` («hábiles» o «continuos») para las cláusulas del plazo.

---

## 4. Correcciones hechas a las plantillas (para Misael)

Se corrigieron en la copia del repositorio. Conviene pasarlas también a los originales para que no
se pierdan en la próxima versión.

| Plantilla                            | Corrección                                                                                                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F2-1 a F2-3, F3-3, F3-4, F4-1 a F4-6 | Se quitó el «V-» fijo delante de las cédulas: la cédula ya trae su prefijo y salía «V-V-».                                                                                         |
| F2-1, F3-1                           | El separador «; » dentro del bucle de oferentes dejaba un «; » colgando al final. Se cambió por la marca `{separador_cd}`, que no se imprime tras el último.                       |
| F3-1, F3-4                           | «Favorable» era texto fijo. Ahora sale del sentido real del acta de la comisión (`{sentido_opinion_texto_cd}`).                                                                    |
| F3-3                                 | Se quitó el bucle `{#partidas_cd}` que envolvía las partidas adjudicadas: repetía la línea por cada partida del presupuesto.                                                       |
| F3-3, F3-4                           | «ítems N°» imprimía las descripciones de los renglones; ahora imprime sus números.                                                                                                 |
| F3-3                                 | «como HABILITADO» era fijo; ahora dice el estatus RNC del oferente (HABILITADO o EN TRÁMITE).                                                                                      |
| F3-5                                 | La marca del representante está escrita con «C» mayúscula (`_Cd`); el backend llena las dos formas. Conviene unificarla en minúscula.                                              |
| Todas las de la Fase 3, F4-3 y F4-5  | Las marcas de bloque pegadas al texto se pasaron a párrafo propio, para que el párrafo desaparezca completo cuando el bloque no aplica.                                            |
| F4-1                                 | «Se hacen tres (02) ejemplares» → «dos (02)». Sobraba un espacio entre los bloques de «CONTRATO MARCO» y «CONTRATO».                                                               |
| F4-4                                 | Faltaba el bloque `{#aplica_ejecucion_garantia_mantenimiento_cd}` alrededor del punto «1. EJECUCIÓN DE GARANTÍA». El número del reporte al SNC es ahora `{numeral_snc_oficio_cd}`. |

---

## 5. Qué no cubre esta entrega

- Plantillas del desierto de la Fase 3 (la documentación no las define).
- Los 9 modelos de recaudo (siguen faltando los archivos).
- Partidas del subsiguiente elegidas por el usuario: se derivan de las del infractor.
- Un subsiguiente distinto por lote.
