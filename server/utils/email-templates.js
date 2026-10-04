// Each template returns { subject, text, html } for sendEmail. Add new templates here.

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout(title, bodyHtml) {
  return `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#203147">
  <h2 style="color:#182b43;margin-bottom:16px">${escapeHtml(title)}</h2>
  ${bodyHtml}
  <p style="color:#626f7c;font-size:12px;margin-top:32px">Diwan, GUC scheduling and advising. This is an automated message; please do not reply.</p>
</div>`;
}

export function passwordResetOtpEmail({ fullName, code, minutes }) {
  const subject = 'Your Diwan password reset code';
  const text = `Hello ${fullName},

Your password reset code is: ${code}

It expires in ${minutes} minutes and can be used once. If you did not request a password reset, ignore this email; your password will not change.`;
  const html = layout(
    'Password reset code',
    `<p>Hello ${escapeHtml(fullName)},</p>
  <p>Use this code to reset your Diwan password:</p>
  <p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#16686e">${escapeHtml(code)}</p>
  <p>It expires in ${minutes} minutes and can be used once.</p>
  <p>If you did not request a password reset, ignore this email; your password will not change.</p>`,
  );
  return { subject, text, html };
}

export function passwordChangedEmail({ fullName }) {
  const subject = 'Your Diwan password was changed';
  const text = `Hello ${fullName},

Your Diwan password was just changed and you were logged out on all devices. If this was not you, contact the administration immediately.`;
  const html = layout(
    'Password changed',
    `<p>Hello ${escapeHtml(fullName)},</p>
  <p>Your Diwan password was just changed and you were logged out on all devices.</p>
  <p>If this was not you, contact the administration immediately.</p>`,
  );
  return { subject, text, html };
}

export function advisorAddedEmail({ fullName, coordinatorName }) {
  const subject = 'You have been added to the Diwan advising system';
  const text = `Hello ${fullName},

${coordinatorName} has added you to the Diwan advising system. You can now log in to view advising students and work on their schedules.`;
  const html = layout(
    'Added to the advising system',
    `<p>Hello ${escapeHtml(fullName)},</p>
  <p>${escapeHtml(coordinatorName)} has added you to the Diwan advising system.</p>
  <p>You can now log in to view advising students and work on their schedules.</p>`,
  );
  return { subject, text, html };
}

export function advisorRemovedEmail({ fullName, coordinatorName }) {
  const subject = 'You have been removed from the Diwan advising system';
  const text = `Hello ${fullName},

${coordinatorName} has removed you from the Diwan advising system. You can no longer act as an advisor. Your account and your previous advising actions are kept.`;
  const html = layout(
    'Removed from the advising system',
    `<p>Hello ${escapeHtml(fullName)},</p>
  <p>${escapeHtml(coordinatorName)} has removed you from the Diwan advising system, so you can no longer act as an advisor.</p>
  <p>Your account and your previous advising actions are kept.</p>`,
  );
  return { subject, text, html };
}
