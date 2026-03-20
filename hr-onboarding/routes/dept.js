const express = require('express');
const router  = express.Router();
const db      = require('../database');

function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function fmtDate(dateStr) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function fmtDateLong(dateStr) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

function effectiveStatus(task) {
  if (task.status === 'complete') return 'complete';
  const today = new Date().toISOString().split('T')[0];
  if (task.due_date < today) return 'overdue';
  return 'not-started';
}

const DEPT_META_KNOWN = {
  IT:      { icon: '💻', label: 'IT Department', color: '#3B82F6', bg: '#EFF6FF' },
  Manager: { icon: '👔', label: 'Manager',        color: '#8B5CF6', bg: '#F5F3FF' },
  HR:      { icon: '👥', label: 'HR',             color: '#FF6233', bg: '#FFF7ED' },
  Finance: { icon: '💰', label: 'Finance',         color: '#059669', bg: '#ECFDF5' },
  Legal:   { icon: '⚖️', label: 'Legal',           color: '#D97706', bg: '#FFFBEB' },
  Ops:     { icon: '⚙️', label: 'Operations',      color: '#6366F1', bg: '#EEF2FF' },
};

function getDeptMeta(dept) {
  return DEPT_META_KNOWN[dept] || { icon: '📋', label: dept, color: '#1B3C53', bg: '#F0F4F7' };
}

// ── GET /dept/:token ──────────────────────────────────────────────────────────

