import { NotFoundException } from '@nestjs/common';
import { Storage } from '@google-cloud/storage';
import { generateKeyPairSync } from 'crypto';
import { Readable } from 'stream';
import { AlmacenamientoGcs, configGcsDelEntorno } from './almacenamiento-gcs';

/** Bucket en memoria con la parte de la API de @google-cloud/storage que usa la clase. */
function bucketFalso() {
  const objetos = new Map<string, { datos: Buffer; tipo: string; cache?: string }>();
  const noExiste = () => Object.assign(new Error('No such object'), { code: 404 });
  const file = (nombre: string) => ({
    nombre,
    save: (datos: Buffer, op: { contentType: string; metadata: { cacheControl: string } }) => {
      objetos.set(nombre, { datos, tipo: op.contentType, cache: op.metadata.cacheControl });
      return Promise.resolve();
    },
    copy: (destino: { nombre: string }) => {
      const o = objetos.get(nombre);
      if (!o) return Promise.reject(noExiste());
      objetos.set(destino.nombre, { ...o });
      return Promise.resolve();
    },
    delete: (op: { ignoreNotFound: boolean }) => {
      if (!objetos.delete(nombre) && !op.ignoreNotFound) return Promise.reject(noExiste());
      return Promise.resolve();
    },
    getMetadata: () => {
      const o = objetos.get(nombre);
      return o ? Promise.resolve([{ size: String(o.datos.length) }]) : Promise.reject(noExiste());
    },
    createReadStream: () => Readable.from([objetos.get(nombre)!.datos]),
  });
  const bucket = { file, exists: () => Promise.resolve([true]) };
  return { objetos, storage: { bucket: () => bucket } as unknown as Storage };
}

async function texto(flujo: Readable) {
  const partes: Buffer[] = [];
  for await (const parte of flujo) partes.push(parte as Buffer);
  return Buffer.concat(partes).toString();
}

describe('AlmacenamientoGcs', () => {
  it('sube, copia entre carpetas, lee y borra bajo el prefijo', async () => {
    const { objetos, storage } = bucketFalso();
    const gcs = new AlmacenamientoGcs({ bucket: 'b', prefijo: 'staging' }, storage);

    await gcs.subir('pendiente/d1/principal-1.pdf', Buffer.from('%PDF-1'), 'application/pdf');
    expect(objetos.get('staging/pendiente/d1/principal-1.pdf')).toMatchObject({
      tipo: 'application/pdf',
      cache: 'private, max-age=0, no-store',
    });

    await gcs.copiar('pendiente/d1/principal-1.pdf', 'legislacion/d1/principal-1.pdf');
    await gcs.borrar('pendiente/d1/principal-1.pdf');
    expect([...objetos.keys()]).toEqual(['staging/legislacion/d1/principal-1.pdf']);

    const { flujo, tamano } = await gcs.leer('legislacion/d1/principal-1.pdf');
    expect(tamano).toBe(6);
    expect(await texto(flujo)).toBe('%PDF-1');

    await expect(gcs.borrar('no/existe.pdf')).resolves.toBeUndefined();
    await expect(gcs.leer('no/existe.pdf')).rejects.toBeInstanceOf(NotFoundException);
    await expect(gcs.copiar('no/existe.pdf', 'x/y.pdf')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza rutas con «..» o vacías', async () => {
    const gcs = new AlmacenamientoGcs({ bucket: 'b', prefijo: '' }, bucketFalso().storage);
    await expect(gcs.borrar('ocultos/../legislacion/x.pdf')).rejects.toThrow('Ruta inválida');
    await expect(gcs.borrar('ocultos//x.pdf')).rejects.toThrow('Ruta inválida');
  });

  it('firma enlaces V4 de lectura con el nombre y el modo (ver o descargar)', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const credenciales = {
      client_email: 'biblioteca@proyecto.iam.gserviceaccount.com',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    };
    const gcs = new AlmacenamientoGcs({ bucket: 'mi-bucket', prefijo: 'produccion', credenciales });

    const ver = new URL(
      await gcs.urlFirmada('legislacion/d1/principal-1.pdf', {
        descarga: false,
        nombre: 'Gaceta 6.154.pdf',
        minutos: 10,
      }),
    );
    expect(ver.hostname).toBe('storage.googleapis.com');
    expect(ver.pathname).toBe('/mi-bucket/produccion/legislacion/d1/principal-1.pdf');
    expect(ver.searchParams.get('X-Goog-Algorithm')).toBe('GOOG4-RSA-SHA256');
    expect(ver.searchParams.get('X-Goog-Expires')).toBe('600');
    expect(ver.searchParams.get('response-content-disposition')).toMatch(/^inline; filename=/);
    expect(ver.searchParams.get('response-content-type')).toBe('application/pdf');

    const descargar = new URL(
      await gcs.urlFirmada('legislacion/d1/principal-1.pdf', {
        descarga: true,
        nombre: 'Gaceta 6.154.pdf',
        minutos: 10,
      }),
    );
    expect(descargar.searchParams.get('response-content-disposition')).toMatch(/^attachment;/);
  });
});

describe('configGcsDelEntorno', () => {
  const llave = { client_email: 'a@b.iam.gserviceaccount.com', private_key: 'L1\\nL2' };

  it('exige el bucket', () => {
    expect(() => configGcsDelEntorno({})).toThrow('BIBLIOTECA_GCS_BUCKET');
  });

  it('acepta la llave en JSON o en base64 y repara los «\\n» literales', () => {
    const json = JSON.stringify(llave);
    for (const valor of [json, Buffer.from(json).toString('base64')]) {
      const c = configGcsDelEntorno({
        BIBLIOTECA_GCS_BUCKET: ' b ',
        BIBLIOTECA_GCS_PREFIJO: '/produccion/',
        BIBLIOTECA_GCS_CREDENCIALES: valor,
      });
      expect(c).toEqual({
        bucket: 'b',
        prefijo: 'produccion',
        credenciales: { ...llave, private_key: 'L1\nL2' },
      });
    }
  });

  it('sin llave usa las credenciales por defecto; una llave rota detiene el arranque', () => {
    expect(configGcsDelEntorno({ BIBLIOTECA_GCS_BUCKET: 'b' })).toEqual({
      bucket: 'b',
      prefijo: '',
    });
    expect(() =>
      configGcsDelEntorno({ BIBLIOTECA_GCS_BUCKET: 'b', BIBLIOTECA_GCS_CREDENCIALES: '{malo' }),
    ).toThrow('JSON válido');
    expect(() =>
      configGcsDelEntorno({ BIBLIOTECA_GCS_BUCKET: 'b', BIBLIOTECA_GCS_CREDENCIALES: '{"a":1}' }),
    ).toThrow('client_email');
  });
});
