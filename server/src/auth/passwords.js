import argon2 from 'argon2';

export const passwordHashOptions = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
});

let dummyHashPromise;

export async function hashPassword(password) {
  return argon2.hash(password, passwordHashOptions);
}

export async function verifyPassword(passwordHash, password) {
  const hash = passwordHash || (await (dummyHashPromise ||= hashPassword('MediSeek fixed-time invalid account sentinel')));
  try {
    const matches = await argon2.verify(hash, password);
    return Boolean(passwordHash) && matches;
  } catch (error) {
    if (passwordHash) throw error;
    return false;
  }
}
