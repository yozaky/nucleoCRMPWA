interface FetcherActivo {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  ASSETS: FetcherActivo;
}

const DESTINO_API = 'https://nucleocrmpwa.onrender.com';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const urlDestino = new URL(url.pathname + url.search, DESTINO_API);
      const cabeceras = new Headers(request.headers);
      cabeceras.set('X-Forwarded-Host', url.host);
      cabeceras.set('X-Forwarded-Proto', url.protocol.replace(':', ''));

      return fetch(urlDestino.toString(), {
        method: request.method,
        headers: cabeceras,
        body: request.body,
        redirect: 'manual',
      });
    }

    return env.ASSETS.fetch(request);
  },
};
