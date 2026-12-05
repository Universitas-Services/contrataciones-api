# Contratación Directa — Respuesta a los pendientes del API (05/12/2026)

**Para:** frontend (Carlos)
**Responde a:** `API_PENDIENTES_CD_2026-12-05.md` (puntos 1 a 21) y el punto 22 aparte
**Rama backend:** `fix/cd-ajustes-carlos`. Sale de `staging` y va por PR a `staging`; pasa a `main` cuando QA lo apruebe.
**Base CD:** `/contratacion-directa/expedientes/{expedienteId}`
**Base Fase 4:** `/formalizacion-fase4/expediente/{expedienteId}`

**Migraciones nuevas.** Corren solas al arrancar staging; no hace falta el seed.

| Migración                                       | Qué hace                                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `20261205120000_clausulas_contratacion_directa` | Siembra las 5 cláusulas CD. Pasa a `CONCURSO_ABIERTO` las 5 tarjetas de CA que decían «Pliego». |
| `20261205130000_cronograma_hitos_directa`       | Columna `hitos_directa_cd` en el cronograma.                                                    |
| `20261205140000_decaimiento_num_certificacion`  | Columna `num_certificacion_incumplimiento_cd` en el ciclo de decaimiento.                       |

---

## 1. Estado de cada punto

| #   | Punto                                             | Estado                                                               |
| --- | ------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | Plantillas de la Fase 1                           | **Hecho**, salvo 1.3 y 1.7 (ver §4)                                  |
| 2   | Cláusulas CD y `_cd`                              | **Hecho**                                                            |
| 3   | Plantillas de la Fase 3                           | Siguiente etapa (plantillas con lo de Misael)                        |
| 4   | Contrato de CD                                    | Siguiente etapa                                                      |
| 5   | IVA en presupuesto y razonabilidad                | **Hecho**. **Requiere cambio en el front** (§3)                      |
| 6   | `fechaNotificacion` y `justificacionApartamiento` | **Hecho**                                                            |
| 7   | Cronograma de CD                                  | **Hecho**. **Requiere cambio en el front** (§3)                      |
| 8   | Decaimiento con contrato generado                 | **Hecho**                                                            |
| 9   | RNC de la Fase 2 en la precarga                   | **Hecho**                                                            |
| 10  | UC para el ejecutor                               | **Hecho** (las dos opciones)                                         |
| 11  | RNC vencido antes de la recepción                 | **Hecho**                                                            |
| 12  | Campos y reglas de la Fase 2                      | 12.1 a 12.4 **hechos**. 12.5 y 12.6 se quedan como están             |
| 13  | Fase 3                                            | 13.2, 13.3 y 13.5 **hechos**. 13.1 siguiente etapa. 13.4 no          |
| 14  | Fase 4: datos                                     | 14.4 **hecho**. 14.1 a 14.3 siguiente etapa                          |
| 15  | Fase 4: documentos                                | 15.2 y 15.3 **hechos**. 15.1 y 15.4 siguiente etapa. 15.5 sin cambio |
| 16  | Oficio de remisión del MM3                        | No necesita código (§5)                                              |
| 17  | `leerCriterios` y criterios por id                | **Hecho**                                                            |
| 18  | Modelos de recaudo                                | Pendiente: faltan los archivos de los 9 modelos                      |
| 19  | Mensajes de las fechas del Acta                   | **Hecho**                                                            |
| 20  | Nombres de archivo con tildes                     | **Hecho**                                                            |
| 21  | Margen fijo y nombre del .zip                     | **Hecho**                                                            |
| 22  | Punto aparte (F1 a F4)                            | **Hecho** (detalle en §2)                                            |

---

## 2. Qué cambió en el API

### 2.1 Fase 1 (documentos)

