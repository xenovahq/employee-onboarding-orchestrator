/**
 * Email module — uses Resend SDK if RESEND_API_KEY is set,
 * otherwise logs the full payload to stdout (test/sandbox mode).
 */

let resendClient = null;

try {
  const { Resend } = require('resend');
  if (process.env.RESEND_API_KEY) {
    resendClient = new Resend(process.env.RESEND_API_KEY);
    console.log('[EMAIL] Resend client initialised — emails will be delivered.');
  } else {
    console.log('[EMAIL] No RESEND_API_KEY found — running in test/log mode.');
  }
} catch (_) {
  console.log('[EMAIL] Resend SDK unavailable — running in test/log mode.');
}

async function send({ to, subject, html, from = 'onboarding@company.internal' }) {
  const payload = { from, to, subject, html };

  if (resendClient) {
    try {
      const { data, error } = await resendClient.emails.send(payload);
      if (error) throw new Error(error.message);
      console.log(`[EMAIL SENT] id=${data.id} to=${to} subject="${subject}"`);
      return data;
    } catch (err) {
      console.warn(`[EMAIL ERROR] ${err.message} — falling back to log mode`);
    }
  }

  // Test / sandbox mode: log envelope only (no body — avoids PII in logs)
  console.log('\n[EMAIL LOG — TEST MODE] ─────────────────────────────────');
  console.log(`  To:      ${payload.to}`);
  console.log(`  From:    ${payload.from}`);
  console.log(`  Subject: ${payload.subject}`);
  console.log('─────────────────────────────────────────────────────────\n');
  return { id: `test-${Date.now()}` };
}

// ── Specific email templates ──────────────────────────────────────────────────

function fmtLong(dateStr) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
}

async function sendWelcomeEmail(hire) {
  return send({
    to:      hire.email,
    subject: `Welcome to the team, ${hire.name}!`,
    html: `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
  <div style="background:#1B3C53;padding:36px 40px;">
    <h1 style="color:#fff;margin:0;font-size:28px;letter-spacing:-0.5px">Welcome aboard! 🎉</h1>
  </div>
  <div style="padding:32px 40px;">
    <p style="font-size:16px;line-height:1.6">Hi <strong>${hire.name}</strong>,</p>
    <p style="font-size:16px;line-height:1.6">
      We're thrilled to have you join us as <strong>${hire.role}</strong>
      in the <strong>${hire.department}</strong> team.
    </p>
    <p style="font-size:16px;line-height:1.6">
      Your first day is <strong>${fmtLong(hire.start_date)}</strong>.
      Your manager <strong>${hire.manager_name}</strong> will reach out soon.
    </p>
    <p style="font-size:16px;line-height:1.6">
      You'll receive a personal onboarding link before your start date with
      your checklist and everything you need to hit the ground running.
    </p>
    <p style="margin-top:32px;color:#6B7280;font-size:14px">See you soon — HR Team</p>
  </div>
</div>`,
  });
}

async function sendManagerNotification(hire) {
  return send({
    to:      hire.manager_email,
    subject: `New hire onboarding started: ${hire.name} — ${fmtLong(hire.start_date)}`,
    html: `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
  <div style="background:#1B3C53;padding:36px 40px;">
    <h1 style="color:#fff;margin:0;font-size:24px">New Hire Onboarding Started</h1>
  </div>
  <div style="padding:32px 40px;">
    <p style="font-size:16px;line-height:1.6">Hi <strong>${hire.manager_name}</strong>,</p>
    <p style="font-size:16px;line-height:1.6">
      An onboarding record has been created for your new team member:
    </p>
    <table style="border-collapse:collapse;width:100%;margin:16px 0">
      <tr><td style="padding:8px 12px;background:#f5f5f5;border-radius:4px 0 0 4px;font-weight:600;width:120px">Name</td><td style="padding:8px 12px;background:#f9f9f9">${hire.name}</td></tr>
      <tr><td style="padding:8px 12px;font-weight:600">Role</td><td style="padding:8px 12px">${hire.role}</td></tr>
      <tr><td style="padding:8px 12px;background:#f5f5f5;font-weight:600">Department</td><td style="padding:8px 12px;background:#f9f9f9">${hire.department}</td></tr>
      <tr><td style="padding:8px 12px;font-weight:600">Start Date</td><td style="padding:8px 12px">${fmtLong(hire.start_date)}</td></tr>
    </table>
    <p style="font-size:15px;line-height:1.6;background:#FFF7ED;border-left:3px solid #FF6233;padding:12px 16px;border-radius:0 6px 6px 0">
      <strong>Your task:</strong> Schedule a 1:1 meeting with ${hire.name} by Day 1.
    </p>
    <p style="margin-top:24px;color:#6B7280;font-size:14px">— HR Onboarding System</p>
  </div>
</div>`,
  });
}

