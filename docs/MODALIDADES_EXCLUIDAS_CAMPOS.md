# Modalidades Excluidas · Diccionario de campos

El Word entregado define las cinco fases. Este inventario documenta los tipos efectivamente implementados a partir de la aplicación, las pantallas HTML y la reunión. Las estructuras de las fases 1 a 4 se extrajeron de los esquemas de entrada de la API y se compararon con los del Gestor.

**Cómo leer las tablas**. Los corchetes indican un elemento de una lista. Los límites son los del borrador recibido por la API. Los campos necesarios para completar cada micromódulo y cerrar la fase dependen de los valores anteriores y se validan adicionalmente en las funciones de evaluación. Un valor nulo permite dejar una decisión sin responder.

## Fase 0 · Ficha técnica

| Campo | Tipo | Regla |
| --- | --- | --- |
| `causalProcedenciaMe` | Texto | Una de las catorce causales del artículo 5 |
| `descripcionObjeto`, `codigoNomenclatura` | Texto | Objeto y código del proceso |
| `tipoContratacion` | Texto | BIENES, SERVICIOS u OBRAS |
| `montoEstimadoBs`, `montoEstimadoDolar`, `valorUcauBase` | Número | Mayor que cero |
| `valorUcau`, `tasaReferencialBcv` | Número | Opcionales, mayores que cero |
| `fechaActaInicio` | Fecha | Opcional en el alta por API |
| `autoridadId`, `unidadUsuariaId` | Identificador | Deben corresponder al ente |
| `autoridadFirmaComoDelegado` | Booleano | Selecciona firmante |
| `fecInicioProcedimientoMe` | Fecha | Recepción en día hábil |
| `fecVerificacionRecaudosMe` | Fecha | Uno o dos días hábiles después |
| `fecLimiteAdjudicacionMe` | Fecha | Posterior a verificación |
| `fecLimiteGarantiasMe` | Fecha | Hasta cinco días hábiles desde la adjudicación |
| `fecLimiteFirmaContratoMe` | Fecha | Hasta ocho días hábiles desde la adjudicación |

Los cinco últimos nombres corresponden al formulario. La traducción al cronograma general está en `cronogramaMeToPut` y `putToCronogramaMe` del Gestor.

## Fase 1 · Planificación y condiciones

