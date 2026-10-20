export const MAX_IMAGEN_BYTES = 150 * 1024;
/** Canvas recodifica píxeles, sin copiar metadatos; mantiene orientación y proporción. */
export async function comprimirImagen(archivo: File): Promise<File> {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type) ||
    archivo.size === 0 ||
    archivo.size > 20 * 1024 * 1024
  )
    throw new Error('Elige una imagen JPEG, PNG o WebP de hasta 20 MB.');
  let imagen: ImageBitmap;
  try {
    imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('No se pudo leer la imagen. Prueba con otro archivo JPEG, PNG o WebP.');
  }
  const canvas = document.createElement('canvas');
  try {
    if (!imagen.width || !imagen.height || imagen.width * imagen.height > 40_000_000)
      throw new Error('Elige una imagen de hasta 40 megapíxeles.');
    const contexto = canvas.getContext('2d');
    if (!contexto)
      throw new Error('Este dispositivo no pudo preparar la imagen. Prueba con otro navegador.');
    let escala = Math.min(1, 1024 / Math.max(imagen.width, imagen.height));
    for (let paso = 0; paso < 12; paso++) {
      canvas.width = Math.max(1, Math.round(imagen.width * escala));
      canvas.height = Math.max(1, Math.round(imagen.height * escala));
      // Fondo del archivo JPEG, independiente del tema de la interfaz.
      contexto.fillStyle = 'white';
      contexto.fillRect(0, 0, canvas.width, canvas.height);
      contexto.drawImage(imagen, 0, 0, canvas.width, canvas.height);
      const calidad = Math.max(0.45, 0.85 - (paso % 4) * 0.12);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', calidad),
      );
      if (blob && blob.type === 'image/jpeg' && blob.size <= MAX_IMAGEN_BYTES)
        return new File([blob], 'producto.jpg', { type: 'image/jpeg' });
      if (paso % 4 === 3) escala *= 0.7;
    }
    throw new Error('No se pudo reducir la imagen a 150 KB. Prueba con otra foto.');
  } finally {
    imagen.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