router.get('/:token', (req, res) => {
  const portal = db.getDeptPortalByToken(req.params.token);
  if (!portal) return res.status(404).send('Portal link not found or expired.');

  const tasks    = db.getTasksByHireAndDept(portal.hire_id, portal.dept);
  const total    = tasks.length;
  const complete = tasks.filter(t => t.status === 'complete').length;
  const pct      = total ? Math.round((complete / total) * 100) : 0;
  const meta     = getDeptMeta(portal.dept);

  const taskItems = tasks.map(task => {
    const s    = effectiveStatus(task);
    const done = s === 'complete';
    const over = s === 'overdue';

    return `
      <div class="task-row ${done ? 'done' : ''} ${over && !done ? 'overdue' : ''}"
           id="task-row-${task.id}"
           style="display:flex;align-items:flex-start;gap:14px;padding:18px 24px;border-bottom:1px solid #F3F4F6;transition:background .15s;${done ? 'background:#F0FDF4;' : over ? 'background:#FFF5F5;' : ''}">
        <label style="display:flex;align-items:center;margin-top:2px;cursor:${done ? 'default' : 'pointer'}">
          <input
            type="checkbox"
            class="dept-check"
            data-task-id="${task.id}"
            ${done ? 'checked disabled' : ''}
            style="width:18px;height:18px;accent-color:${meta.color};${done ? '' : 'cursor:pointer'}"
          >
        </label>
        <div style="flex:1;min-width:0">
          <div style="font-size:15px;font-weight:${done ? '400' : '600'};${done ? 'text-decoration:line-through;color:#9CA3AF;' : ''}margin-bottom:4px">
            ${esc(task.title)}
          </div>
          <div style="font-size:12px;color:#9CA3AF;display:flex;gap:12px;flex-wrap:wrap">
            <span>Due ${fmtDate(task.due_date)}</span>
            ${done && task.completed_at ? `<span>Completed ${new Date(task.completed_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span>` : ''}
            ${over && !done ? '<span style="color:#EF4444;font-weight:600">Overdue</span>' : ''}
          </div>
        </div>
        <div id="task-badge-${task.id}">
          ${done
            ? `<span style="background:#D1FAE5;color:#065F46;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;text-transform:uppercase">Complete</span>`
            : over
              ? `<span style="background:#FEE2E2;color:#991B1B;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;text-transform:uppercase">Overdue</span>`
              : `<span style="background:#F3F4F6;color:#4B5563;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;text-transform:uppercase">To Do</span>`
          }
        </div>
      </div>`;
  }).join('');

  const progressColor = pct === 100 ? '#22C55E' : meta.color;

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(meta.icon)} ${esc(meta.label)} Tasks · ${esc(portal.hire_name)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link href="https://api.fontshare.com/v2/css?f[]=neue-machina@700,400&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Montserrat', sans-serif;
      background: #f0f4f7;
      min-height: 100vh;
      color: #1a1a1a;
    }
    .hero {
      background: linear-gradient(135deg, #1B3C53 0%, #0f2535 100%);
      padding: 48px 24px 64px;
      text-align: center;
      position: relative;
      overflow: hidden;
    }
    .hero::before {
      content: '';
      position: absolute;
      top: -40px; right: -40px;
      width: 260px; height: 260px;
      border-radius: 50%;
      background: rgba(255,255,255,.04);
    }
    .dept-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: ${meta.bg};
      color: ${meta.color};
      padding: 5px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      margin-bottom: 16px;
    }
    .hero-name {
      font-family: 'Neue Machina', 'Montserrat', sans-serif;
      font-size: clamp(24px, 5vw, 40px);
      font-weight: 700;
      color: white;
      letter-spacing: -0.5px;
      margin-bottom: 8px;
    }
    .hero-sub { color: rgba(255,255,255,.65); font-size: 15px; font-weight: 500; }
    .hero-sub strong { color: rgba(255,255,255,.9); }

    .content { max-width: 680px; margin: -28px auto 48px; padding: 0 16px; position: relative; z-index: 10; }
    .card { background: white; border-radius: 16px; box-shadow: 0 8px 32px rgba(0,0,0,.1); overflow: hidden; }

    .progress-header { padding: 22px 24px; border-bottom: 1px solid #E5E7EB; }
    .progress-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .progress-label { font-size: 14px; font-weight: 600; color: #374151; }
    .progress-pct { font-family: 'Neue Machina', sans-serif; font-size: 20px; font-weight: 700; }
    .progress-wrap { height: 10px; background: #E5E7EB; border-radius: 999px; overflow: hidden; }
    .progress-fill { height: 100%; border-radius: 999px; transition: width .4s ease; }

    #toast {
      position: fixed; bottom: 24px; left: 50%;
      transform: translateX(-50%) translateY(80px);
      background: #1B3C53; color: white;
      padding: 10px 22px; border-radius: 999px;
      font-size: 13px; font-weight: 600;
      box-shadow: 0 4px 16px rgba(0,0,0,.2);
      transition: transform .3s cubic-bezier(.34,1.56,.64,1);
      pointer-events: none; z-index: 9999; white-space: nowrap;
    }
    #toast.show { transform: translateX(-50%) translateY(0); }
  </style>
</head>
<body>

  <div class="hero">
    <div class="dept-pill">${esc(meta.icon)} ${esc(meta.label)} Portal</div>
    <h1 class="hero-name">${esc(portal.hire_name)}</h1>
    <p class="hero-sub">
      ${esc(portal.hire_role)} · ${esc(portal.hire_dept)} ·
      First day <strong>${esc(fmtDateLong(portal.start_date))}</strong>
    </p>
  </div>

  <div class="content">
    <div class="card">

      <div class="progress-header">
        <div class="progress-row">
          <span class="progress-label" id="prog-label">${complete} of ${total} tasks complete</span>
          <span class="progress-pct" id="prog-pct" style="color:${progressColor}">${pct}%</span>
        </div>
        <div class="progress-wrap">
          <div class="progress-fill" id="prog-bar" style="width:${pct}%;background:${progressColor}"></div>
        </div>
      </div>

      <div style="padding:8px 0">
        ${taskItems}
      </div>

    </div>

    <p style="text-align:center;font-size:12px;color:#9CA3AF;margin-top:20px">
      Check off each task as you complete it. Contact HR with any questions.
    </p>
  </div>

  <div id="toast"></div>

  <script>
    const TOKEN = '${esc(portal.token)}';
    let total    = ${total};
    let complete = ${complete};

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      setTimeout(() => el.classList.remove('show'), 2600);
    }

    function updateProgress(newComplete) {
      complete = newComplete;
      const pct   = Math.round((complete / total) * 100);
      const color = pct === 100 ? '#22C55E' : '${meta.color}';
      document.getElementById('prog-bar').style.width      = pct + '%';
      document.getElementById('prog-bar').style.background = color;
      document.getElementById('prog-pct').textContent      = pct + '%';
      document.getElementById('prog-pct').style.color      = color;
      document.getElementById('prog-label').textContent    = complete + ' of ' + total + ' tasks complete';
    }

    document.querySelectorAll('.dept-check').forEach(cb => {
      if (cb.disabled) return;
      cb.addEventListener('change', async function () {
        if (!this.checked) return;
        const taskId = this.dataset.taskId;
        this.disabled = true;

        try {
          const res  = await fetch('/dept/' + TOKEN + '/complete/' + taskId, { method: 'POST' });
          const data = await res.json();

          if (data.ok) {
            const row = document.getElementById('task-row-' + taskId);
            row.style.background = '#F0FDF4';
            const title = row.querySelector('div[style*="font-size:15px"]');
            if (title) { title.style.textDecoration = 'line-through'; title.style.color = '#9CA3AF'; title.style.fontWeight = '400'; }
            document.getElementById('task-badge-' + taskId).innerHTML =
              '<span style="background:#D1FAE5;color:#065F46;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;text-transform:uppercase">Complete</span>';
            updateProgress(data.complete);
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

</body>
</html>`);
});

// ── POST /dept/:token/complete/:taskId ────────────────────────────────────────

router.post('/:token/complete/:taskId', (req, res) => {
  const portal = db.getDeptPortalByToken(req.params.token);
  if (!portal) return res.status(404).json({ ok: false, error: 'Not found' });

  const task = db.getTaskById(req.params.taskId);
  if (!task || task.hire_id !== portal.hire_id) {
    return res.status(403).json({ ok: false, error: 'Task not found' });
  }
  if (task.assigned_to !== portal.dept) {
    return res.status(403).json({ ok: false, error: `This portal can only complete ${portal.dept} tasks` });
  }
  if (task.status === 'complete') {
    const tasks    = db.getTasksByHireAndDept(portal.hire_id, portal.dept);
    const complete = tasks.filter(t => t.status === 'complete').length;
    return res.json({ ok: true, already: true, complete });
  }

  db.completeTask(task.id, `${portal.dept} Team`);
  const tasks    = db.getTasksByHireAndDept(portal.hire_id, portal.dept);
  const complete = tasks.filter(t => t.status === 'complete').length;
  res.json({ ok: true, complete });
});

module.exports = router;
