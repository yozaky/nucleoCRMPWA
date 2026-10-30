// La PWA usa el mismo origen. El empaquetado Android sustituye este archivo.
globalThis.NUCLEO_CONFIG =
  globalThis.NUCLEO_CONFIG ?? Object.freeze({ apiOrigin: '', fcm: false, googleClientId: '' });
