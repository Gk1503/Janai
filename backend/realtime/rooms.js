// Socket.IO room names, and which rooms an account may listen on. Room membership mirrors the REST
// rules in middleware/auth.js, so a live connection never hears about anything its owner could not
// already read through the API.
import { PERMISSION_LIST, permissionsOf } from '../config/permissions.js';

export const OWNER_ROOM = 'owner';
export const userRoom = (id) => `user:${id}`;
export const permissionRoom = (permission) => `perm:${permission}`;

export function roomsFor(user) {
  if (!user?._id || user.isActive === false || user.deletedAt) return [];
  const rooms = [userRoom(user._id)];
  // An account with a forced password change pending can reach only the routes that allow it (the
  // rider's own deliveries, /auth/me), so it hears only what is addressed to it personally.
  if (user.mustChangePassword) return rooms;
  if (user.role === 'admin') return [...rooms, OWNER_ROOM];
  if (user.role === 'staff') return [...rooms, ...[...permissionsOf(user)].map(permissionRoom)];
  return rooms;
}

// The owner hears everything; staff hear events for any permission in `audience` they hold.
export function audienceRooms(audience = []) {
  return [OWNER_ROOM, ...[...new Set(audience)].filter((permission) => PERMISSION_LIST.includes(permission)).map(permissionRoom)];
}
