export async function uploadImageFile(
  file: File,
  apiFetch: <T>(url: string, options?: RequestInit) => Promise<T>,
): Promise<string> {
  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
  if (!validTypes.includes(file.type.toLowerCase())) {
    throw new Error('Formato no válido. Selecciona una imagen PNG, JPG, WEBP o GIF.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('La imagen supera el máximo permitido de 10 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer el archivo seleccionado.'));
      }
    };
    reader.onerror = () => reject(new Error('Error leyendo la imagen desde tu equipo.'));
    reader.readAsDataURL(file);
  });

  const res = await apiFetch<{ url: string }>('/api/uploads/image', {
    method: 'POST',
    body: JSON.stringify({ dataUrl, filename: file.name }),
  });
  return res.url;
}