| Ruta en `datos` | Tipo y límites de entrada | Valor inicial del esquema |
| --- | --- | --- |
| `completados` | Lista máx. 10 elementos de Entero ≥ 1 ≤ 10 | `[]` |
| `fechaRequerimiento` | Fecha AAAA-MM-DD o vacío | `""` |
| `pac` | PAC, MODIFICADO, SOBREVENIDA, vacío | `""` |
| `justificacionPac` | Texto máx. 5000 caracteres | `""` |
| `recurrencia` | Texto máx. 5000 caracteres | `""` |
| `almacen` | Booleano o Nulo | `null` |
| `numeroAlmacen` | Texto máx. 100 caracteres | `""` |
| `fechaAlmacen` | Fecha AAAA-MM-DD o vacío | `""` |
| `fraccionamiento` | NO, SI, REVISION, vacío | `""` |
| `certificacion` | Texto máx. 5000 caracteres | `""` |
| `vinculacion` | Texto máx. 5000 caracteres | `""` |
| `necesidad` | Texto máx. 5000 caracteres | `""` |
| `ventajas` | Texto máx. 5000 caracteres | `""` |
| `naturaleza` | Texto máx. 5000 caracteres | `""` |
| `correspondencia` | Texto máx. 5000 caracteres | `""` |
| `evidencia` | Texto máx. 5000 caracteres | `""` |
| `autorizacionCentral` | OTORGADA, EN_TRAMITE, PENDIENTE, vacío | `""` |
| `numeroAutorizacion` | Texto máx. 100 caracteres | `""` |
| `fechaAutorizacion` | Fecha AAAA-MM-DD o vacío | `""` |
| `organoAutoriza` | Texto máx. 255 caracteres | `""` |
| `numeroDesabastecimiento` | Texto máx. 100 caracteres | `""` |
| `fechaDesabastecimiento` | Fecha AAAA-MM-DD o vacío | `""` |
| `autoridadDesabastecimiento` | Texto máx. 255 caracteres | `""` |
| `calidad` | Texto máx. 5000 caracteres | `""` |
| `proyectoObras` | Booleano o Nulo | `null` |
| `numeroProyecto` | Texto máx. 100 caracteres | `""` |
| `responsableProyecto` | Texto máx. 255 caracteres | `""` |
| `moneda` | Bs., USD, EUR, vacío | `""` |
| `fechaEstudio` | Fecha AAAA-MM-DD o vacío | `""` |
| `estudio` | Texto máx. 5000 caracteres | `""` |
| `prevision` | Texto máx. 5000 caracteres | `""` |
| `cdp` | Booleano o Nulo | `null` |
| `numeroCdp` | Texto máx. 100 caracteres | `""` |
| `fechaCdp` | Fecha AAAA-MM-DD o vacío | `""` |
| `partida` | Texto máx. 255 caracteres | `""` |
| `montoCdp` | Número ≥ 0 ≤ 100000000000000 | `0` |
| `supervision` | Texto máx. 255 caracteres | `""` |
| `codigoInforme` | Texto máx. 100 caracteres | `""` |
| `fechaInforme` | Fecha AAAA-MM-DD o vacío | `""` |
| `conclusion` | Texto máx. 5000 caracteres | `""` |
| `recomendacion` | PROCEDE, CONDICIONADA, NO_PROCEDE, vacío | `""` |
| `revisor` | Booleano o Nulo | `null` |
| `nombreRevisor` | Texto máx. 150 caracteres | `""` |
| `cargoRevisor` | Texto máx. 150 caracteres | `""` |
| `anexo` | Objeto o Nulo | `null` |
| `codigoPunto` | Texto máx. 100 caracteres | `""` |
| `fechaPunto` | Fecha AAAA-MM-DD o vacío | `""` |
| `decision` | PENDIENTE, AUTORIZADO, DEVUELTO, NO_AUTORIZADO, vacío | `""` |
| `fechaActa` | Fecha AAAA-MM-DD o vacío | `""` |
| `horaActa` | Texto formato restringido o vacío | `""` |
| `responsableUc` | Texto máx. 255 caracteres | `""` |
| `aprobacion` | Texto máx. 5000 caracteres | `""` |
| `instruido` | Texto máx. 255 caracteres | `""` |
| `autenticidad` | Texto máx. 5000 caracteres | `""` |
| `codigoCondiciones` | Texto máx. 100 caracteres | `""` |
| `normas` | Lista máx. 100 elementos de Texto mín. 1 caracteres máx. 5000 caracteres | `[]` |
| `normativa` | Texto máx. 5000 caracteres | `""` |
| `otraMoneda` | Booleano o Nulo | `null` |
| `nombreMoneda` | Texto máx. 100 caracteres | `""` |
| `pago` | Texto máx. 5000 caracteres | `""` |
| `correccion` | Texto máx. 5000 caracteres | `""` |
| `validez` | Entero ≥ 0 ≤ 36500 | `0` |
| `tipoDiasValidez` | HABILES, CONTINUOS, vacío | `""` |
| `pruebas` | Texto máx. 5000 caracteres | `""` |
| `exigeEnsayos` | Booleano o Nulo | `null` |
| `ensayos` | Texto máx. 5000 caracteres | `""` |
| `plazo` | Texto máx. 100 caracteres | `""` |
| `lugar` | Texto máx. 300 caracteres | `""` |
| `cronograma` | Texto máx. 5000 caracteres | `""` |
| `evento` | FIRMA, ACTA, ANTICIPO, OTRO, vacío | `""` |
| `otroEvento` | Texto máx. 150 caracteres | `""` |
| `obra` | Texto máx. 5000 caracteres | `""` |
| `medio` | Texto máx. 300 caracteres | `""` |
| `fechaRecepcion` | Fecha AAAA-MM-DD o vacío | `""` |
| `horaRecepcion` | Texto formato restringido o vacío | `""` |
| `consorcio` | Booleano o Nulo | `null` |
| `reglaConsorcio` | Texto máx. 5000 caracteres | `""` |
| `direccionUc` | Texto máx. 300 caracteres | `""` |
| `correoUc` | Texto máx. 150 caracteres | `""` |
| `notificacion` | Texto máx. 5000 caracteres | `""` |
| `exigeGarantias` | Booleano o Nulo | `null` |
| `justificacionGarantias` | Texto máx. 5000 caracteres | `""` |
| `fiel` | Booleano o Nulo | `null` |
| `pctFiel` | Número ≥ 0 ≤ 100 | `0` |
| `retencionFiel` | Booleano o Nulo | `null` |
| `laboral` | Booleano o Nulo | `null` |
| `pctLaboral` | Número ≥ 0 ≤ 100 | `0` |
| `retencionLaboral` | Booleano o Nulo | `null` |
| `mantenimiento` | Booleano o Nulo | `null` |
| `pctMantenimiento` | Número ≥ 0 ≤ 100 | `0` |
| `anticipo` | Booleano o Nulo | `null` |
| `pctAnticipo` | Número ≥ 0 ≤ 100 | `0` |
| `civil` | Booleano o Nulo | `null` |
| `pctCivil` | Número ≥ 0 ≤ 100 | `0` |
| `montoCivil` | Número ≥ 0 ≤ 100000000000000 | `0` |
| `aplicaCrs` | Booleano o Nulo | `null` |
| `crs` | Número ≥ 0 ≤ 100 | `0` |
| `modalidadCrs` | FONDO, PROYECTO, MIXTO, vacío | `""` |
| `detalleCrs` | Texto máx. 5000 caracteres | `""` |
| `instrumento` | CONTRATO, ORDEN_COMPRA, ORDEN_SERVICIO, vacío | `""` |
| `diasGarantias` | Entero ≥ 0 ≤ 36500 | `0` |
| `diasFirma` | Entero ≥ 0 ≤ 36500 | `0` |
| `tipoDias` | HABILES, CONTINUOS, vacío | `""` |
| `penalidad` | Número ≥ 0 ≤ 100000000000000 | `0` |
| `anexos` | Lista máx. 100 elementos de Texto mín. 1 caracteres máx. 255 caracteres | `[]` |
| `clausulas` | Lista máx. 200 elementos | `[]` |
| `clausulas[].titulo` | Texto máx. 255 caracteres | `""` |
| `clausulas[].texto` | Texto máx. 30000 caracteres | `""` |
| `clausulas[].alcance` | EXPEDIENTE, MODALIDAD, TODAS | — |
| `renglones` | Lista máx. 1000 elementos | `[]` |
| `renglones[].id` | Texto formato restringido | — |
| `renglones[].descripcion` | Texto máx. 1000 caracteres | `""` |
| `renglones[].unidad` | Texto máx. 100 caracteres | `""` |
| `renglones[].partida` | Texto máx. 150 caracteres | `""` |
| `renglones[].cantidad` | Entero ≥ 0 ≤ 1000000000 | — |
| `renglones[].precio` | Número ≥ 0 ≤ 100000000000000 | `0` |
| `proveedores` | Lista máx. 200 elementos | `[]` |
| `proveedores[].id` | Texto formato restringido | — |
| `proveedores[].tipo` | PRIVADO, NATURAL, PUBLICO | `"PRIVADO"` |
| `proveedores[].nombre` | Texto máx. 255 caracteres | `""` |
| `proveedores[].rif` | Texto máx. 30 caracteres | `""` |
| `proveedores[].direccion` | Texto máx. 500 caracteres | `""` |
| `proveedores[].justificacion` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].capTecnica` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].capLegal` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].capFinanciera` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].resultado` | ACREDITADO, PENDIENTE, NO_RECOMENDADO, vacío | `""` |
| `proveedores[].estatusRnc` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].fechaRnc` | Fecha AAAA-MM-DD o vacío | `""` |
| `proveedores[].respaldo` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].solvencias` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].conflicto` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].unidadExpediente` | Texto máx. 5000 caracteres | `""` |
| `proveedores[].codigo` | Texto máx. 100 caracteres | `""` |
| `proveedores[].fechaEmision` | Fecha AAAA-MM-DD o vacío | `""` |
| `proveedores[].representante` | Texto máx. 255 caracteres | `""` |
| `proveedores[].correo` | Texto máx. 150 caracteres | `""` |
| `proveedores[].canal` | FISICO, CORREO, MIXTO, vacío | `""` |
| `proveedores[].fechaRecepcion` | Texto formato restringido o vacío | `""` |
| `inscripcion` | EXIGIBLE, EXENTO, vacío | `""` |
| `actualizacion` | EXIGIBLE, EXENTO, vacío | `""` |
| `calificacion` | EXENTO, REFERENCIA, vacío | `""` |
| `habilitacion` | CERTIFICADO, VERIFICACION, vacío | `""` |
| `criterio` | Texto máx. 5000 caracteres | `""` |
| `perfilLegal` | PRIVADO, NATURAL, PUBLICO, FINANCIERA, MIXTO, vacío | `""` |
| `subsanacion` | Texto máx. 5000 caracteres | `""` |
| `recaudos` | Lista máx. 200 elementos | `[]` |
| `recaudos[].id` | Texto formato restringido | — |
| `recaudos[].nombre` | Texto máx. 200 caracteres | `""` |
| `recaudos[].evidencia` | Texto máx. 5000 caracteres | `""` |
| `recaudos[].parametro` | Texto máx. 5000 caracteres | `""` |
| `recaudos[].esencial` | Booleano o Nulo | `null` |
| `recaudos[].aplica` | Lista máx. 3 elementos de PRIVADO, NATURAL, PUBLICO | `[]` |
| `recaudos[].oportunidad` | OFERTA, FORMALIZACION | `"OFERTA"` |
| `criterios` | Lista máx. 200 elementos | `[]` |
| `criterios[].id` | Texto formato restringido | — |
| `criterios[].nombre` | Texto máx. 200 caracteres | `""` |
| `criterios[].evidencia` | Texto máx. 5000 caracteres | `""` |
| `criterios[].parametro` | Texto máx. 5000 caracteres | `""` |
| `criterios[].esencial` | Booleano o Nulo | `null` |
| `criterios[].aplica` | Lista máx. 3 elementos de PRIVADO, NATURAL, PUBLICO | `[]` |
| `criterios[].oportunidad` | OFERTA, FORMALIZACION | `"OFERTA"` |
| `exigeFinanciera` | Booleano o Nulo | `null` |
| `soportes` | Lista máx. 200 elementos | `[]` |
| `soportes[].id` | Texto formato restringido | — |
| `soportes[].nombre` | Texto máx. 200 caracteres | `""` |
| `soportes[].evidencia` | Texto máx. 5000 caracteres | `""` |
| `soportes[].parametro` | Texto máx. 5000 caracteres | `""` |
| `soportes[].esencial` | Booleano o Nulo | `null` |
| `soportes[].aplica` | Lista máx. 3 elementos de PRIVADO, NATURAL, PUBLICO | `[]` |
| `soportes[].oportunidad` | OFERTA, FORMALIZACION | `"OFERTA"` |
| `formato` | BIENES, SERVICIOS, APU, HONORARIOS, TARIFA, COTIZACION, vacío | `""` |
| `justificacionCostos` | Texto máx. 5000 caracteres | `""` |
| `aplicaGastos` | Booleano o Nulo | `null` |
| `gastos` | Número ≥ 0 ≤ 100 | `0` |
| `aplicaUtilidad` | Booleano o Nulo | `null` |
| `utilidad` | Número ≥ 0 ≤ 100 | `0` |
| `aplicaDesviacion` | Booleano o Nulo | `null` |
| `desviacion` | Número ≥ 0 ≤ 100 | `0` |

