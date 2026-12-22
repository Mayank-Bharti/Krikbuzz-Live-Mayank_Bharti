const argon2 = require("argon2");

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // ~19 MiB
  timeCost: 2,
  parallelism: 1,
};

function getPepperBuffer() {
  const pepper = process.env.PASSWORD_PEPPER;
  if (!pepper) {
    throw new Error("PASSWORD_PEPPER environment variable is not set");
  }
  return Buffer.from(pepper, "utf8");
}

async function hashPassword(plainPassword) {
  return argon2.hash(plainPassword, {
    ...ARGON2_OPTIONS,
    secret: getPepperBuffer(),
  });
}

async function verifyPassword(storedHash, plainPassword) {
  return argon2.verify(storedHash, plainPassword, {
    secret: getPepperBuffer(),
  });
}

module.exports = { hashPassword, verifyPassword };
