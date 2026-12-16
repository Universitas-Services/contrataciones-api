# Biblioteca Legal de Contrataciones Públicas

Origen único de la Biblioteca. La curaduría se hace desde el **Admin** (roles `CURADOR` y
`REVISOR`); la consulta, desde **GCP Pro** (ver y descargar) y **GCP Express** (solo ver).

## Flujo

```
borrador ──enviar──► pendiente_aprobacion ──aprobar──► publicado ──despublicar──► despublicado
   ▲                        │                                                        │
   └──── observado ◄─rechazar┘                     corregir y reenviar (con motivo) ─┘
```

- El motivo es obligatorio al rechazar, al despublicar y al editar un documento observado,
  publicado o despublicado.
- La versión sube al reenviar tras una observación o una despublicación, y al editar un publicado.
- Todo queda en el historial, con el rol con el que se actuó.

## Endpoints

Curaduría (`/biblioteca-contrataciones`, JWT con rol `CURADOR` o `REVISOR`):

| Método y ruta                                           | Rol     | Qué hace                                                                                                                                                                          |
| ------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /dashboard`                                        | ambos   | Conteos por estado y actividad reciente                                                                                                                                           |
| `GET /documentos?estado=&tipo=&search=`                 | ambos   | Pipeline y bandejas (el curador solo ve lo suyo)                                                                                                                                  |
| `GET /documentos/:id` · `GET /documentos/:id/historial` | ambos   | Detalle y línea de tiempo                                                                                                                                                         |
| `POST /documentos` · `PUT /documentos/:id`              | curador | Crear borrador · editar                                                                                                                                                           |
| `POST /documentos/:id/archivos/:clave`                  | curador | Subir PDF `principal`, `ocr` o `traducido` (25 MB)                                                                                                                                |
| `DELETE /documentos/:id/archivos/:clave`                | curador | Quitar un PDF                                                                                                                                                                     |
| `GET /documentos/:id/archivos/:clave/url?descarga=`     | ambos   | Enlace firmado y temporal                                                                                                                                                         |
| `POST /documentos/:id/enviar`                           | curador | Validar y pasar a revisión                                                                                                                                                        |
| `POST /documentos/:id/aprobar`                          | revisor | Publicar y mover el PDF a la carpeta del tipo                                                                                                                                     |
| `POST /documentos/:id/rechazar`                         | revisor | Observar, con motivo                                                                                                                                                              |
| `POST /documentos/:id/despublicar`                      | revisor | Retirar, con motivo; el PDF pasa a `ocultos/`                                                                                                                                     |
| `POST /documentos/:id/restaurar`                        | revisor | Deshacer una despublicación, con motivo: vuelve a publicado sin otra revisión. Solo si nadie lo editó desde entonces y sus PDF siguen en `ocultos/` (`restaurable` en el detalle) |
| `GET/POST/PUT/DELETE /etiquetas`                        | curador | Catálogo de etiquetas (baja lógica)                                                                                                                                               |
| `GET/POST /catalogos/:nombre`                           | curador | Opciones de los desplegables y alta con «+»                                                                                                                                       |

Consulta (`/biblioteca-contrataciones/publicados`, solo documentos publicados):

| Método y ruta                                                     | Pro (JWT, cualquier rol) | Express (`x-api-key`) |
| ----------------------------------------------------------------- | ------------------------ | --------------------- |
| `GET /publicados?tipo=&search=&etiqueta=&categoria=&page=&limit=` | Sí                       | Sí                    |
| `GET /publicados/filtros`                                         | Sí                       | Sí                    |
| `GET /publicados/:id`                                             | Sí                       | Sí                    |
| `GET /publicados/:id/archivos/:clave/url?descarga=`               | Sí (ver y descargar)     | No (403)              |
| `GET /publicados/:id/archivos/:clave/contenido`                   | Sí                       | Sí (inline)           |

Express inicia sesión contra otro backend, así que su **servidor** llama a este API con la
cabecera `x-api-key: <BIBLIOTECA_CLAVE_EXPRESS>`. La clave nunca debe llegar al navegador.

### Usuarios de la biblioteca (`/biblioteca-contrataciones/usuarios`, solo UNIVERSITAS)

Los curadores y revisores los crea UNIVERSITAS desde el Admin (Biblioteca Legal → Curadores y revisores).
No pertenecen a ningún ente y nunca se borran, para no perder su historial: se desactivan.

| Método y ruta       | Qué hace                                                           |
| ------------------- | ------------------------------------------------------------------ |
| `GET /`             | Lista curadores y revisores                                        |
| `POST /`            | Crea uno: nombre, apellido, email, password (8+), rol              |
| `PATCH /:id/estado` | `{ "activo": false }` le impide entrar; `true` lo vuelve a activar |

### Registro de los PDF borrados

Pasados `BIBLIOTECA_DIAS_OCULTOS` días desde la despublicación, se pierde solo el archivo. Queda:

- El documento, despublicado, con `archivos_eliminados_at`.
- Una entrada del historial con acción `archivos_eliminados`, sin usuario ni rol (la hace el sistema). Su
  `motivo` dice cuándo y por qué se despublicó y cuántos días pasaron; sus `cambios` listan cada archivo
  con nombre original, peso, quién y cuándo lo subió y la ruta que tenía.

## Almacenamiento

Los PDF no se sirven por `/uploads` (que es público). En la base se guarda la **ruta** del
archivo y el API entrega enlaces firmados que vencen a los `BIBLIOTECA_MINUTOS_ENLACE` minutos.

```
pendiente/<id>/…                   borrador, pendiente y observado
legislacion/                       legislacion-internacional/
ordenanzas/                        instrumentos-internacionales/
sentencias/                        sentencias-internacionales/
doctrina-administrativa/           doctrina/
otros/
ocultos/<id>/…                     despublicados (se borran a los BIBLIOTECA_DIAS_OCULTOS días)
```

Al aprobar, despublicar o reenviar, el API copia los PDF a la carpeta nueva, actualiza la base
en una transacción y recién entonces borra los originales. Si algo falla, el documento no cambia.

Una tarea diaria (3 a. m.) borra los PDF de los despublicados con más de
`BIBLIOTECA_DIAS_OCULTOS` días (30) y marca el documento con `archivos_eliminados_at`. El
documento y su historial se conservan; para republicarlo hay que volver a subir el PDF.

Con `BIBLIOTECA_DIAS_OCULTOS=nunca` la tarea no borra nada y `ocultos/` guarda los PDF para
siempre. Cada documento despublicado trae `archivos_se_borran_el`: la fecha del borrado, o
`null` si no se borrará.

### Variables

Ver `.env.example`, sección «Biblioteca Legal»: `BIBLIOTECA_ALMACENAMIENTO`,
`BIBLIOTECA_DIRECTORIO_LOCAL`, `BIBLIOTECA_DIAS_OCULTOS`, `BIBLIOTECA_MINUTOS_ENLACE`,
`BIBLIOTECA_URL_PUBLICA_API`, `BIBLIOTECA_SECRETO_ENLACES` y `BIBLIOTECA_CLAVE_EXPRESS`.

### Pendiente: Google Cloud Storage

Hoy solo existe `BIBLIOTECA_ALMACENAMIENTO=local`, que sirve para desarrollo: **en Render el
disco se borra en cada despliegue**, así que la Biblioteca no debe desplegarse con `local`.

Para pasar a GCS:

1. Crear un bucket privado por ambiente (acceso uniforme y prevención de acceso público).
2. Crear una cuenta de servicio con `roles/storage.objectAdmin` **solo sobre ese bucket** y una
   clave JSON. Si la organización bloquea la creación de claves
   (`iam.disableServiceAccountKeyCreation`), lo habilita un administrador de la organización.
3. En Render: subir la clave como _Secret File_ y definir
   `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/<archivo>.json`.
4. Escribir `AlmacenamientoGcs` (implementa `AlmacenamientoBiblioteca` con `@google-cloud/storage`:
   `save`, `copy`, `delete`, `createReadStream` y `getSignedUrl`) y registrarlo en
   `crearAlmacenamiento` con `BIBLIOTECA_ALMACENAMIENTO=gcs`.
5. Agregar la regla de ciclo de vida para `ocultos/`, con el mismo número de días:

```json
{
  "rule": [
    { "action": { "type": "Delete" }, "condition": { "age": 30, "matchesPrefix": ["ocultos/"] } }
  ]
}
```

```
gcloud storage buckets update gs://<bucket> --lifecycle-file=regla-ocultos.json
```

6. Opcional: poner en 0 días el _soft delete_ del bucket, para que lo borrado no se cobre una
   semana más.
