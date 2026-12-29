import nodemailer from 'nodemailer';

const requiredMailSettings = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'PASSWORD_RESET_URL'];

export function getMailConfiguration(env = process.env) {
  const missing = requiredMailSettings.filter((key) => typeof env[key] !== 'string' || env[key].trim() === '');
  if (missing.length) {
    throw Object.assign(new Error('Password recovery email is not configured.'), {
      code: 'EMAIL_DELIVERY_NOT_CONFIGURED',
    });
  }

  const port = Number(env.SMTP_PORT);
  const secureValue = (env.SMTP_SECURE || 'false').toLowerCase();
  let resetUrl;
  try { resetUrl = new URL(env.PASSWORD_RESET_URL); }
  catch {
    throw Object.assign(new Error('Password recovery email configuration is invalid.'), {
      code: 'EMAIL_CONFIGURATION_INVALID',
    });
  }

  const valid = Number.isInteger(port) && port >= 1 && port <= 65535
    && !/[\s\r\n]/.test(env.SMTP_HOST)
    && ['true', 'false'].includes(secureValue)
    && ['http:', 'https:'].includes(resetUrl.protocol)
    && !resetUrl.username && !resetUrl.password
    && !/[\r\n]/.test(env.MAIL_FROM)
    && (env.NODE_ENV !== 'production' || resetUrl.protocol === 'https:');

  if (!valid) {
    throw Object.assign(new Error('Password recovery email configuration is invalid.'), {
      code: 'EMAIL_CONFIGURATION_INVALID',
    });
  }

  return {
    host: env.SMTP_HOST.trim(),
    port,
    secure: secureValue === 'true',
    user: env.SMTP_USER,
    password: env.SMTP_PASS,
    from: env.MAIL_FROM,
    resetUrl,
  };
}

// This is called only by password setup/reset request handling, never by app startup,
// registration, or login.
export function isMailConfigured(env = process.env) {
  try {
    getMailConfiguration(env);
    return true;
  } catch {
    return false;
  }
}

export async function sendPasswordResetEmail(
  { email, token },
  env = process.env,
  { createTransport = nodemailer.createTransport } = {},
) {
  const config = getMailConfiguration(env);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) {
    throw Object.assign(new Error('Password recovery token is invalid.'), { code: 'RESET_TOKEN_INVALID' });
  }

  config.resetUrl.searchParams.set('token', token);
  const transporter = createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
    auth: { user: config.user, pass: config.password },
  });

  await transporter.sendMail({
    from: config.from,
    to: email,
    subject: 'Set or reset your MediSeek password',
    text: `Use this one-time link to set or reset your MediSeek password. It expires in 30 minutes.\n\n${config.resetUrl}\n\nIf you did not request this, you can ignore this email.`,
  });
}
