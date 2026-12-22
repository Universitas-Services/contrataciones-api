# Biblioteca Legal de Contrataciones Públicas

Origen único de la Biblioteca. La curaduría se hace desde el **Admin** (roles `CURADOR` y
`REVISOR`); la consulta, desde **GCP Pro** (ver, descargar y versión con OCR) y **GCP Express** (solo ver, también para su admin).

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

## Archivos e indexación

- **PDF con OCR**: opcional en todos los tipos; se adjunta cuando el original es solo imagen.
- **PDF traducido**: opcional en legislación, instrumentos y sentencias internacionales.
- **Tema principal** (`indexacion.tema_principal`): opcional, con opciones del catálogo `temas`.
  Si no se envía al editar, se conserva el que había.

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

| Método y ruta                                                     | Pro (JWT, cualquier rol) | Express (cualquier usuario)    |
| ----------------------------------------------------------------- | ------------------------ | ------------------------------ |
| `GET /publicados?tipo=&search=&etiqueta=&categoria=&page=&limit=` | Sí                       | Sí                             |
| `GET /publicados/filtros`                                         | Sí                       | Sí                             |
| `GET /publicados/:id`                                             | Sí                       | Sí                             |
| `GET /publicados/:id/archivos/:clave/url?descarga=`               | Sí (ver y descargar)     | No (403)                       |
| `GET /publicados/:id/archivos/:clave/contenido`                   | Sí                       | Sí (inline), salvo `ocr` (403) |
| `GET /publicados/:id/archivos/:clave/contenido?descarga=true`     | Sí                       | No (403)                       |

Express inicia sesión contra otro backend (Django), así que su **servidor** llama a este API con
dos cabeceras, que nunca llegan al navegador:

- `x-api-key: <BIBLIOTECA_CLAVE_EXPRESS>`: que la llamada viene del servidor de Express.
- `x-sesion-express: <token de acceso del usuario>`: el API lo comprueba con
  `GET {EXPRESS_API_URL}/api/me`.

Si Express rechaza el token, responde 401; si no responde o falta `EXPRESS_API_URL`, 503: la
sesión nunca se da por buena sin comprobarla. Una sesión válida se recuerda 60 segundos. El API
no necesita la clave con la que Express firma sus tokens. Express nunca recibe enlaces ni
descarga, y tampoco recibe la versión con OCR (no aparece en `archivos`; pedirla responde 403).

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

Ver `.env.example`, sección «Biblioteca Legal». Van en el servidor del API (producción: Cloud Run, servicio `backend-contrataciones-pro`).

| Variable                                                    | Valor                                                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `BIBLIOTECA_ALMACENAMIENTO`                                 | `local` (desarrollo) o `gcs` (staging y producción)                                                                            |
| `BIBLIOTECA_GCS_BUCKET`                                     | Nombre del bucket, sin `gs://`                                                                                                 |
| `BIBLIOTECA_GCS_PREFIJO`                                    | Opcional: carpeta raíz dentro del bucket (`staging`, `produccion`) si comparten bucket                                         |
| `BIBLIOTECA_GCS_CREDENCIALES`                               | Llave JSON de la cuenta de servicio, tal cual o en base64. Vacía: `GOOGLE_APPLICATION_CREDENTIALS` o la identidad de Cloud Run |
| `BIBLIOTECA_DIRECTORIO_LOCAL`                               | Solo con `local`                                                                                                               |
| `BIBLIOTECA_DIAS_OCULTOS`                                   | Días (30) o `nunca`                                                                                                            |
| `BIBLIOTECA_MINUTOS_ENLACE`                                 | Validez de los enlaces (10)                                                                                                    |
| `BIBLIOTECA_URL_PUBLICA_API` y `BIBLIOTECA_SECRETO_ENLACES` | Solo con `local`: con `gcs` los enlaces los firma Google                                                                       |
| `BIBLIOTECA_CLAVE_EXPRESS`                                  | Clave de servicio del servidor de Express. Vacía: Express no tiene acceso                                                      |
| `EXPRESS_API_URL`                                           | URL del backend de Express (Django), para comprobar la sesión de sus usuarios con `/api/me`                                    |

Con `gcs`, un bucket vacío o una llave mal pegada detienen el arranque del API; si el bucket no
existe o la cuenta no tiene permiso, el API arranca y lo dice en el log
(`No se pudo acceder a gs://…`).

### Google Cloud Storage

Con `BIBLIOTECA_ALMACENAMIENTO=gcs` las rutas del API son los nombres de objeto del bucket
(bajo `BIBLIOTECA_GCS_PREFIJO` si hay). El bucket es **privado**: Pro y el Admin abren los PDF
con URL firmadas V4 de Google, que vencen a los `BIBLIOTECA_MINUTOS_ENLACE` minutos y ya traen
el modo (ver o descargar) y el nombre del archivo. Express nunca recibe un enlace: el API lee el
objeto y se lo pasa a su servidor. Las carpetas no se crean: aparecen con el primer PDF.

Configuración, una vez por ambiente:

1. **Bucket**: Cloud Storage → Crear. Región `us-east1` (o la del resto del proyecto), clase
   Standard, **acceso uniforme** y **prevención de acceso público** activada.
2. **Cuenta de servicio**: IAM → Cuentas de servicio → Crear (`biblioteca-api`), sin roles de
   proyecto.
3. **Permiso solo sobre el bucket**: en el bucket → Permisos → Otorgar acceso → la cuenta de
   servicio con el rol **Storage Object Admin** (`roles/storage.objectAdmin`).
4. **Llave**: en la cuenta de servicio → Claves → Agregar clave → JSON. Si la organización lo
   bloquea (`iam.disableServiceAccountKeyCreation`), lo habilita un administrador.
5. **Servidor del API** (producción: Cloud Run → `backend-contrataciones-pro` → Editar e
   implementar nueva revisión → Variables y secretos): `BIBLIOTECA_ALMACENAMIENTO=gcs`,
   `BIBLIOTECA_GCS_BUCKET` y `BIBLIOTECA_GCS_CREDENCIALES` con el JSON (o su base64). En Cloud
   Run la llave es opcional: si la cuenta de servicio del servicio tiene el rol del paso 3 sobre
   el bucket, se deja vacía. En Render, otra opción es subir la llave como _Secret File_ y
   definir `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/<archivo>.json`.

Con gcloud, los pasos 1 a 4:

```
gcloud storage buckets create gs://<bucket> --location=us-east1 --uniform-bucket-level-access --public-access-prevention
gcloud iam service-accounts create biblioteca-api --display-name="Biblioteca Legal (API)"
gcloud storage buckets add-iam-policy-binding gs://<bucket> --member=serviceAccount:biblioteca-api@<proyecto>.iam.gserviceaccount.com --role=roles/storage.objectAdmin
gcloud iam service-accounts keys create llave-biblioteca.json --iam-account=biblioteca-api@<proyecto>.iam.gserviceaccount.com
```

**No crear regla de ciclo de vida para `ocultos/`.** El borrado lo hace la tarea diaria del API,
que deja el registro en el historial y marca el documento para que no se ofrezca restaurarlo. Si
el bucket borrara por su cuenta, el documento quedaría sin PDF y sin rastro de por qué.

Opcional: el _soft delete_ del bucket (7 días por defecto) guarda lo borrado una semana más,
cobrándolo. Sirve como red ante un borrado por error; ponerlo en 0 si no se quiere ese costo.

Si cambia el bucket después de tener documentos, hay que copiar los objetos al nuevo
(`gcloud storage cp -r gs://viejo/* gs://nuevo/`): la base guarda solo las rutas.