## Fase 2 · Proveedor y verificación de cotización

| Ruta en `datos` | Tipo y límites de entrada | Valor inicial del esquema |
| --- | --- | --- |
| `ofertas` | Lista máx. 500 elementos | `[]` |
| `ofertas[].proveedorId` | Texto formato restringido | — |
| `ofertas[].recepcion` | Objeto | `{}` |
| `ofertas[].recepcion.registrada` | Booleano | `false` |
| `ofertas[].recepcion.presento` | Booleano | — |
| `ofertas[].recepcion.motivo` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].recepcion.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `ofertas[].recepcion.hora` | Texto formato restringido o vacío | `""` |
| `ofertas[].recepcion.canal` | vacío, Presencial / Físico, Correo electrónico oficial, Mixto | `""` |
| `ofertas[].recepcion.persona` | Texto máx. 200 caracteres | `""` |
| `ofertas[].recepcion.monto` | Número ≥ 0 ≤ 1000000000000 | — |
| `ofertas[].recepcion.tributos` | Número ≥ 0 ≤ 1000000000000 | — |
| `ofertas[].recepcion.plazo` | Entero ≤ 36500 | — |
| `ofertas[].recepcion.vigencia` | Entero ≤ 36500 | — |
| `ofertas[].legal` | Objeto | `{}` |
| `ofertas[].legal.registrada` | Booleano | `false` |
| `ofertas[].legal.respuestas` | Lista máx. 500 elementos | `[]` |
| `ofertas[].legal.respuestas[].id` | Texto formato restringido | — |
| `ofertas[].legal.respuestas[].resultado` | vacío, Cumple, No cumple, Subsanable | `""` |
| `ofertas[].legal.respuestas[].observacion` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].legal.tramite` | Objeto | `{}` |
| `ofertas[].legal.tramite.solicitado` | Booleano | — |
| `ofertas[].legal.tramite.detalle` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].legal.tramite.solicitud` | Fecha AAAA-MM-DD o vacío | `""` |
| `ofertas[].legal.tramite.limite` | Fecha AAAA-MM-DD o vacío | `""` |
| `ofertas[].legal.tramite.resultado` | vacío, Pendiente de respuesta, Subsanado conforme, No subsanado en plazo | `""` |
| `ofertas[].legal.tramite.observacion` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].legal.motivacion` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].legal.fechaSnc` | Fecha AAAA-MM-DD o vacío | `""` |
| `ofertas[].legal.inscripcion` | vacío, Verificada y vigente, Exento por el art. 49.3 LCP, En trámite · subsanable, No consignada | `""` |
| `ofertas[].legal.actualizacion` | vacío, Actualizada y vigente, No exigible en este supuesto, En trámite · subsanable, No consignada | `""` |
| `ofertas[].legal.calificacion` | vacío, Exento por ley (art. 49.3 LCP), Verificada como referencia adicional, No consignada | `""` |
| `ofertas[].legal.habilitacion` | vacío, Verificado sin inhabilitación ante el SNC, Certificado de habilitación RNC vigente, Inhabilitado en el portal SNC | `""` |
| `ofertas[].legal.observacionRnc` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].legal.financiera` | vacío, Cumple, No cumple | `""` |
| `ofertas[].legal.analisisFinanciero` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica` | Objeto | `{}` |
| `ofertas[].tecnica.registrada` | Booleano | `false` |
| `ofertas[].tecnica.respuestas` | Lista máx. 500 elementos | `[]` |
| `ofertas[].tecnica.respuestas[].id` | Texto formato restringido | — |
| `ofertas[].tecnica.respuestas[].resultado` | vacío, Cumple, No cumple, Subsanable | `""` |
| `ofertas[].tecnica.respuestas[].observacion` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica.tramite` | Objeto | `{}` |
| `ofertas[].tecnica.tramite.solicitado` | Booleano | — |
| `ofertas[].tecnica.tramite.detalle` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica.tramite.solicitud` | Fecha AAAA-MM-DD o vacío | `""` |
| `ofertas[].tecnica.tramite.limite` | Fecha AAAA-MM-DD o vacío | `""` |
| `ofertas[].tecnica.tramite.resultado` | vacío, Pendiente de respuesta, Subsanado conforme, No subsanado en plazo | `""` |
| `ofertas[].tecnica.tramite.observacion` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica.motivacion` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica.anexo` | vacío, Cumple, No cumple | `""` |
| `ofertas[].tecnica.analisis` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica.plazo` | vacío, Cumple, No cumple | `""` |
| `ofertas[].tecnica.logistica` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica.obra` | Texto máx. 4000 caracteres | `""` |
| `ofertas[].tecnica.ensayos` | Texto máx. 4000 caracteres | `""` |
| `acta` | Objeto | `{}` |
| `acta.codigo` | Texto máx. 200 caracteres | `""` |
| `acta.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `acta.hora` | Texto formato restringido o vacío | `""` |
| `informe` | Objeto | `{}` |
| `informe.codigo` | Texto máx. 200 caracteres | `""` |
| `informe.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `informe.recomendaciones` | Texto máx. 4000 caracteres | `""` |
| `informe.especialista` | Booleano | — |
| `informe.nombre` | Texto máx. 200 caracteres | `""` |
| `informe.cargo` | Texto máx. 200 caracteres | `""` |
| `informe.colegiatura` | Texto máx. 200 caracteres | `""` |
| `fallido` | Objeto | `{}` |
| `fallido.codigo` | Texto máx. 200 caracteres | `""` |
| `fallido.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `fallido.confirmado` | Booleano | `false` |
| `fallido.causal` | vacío, Ausencia total de ofertas dentro del lapso establecido, Incumplimiento documental, legal, financiero o del régimen RNC/SNC en todas las ofertas, No conformidad técnica de todas las ofertas frente al Anexo I, Desistimiento institucional, pérdida de la necesidad o perjuicio sobrevenido al ente contratante | `""` |
| `fallido.motivacion` | Texto máx. 4000 caracteres | `""` |
| `fallido.accion` | vacío, Archivo definitivo del expediente, Reformulación de condiciones generales y nueva solicitud de oferta, Remisión a la Unidad Usuaria para replanteamiento técnico o presupuestario | `""` |
| `fallido.instrucciones` | Texto máx. 4000 caracteres | `""` |

## Fase 3 · Acto motivado y adjudicación directa

| Ruta en `datos` | Tipo y límites de entrada | Valor inicial del esquema |
| --- | --- | --- |
| `caracter` | TOTAL, PARCIAL | `"TOTAL"` |
| `decisiones` | Lista máx. 500 elementos | `[]` |
| `decisiones[].proveedorId` | Texto mín. 1 caracteres máx. 160 caracteres | — |
| `decisiones[].decision` | vacío, ADJUDICADO, NO_ADJUDICADO | `""` |
| `decisiones[].causa` | Texto máx. 12000 caracteres | `""` |
| `decisiones[].alcance` | Texto máx. 12000 caracteres | `""` |
| `decisiones[].renglones` | Lista máx. 1000 elementos | `[]` |
| `decisiones[].renglones[].id` | Texto mín. 1 caracteres máx. 160 caracteres | — |
| `decisiones[].renglones[].cantidad` | Entero ≥ 0 ≤ 1000000000 | — |
| `decisiones[].renglones[].precio` | Número ≥ 0 ≤ 1000000000000 | `0` |
| `decisiones[].cedula` | Texto máx. 180 caracteres | `""` |
| `decisiones[].partidas` | Texto máx. 12000 caracteres | `""` |
| `decisiones[].tributos` | Número ≥ 0 ≤ 1000000000000 | `0` |
| `decisiones[].plazo` | Texto máx. 180 caracteres | `""` |
| `decisiones[].analisis` | Texto máx. 12000 caracteres | `""` |
| `decisiones[].gastos` | Número ≥ 0 ≤ 100 o Nulo | `null` |
| `decisiones[].utilidad` | Número ≥ 0 ≤ 100 o Nulo | `null` |
| `decisiones[].manoObra` | Número ≥ 0 ≤ 1000000000000 | `0` |
| `decisiones[].garantiaMantenimiento` | Texto máx. 12000 caracteres | `""` |
| `decisiones[].correo` | Texto máx. 254 caracteres | `""` |
| `decisiones[].acuse` | Objeto | — |
| `decisiones[].acuse.id` | Texto mín. 1 caracteres máx. 160 caracteres | — |
| `decisiones[].acuse.nombre` | Texto mín. 1 caracteres máx. 255 caracteres | — |
| `decisiones[].notificado` | Booleano | `false` |
| `informe` | Objeto | `{}` |
| `informe.cdp` | Texto máx. 180 caracteres | `""` |
| `informe.fechaCdp` | Fecha AAAA-MM-DD o vacío | `""` |
| `informe.partidas` | Texto máx. 12000 caracteres | `""` |
| `informe.monto` | Número ≥ 0 ≤ 1000000000000 | `0` |
| `informe.motivacion` | Texto máx. 12000 caracteres | `""` |
| `informe.articulo5` | Texto máx. 12000 caracteres | `""` |
| `informe.mercado` | Texto máx. 12000 caracteres | `""` |
| `informe.motivoSin` | Texto máx. 12000 caracteres | `""` |
| `informe.codigo` | Texto máx. 180 caracteres | `""` |
| `informe.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `informe.analista` | Texto máx. 180 caracteres | `""` |
| `informe.cargo` | Texto máx. 180 caracteres | `""` |
| `informe.generado` | Booleano | `false` |
| `resolucion` | Objeto | `{}` |
| `resolucion.estadoApn` | vacío, PENDIENTE, EN_TRAMITE, OTORGADA | `""` |
| `resolucion.numeroApn` | Texto máx. 180 caracteres | `""` |
| `resolucion.fechaApn` | Fecha AAAA-MM-DD o vacío | `""` |
| `resolucion.organo` | Texto máx. 180 caracteres | `""` |
| `resolucion.codigo` | Texto máx. 180 caracteres | `""` |
| `resolucion.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `resolucion.motivacion` | Texto máx. 12000 caracteres | `""` |
| `resolucion.medio` | Oficio físico con acuse de recibo, Correo electrónico institucional oficial, Remisión física y digital al expediente de Auditoría Interna | `"Oficio físico con acuse de recibo"` |
| `resolucion.oficio` | Texto máx. 180 caracteres | `""` |
| `resolucion.fechaOficio` | Fecha AAAA-MM-DD o vacío | `""` |
| `resolucion.generada` | Booleano | `false` |

## Fase 4 · Formalización y decaimiento

| Ruta en `datos` | Tipo y límites de entrada | Valor inicial del esquema |
| --- | --- | --- |
| `lotes` | Lista máx. 500 elementos | `[]` |
| `lotes[].proveedorId` | Texto mín. 1 caracteres máx. 160 caracteres | — |
| `lotes[].estado` | PENDIENTE, GENERADO, FIRMADO, TRAMITE, CERTIFICADO, DECAIDO | `"PENDIENTE"` |
| `lotes[].numero` | Texto máx. 180 caracteres | `""` |
| `lotes[].fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `lotes[].clausulas` | Lista máx. 250 elementos | `[]` |
| `lotes[].clausulas[].titulo` | Texto máx. 500 caracteres | — |
| `lotes[].clausulas[].texto` | Texto máx. 50000 caracteres | `""` |
| `lotes[].clausulas[].activa` | Booleano | `true` |
| `lotes[].clausulas[].origen` | MODELO, EXPEDIENTE, MODALIDAD, TODAS | `"EXPEDIENTE"` |
| `lotes[].lineas` | Lista máx. 1000 elementos | `[]` |
| `lotes[].lineas[].id` | Texto mín. 1 caracteres máx. 160 caracteres | — |
| `lotes[].lineas[].precio` | Número ≥ 0 ≤ 1000000000000 | — |
| `lotes[].lineas[].tributos` | Número ≥ 0 ≤ 1000000000000 | — |
| `lotes[].facturacion` | Texto máx. 50000 caracteres | `""` |
| `lotes[].penalidad` | Número ≥ 0 ≤ 1000000000000 o Nulo | `null` |
| `lotes[].observaciones` | Texto máx. 50000 caracteres | `""` |
| `lotes[].fechaFirma` | Fecha AAAA-MM-DD o vacío | `""` |
| `lotes[].firmado` | Objeto | — |
| `lotes[].firmado.id` | Texto mín. 1 caracteres máx. 160 caracteres | — |
| `lotes[].firmado.nombre` | Texto mín. 1 caracteres máx. 255 caracteres | — |
| `lotes[].certificado` | Objeto | `{}` |
| `lotes[].certificado.codigo` | Texto máx. 180 caracteres | `""` |
| `lotes[].certificado.acuse` | Fecha AAAA-MM-DD o vacío | `""` |
| `lotes[].certificado.canal` | Entrega física con acuse firmado y sellado, Correo institucional con acuse de recibo, Notificación física y electrónica | `"Entrega física con acuse firmado y sellado"` |
| `lotes[].certificado.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `lotes[].certificado.causal` | vacío, GARANTIAS, FIRMA, DESISTIMIENTO, INHABILITACION | `""` |
| `lotes[].certificado.hechos` | Texto máx. 50000 caracteres | `""` |
| `lotes[].certificado.instruccion` | Texto máx. 50000 caracteres | `""` |
| `lotes[].certificado.reporte` | Booleano o Nulo | `null` |
| `lotes[].certificado.justificacion` | Texto máx. 50000 caracteres | `""` |
| `lotes[].cierre` | Objeto | `{}` |
| `lotes[].cierre.resolucion` | Texto máx. 180 caracteres | `""` |
| `lotes[].cierre.fecha` | Fecha AAAA-MM-DD o vacío | `""` |
| `lotes[].cierre.motivo` | Texto máx. 50000 caracteres | `""` |
| `lotes[].cierre.accion` | vacío, ARCHIVO, NUEVO | `""` |
| `lotes[].cierre.oficio` | Texto máx. 180 caracteres | `""` |
| `lotes[].cierre.fechaOficio` | Fecha AAAA-MM-DD o vacío | `""` |
| `lotes[].cierre.parcial` | Booleano | `false` |
