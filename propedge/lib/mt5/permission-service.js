/**
 * permission-service.js - AccountPermissionService
 * Enforces strict role-based and ownership authorization for trading accounts and MT5 config.
 */

function isAdmin(user) {
  return !!(user && user.role === 'admin');
}

function canAccessAccount(user, account) {
  if (!user || !account) return false;
  if (isAdmin(user)) return true;
  return Number(account.user_id) === Number(user.id);
}

function canAccessIntegrationAdmin(user) {
  return isAdmin(user);
}

module.exports = {
  isAdmin,
  canAccessAccount,
  canAccessIntegrationAdmin
};
