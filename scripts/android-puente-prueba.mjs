import assert from 'node:assert/strict';
/** Puente sintético: almacenes solo en memoria de la prueba y ningún servicio externo.
 * @param {Awaited<ReturnType<import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p
 * @param {{permiso?: NotificationPermission, fcm?: boolean}} opciones
 */
export async function simularAndroid(p, opciones = {}) {
  const cookie = (await p.contexto.cookies(p.base + '/api/v1/auth')).find(
    (c) => c.name === 'nucleo_refresh',
  );
  assert.ok(cookie);
  const almacen = new Map([['seguro:nucleo_sesion_refresh', JSON.stringify(cookie.value)]]);
  await p.contexto.exposeBinding('__nuAlmacenPrueba', (_fuente, accion, clave, valor) => {
    assert.equal(typeof clave, 'string');
    if (accion === 'get') return almacen.get(clave) ?? null;
    if (accion === 'set') {
      assert.equal(typeof valor, 'string');
      almacen.set(clave, valor);
      return null;
    }
    if (accion === 'remove') {
      almacen.delete(clave);
      return null;
    }
    throw new Error('Operación sintética no prevista.');
  });
  await p.contexto.route(p.base + '/**', async (ruta) => {
    if (ruta.request().resourceType() !== 'document') return ruta.continue();
    const respuesta = await ruta.fetch();
    const headers = respuesta.headers();
    headers['content-security-policy'] = (headers['content-security-policy'] ?? '').replace(
      /connect-src [^;]+/,
      "connect-src 'self' https://api.ejemplo.invalid",
    );
    await ruta.fulfill({ response: respuesta, headers });
  });
  await p.contexto.route('**/nu-config.js', (ruta) =>
    ruta.fulfill({
      contentType: 'text/javascript',
      body: `globalThis.NUCLEO_CONFIG = Object.freeze(${JSON.stringify({ apiOrigin: 'https://api.ejemplo.invalid', fcm: opciones.fcm !== false })});`,
    }),
  );
  await p.contexto.route('https://api.ejemplo.invalid/api/v1/**', async (ruta) => {
    const cors = {
      'access-control-allow-origin': p.base,
      'access-control-allow-headers':
        'Authorization,Content-Type,X-Client,X-App-Version,Idempotency-Key',
      'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    };
    if (ruta.request().method() === 'OPTIONS') return ruta.fulfill({ status: 204, headers: cors });
    const headers = { ...ruta.request().headers() };
    delete headers['origin'];
    const respuesta = await ruta.fetch({
      url: p.base + new URL(ruta.request().url()).pathname + new URL(ruta.request().url()).search,
      headers,
    });
    await ruta.fulfill({ response: respuesta, headers: { ...respuesta.headers(), ...cors } });
  });
  await p.contexto.addInitScript(
    ({ permiso }) => {
      const almacen =
        /** @type {(accion:string,clave:string,valor?:string)=>Promise<string|null>} */ (
          Reflect.get(globalThis, '__nuAlmacenPrueba')
        );
      /** @type {Map<string,{plugin:string,evento:string,callback:(datos:unknown)=>void}>} */ const listeners =
        new Map();
      /** @type {Map<string,string>} */ const archivos = new Map();
      const estado = {
        permisos: 0,
        registros: 0,
        retiros: 0,
        compartidos: 0,
        limpiezas: 0,
        estilos: /** @type {unknown[]} */ ([]),
        permiso,
        emitir: (
          /** @type {string} */ plugin,
          /** @type {string} */ evento,
          /** @type {unknown} */ datos,
        ) => {
          for (const l of listeners.values())
            if (l.plugin === plugin && l.evento === evento) l.callback(datos);
        },
      };
      const metodos = {
        SecureStorage: [
          'internalGetItem',
          'internalSetItem',
          'internalRemoveItem',
          'internalClearItemsWithPrefix',
          'internalGetPrefixedKeys',
        ],
        Preferences: ['get', 'set'],
        Network: ['getStatus'],
        App: ['getState', 'getLaunchUrl', 'exitApp'],
        StatusBar: ['setStyle'],
        SplashScreen: ['hide'],
        Filesystem: ['rmdir', 'writeFile', 'deleteFile'],
        Share: ['share'],
        PushNotifications: ['checkPermissions', 'requestPermissions', 'register', 'unregister'],
      };
      Object.assign(globalThis, {
        __nuAndroid: estado,
        androidBridge: {},
        Capacitor: {
          PluginHeaders: Object.entries(metodos).map(([name, metodos]) => ({
            name,
            methods: [...metodos, 'removeListener']
              .map((name) => ({ name, rtype: 'promise' }))
              .concat([{ name: 'addListener', rtype: 'callback' }]),
          })),
          nativeCallback: (
            /** @type {string} */ plugin,
            /** @type {string} */ metodo,
            /** @type {{eventName:string}} */ entrada,
            /** @type {(datos:unknown)=>void} */ callback,
          ) => {
            if (metodo !== 'addListener') throw new Error('Callback no previsto.');
            const id = globalThis.crypto.randomUUID();
            listeners.set(id, { plugin, evento: entrada.eventName, callback });
            return Promise.resolve(id);
          },
          nativePromise: async (
            /** @type {string} */ plugin,
            /** @type {string} */ metodo,
            /** @type {Record<string,string>} */ entrada = {},
          ) => {
            if (metodo === 'removeListener') {
              listeners.delete(entrada['callbackId'] ?? '');
              return {};
            }
            if (plugin === 'SecureStorage') {
              const clave = 'seguro:' + entrada['prefixedKey'];
              if (metodo === 'internalGetItem') return { data: await almacen('get', clave) };
              if (metodo === 'internalSetItem') {
                await almacen('set', clave, entrada['data']);
                return {};
              }
              if (metodo === 'internalRemoveItem') {
                await almacen('remove', clave);
                return { success: true };
              }
              return { keys: [] };
            }
            if (plugin === 'Preferences') {
              const clave = 'preferencia:' + entrada['key'];
              if (metodo === 'get') return { value: await almacen('get', clave) };
              await almacen('set', clave, entrada['value']);
              return {};
            }
            if (plugin === 'Network') return { connected: true, connectionType: 'wifi' };
            if (plugin === 'App') return metodo === 'getState' ? { isActive: true } : {};
            if (plugin === 'StatusBar') {
              estado.estilos.push(entrada['style']);
              return {};
            }
            if (plugin === 'SplashScreen') return {};
            if (plugin === 'Filesystem') {
              if (metodo === 'rmdir') {
                archivos.clear();
                estado.limpiezas++;
                return {};
              }
              if (metodo === 'writeFile') {
                archivos.set(entrada['path'] ?? '', entrada['data'] ?? '');
                return { uri: 'file:///cache/' + entrada['path'] };
              }
              archivos.delete(entrada['path'] ?? '');
              return {};
            }
            if (plugin === 'Share') {
              estado.compartidos++;
              return { activityType: 'app.sintetica' };
            }
            if (plugin === 'PushNotifications') {
              const guardado = await almacen('get', 'sistema:permiso');
              if (guardado === 'granted' || guardado === 'denied') estado.permiso = guardado;
              if (metodo === 'checkPermissions')
                return { receive: estado.permiso === 'default' ? 'prompt' : estado.permiso };
              if (metodo === 'requestPermissions') {
                estado.permisos++;
                if (estado.permiso === 'default') estado.permiso = 'granted';
                await almacen('set', 'sistema:permiso', estado.permiso);
                return { receive: estado.permiso };
              }
              if (metodo === 'register') {
                estado.registros++;
                globalThis.queueMicrotask(() =>
                  estado.emitir(plugin, 'registration', {
                    value: 'fcm-sintetico-de-prueba-1234567890',
                  }),
                );
                return {};
              }
              if (metodo === 'unregister') {
                estado.retiros++;
                return {};
              }
            }
            throw new Error('Método sintético no previsto.');
          },
        },
      });
    },
    { permiso: opciones.permiso ?? 'default' },
  );
}

/** @param {import('@playwright/test').Page} pagina @param {'permisos'|'registros'|'retiros'|'compartidos'|'limpiezas'|'estilos'} campo */
export function estadoAndroid(pagina, campo) {
  return pagina.evaluate((campo) => {
    const estado = /** @type {Record<string,unknown>} */ (Reflect.get(globalThis, '__nuAndroid'));
    return estado[campo];
  }, campo);
}

/** @param {import('@playwright/test').Page} pagina @param {string} plugin @param {string} evento @param {unknown} datos */
export function emitirAndroid(pagina, plugin, evento, datos) {
  return pagina.evaluate(
    ({ plugin, evento, datos }) => {
      const estado = /** @type {{emitir:(plugin:string,evento:string,datos:unknown)=>void}} */ (
        Reflect.get(globalThis, '__nuAndroid')
      );
      estado.emitir(plugin, evento, datos);
    },
    { plugin, evento, datos },
  );
}