- **Cédula:** se imprime una sola vez. Si el dato no trae prefijo (V, E, J, P o G), se antepone `V-`.
- **Designación:** si el dato ya empieza con «Designado», «Proclamado», «Nombrado», «Electo» o «Facultado», no se repite «Designado(a) según».
- **Anexo IV de las Condiciones:** sale con las siglas del ente y «ente adscrito a …» solo si el ente tiene órgano de adscripción. El título es «MODELO DE CONTRATO» (sin «MARCO»).
- **UCAU:** equivalente = total **con IVA** / valor de la UCAU de la modalidad. El Requerimiento imprime el valor de la UCAU en Bs.
- **Acta de Inicio:** se guarda e imprime `horaActa` (HH:mm), que el front ya enviaba: «…, siendo las 02:30 p. m.». Es opcional para no romper expedientes viejos. Por proveedor se imprime la **justificación de la selección**.
- **Margen de desviación:** las Condiciones usan el margen del expediente, no el 10 % fijo.
- **Texto enriquecido (22-F1):** los campos largos (`hechos_causal_cd`, especificaciones, etc.) se pasan a texto plano conservando párrafos y viñetas.
- **Criterios:** se reconocen primero por el `id` del front (`carta`, `ci`, `rif`, `rnc`, `solvencia`, `socios`, `deudas`, `impedimentos`, `lugar`, `integridad-capital`, `suficiencia-economica`, `correspondencia`, `experiencia`, `capacidad`). Un criterio propio (UUID) no se confunde con uno predeterminado por su nombre.
- **Fechas del Acta (19):** un mensaje por regla, con el campo. Ejemplo: `fechaActa debe ser posterior a la fecha del Punto de Cuenta`.
- **Zip de las Condiciones (21):** `condiciones-y-anexos-{codigo}.zip`.

### 2.2 Cláusulas (2)

- Hay versiones CD de las tarjetas 1, 2, 11, 18 y 21 (`modalidad = CONTRATACION_DIRECTA`). Las de CA pasaron a `CONCURSO_ABIERTO`.
- `GET /biblioteca/clausulas-genericas?modalidad=CONTRATACION_DIRECTA` y el catálogo del ente devuelven `GENERAL` + `CONTRATACION_DIRECTA`, con los marcadores ya traducidos a `_cd`.
- Las Condiciones de la Fase 1 resuelven las dos formas (`_au_au` y `_cd`).

### 2.3 Fase 0 y Fase 1 (datos)

| Qué                         | Cómo                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Presupuesto (5)             | `GET fase-1` devuelve `presupuesto.subtotal`, `presupuesto.iva` y `presupuesto.total`.                                       |
| UC para el ejecutor (10)    | `GET /expedientes/{id}` trae `unidadContratante`. `GET /unidad-contratante` y `/unidad-contratante/{id}` admiten `EJECUTOR`. |
| Cronograma de CD (7)        | Ver §2.6.                                                                                                                    |
| Opinión de la Comisión (16) | Ya no se desactualiza al cambiar los invitados; solo al cambiar el presupuesto (imprime el total).                           |

### 2.4 Fase 2

| Qué                               | Cómo                                                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Razonabilidad con IVA (5)         | Compara la oferta (con IVA) contra el **total con IVA**. `GET fase-2` devuelve `presupuesto` `{subtotal, iva, total}` y `presupuestoBase` = total.                       |
| RNC vencido (11)                  | Con `HABILITADO`, si `fechaVigenciaRnc` es anterior a la recepción: 400 `fechaVigenciaRnc: el RNC estaba vencido a la fecha de recepción de la oferta`.                  |
| Carta excusa (12.1)               | Subir con `POST fase-1/archivos`, `uso = CARTA_EXCUSA` (con la Fase 2 abierta). Enviar `cartaExcusaId` (opcional) al declinar. Se devuelve en `recepcion.cartaExcusaId`. |
| Observaciones por criterio (12.2) | `observacionesCriterio: { [idCriterio]: string }`, hasta 500 caracteres, en las cuatro etapas. El id debe ser de esa etapa.                                              |
| RNC en trámite (12.3)             | `EN_TRAMITE` ya no exige `fechaVigenciaRnc`.                                                                                                                             |
| Justificación del precio (12.4)   | Solo se exige con desviación > 0.                                                                                                                                        |
| Regenerar el desierto (22-F2)     | **Nuevo:** `POST fase-2/desierto/regenerar`. Vuelve a generar los 3 documentos con lo guardado y devuelve el estado.                                                     |

### 2.5 Fase 3

