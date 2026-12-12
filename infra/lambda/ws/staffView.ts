/**
 * Vista de un reporte para el panel de autoridades por WebSocket.
 * No incluye claves de S3 ni el hash de la foto; solo si hay foto, para que el cliente
 * pida la URL firmada por la API.
 */
type Rec = Record<string, unknown>;

export function toStaffReport(item: Rec): Rec {
  const { photoKey, publicPhotoKey, photoCheck, authorId: _author, ...rest } = item;
  const pc = photoCheck as Rec | undefined;
  return {
    ...rest,
    hasPhoto: typeof publicPhotoKey === 'string' || typeof photoKey === 'string',
    photoCheck: pc ? { status: pc.status, reasons: pc.reasons, takenAt: pc.takenAt ?? null, metaSource: pc.metaSource } : null,
    photoUrl: null,
  };
}