async function sendReminderEmail({ hire_name, hire_email, tasks }) {
  const taskRows = tasks.map(t =>
    `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #E5E7EB">${t.title}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #E5E7EB">${t.assigned_to}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #E5E7EB;color:#EF4444;font-weight:600">${t.due_date}</td>
    </tr>`
  ).join('');

  return send({
    to:      hire_email,
    subject: `Action needed: ${tasks.length} overdue onboarding task${tasks.length !== 1 ? 's' : ''}`,
    html: `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
  <div style="background:#1B3C53;padding:28px 40px;">
    <h1 style="color:#fff;margin:0;font-size:22px">Onboarding Reminder</h1>
  </div>
  <div style="padding:32px 40px;">
    <p style="font-size:16px;line-height:1.6">Hi <strong>${hire_name}</strong>,</p>
    <p style="font-size:16px;line-height:1.6">
      You have <strong>${tasks.length} overdue onboarding task${tasks.length !== 1 ? 's' : ''}</strong>
      that need your attention:
    </p>
    <table style="border-collapse:collapse;width:100%;margin:16px 0">
      <thead>
        <tr style="background:#f5f5f5">
          <th style="padding:10px 12px;text-align:left;font-size:13px">Task</th>
          <th style="padding:10px 12px;text-align:left;font-size:13px">Assigned To</th>
          <th style="padding:10px 12px;text-align:left;font-size:13px">Due Date</th>
        </tr>
      </thead>
      <tbody>${taskRows}</tbody>
    </table>
    <p style="margin-top:24px;color:#6B7280;font-size:14px">
      Please log in to your onboarding portal to complete these items.
    </p>
  </div>
</div>`,
  });
}

async function sendDeptPortalEmail({ to, hireName, dept, portalUrl }) {
  const deptLabel = { IT: 'IT Department', Manager: 'Manager', HR: 'HR' }[dept] || dept;
  const deptIcon  = { IT: '💻', Manager: '👔', HR: '👥' }[dept] || '📋';

  return send({
    to,
    subject: `Action needed: Onboarding tasks for ${hireName} (${deptLabel})`,
    html: `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
  <div style="background:#1B3C53;padding:32px 40px;">
    <h1 style="color:#fff;margin:0;font-size:22px">${deptIcon} Onboarding Task Request</h1>
  </div>
  <div style="padding:32px 40px;">
    <p style="font-size:16px;line-height:1.6">Hi,</p>
    <p style="font-size:16px;line-height:1.6">
      HR has assigned you onboarding tasks for <strong>${hireName}</strong>.
      Please use the link below to view and check off your assigned tasks as you complete them.
    </p>
    <div style="margin:28px 0;text-align:center">
      <a href="${portalUrl}"
         style="background:#FF6233;color:white;padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;text-decoration:none;display:inline-block">
        Open Your Task Portal →
      </a>
    </div>
    <p style="font-size:13px;color:#6B7280;border-top:1px solid #E5E7EB;padding-top:16px;margin-top:8px">
      Or copy this link: ${portalUrl}
    </p>
  </div>
</div>`,
  });
}

module.exports = { sendWelcomeEmail, sendManagerNotification, sendReminderEmail, sendDeptPortalEmail };