| Qué                         | Cómo                                                                                                                                                                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resolución (6)              | `POST fase-3/documentos/resolucion` acepta `fechaNotificacion` (`YYYY-MM-DD`, no anterior a la resolución). Sale en el documento `resolucion` como `fechaNotificacion` (y en `datos`). **Ya puede dejar el localStorage.**                     |
| Apartamiento (6)            | `justificacionApartamiento` ya no es obligatoria. Si llega igual a la motivación, no se imprime dos veces.                                                                                                                                     |
| Datos del GET (13.2)        | `fase1` `{plazoEjecucion, requiereGarantiaLaboral, porcentajeGarantiaLaboral, porcentajeFielCumplimiento, porcentajeMantenimientoOferta}`, `requiereGarantiaLaboral`, `fase2CerradaAt`. Por oferente: `gastosAdministrativos`, `utilidadNeta`. |
| Desierto (13.3)             | `POST fase-3/desierto` acepta `causal` (2 o 3). Se imprime y queda en cada documento (`causal`).                                                                                                                                               |
| Ruta B del dictamen (22-F3) | `PUT fase-3/dictamenes/{evaluacionId}` acepta `rnc` (`HABILITADO` \| `EN_TRAMITE`). Por oferente: `rnc` = el del dictamen o, si no vino, el de la Fase 2; `rncFase2` = el de la Fase 2.                                                        |
| Decaimiento (13.5)          | Por oferente: `decaimiento` `{decaido, cicloDecaimiento, estadoDecaimiento, readjudicado, cicloReadjudicacion}`.                                                                                                                               |
| Documentos genéricos        | Fechas dd/mm/aaaa. Nombres con el código del expediente. La notificación ya no lleva mano de obra ni validación de garantía.                                                                                                                   |

`dictamenMercado` no existe en el API: ¿de qué dato sale?

### 2.6 Cronograma de CD (7)

`PUT /expedientes/{id}/cronograma` acepta, además de las 12 columnas de siempre, un objeto opcional:

```json
"hitosDirecta": {
  "fecEnvioInvitacionCd": "2026-11-09",
  "fecRecepcionOfertaCd": "2026-11-11",
  "fecLimiteAdjudicacionCd": "2026-11-13",
  "fecLimiteNotificacionCd": "2026-11-16",
  "fecLimiteGarantiasCd": "2026-11-23",
  "fecLimiteFirmaContratoCd": "2026-11-26"
}
```

- Cada hito es opcional, pero no puede ser anterior al hito previo (400 con el campo).
- Solo se acepta en Contratación Directa.
- `GET /expedientes/{id}` lo devuelve en `cronograma.hitosDirecta`.
- **En CD ya no se aplican los mínimos de días hábiles de CA** (7, 9 u 11 días entre llamado y acto). Esa regla era la que corría las fechas de ROC-2026-005.

### 2.7 Fase 4

| Qué                                         | Cómo                                                                                                                                                                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Decaimiento con contrato generado (8)       | En CD, con el contrato `GENERADO`: `POST decaimientos` responde 409. Cada oferente trae `puedeDeclararDecaimiento`; el gate general es true si alguno puede.                                                                                           |
| RNC de la Fase 2 (9)                        | `GET contratos/{evaluacionId}` trae en `tokens`: `tipo_soporte_rnc_presentado_cd` (`HABILITADO` \| `EN_TRAMITE`) y `fec_vigencia_rnc_fase2_cd`. Con `HABILITADO`, `datosDirecta.rncHabilitado` viene en `true`. Funciona también para el subsiguiente. |
| Supervisión (14.4)                          | `tokens.supervision_contrato_cd`, desde Actividades Previas.                                                                                                                                                                                           |
| Causal legible (15.2)                       | El documento imprime el texto del documento. El ciclo devuelve `certificado.causalDecaimientoTexto`. «Información falsa» y «RNC no habilitado» salen con el mismo texto largo; los valores del enum no cambian.                                        |
| Nombres de archivo (15.3)                   | `{tipo}-{codigo}-v{n}.docx`.                                                                                                                                                                                                                           |
| N° de certificación (22-F4)                 | `PUT decaimientos/activo/certificado` acepta `numCertificacionIncumplimiento` (hasta 50). Se imprime y se devuelve en `certificado`.                                                                                                                   |
| Fecha de notificación del infractor (22-F4) | Editable: puede ser igual o posterior a la del acuse, no anterior. Los vencimientos se calculan con la que se envíe.                                                                                                                                   |
| Desierto PARCIAL con candidatos (22-F4)     | En CD PARCIAL se puede elegir `DESIERTO` aunque haya candidatos. En TOTAL no cambia.                                                                                                                                                                   |
| Lotes (22-F4)                               | Cada oferente de CD trae `renglones`: los números de renglón del presupuesto que se le adjudicaron en la Fase 3.                                                                                                                                       |

