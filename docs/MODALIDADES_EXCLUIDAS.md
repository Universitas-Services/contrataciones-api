# Modalidades Excluidas · Guía de entrega

**Aplicación** · Gestor de Contrataciones Públicas y API de Contrataciones. La rama local es `feat/modalidades-excluidas` en ambos repositorios. La base del Gestor es `staging` en `274aab9` y la de la API es `staging` en `888fbe3`. No hay cambios en el repositorio de administración.

## Recorrido funcional

En **Gestión de expedientes → Nuevo expediente**, registre los datos de cálculo, valide los montos y seleccione Modalidades Excluidas. El flujo utiliza las pestañas del detalle de expediente, la biblioteca, los calendarios y los componentes visuales del Gestor.

| Fase                                       | Funcionalidad y criterio de prueba                                                                                                                                                                                                                                                                                         |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 · Ficha técnica                          | Seleccionar una de las 14 causales del artículo 5, registrar objeto, nomenclatura, máxima autoridad y unidad usuaria. Se omite la comisión. Guardar fechas independientes, reabrir y comprobar que se conservan la causal y el cronograma.                                                                                 |
| 1 · Planificación y condiciones            | Actividades previas, justificación, especificaciones y anexo, punto de cuenta y acta, condiciones económicas, garantías, modelo contractual, cierre del presupuesto, RNC/SNC, matriz legal, capacidad técnica y financiera, costos y razonabilidad. Registrar proveedores por perfil y preparar solicitudes de cotización. |
| 2 · Proveedor y verificación de cotización | Registrar recepción, ofertas extemporáneas o ausentes, precios y tributos. Revisar recaudos por perfil, subsanaciones y conformidad técnica. Emitir constancia e informe o tramitar el procedimiento fallido.                                                                                                              |
| 3 · Acto motivado y adjudicación directa   | Comparar ofertas aptas, adjudicar por cantidades, justificar saldos, comprobar disponibilidad, tramitar autorización cuando aplica, informe, resolución, oficios individuales y acuses.                                                                                                                                    |
| 4 · Formalización contractual u orden      | Generar contrato o convenio, orden de compra o de servicio. Tramitar incumplimiento, resolución y notificación de decaimiento por lote, también con el instrumento generado. El último decaimiento cierra el expediente; si queda algún lote formalizado, se cierra como «Expediente en ejecución».                        |

### Decisiones de funcionamiento

- La reunión del 16 de diciembre indicó bloquear el artículo 4, colocar RNC antes de la matriz legal, exigir cierre explícito del presupuesto y dejar sin respuesta inicial las decisiones de capacidad financiera y costos.
- Los borradores admiten información incompleta. La devolución permite correcciones. El expediente se cierra de cuatro formas, todas con el estado general `CERRADO` y el motivo en `flujoMe.motivoCierre`: `NO_AUTORIZADO`, `CERRADO_FALLIDO_FASE2`, `CERRADO_DECAIMIENTO_FASE4` y `EXPEDIENTE_EN_EJECUCION`. Confirmar el procedimiento fallido es definitivo.
- La ficha mantiene los cinco hitos del Gestor, incluida la consignación de garantías cuando aplica. La sugerencia utiliza dos días hábiles para verificar, uno más para adjudicar y hasta cinco y ocho desde la adjudicación para garantías y firma. La verificación también admite un día hábil. Editar una fecha conserva las demás. El calendario compartido respeta fines de semana, feriados nacionales y días activos del ente.
- Las fases no se sellan: todo es editable hasta cerrar el expediente. Editar la ficha, el cronograma o una fase anterior conserva el avance y solo marca en `documentosDesactualizados` lo que hay que regenerar. Una fase cerrada que queda incompleta sigue cerrada, aparece en `fasesIncompletas` y frena la emisión y el cierre hasta corregirla.
- La biblioteca permite elegir el alcance de las cláusulas entre Modalidades Excluidas, Contratación Directa, Concurso Abierto o todas. Los cambios en los otros flujos del Gestor se limitan a componentes compartidos y a ese selector.
- El catálogo incluye las 22 cláusulas de Modalidades Excluidas. Las marcas que el expediente conoce se completan al emitir y el formato de `html` llega al Word. A la biblioteca del ente se guarda la cláusula con sus marcas.
- El presupuesto base admite cantidades con dos decimales e IVA de 16, 8 o 0 % por renglón (16 % por defecto). El total con IVA es el que se compara con el monto estimado y con el umbral del CRS.

## Qué revisar antes de producción

El Word recibido contiene el mapa de las cinco pestañas. Para los campos y reglas se usaron los 13 HTML, la minuta y transcripción de Gemini, fotogramas del video en los cambios de pantalla y los contratos de datos existentes de `staging`. El documento [Diccionario de campos](MODALIDADES_EXCLUIDAS_CAMPOS.md) recoge lo implementado. Las fases 1 a 4 comparten 344 rutas de datos, incluidas listas y objetos.

1. Validar con el equipo funcional y jurídico las condiciones por causal, el tratamiento de garantías y autorizaciones, los plazos y los máximos configurados para gastos administrativos (12,50 %), utilidad (30 %) y desviación (100 %). Son parámetros interpretados del material recibido.
2. Revisar el contenido y la diagramación de las salidas PDF y DOCX con los modelos institucionales. Se utilizó el generador de la aplicación. El sistema genera oficios y registra acuses. El envío real de correo, la firma electrónica y las consultas externas al RNC quedan fuera de esta implementación.
3. Validar la tasa de cambio con el servicio de destino y probar los perfiles reales en un entorno de integración. En las pruebas locales se usó el simulador económico del proyecto.
4. Para expedientes anteriores sin causal, completar **Editar ficha** antes de guardar la fase 1. No se asigna automáticamente una causal a un registro histórico.

