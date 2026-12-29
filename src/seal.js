// Seals: who really wrote an entry. Meko keeps the words, but any program with Meko's token can write
// under any name there. So a sentence counts only when it carries the person's own seal.
// The person's key is locked with a passphrase that agents never see.
import { createHash, createPublicKey, createPrivateKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const hash = (text) => createHash('sha256').update(text).digest('hex');

export function createKeys(dir, person, passphrase) {
  if (existsSync(join(dir, 'people.json'))) throw new Error(`There are already keys in ${dir}`);
  if (!passphrase || passphrase.length < 6) throw new Error('Choose a passphrase of 6 characters or more.');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const make = (file, options) => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    writeFileSync(join(dir, file), privateKey.export({ type: 'pkcs8', format: 'pem', ...options }), { mode: 0o600 });
    return publicKey.export({ type: 'spki', format: 'pem' });
  };
  const people = {
    person,
    keys: { [person]: make('voice.key', { cipher: 'aes-256-cbc', passphrase }), judge: make('judge.key', {}) },
  };
  writeFileSync(join(dir, 'people.json'), JSON.stringify(people, null, 2));
  return people;
}

export const loadPeople = (dir) => JSON.parse(readFileSync(join(dir, 'people.json'), 'utf8'));

export function loadKey(dir, who, passphrase) {
  const pem = readFileSync(join(dir, who === 'judge' ? 'judge.key' : 'voice.key'), 'utf8');
  try {
    return createPrivateKey({ key: pem, passphrase });
  } catch {
    throw new Error('Wrong passphrase. Only the person can speak here.');
  }
}

export const seal = (text, key) => sign(null, Buffer.from(text), key).toString('base64');
export const sealed = (text, signature, pem) => {
  try { return verify(null, Buffer.from(text), createPublicKey(pem), Buffer.from(signature, 'base64')); } catch { return false; }
};
