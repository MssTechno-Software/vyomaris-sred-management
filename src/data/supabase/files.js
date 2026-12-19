/** Private storage. Every path is checked by the storage policies in supabase/migrations. */
import { fileExtension } from '@/lib/format';
import { ERROR_CODE, ServiceError } from '@/lib/result';
import { requireClient } from './client';

const bucket = () => requireClient().storage.from('documents');

/**
 * The type comes from the extension, never from the uploader. Otherwise someone could label a web page as any
 * type they like, and opening its preview would run it with the viewer's session.
 */
const TYPES = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  ...Object.fromEntries(['txt', 'md', 'log', 'csv', 'json', 'xml', 'yml', 'yaml', 'sql'].map((extension) => [extension, 'text/plain'])),
};
const typeOf = (fileName) => TYPES[fileExtension(fileName)] ?? 'application/octet-stream';

/** Stores the file, then registers it. A file that cannot be registered is removed again. */
export async function storeFile(entityType, entityId, file, register) {
  const key = `${entityType}/${entityId}/${crypto.randomUUID()}`;
  const { error } = await bucket().upload(key, file, { contentType: typeOf(file.name), upsert: false });
  if (error) {
    const status = Number(error.statusCode ?? error.status);
    if (status === 413) throw new ServiceError(ERROR_CODE.VALIDATION, `${file.name} is larger than this project allows.`);
    if (status === 400 || status === 403) throw new ServiceError(ERROR_CODE.FORBIDDEN, 'You do not have permission to upload here.');
    throw new ServiceError(ERROR_CODE.NETWORK, `${file.name} could not be uploaded. Check your connection.`);
  }
  try {
    return await register(key);
  } catch (problem) {
    await removeFiles([key]);
    throw problem;
  }
}

/** @returns {Promise<Blob>} */
export async function readFile(version) {
  const { data, error } = await bucket().download(version.storageKey);
  if (error) throw new ServiceError(ERROR_CODE.NOT_FOUND, `${version.fileName} could not be opened.`);
  return new Blob([data], { type: typeOf(version.fileName) });
}

/** The records are already gone, so a failure here only leaves an unreachable file. `deleted_files` still lists it. */
export async function removeFiles(keys) {
  if (!keys?.length) return;
  const { error } = await bucket().remove(keys);
  if (error) console.warn('Some deleted files are still in storage.');
}