## Estructura y API

- **API** · `src/modalidades-excluidas` contiene controladores, servicio, esquemas, evaluación, documentos y pruebas. `src/expediente-contratacion` gestiona la ficha. Los servicios de los demás flujos comprueban la modalidad del expediente.
- **Gestor** · `src/components/features-components/GestionExpedientes/excluidas` contiene el flujo y los formularios. El detalle, asistente y editor de ficha están integrados en los componentes existentes. `src/app/api/modalidades-excluidas/[id]/[...ruta]/route.ts` reenvía peticiones autorizadas sin exponer el JWT al cliente.
- **Persistencia** · La migración `20261218030000_modalidades_excluidas` añade la causal opcional al expediente y crea `tb_modalidad_excluida`, `tb_fase_me`, `tb_emision_me` y `tb_archivo_me`. Se guardan datos del borrador, revisión, estado y contexto de cierre, contenido de emisiones y binarios de soportes. Incluir estas tablas en las copias de seguridad.
- **Mantenimiento** · Los archivos `tipos.ts` y `fase1.ts` a `fase4.ts` se mantienen en ambos proyectos. Si cambia un campo, actualizar ambos esquemas y comparar su JSON Schema de entrada. La API vuelve a validar los datos recibidos.

Crear la ficha con `POST /expedientes/borrador/modalidad-excluida` y `causalProcedenciaMe`. El cronograma sugerido se obtiene con `POST /expedientes/generar-cronograma/modalidad-excluida`. El detalle devuelve `flujoMe`. Para las fases 1 a 4 se utiliza la base `/modalidades-excluidas/expedientes/:id/fases/:fase`.

| Método y sufijo                   | Comportamiento                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET`                             | Devuelve datos, contexto, revisión, bloqueo, permisos y biblioteca aplicable.                                             |
| `PUT`                             | Recibe `{revision, cerrar, datos}`. Usar `cerrar=false` para borrador. Una versión anterior devuelve 409 y exige recarga. |
| `POST /archivos`                  | Multipart con campo `archivo`. PDF o DOCX de hasta 25 MiB. El identificador y el nombre se incorporan al borrador.        |
| `GET /archivos/:archivoId`        | Entrega el soporte del expediente y la fase autorizada.                                                                   |
| `GET /documentos/:clave/:formato` | Genera `pdf` o `docx`. Al cerrar usa el contenido de la emisión guardada.                                                 |

El acceso se restringe por ente y rol. Administrador del ente, ejecutor y Universitas pueden escribir según el estado. Supervisor y visualizador tienen acceso de consulta según su asignación. El límite de JSON es 2 MiB y el proxy admite hasta 26 MiB para multipart.

## Instalación y pruebas locales

Se utilizó Node 24 y PostgreSQL 16. Configurar las variables de cada proyecto por su mecanismo habitual. Aplicar la migración en un entorno de prueba antes de conectar el nuevo Gestor. Verificar el respaldo del entorno de destino antes de cualquier despliegue.

### API

Con `DATABASE_URL` de prueba, `JWT_SECRET` local y el resto de variables del proyecto, ejecutar desde la raíz del backend.

```sh
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
npm test -- --runInBand
PORT=4345 npm run start:prod
```

En una base local vacía y desechable, cargar la semilla de desarrollo con `npm run seed` antes del recorrido HTTP. **La semilla puede borrar datos existentes.** Usarla exclusivamente en la base de prueba. Con el servidor iniciado, abrir otra terminal con las mismas variables y ejecutar el recorrido.

```sh
ME_TEST_API_URL=http://127.0.0.1:4345 npx ts-node --transpile-only scripts/pruebas/modalidades-excluidas-http.ts
```

El script crea ocho expedientes. Verifica contrato, orden de servicio, orden de compra, decaimiento, procedimiento fallido, rechazo, corrección y cierre parcial. También comprueba los permisos, el aislamiento entre entes y modalidades, la concurrencia y la descarga de documentos. Conservar los identificadores de `contrato` y `revision` que imprime el script para las pruebas de navegador.

### Gestor

Usar pnpm 11.2.2. Configurar `NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_UNIVERSITAS_SDK_URL` antes de compilar. El valor de SDK del ejemplo sirve únicamente con los simuladores de Playwright.

```sh
pnpm install --frozen-lockfile
export NEXT_PUBLIC_API_URL=http://127.0.0.1:4345
export NEXT_PUBLIC_UNIVERSITAS_SDK_URL=http://global.invalid
pnpm build
pnpm exec vitest run --maxWorkers=4 --testTimeout=15000
pnpm exec next start -H 127.0.0.1 -p 4346
```

Desde una segunda terminal del Gestor, exportar `E2E_ME_CONTRATO` y `E2E_ME_REVISION` con los dos identificadores anteriores. Chrome debe estar instalado o se puede usar el canal Chromium de Playwright con `E2E_CANAL=chromium`.

```sh
export E2E_FRONT_URL=http://127.0.0.1:4346
export E2E_API_URL=http://127.0.0.1:4345
pnpm exec playwright test --config e2e/playwright.config.ts k-modalidades-excluidas
```

Comprobar que los tres recorridos finalicen sin omisiones. Cubren la creación y el guardado con recuperación del anexo PDF, la apertura y descarga de documentos de las cuatro fases en ambos formatos y la revalidación de un expediente corregido.
