const CONNECTED = 1; // mongoose Connection.readyState value for "connected"

/** True when MongoDB answers a ping. Never throws: callers use it for health reporting. */
export async function isDbUp(connection) {
  if (connection.readyState !== CONNECTED) return false;
  try {
    await connection.db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}
