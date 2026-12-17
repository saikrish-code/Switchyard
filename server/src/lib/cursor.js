import mongoose from 'mongoose';

// A cursor is the id of the last event on the previous page, wrapped so clients treat it as opaque
// and cannot be tempted to build their own (SPEC section 4).

export function encodeCursor(id) {
  return Buffer.from(String(id), 'utf8').toString('base64url');
}

/** @returns {string | null} the id, or null when the cursor is not one we issued */
export function decodeCursor(cursor) {
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  return /^[0-9a-f]{24}$/.test(id) && mongoose.isValidObjectId(id) ? id : null;
}
