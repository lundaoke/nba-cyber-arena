import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
export const randomUUID=()=>globalThis.crypto.randomUUID();
export function randomBytes(count){
  const bytes=crypto.getRandomValues(new Uint8Array(count));
  return {readUInt32LE:(offset=0)=>new DataView(bytes.buffer).getUint32(offset,true)};
}
// Existing custom-player IDs use the SHA-256 digest of a UTF-8 JSON string.
export function createHash(algorithm){
  if(algorithm!=='sha256')throw Error('Unsupported digest type');
  const state=sha256.create();
  return {
    update(text){state.update(new TextEncoder().encode(text));return this},
    digest(format){if(format!=='hex')throw Error('Hex digest required');return bytesToHex(state.digest())}
  };
}
