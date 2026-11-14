// Sondeo de envío de correo: comprueba la configuración SMTP del API tal cual la
// lee SmtpMailer (nodemailer con SMTP_URL) sin tocar la base ni exponer secretos.
//
// Uso (desde la raíz del repositorio):
//   SMTP_URL='smtps://usuario:clave@host:465' MAIL_FROM='nucleo@tudominio.mx' \
//     node scripts/probar-correo.mjs --para 'destinatario@ejemplo.mx' [--verificar]
//
// También acepta --url y --de como banderas. El contenido de SMTP_URL y la
// contraseña nunca se imprimen: del servidor solo se muestran host, puerto y
// modo de conexión. Este script no escribe nada en la base ni en tmp/correos.
import { createRequire } from 'node:module';

// Resuelve nodemailer de la misma instalación que usa la API (respeta su campo exports).
const requerir = createRequire(new URL('../apps/api/package.json', import.meta.url));
const nodemailer = requerir('nodemailer');

const argumentos = process.argv.slice(2);
const bandera = (nombre) => {
  const indice = argumentos.indexOf(nombre);
  return indice >= 0 ? argumentos[indice + 1] : undefined;
};
const urlTexto = bandera('--url') ?? process.env.SMTP_URL;
const de = bandera('--de') ?? process.env.MAIL_FROM;
const para = bandera('--para') ?? de;
const soloVerificar = argumentos.includes('--verificar');

if (!urlTexto || !de) {
  console.error(
    'Falta SMTP_URL o MAIL_FROM (por entorno o --url/--de) y --para si el destino es otro.',
  );
  process.exit(1);
}
let url;
try {
  url = new URL(urlTexto);
} catch {
  console.error('SMTP_URL no es una URL válida.');
  process.exit(1);
}
const modo = url.protocol === 'smtps:' ? 'TLS implícito' : 'STARTTLS según nodemailer';
console.log(
  `Servidor: ${url.hostname}:${url.port || (url.protocol === 'smtps:' ? 465 : 587)} (${modo})`,
);
console.log(`Remitente: ${de} | Destinatario: ${para ?? '(no definido)'}`);
if (url.username) console.log('Usuario: configurado (no se muestra)');
if (!url.username)
  console.log(
    'Usuario: NO presente en la URL (el servidor exigirá autenticación anónima o rechazará)',
  );

const transporte = nodemailer.createTransport(urlTexto);

try {
  await transporte.verify();
  console.log('VERIFICACION: conexión y autenticación correctas.');
} catch (error) {
  console.log(
    `VERIFICACION falló: code=${error.code ?? '(sin código)'} responseCode=${error.responseCode ?? '-'} comando=${error.command ?? '-'}`,
  );
  console.log(`Mensaje del servidor: ${String(error.response ?? error.message).slice(0, 300)}`);
  process.exit(1);
}

if (soloVerificar) {
  console.log('Solo verificación solicitada; no se envía mensaje.');
  process.exit(0);
}

try {
  const respuesta = await transporte.sendMail({
    from: de,
    to: para,
    subject: 'Prueba de envío de Núcleo',
    text: 'Mensaje sintético del sondeo de correo. Si lo lees, el envío SMTP del API funciona.',
  });
  console.log(`ENVIO aceptado por el servidor: messageId=${respuesta.messageId ?? '(sin id)'}`);
  console.log(
    `Respuesta del servidor: ${String(respuesta.response ?? '(sin respuesta)').slice(0, 300)}`,
  );
  console.log(
    'Nota: un envío aceptado no garantiza la entrega final; revisa la bandeja y el spam,',
  );
  console.log('y comprueba SPF/DKIM/DMARC del dominio de MAIL_FROM si no llega.');
} catch (error) {
  console.log(
    `ENVIO falló: code=${error.code ?? '(sin código)'} responseCode=${error.responseCode ?? '-'} comando=${error.command ?? '-'}`,
  );
  console.log(`Mensaje del servidor: ${String(error.response ?? error.message).slice(0, 400)}`);
  process.exit(1);
}
