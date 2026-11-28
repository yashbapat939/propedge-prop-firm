/**
 * crypto-util.js - Cryptographic utilities for PropEdge credentials at rest.
 * Uses AES-256-GCM authenticated encryption.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ALGORITHM = 'aes-256-gcm';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
const KEY_FILE = path.join(DATA_DIR, 'enc-key.txt');

let masterKey = null;

function getMasterKey() {
  if (masterKey) return masterKey;

  let keyHex = process.env.ENCRYPTION_KEY;
  if (!keyHex) {
    if (fs.existsSync(KEY_FILE)) {
      keyHex = fs.readFileSync(KEY_FILE, 'utf8').trim();
    } else {
      keyHex = crypto.randomBytes(32).toString('hex');
      try {
        fs.writeFileSync(KEY_FILE, keyHex, { mode: 0o600 });
      } catch (e) {
        // fallback
      }
    }
  }

  // Ensure key is 32 bytes (256 bits)
  masterKey = crypto.createHash('sha256').update(keyHex).digest();
  return masterKey;
}

/**
 * Encrypts a plaintext string.
 * @param {string} text
 * @returns {string} Colon-delimited: ivHex:authTagHex:cipherHex
 */
function encrypt(text) {
  if (!text) return '';
  const key = getMasterKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(String(text), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypts an encrypted payload.
 * @param {string} cipherPayload
 * @returns {string} Plaintext
 */
function decrypt(cipherPayload) {
  if (!cipherPayload || typeof cipherPayload !== 'string') return '';
  const parts = cipherPayload.split(':');
  if (parts.length !== 3) return '';

  const [ivHex, tagHex, encryptedHex] = parts;
  try {
    const key = getMasterKey();
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    console.error('Decryption failed:', err.message);
    return '';
  }
}

/**
 * Masks a secret string for safe display in UI or logs.
 * e.g. "my_super_secret_token_12345" -> "••••••••2345"
 */
function mask(str) {
  if (!str) return '';
  const s = String(str);
  if (s.length <= 6) return '••••••';
  return '••••••••' + s.slice(-4);
}

module.exports = {
  encrypt,
  decrypt,
  mask
};

