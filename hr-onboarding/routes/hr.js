const express  = require('express');
const router   = express.Router();
const { v4: uuidv4 } = require('uuid');
const db    = require('../database');
const email = require('../email');

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function fmtDate(dateStr) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function fmtDateTime(isoStr) {
  if (!isoStr) return '—';
  return new Date(isoStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function daysLabel(dateStr) {
  const today = new Date(); today.setHours(0,0,0,0);
  const d = new Date(dateStr + 'T00:00:00');
  const diff = Math.round((d - today) / 86400000);
  if (diff === 0)  return 'Today';
  if (diff  > 0)   return `In ${diff} day${diff !== 1 ? 's' : ''}`;
  return `${Math.abs(diff)} day${Math.abs(diff) !== 1 ? 's' : ''} ago`;
}

function effectiveStatus(task) {
  if (task.status === 'complete') return 'complete';
  const today = new Date().toISOString().split('T')[0];
  if (task.due_date < today) return 'overdue';
  return 'not-started';
}

function hireStatus(hire, tasks) {
  if (tasks.every(t => t.status === 'complete')) return 'Complete';
  const today = new Date().toISOString().split('T')[0];
  if (hire.start_date > today) return 'Upcoming';
  return 'In Progress';
}

const statusBadge = {
  'Upcoming':    'badge-upcoming',
  'In Progress': 'badge-in-progress',
  'Complete':    'badge-complete',
};

const taskStatusBadge = {
  'not-started': 'badge-not-started',
  'in-progress': 'badge-in-progress',
  'complete':    'badge-complete',
  'overdue':     'badge-overdue',
};

const taskStatusLabel = {
  'not-started': 'Not Started',
  'in-progress': 'In Progress',
  'complete':    'Complete',
  'overdue':     'Overdue',
};

// ── Shared layout ─────────────────────────────────────────────────────────────

const BASE_CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --navy: #1B3C53;
    --ember: #FF6233;
    --bg: #f5f5f5;
    --white: #ffffff;
    --text: #1a1a1a;
    --muted: #6B7280;
    --border: #E5E7EB;
    --radius: 12px;
    --shadow: 0 1px 3px rgba(0,0,0,.1), 0 1px 2px rgba(0,0,0,.06);
    --shadow-md: 0 4px 16px rgba(0,0,0,.08);
  }
  body {
    font-family: 'Montserrat', sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
  }
  h1, h2, h3, h4, .machina { font-family: 'Neue Machina', 'Montserrat', sans-serif; }

  /* Header */
  .header {
    background: var(--navy);
    padding: 0 40px;
    height: 64px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: sticky;
    top: 0;
    z-index: 100;
  }
  .header-left { display: flex; align-items: center; gap: 20px; }
  .brand {
    font-family: 'Neue Machina', sans-serif;
    font-size: 17px;
    font-weight: 700;
    color: white;
    letter-spacing: -0.5px;
    text-decoration: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .brand-dot { color: var(--ember); }
  .header-divider {
    width: 1px;
    height: 20px;
    background: rgba(255,255,255,.2);
  }
  .header-subtitle {
    color: rgba(255,255,255,.65);
    font-size: 14px;
    font-weight: 500;
  }

  /* Buttons */
  .btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 18px;
    border-radius: 8px;
    font-family: 'Montserrat', sans-serif;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    border: none;
    text-decoration: none;
    transition: all .15s;
    white-space: nowrap;
  }
  .btn-primary { background: var(--ember); color: white; }
  .btn-primary:hover { background: #e5531e; transform: translateY(-1px); box-shadow: 0 4px 12px rgba(255,98,51,.3); }
  .btn-ghost { background: rgba(255,255,255,.1); color: white; border: 1px solid rgba(255,255,255,.2); }
  .btn-ghost:hover { background: rgba(255,255,255,.18); }
  .btn-outline { background: white; color: var(--navy); border: 1px solid var(--border); }
  .btn-outline:hover { border-color: var(--navy); }
  .btn-sm { padding: 6px 12px; font-size: 12px; }

  /* Main */
  .main { max-width: 1160px; margin: 0 auto; padding: 40px 24px; }
  .main-sm { max-width: 680px; margin: 0 auto; padding: 48px 24px; }

  /* Card */
  .card {
    background: white;
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  /* Badges */
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .4px;
    text-transform: uppercase;
  }
  .badge-not-started { background: #F3F4F6; color: #4B5563; }
  .badge-in-progress { background: #DBEAFE; color: #1E40AF; }
  .badge-complete    { background: #D1FAE5; color: #065F46; }
  .badge-overdue     { background: #FEE2E2; color: #991B1B; }
  .badge-upcoming    { background: #EFF6FF; color: #1D4ED8; }

  /* Progress bar */
  .progress-wrap { background: #E5E7EB; border-radius: 999px; height: 6px; overflow: hidden; }
  .progress-fill { background: var(--ember); height: 100%; border-radius: 999px; transition: width .4s ease; }

  /* Form */
  .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .form-group { display: flex; flex-direction: column; gap: 6px; }
  .form-group.full { grid-column: 1 / -1; }
  label { font-size: 13px; font-weight: 600; color: #374151; }
  input[type=text], input[type=email], input[type=date], select {
    height: 42px;
    padding: 0 14px;
    border: 1.5px solid var(--border);
    border-radius: 8px;
    font-family: 'Montserrat', sans-serif;
    font-size: 14px;
    color: var(--text);
    background: white;
    transition: border-color .15s, box-shadow .15s;
    width: 100%;
  }
  input:focus, select:focus {
    outline: none;
    border-color: var(--ember);
    box-shadow: 0 0 0 3px rgba(255,98,51,.12);
  }
  input[type=date] { cursor: pointer; }

  /* Table */
  table { width: 100%; border-collapse: collapse; }
  th {
    text-align: left;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .6px;
    text-transform: uppercase;
    color: var(--muted);
    padding: 12px 16px;
    border-bottom: 2px solid var(--border);
    background: #FAFAFA;
  }
  td { padding: 13px 16px; border-bottom: 1px solid #F3F4F6; font-size: 14px; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  tbody tr:hover { background: #FAFBFC; }

  /* Misc */
  .section-title {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .8px;
    text-transform: uppercase;
    color: var(--muted);
    margin-bottom: 16px;
  }
  .empty-state {
    text-align: center;
    padding: 64px 24px;
    color: var(--muted);
  }
  .empty-state h3 { font-size: 18px; margin-bottom: 8px; color: var(--text); }
  .empty-state p  { font-size: 14px; }

  @media (max-width: 600px) {
    .form-grid { grid-template-columns: 1fr; }
    .header { padding: 0 16px; }
    .main, .main-sm { padding: 24px 16px; }
  }
`;

function page(title, subtitle, body, { backLink, backLabel } = {}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)} · HR Onboarding</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link href="https://api.fontshare.com/v2/css?f[]=neue-machina@700,400&display=swap" rel="stylesheet">
  <style>${BASE_CSS}</style>
</head>
<body>
  <header class="header">
    <div class="header-left">
      <a href="/hr" class="brand">HR<span class="brand-dot">.</span>Onboard</a>
      <div class="header-divider"></div>
      <span class="header-subtitle">${esc(subtitle)}</span>
    </div>
    <div style="display:flex;gap:10px;align-items:center">
      ${backLink ? `<a href="${esc(backLink)}" class="btn btn-ghost btn-sm">← ${esc(backLabel || 'Back')}</a>` : ''}
      <a href="/hr/dashboard" class="btn btn-ghost btn-sm">Dashboard</a>
      <a href="/hr" class="btn btn-primary btn-sm">+ New Hire</a>
    </div>
  </header>
  ${body}
</body>
</html>`;
}

// ── GET /hr — New hire form ───────────────────────────────────────────────────

router.get('/', (req, res) => {
  const msg = req.query.msg;
  const msgHtml = msg ? `
    <div style="background:#D1FAE5;border:1px solid #6EE7B7;color:#065F46;padding:12px 18px;border-radius:8px;font-size:14px;font-weight:600;margin-bottom:24px;display:flex;align-items:center;gap:8px;">
      ✓ ${esc(msg)}
    </div>` : '';

  res.send(page('New Hire', 'New Hire Setup', `
    <div class="main-sm">
      ${msgHtml}
      <div class="card" style="padding:40px">
        <h2 style="font-size:22px;margin-bottom:6px">Start an Onboarding</h2>
        <p style="color:var(--muted);font-size:14px;margin-bottom:32px">
          Fill in the details below — we'll generate the checklist and notify everyone automatically.
        </p>

        <form action="/hr/submit" method="POST" id="onboarding-form">
          <div class="form-grid">

            <div class="form-group">
              <label for="name">Full Name</label>
              <input type="text" id="name" name="name" placeholder="Jane Smith" required>
            </div>

            <div class="form-group">
              <label for="email">Personal Email</label>
              <input type="email" id="email" name="email" placeholder="jane@example.com" required>
            </div>

            <div class="form-group">
              <label for="role">Role / Job Title</label>
              <input type="text" id="role" name="role" placeholder="Senior Designer" required>
            </div>

            <div class="form-group">
              <label for="department">Department</label>
              <input type="text" id="department" name="department" placeholder="Product" required>
            </div>

            <div class="form-group">
              <label for="start_date">Start Date</label>
              <input type="date" id="start_date" name="start_date" required>
            </div>

            <div class="form-group">
              <label for="manager_name">Manager Name</label>
              <input type="text" id="manager_name" name="manager_name" placeholder="Alex Johnson" required>
            </div>

            <div class="form-group full">
              <label for="manager_email">Manager Email</label>
              <input type="email" id="manager_email" name="manager_email" placeholder="alex@company.com" required>
            </div>

            <!-- Onboarding checklist — HR can toggle tasks on/off and reassign non-Hire tasks -->
            <div class="form-group full" style="margin-top:8px">
              <label style="margin-bottom:10px;display:block">Onboarding Checklist
                <span style="font-weight:400;color:var(--muted);font-size:12px">— uncheck to exclude a task; change team name for non-hire tasks</span>
              </label>
              <div style="border:1.5px solid var(--border);border-radius:8px;overflow:hidden">
                ${db.TASK_TEMPLATES.map((t, i) => {
                  const isHire = t.assigned_to === 'Hire';
                  const dayLabel = t.day === 0 ? 'Day 0' : `Day ${t.day}`;
                  return `
                  <div class="task-toggle-row" id="task-row-${i}"
                       style="display:flex;align-items:center;gap:12px;padding:11px 14px;${i < db.TASK_TEMPLATES.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}background:${i % 2 === 0 ? '#FAFAFA' : 'white'};transition:opacity .15s">
                    <input type="checkbox" name="task_included_${i}" id="task_inc_${i}" value="1" checked
                           onchange="toggleTaskRow(${i}, this.checked)"
                           style="width:16px;height:16px;accent-color:#FF6233;flex-shrink:0;cursor:pointer">
                    <span style="font-size:11px;font-weight:700;color:var(--muted);background:#F3F4F6;padding:2px 7px;border-radius:4px;white-space:nowrap;flex-shrink:0">${dayLabel}</span>
                    <span style="flex:1;font-size:13px;color:#374151;font-weight:500">${esc(t.title)}</span>
                    ${isHire
                      ? `<span style="font-size:12px;font-weight:600;color:#059669;background:#D1FAE5;padding:2px 8px;border-radius:999px;white-space:nowrap">🙋 Hire</span>`
                      : `<input type="text" name="assigned_to_${i}" value="${esc(t.assigned_to)}"
                               style="width:130px;height:34px;padding:0 10px;border:1.5px solid var(--border);border-radius:6px;font-family:Montserrat,sans-serif;font-size:13px;font-weight:600;color:#374151"
                               placeholder="e.g. IT, Finance">`
                    }
                  </div>`;
                }).join('')}
              </div>
            </div>

          </div>

          <div style="display:flex;justify-content:flex-end;margin-top:32px;gap:12px">
            <a href="/hr/dashboard" class="btn btn-outline">Cancel</a>
            <button type="submit" class="btn btn-primary" style="padding:10px 28px;font-size:14px">
              Create Onboarding →
            </button>
          </div>
        </form>
      </div>

      <p style="text-align:center;margin-top:20px;color:var(--muted);font-size:13px">
        Due dates are calculated relative to the start date. Welcome and manager notification emails will be queued.
      </p>
    </div>

  <script>
    function toggleTaskRow(i, checked) {
      const row = document.getElementById('task-row-' + i);
      row.style.opacity = checked ? '1' : '0.38';
      const inp = row.querySelector('input[type=text]');
      if (inp) inp.disabled = !checked;
    }
  </script>
  `));
});

// ── POST /hr/submit ───────────────────────────────────────────────────────────

router.post('/submit', async (req, res) => {
  const { name, email: hireEmail, role, department, start_date, manager_name, manager_email } = req.body;

  if (!name || !hireEmail || !role || !department || !start_date || !manager_name || !manager_email) {
    return res.status(400).send('All fields are required.');
  }

  // Build per-task assignment overrides and inclusion list from form fields
  const taskAssignments = db.TASK_TEMPLATES.map((_, i) => ({
    assigned_to: req.body[`assigned_to_${i}`] || undefined,
  }));

  const includedIndices = db.TASK_TEMPLATES
    .map((_, i) => i)
    .filter(i => req.body[`task_included_${i}`]);

  const token = uuidv4();
  const hireId = db.createOnboarding({
    name, email: hireEmail, role, department, start_date,
    manager_name, manager_email, token,
    session_id: req.sessionId,
    taskAssignments,
    includedIndices: includedIndices.length > 0 ? includedIndices : undefined,
  });

  const hire = db.getHireById(hireId, req.sessionId);

  // Fire-and-forget emails (test mode just logs)
  email.sendWelcomeEmail(hire).catch(console.error);
  email.sendManagerNotification(hire).catch(console.error);

  res.redirect(`/hr/dashboard?msg=Onboarding+created+for+${encodeURIComponent(name)}`);
});

// ── GET /hr/dashboard ─────────────────────────────────────────────────────────

router.get('/dashboard', (req, res) => {
  // Auto-purge all sessions' data older than 24 h on every dashboard load
  db.purgeOldRecords();

  const msg = req.query.msg;
  const hires = db.getAllHires(req.sessionId);

  const cards = hires.map(hire => {
    const tasks    = db.getTasksByHireId(hire.id);
    const progress = db.getProgress(hire.id);
    const status   = hireStatus(hire, tasks);
    const days     = daysLabel(hire.start_date);

    return `
      <div class="card" style="transition:box-shadow .15s,transform .15s;overflow:hidden"
           onmouseover="this.style.boxShadow='var(--shadow-md)';this.style.transform='translateY(-2px)'"
           onmouseout="this.style.boxShadow='var(--shadow)';this.style.transform='none'">

        <!-- Clickable body -->
        <a href="/hr/onboarding/${hire.id}" style="text-decoration:none;color:inherit;display:block;padding:24px 24px 16px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px">
            <div>
              <div style="font-family:'Neue Machina',sans-serif;font-size:17px;font-weight:700;margin-bottom:3px">${esc(hire.name)}</div>
              <div style="font-size:13px;color:var(--muted);font-weight:500">${esc(hire.role)}</div>
            </div>
            <span class="badge ${statusBadge[status]}">${status}</span>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:20px">
            <span style="background:#F3F4F6;color:#374151;font-size:12px;font-weight:600;padding:3px 10px;border-radius:6px">${esc(hire.department)}</span>
            <span style="background:#F3F4F6;color:#374151;font-size:12px;font-weight:500;padding:3px 10px;border-radius:6px">Starts ${fmtDate(hire.start_date)}</span>
          </div>

          <div style="margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span style="font-size:12px;color:var(--muted);font-weight:600">${progress.complete}/${progress.total} tasks</span>
              <span style="font-size:12px;font-weight:700;color:${progress.pct === 100 ? '#065F46' : 'var(--ember)'}">${progress.pct}%</span>
            </div>
            <div class="progress-wrap">
              <div class="progress-fill" style="width:${progress.pct}%"></div>
            </div>
          </div>

          <div style="font-size:12px;color:var(--muted);font-weight:500;margin-top:4px">
            🕐 ${esc(days)} · Manager: ${esc(hire.manager_name)}
          </div>
        </a>

        <!-- Action buttons -->
        <div style="display:flex;gap:8px;padding:12px 24px;border-top:1px solid var(--border);background:#FAFAFA">
          <a href="/hr/onboarding/${hire.id}/edit"
             style="flex:1;text-align:center;padding:7px 0;border-radius:7px;font-size:12px;font-weight:700;border:1.5px solid var(--border);color:#374151;text-decoration:none;transition:all .15s"
             onmouseover="this.style.borderColor='#1B3C53';this.style.color='#1B3C53'"
             onmouseout="this.style.borderColor='var(--border)';this.style.color='#374151'">
            ✏️ Edit
          </a>
          <form action="/hr/onboarding/${hire.id}/delete" method="POST" style="flex:1;margin:0"
                onsubmit="return confirm('Delete onboarding for ${esc(hire.name)}? This cannot be undone.')">
            <button type="submit"
                    style="width:100%;padding:7px 0;border-radius:7px;font-size:12px;font-weight:700;border:1.5px solid #FEE2E2;color:#DC2626;background:white;cursor:pointer;transition:all .15s;font-family:Montserrat,sans-serif"
                    onmouseover="this.style.background='#FEE2E2'"
                    onmouseout="this.style.background='white'">
              🗑 Delete
            </button>
          </form>
        </div>

      </div>`;
  }).join('');

  const msgHtml = msg ? `
    <div style="background:#D1FAE5;border:1px solid #6EE7B7;color:#065F46;padding:12px 18px;border-radius:8px;font-size:14px;font-weight:600;margin-bottom:28px;display:flex;align-items:center;gap:8px;">
      ✓ ${esc(msg)}
    </div>` : '';

  const emptyHtml = hires.length === 0 ? `
    <div class="empty-state">
      <div style="font-size:48px;margin-bottom:16px">👋</div>
      <h3>No onboardings yet</h3>
      <p>Create your first onboarding to get started.</p>
      <a href="/hr" class="btn btn-primary" style="margin-top:24px">+ New Hire</a>
    </div>` : '';

  res.send(page('Dashboard', 'Active Onboardings', `
    <div class="main">
      ${msgHtml}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:28px">
        <div>
          <h1 style="font-size:26px;margin-bottom:4px">Active Onboardings</h1>
          <p style="color:var(--muted);font-size:14px">${hires.length} record${hires.length !== 1 ? 's' : ''} · <a href="/hr/send-reminders" style="color:var(--ember);text-decoration:none;font-weight:600">Send Reminders ↗</a></p>
        </div>
      </div>

      ${emptyHtml}
      ${hires.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px">${cards}</div>` : ''}
    </div>
  `));
});

// ── GET /hr/onboarding/:id — Detail view ─────────────────────────────────────

router.get('/onboarding/:id', (req, res) => {
  // session_id guard: visitor can only view their own records
  const hire = db.getHireById(req.params.id, req.sessionId);
  if (!hire) return res.status(404).send('Not found');

  const tasks       = db.getTasksByHireId(hire.id);
  const progress    = db.getProgress(hire.id);
  const status      = hireStatus(hire, tasks);
  const deptPortals = db.getDeptPortalsByHireId(hire.id);

  const taskRows = tasks.map(task => {
    const s    = effectiveStatus(task);
    const done = s === 'complete';
    return `
      <tr id="hr-task-${task.id}" style="${done ? 'background:#F0FDF4;' : ''}">
        <td>
          <label style="display:flex;align-items:center;gap:10px;cursor:${done ? 'default' : 'pointer'}">
            <input
              type="checkbox"
              class="hr-task-check"
              data-task-id="${task.id}"
              data-hire-id="${hire.id}"
              ${done ? 'checked disabled' : ''}
              style="width:16px;height:16px;accent-color:#FF6233;flex-shrink:0;${done ? '' : 'cursor:pointer'}"
            >
            <span style="font-weight:600;font-size:14px;${done ? 'text-decoration:line-through;color:#9CA3AF;' : ''}">${esc(task.title)}</span>
          </label>
        </td>
        <td>
          <span style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:600;color:var(--muted)">
            ${assignedIcon(task.assigned_to)} ${esc(task.assigned_to)}
          </span>
        </td>
        <td style="font-size:13px;color:${s === 'overdue' ? '#DC2626' : 'var(--muted)'};font-weight:${s === 'overdue' ? '600' : '400'}">
          ${fmtDate(task.due_date)}
        </td>
        <td id="hr-task-badge-${task.id}"><span class="badge ${taskStatusBadge[s]}">${taskStatusLabel[s]}</span></td>
        <td style="font-size:13px;color:var(--muted)" id="hr-task-by-${task.id}">${esc(task.completed_by || '—')}</td>
        <td style="font-size:13px;color:var(--muted)" id="hr-task-at-${task.id}">${fmtDateTime(task.completed_at)}</td>
      </tr>`;
  }).join('');

  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const portalUrl = `${baseUrl}/onboarding/${hire.token}`;

  res.send(page(`${hire.name}`, `${hire.role} · ${hire.department}`, `
    <div class="main">

      <!-- Summary bar -->
      <div class="card" style="padding:28px 32px;margin-bottom:24px">
        <div style="display:flex;flex-wrap:wrap;gap:32px;align-items:center;justify-content:space-between">
          <div>
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:4px">
              <h1 style="font-size:24px">${esc(hire.name)}</h1>
              <span class="badge ${statusBadge[status]}">${status}</span>
            </div>
            <div style="color:var(--muted);font-size:14px;display:flex;gap:16px;flex-wrap:wrap">
              <span>${esc(hire.role)}</span>
              <span>·</span>
              <span>${esc(hire.department)}</span>
              <span>·</span>
              <span>Starts ${fmtDate(hire.start_date)}</span>
              <span>·</span>
              <span>Manager: ${esc(hire.manager_name)}</span>
            </div>
          </div>
          <div style="text-align:right;min-width:180px">
            <div id="hr-progress-pct" style="font-size:28px;font-family:'Neue Machina',sans-serif;font-weight:700;color:${progress.pct === 100 ? '#065F46' : 'var(--ember)'}">
              ${progress.pct}%
            </div>
            <div id="hr-progress-label" style="color:var(--muted);font-size:13px;margin-bottom:10px">${progress.complete} of ${progress.total} tasks complete</div>
            <div class="progress-wrap" style="height:8px">
              <div id="hr-progress-bar" class="progress-fill" style="width:${progress.pct}%"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Info row -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:24px">
        <div class="card" style="padding:20px 24px">
          <div class="section-title">Hire Info</div>
          <div style="display:grid;grid-template-columns:auto 1fr;gap:6px 16px;font-size:14px">
            <span style="color:var(--muted);font-weight:600">Email</span>    <span>${esc(hire.email)}</span>
            <span style="color:var(--muted);font-weight:600">Start</span>    <span>${fmtDate(hire.start_date)}</span>
            <span style="color:var(--muted);font-weight:600">Days</span>     <span>${daysLabel(hire.start_date)}</span>
          </div>
        </div>
        <div class="card" style="padding:20px 24px">
          <div class="section-title">Manager</div>
          <div style="display:grid;grid-template-columns:auto 1fr;gap:6px 16px;font-size:14px">
            <span style="color:var(--muted);font-weight:600">Name</span>  <span>${esc(hire.manager_name)}</span>
            <span style="color:var(--muted);font-weight:600">Email</span> <span>${esc(hire.manager_email)}</span>
          </div>
        </div>
      </div>

      <!-- Portal links: hire + departments -->
      <div class="card" style="margin-bottom:24px;overflow:hidden">
        <div style="padding:16px 24px 0;border-bottom:1px solid var(--border)">
          <h2 style="font-size:15px;margin-bottom:4px">Portal Links</h2>
          <p style="color:var(--muted);font-size:13px;padding-bottom:14px">Share these links with the relevant person so they can tick off their tasks.</p>
        </div>

        <!-- Hire portal -->
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:14px 24px;border-bottom:1px solid var(--border)">
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--muted);letter-spacing:.5px;text-transform:uppercase;margin-bottom:3px">🙋 Hire — ${esc(hire.name)}</div>
            <code style="font-size:12px;color:#C2410C;word-break:break-all" id="link-hire">${esc(portalUrl)}</code>
          </div>
          <div style="display:flex;gap:8px;flex-shrink:0">
            <button onclick="copyLink('link-hire',this)" class="btn btn-outline btn-sm">Copy</button>
            <a href="${esc(portalUrl)}" target="_blank" class="btn btn-primary btn-sm">Open ↗</a>
          </div>
        </div>

        <!-- Dept portals -->
        ${deptPortals.map(dp => {
          const deptMeta = { IT: { icon: '💻', color: '#3B82F6' }, Manager: { icon: '👔', color: '#8B5CF6' }, HR: { icon: '👥', color: '#FF6233' }, Finance: { icon: '💰', color: '#059669' }, Legal: { icon: '⚖️', color: '#D97706' }, Ops: { icon: '⚙️', color: '#6366F1' } };
          const m = deptMeta[dp.dept] || { icon: '📋', color: '#6B7280' };
          const url = `${baseUrl}/dept/${dp.token}`;
          const isManager = dp.dept === 'Manager';
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:14px 24px;border-bottom:1px solid var(--border)">
              <div>
                <div style="font-size:11px;font-weight:700;color:var(--muted);letter-spacing:.5px;text-transform:uppercase;margin-bottom:3px">${m.icon} ${esc(dp.dept)}${isManager ? ` — ${esc(hire.manager_name)}` : ''}</div>
                <code style="font-size:12px;color:${m.color};word-break:break-all" id="link-dept-${dp.id}">${esc(url)}</code>
              </div>
              <div style="display:flex;gap:8px;flex-shrink:0">
                <button onclick="copyLink('link-dept-${dp.id}',this)" class="btn btn-outline btn-sm">Copy</button>
                ${isManager
                  ? `<button onclick="sendDeptEmail(${dp.id},'${esc(hire.manager_email)}','${esc(hire.name)}','${esc(dp.dept)}',this)" class="btn btn-primary btn-sm">📧 Send to Manager</button>`
                  : `<a href="/dept/${dp.token}" target="_blank" class="btn btn-primary btn-sm">Open ↗</a>`
                }
              </div>
            </div>`;
        }).join('')}
      </div>

      <script>
        function copyLink(elemId, btn) {
          const text = document.getElementById(elemId).textContent;
          navigator.clipboard.writeText(text).then(() => {
            const orig = btn.textContent;
            btn.textContent = 'Copied!';
            btn.style.borderColor = '#22C55E';
            btn.style.color = '#065F46';
            setTimeout(() => { btn.textContent = orig; btn.style.borderColor = ''; btn.style.color = ''; }, 2000);
          });
        }
        async function sendDeptEmail(portalId, toEmail, hireName, dept, btn) {
          btn.disabled = true;
          btn.textContent = 'Sending…';
          try {
            const res  = await fetch('/hr/send-dept-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ portalId, toEmail, hireName, dept }),
            });
            const data = await res.json();
            if (data.ok) {
              btn.textContent = '✓ Sent';
              btn.style.background = '#D1FAE5';
              btn.style.color = '#065F46';
            } else {
              btn.textContent = 'Error';
              btn.disabled = false;
            }
          } catch (_) {
            btn.textContent = 'Error';
            btn.disabled = false;
          }
        }
      </script>

      <!-- Task table -->
      <div class="card">
        <div style="padding:20px 24px 0;border-bottom:1px solid var(--border)">
          <h2 style="font-size:17px;margin-bottom:4px">Onboarding Checklist</h2>
          <p style="color:var(--muted);font-size:13px;padding-bottom:16px">
            Check off any task to mark it complete. Hire-assigned tasks can also be ticked from the hire's portal.
          </p>
        </div>
        <div style="overflow-x:auto">
          <table>
            <thead>
              <tr>
                <th style="width:30%">Task</th>
                <th>Assigned To</th>
                <th>Due Date</th>
                <th>Status</th>
                <th>Completed By</th>
                <th>Completed At</th>
              </tr>
            </thead>
            <tbody>${taskRows}</tbody>
          </table>
        </div>
      </div>

    </div>

    <div id="hr-toast" style="position:fixed;bottom:24px;left:50%;transform:translateX(-50%) translateY(80px);background:#1B3C53;color:white;padding:10px 22px;border-radius:999px;font-size:13px;font-weight:600;box-shadow:0 4px 16px rgba(0,0,0,.2);transition:transform .3s cubic-bezier(.34,1.56,.64,1);pointer-events:none;z-index:9999;white-space:nowrap"></div>

    <script>
      const HIRE_ID = ${hire.id};

      function showToast(msg) {
        const el = document.getElementById('hr-toast');
        el.textContent = msg;
        el.style.transform = 'translateX(-50%) translateY(0)';
        setTimeout(() => el.style.transform = 'translateX(-50%) translateY(80px)', 2600);
      }

      document.querySelectorAll('.hr-task-check').forEach(cb => {
        if (cb.disabled) return;
        cb.addEventListener('change', async function () {
          if (!this.checked) return;
          const taskId = this.dataset.taskId;
          this.disabled = true;

          try {
            const res  = await fetch('/hr/onboarding/' + HIRE_ID + '/task/' + taskId + '/complete', { method: 'POST' });
            const data = await res.json();

            if (data.ok) {
              const row = document.getElementById('hr-task-' + taskId);
              row.style.background = '#F0FDF4';
              const label = row.querySelector('span[style*="font-weight:600"]');
              if (label) { label.style.textDecoration = 'line-through'; label.style.color = '#9CA3AF'; }

              document.getElementById('hr-task-badge-' + taskId).innerHTML =
                '<span class="badge badge-complete">Complete</span>';
              document.getElementById('hr-task-by-' + taskId).textContent = data.completedBy;
              document.getElementById('hr-task-at-' + taskId).textContent = data.completedAt;

              // Update progress header
              document.getElementById('hr-progress-pct').textContent  = data.pct + '%';
              document.getElementById('hr-progress-bar').style.width  = data.pct + '%';
              document.getElementById('hr-progress-label').textContent = data.complete + ' of ${progress.total} tasks complete';
              if (data.pct === 100) {
                document.getElementById('hr-progress-pct').style.color = '#065F46';
                document.getElementById('hr-progress-bar').style.background = '#22C55E';
              }

              showToast('✓ Task marked complete');
            } else {
              this.checked = false; this.disabled = false;
              showToast('Error — please try again');
            }
          } catch (_) {
            this.checked = false; this.disabled = false;
            showToast('Network error — please try again');
          }
        });
      });
    </script>
  `, { backLink: '/hr/dashboard', backLabel: 'Dashboard' }));
});

// ── POST /hr/send-dept-email ──────────────────────────────────────────────────

router.post('/send-dept-email', async (req, res) => {
  const { portalId, toEmail, hireName, dept } = req.body;
  if (!portalId || !toEmail || !hireName || !dept) {
    return res.status(400).json({ ok: false });
  }

  // Verify the portal belongs to a hire owned by this session
  const hire = db.getAllHires(req.sessionId).find(h =>
    db.getDeptPortalsByHireId(h.id).some(p => p.id == portalId)
  );
  if (!hire) return res.status(403).json({ ok: false, error: 'Not authorised' });

  const portal = db.getDeptPortalsByHireId(hire.id).find(p => p.id == portalId);
  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const portalUrl = `${baseUrl}/dept/${portal.token}`;

  await email.sendDeptPortalEmail({ to: toEmail, hireName, dept, portalUrl });
  res.json({ ok: true });
});

// ── POST /hr/onboarding/:id/task/:taskId/complete ─────────────────────────────

router.post('/onboarding/:id/task/:taskId/complete', (req, res) => {
  const hire = db.getHireById(req.params.id, req.sessionId);
  if (!hire) return res.status(404).json({ ok: false, error: 'Not found' });

  const task = db.getTaskById(req.params.taskId);
  if (!task || task.hire_id !== hire.id) {
    return res.status(403).json({ ok: false, error: 'Task not found' });
  }

  if (task.status === 'complete') {
    const progress = db.getProgress(hire.id);
    return res.json({ ok: true, already: true, complete: progress.complete, pct: progress.pct });
  }

  const completedBy = `HR (${hire.manager_name})`;
  db.completeTask(task.id, completedBy);
  const progress = db.getProgress(hire.id);

  // Format timestamp the same way the page renders it
  const completedAt = new Date().toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

  res.json({ ok: true, complete: progress.complete, pct: progress.pct, completedBy, completedAt });
});

// ── GET /hr/onboarding/:id/edit — Edit form ───────────────────────────────────

router.get('/onboarding/:id/edit', (req, res) => {
  const hire = db.getHireById(req.params.id, req.sessionId);
  if (!hire) return res.status(404).send('Not found');

  res.send(page(`Edit · ${hire.name}`, 'Edit Onboarding', `
    <div class="main-sm">
      <div class="card" style="padding:40px">
        <h2 style="font-size:22px;margin-bottom:6px">Edit Onboarding</h2>
        <p style="color:var(--muted);font-size:14px;margin-bottom:32px">
          Update the hire details below. Checklist task due dates will <strong>not</strong> be recalculated.
        </p>

        <form action="/hr/onboarding/${hire.id}/edit" method="POST">
          <div class="form-grid">

            <div class="form-group">
              <label for="name">Full Name</label>
              <input type="text" id="name" name="name" value="${esc(hire.name)}" required>
            </div>

            <div class="form-group">
              <label for="email">Personal Email</label>
              <input type="email" id="email" name="email" value="${esc(hire.email)}" required>
            </div>

            <div class="form-group">
              <label for="role">Role / Job Title</label>
              <input type="text" id="role" name="role" value="${esc(hire.role)}" required>
            </div>

            <div class="form-group">
              <label for="department">Department</label>
              <input type="text" id="department" name="department" value="${esc(hire.department)}" required>
            </div>

            <div class="form-group">
              <label for="start_date">Start Date</label>
              <input type="date" id="start_date" name="start_date" value="${esc(hire.start_date)}" required>
            </div>

            <div class="form-group">
              <label for="manager_name">Manager Name</label>
              <input type="text" id="manager_name" name="manager_name" value="${esc(hire.manager_name)}" required>
            </div>

            <div class="form-group full">
              <label for="manager_email">Manager Email</label>
              <input type="email" id="manager_email" name="manager_email" value="${esc(hire.manager_email)}" required>
            </div>

          </div>

          <div style="display:flex;justify-content:flex-end;margin-top:32px;gap:12px">
            <a href="/hr/dashboard" class="btn btn-outline">Cancel</a>
            <button type="submit" class="btn btn-primary" style="padding:10px 28px;font-size:14px">
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  `, { backLink: '/hr/dashboard', backLabel: 'Dashboard' }));
});

// ── POST /hr/onboarding/:id/edit ──────────────────────────────────────────────

router.post('/onboarding/:id/edit', (req, res) => {
  const hire = db.getHireById(req.params.id, req.sessionId);
  if (!hire) return res.status(404).send('Not found');

  const { name, email, role, department, start_date, manager_name, manager_email } = req.body;
  if (!name || !email || !role || !department || !start_date || !manager_name || !manager_email) {
    return res.status(400).send('All fields are required.');
  }

  db.updateHire(req.params.id, req.sessionId, { name, email, role, department, start_date, manager_name, manager_email });
  res.redirect(`/hr/dashboard?msg=Updated+onboarding+for+${encodeURIComponent(name)}`);
});

// ── POST /hr/onboarding/:id/delete ───────────────────────────────────────────

router.post('/onboarding/:id/delete', (req, res) => {
  const hire = db.getHireById(req.params.id, req.sessionId);
  if (!hire) return res.status(404).send('Not found');

  db.deleteHire(req.params.id, req.sessionId);
  res.redirect(`/hr/dashboard?msg=Deleted+onboarding+for+${encodeURIComponent(hire.name)}`);
});

function assignedIcon(who) {
  const icons = { IT: '💻', HR: '👥', Hire: '🙋', Manager: '👔' };
  return icons[who] || '📋';
}

// ── GET /hr/send-reminders ────────────────────────────────────────────────────

router.get('/send-reminders', async (req, res) => {
  const overdue = db.getOverdueTasks(req.sessionId);

  if (overdue.length === 0) {
    return res.send(page('Reminders', 'Send Reminders', `
      <div class="main-sm">
        <div class="card" style="padding:48px;text-align:center">
          <div style="font-size:48px;margin-bottom:16px">✅</div>
          <h2 style="font-size:20px;margin-bottom:8px">No overdue tasks</h2>
          <p style="color:var(--muted);font-size:14px">All tasks are either complete or not yet due. No reminders needed.</p>
          <a href="/hr/dashboard" class="btn btn-primary" style="margin-top:24px">← Back to Dashboard</a>
        </div>
      </div>
    `));
  }

  // Group by hire
  const byHire = {};
  for (const task of overdue) {
    if (!byHire[task.hire_id]) {
      byHire[task.hire_id] = {
        hire_id:     task.hire_id,
        hire_name:   task.hire_name,
        hire_email:  task.hire_email,
        manager_email: task.manager_email,
        tasks: [],
      };
    }
    byHire[task.hire_id].tasks.push(task);
  }

  const reminderPromises = Object.values(byHire).map(group =>
    email.sendReminderEmail(group).catch(console.error)
  );
  await Promise.all(reminderPromises);

  const groups = Object.values(byHire);
  const summaryRows = groups.map(g => `
    <div style="border:1px solid var(--border);border-radius:8px;padding:16px 20px;margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <div>
          <div style="font-weight:700;font-size:15px">${esc(g.hire_name)}</div>
          <div style="font-size:13px;color:var(--muted)">${esc(g.hire_email)}</div>
        </div>
        <span class="badge badge-overdue">${g.tasks.length} overdue</span>
      </div>
      <ul style="margin:0;padding-left:20px;font-size:13px;color:var(--muted)">
        ${g.tasks.map(t => `<li>${esc(t.title)} — <span style="color:#DC2626;font-weight:600">due ${t.due_date}</span> (${esc(t.assigned_to)})</li>`).join('')}
      </ul>
    </div>`).join('');

  res.send(page('Reminders Sent', 'Send Reminders', `
    <div class="main-sm">
      <div class="card" style="padding:32px 36px">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px">
          <div style="width:36px;height:36px;background:#D1FAE5;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px">✓</div>
          <h2 style="font-size:20px">Reminders dispatched</h2>
        </div>
        <p style="color:var(--muted);font-size:14px;margin-bottom:28px">
          Reminder emails logged for ${groups.length} hire${groups.length !== 1 ? 's' : ''} with
          ${overdue.length} total overdue task${overdue.length !== 1 ? 's' : ''}.
          In production this endpoint would be called by a cron job.
        </p>

        ${summaryRows}

        <a href="/hr/dashboard" class="btn btn-primary" style="margin-top:24px">← Back to Dashboard</a>
      </div>
    </div>
  `));
});

module.exports = router;