---

## 3. Lo que tiene que cambiar el front

1. **`presupuestoBase` es el total con IVA** (`DirectaRazonabilidad.tsx:208-210` lo lee como subtotal). Para mostrar el subtotal, usar `presupuesto.subtotal`.
2. **Fase 3:**
   - enviar `causal` en `POST fase-3/desierto`;
   - enviar el `rnc` de la Ruta B en el dictamen;
   - enviar `fechaNotificacion` con la resolución y dejar el localStorage;
   - dejar de copiar la motivación en `justificacionApartamiento`.
3. **Cronograma de CD:** enviar `hitosDirecta` con sus claves, además de las columnas de CA que ya manda `cronogramaCdToPut`.
4. **Fase 4:**
   - usar `puedeDeclararDecaimiento` por oferente;
   - mostrar el desierto PARCIAL aunque haya candidatos (hoy se oculta en `DecaimientoPanel.tsx:174`);
   - enviar `numCertificacionIncumplimiento`.
5. **Ejecutor:** leer `unidadContratante` del expediente.
6. **Catálogo de cláusulas:** pasar siempre `modalidad` (`CONTRATACION_DIRECTA` en CD, `CONCURSO_ABIERTO` en CA). Sin el parámetro, el API devuelve todas las versiones.

---

## 4. Diferencias con lo pedido

- **1.3 Acuse de la invitación:** queda en blanco (`Fecha: ____/____/________ Hora: ____`) para la firma física del proveedor. Según el documento, el acuse de recibo de la invitación se registra en la Fase 2; llenarlo con el cierre de ofertas del MM4 daría una fecha de recepción que todavía no ocurrió.
- **1.7 Garantías y recaudos en la invitación:** van con las plantillas de la siguiente etapa.
- **12.3 Texto del Art. 48 en `{fec_vencimiento_rnc_cd}`:** se imprime cuando los documentos de la Fase 2 pasen a plantilla. Hoy ya no se exige la fecha.
- **CONTRATO MARCO:** el front de CD no tiene ese dato, así que el título quedó fijo en «MODELO DE CONTRATO». La variante marco va con el contrato.
- **Decaimiento con contrato generado:** se bloquea solo en CD. CA queda igual.

---

## 5. Lo que no necesitó código

- **16:** el Oficio de remisión no imprime proveedores ni presupuesto. Está bien que no se desactualice.
- **2.2 y 2.4:** `?modalidad=CONTRATACION_DIRECTA` y `POST /entes/:enteId/clausulas` con `modalidad` ya funcionaban. Solo hay que enviarlos.
- **21 (agregado):** `suficiencia_capacida_cd` no existe; el marcador es `suficiencia_capacidad_cd`.
- **15.5:** la regla actual del vencimiento se queda como está.

## 6. Se quedan como están

- **12.5 Oficio del desierto «si aplica»** y **13.3 desierto con TOTAL:** esperan a Mariana.
- **12.6 Anular un dictamen:** el front ya lo trata como definitivo y pide confirmación.
- **13.4 Errores por campo:** el front solo lee `message`, `errores` y `error`. Los mensajes nuevos ya empiezan con el nombre del campo. Si se quiere un `campos: { [campo]: mensaje }`, se acuerda aparte.
- **14.3 Un subsiguiente por lote:** requiere trabajo en los dos lados; después de las plantillas.
- **D1 y D2:** no son de este repositorio. D1 es del panel Admin (`plataforma-admin`); D2 es el API global de Universitas (`/economia/bcv`, `/economia/ucauu`).

## 7. Siguiente etapa

Plantillas de la Fase 3 (3), contrato de CD (4), plazo como número + tipo (13.1), datos del subsiguiente y garantía de mantenimiento (14.1 y 14.2), firmantes y bloques del decaimiento (15.1 y 15.4) y los modelos de recaudo (18, cuando lleguen los archivos).

---

## 8. Verificación

| Qué                                                         | Resultado                              |
| ----------------------------------------------------------- | -------------------------------------- |
| `scripts/pruebas/contratacion-directa-http.ts` (base local) | 247 llamadas HTTP, de la Fase 0 a la 4 |
| `npm run test:unit`                                         | 36 suites, 409 pruebas                 |
| `prisma migrate deploy` sobre una base vacía                | 28 migraciones aplicadas               |

**No probado:** el recorrido con el front ni el despliegue en staging.
