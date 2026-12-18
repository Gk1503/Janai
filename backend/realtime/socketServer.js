// Live updates for the staff app, the admin panel and customers' order pages, over Socket.IO on the
// same port as the API. A connection carries the same JWT as REST calls; the server only ever sends
// "something changed" signals and short feed entries, and every page then re-reads its data through
// the normal REST endpoints, so permission checks and privacy masking stay in one place.
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import User from '../models/User.js';
import { roomsFor, userRoom } from './rooms.js';

let io = null;
let loadAccount = null;

const defaultLoadUser = (id) => User.findById(id).select('role permissions isActive mustChangePassword deletedAt').lean();

export const getRealtime = () => io;

// setTimeout cannot wait longer than this; a 7-day token is far below it.
const MAX_TIMER_MS = 2 ** 31 - 1;

export function attachRealtime(httpServer, { loadUser = defaultLoadUser } = {}) {
  loadAccount = loadUser;
  io = new Server(httpServer, {
    // No cookies are used (the token travels in the handshake), so any origin may connect: the
    // website, the staff app (https://localhost inside its WebView) and a local dev server alike.
    cors: { origin: true },
    serveClient: false,
  });

  io.use(async (socket, next) => {
    const token = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return next(new Error('unauthorized'));
    }
    // Loaded fresh, like every REST request, so a deactivated account cannot connect with an old token.
    const user = await loadAccount(payload.sub).catch(() => null);
    const rooms = roomsFor(user);
    if (!rooms.length) return next(new Error('unauthorized'));
    socket.data.rooms = rooms;
    socket.data.expiresAt = payload.exp ? payload.exp * 1000 : null;
    return next();
  });

  io.on('connection', (socket) => {
    socket.join(socket.data.rooms);
    // A connection never outlives the token it was opened with.
    if (socket.data.expiresAt) {
      const timer = setTimeout(() => socket.disconnect(true), Math.min(Math.max(0, socket.data.expiresAt - Date.now()), MAX_TIMER_MS));
      socket.on('disconnect', () => clearTimeout(timer));
    }
  });
  return io;
}

/**
 * Re-applies an account's current access to its open connections. Call it after the owner changes a
 * staff member's permissions, deactivates them, resets their password or deletes a customer: rooms
 * the account may no longer hear are left at once (or the connection is closed), instead of waiting
 * for it to reconnect. Never throws; access changes must not fail because of a live connection.
 */
export async function resyncUserSockets(userId) {
  if (!io || !userId) return;
  try {
    const sockets = await io.in(userRoom(userId)).fetchSockets();
    if (!sockets.length) return;
    const rooms = roomsFor(await loadAccount(userId));
    for (const socket of sockets) {
      if (!rooms.length) {
        socket.disconnect(true);
        continue;
      }
      for (const room of socket.rooms) if (room !== socket.id && !rooms.includes(room)) socket.leave(room);
      socket.join(rooms);
      // The client re-reads /auth/me, so its screens match the new permissions too.
      socket.emit('session:changed');
    }
  } catch (error) {
    console.warn(`Realtime: could not refresh live connections for an account (${error?.name || 'Error'}).`);
  }
}

// For tests: stop the server and forget it.
export async function __closeRealtimeForTests() {
  if (io) await io.close();
  io = null;
  loadAccount = null;
}
