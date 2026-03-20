const express = require('express');
const router  = express.Router();
const db      = require('../database');

// ── Helpers ───────────────────────────────────────────────────────────────────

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

const STATUS_LABEL = {
  'not-started': 'Not Started',
  'in-progress': 'In Progress',
  'complete':    'Complete',
  'overdue':     'Overdue',
};

const STATUS_COLOR = {
  'not-started': { bg: '#F3F4F6', fg: '#4B5563' },
  'in-progress': { bg: '#DBEAFE', fg: '#1E40AF' },
  'complete':    { bg: '#D1FAE5', fg: '#065F46' },
  'overdue':     { bg: '#FEE2E2', fg: '#991B1B' },
};

function badge(status) {
  const c = STATUS_COLOR[status] || STATUS_COLOR['not-started'];
  return `<span style="display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;background:${c.bg};color:${c.fg}">${STATUS_LABEL[status]}</span>`;
}

// ── GET /onboarding/:token ────────────────────────────────────────────────────

router.get('/:token', (req, res) => {
  const hire = db.getHireByToken(req.params.token);
  if (!hire) return res.status(404).send('Onboarding record not found. Please check your link.');

  const tasks    = db.getTasksByHireId(hire.id);
  const progress = db.getProgress(hire.id);

  // Split: hire's own tasks vs all others
  const hireTasks  = tasks.filter(t => t.assigned_to === 'Hire');
  const otherTasks = tasks.filter(t => t.assigned_to !== 'Hire');

  // Build hire task checkboxes
  const hireTaskItems = hireTasks.map(task => {
    const s    = effectiveStatus(task);
    const done = s === 'complete';
    const over = s === 'overdue';

    return `
      <div class="task-item ${done ? 'task-done' : ''}" data-task-id="${task.id}" style="
        display:flex;
        align-items:flex-start;
        gap:14px;
        padding:16px 20px;
        border-bottom:1px solid #F3F4F6;
        transition:background .15s;
        ${done ? 'background:#F0FDF4;' : ''}
        ${over && !done ? 'background:#FFF5F5;' : ''}
      ">
        <label style="display:flex;align-items:center;cursor:pointer;margin-top:2px">
          <input
            type="checkbox"
            class="task-check"
            data-task-id="${task.id}"
            ${done ? 'checked disabled' : ''}
            style="width:18px;height:18px;cursor:pointer;accent-color:#FF6233"
          >
        </label>
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:4px">
            <span style="font-weight:${done ? '500' : '600'};font-size:15px;${done ? 'text-decoration:line-through;color:#9CA3AF;' : ''}">
              ${esc(task.title)}
            </span>
            ${badge(s)}
          </div>
          <div style="font-size:12px;color:#9CA3AF;display:flex;gap:12px;flex-wrap:wrap">
            <span>Due ${fmtDate(task.due_date)}</span>
            ${done && task.completed_at ? `<span>Completed ${new Date(task.completed_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span>` : ''}
            ${over && !done ? '<span style="color:#EF4444;font-weight:600">Overdue — complete this ASAP</span>' : ''}
          </div>
        </div>
      </div>`;
  }).join('');

  // Build full timeline (all tasks grouped by date)
  const byDate = {};
  for (const task of tasks) {
    if (!byDate[task.due_date]) byDate[task.due_date] = [];
    byDate[task.due_date].push(task);
  }

  const timelineDates = Object.keys(byDate).sort();
  const today = new Date().toISOString().split('T')[0];

  const timelineHtml = timelineDates.map(date => {
    const isPast = date < today;
    const isToday = date === today;

    const dotColor = isToday ? '#FF6233' : isPast ? '#D1D5DB' : '#1B3C53';
    const dateLabel = isToday ? `Today · ${fmtDate(date)}` : fmtDate(date);

    const taskItems = byDate[date].map(task => {
      const s    = effectiveStatus(task);
      const done = s === 'complete';

      const assignedIcon = { IT: '💻', HR: '👥', Hire: '🙋', Manager: '👔' }[task.assigned_to] || '📋';

      return `
        <div style="
          display:flex;
          align-items:center;
          gap:10px;
          padding:10px 16px;
          border-radius:8px;
          margin-bottom:6px;
          background:${done ? '#F0FDF4' : s === 'overdue' ? '#FFF5F5' : '#FAFAFA'};
        ">
          <span style="font-size:15px">${done ? '✅' : s === 'overdue' ? '🔴' : '⬜'}</span>
          <div style="flex:1;min-width:0">
            <div style="font-size:14px;font-weight:${done ? '400' : '600'};${done ? 'text-decoration:line-through;color:#9CA3AF;' : ''}">${esc(task.title)}</div>
            <div style="font-size:12px;color:#9CA3AF">${assignedIcon} ${esc(task.assigned_to)}</div>
          </div>
          ${badge(s)}
        </div>`;
    }).join('');

    return `
      <div style="display:flex;gap:16px;margin-bottom:24px">
        <div style="display:flex;flex-direction:column;align-items:center;padding-top:4px">
          <div style="width:12px;height:12px;border-radius:50%;background:${dotColor};flex-shrink:0;border:2px solid white;box-shadow:0 0 0 2px ${dotColor}"></div>
          <div style="width:2px;flex:1;background:#E5E7EB;margin-top:6px;min-height:20px"></div>
        </div>
        <div style="flex:1;padding-bottom:8px">
          <div style="font-weight:700;font-size:13px;letter-spacing:.2px;color:${isToday ? '#FF6233' : '#374151'};margin-bottom:10px">${esc(dateLabel)}</div>
          ${taskItems}
        </div>
      </div>`;
  }).join('');

  const progressPct = progress.pct;
  const progressColor = progressPct === 100 ? '#22C55E' : '#FF6233';

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome, ${esc(hire.name)} · Onboarding</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link href="https://api.fontshare.com/v2/css?f[]=neue-machina@700,400&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    :root {
      --navy: #1B3C53;
      --ember: #FF6233;
      --bg: #f0f4f7;
      --white: #ffffff;
      --text: #1a1a1a;
      --muted: #6B7280;
      --border: #E5E7EB;
    }
    body {
      font-family: 'Montserrat', sans-serif;
      background: var(--bg);
      min-height: 100vh;
      color: var(--text);
    }

    /* Hero */
    .hero {
      background: linear-gradient(135deg, #1B3C53 0%, #0f2535 100%);
      padding: 56px 24px 72px;
      text-align: center;
      position: relative;
      overflow: hidden;
    }
    .hero::before {
      content: '';
      position: absolute;
      top: -40px; right: -40px;
      width: 300px; height: 300px;
      border-radius: 50%;
      background: rgba(255,98,51,.08);
    }
    .hero::after {
      content: '';
      position: absolute;
      bottom: -60px; left: -30px;
      width: 200px; height: 200px;
      border-radius: 50%;
      background: rgba(255,98,51,.05);
    }
    .hero-eyebrow {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 2px;
      text-transform: uppercase;
      color: rgba(255,255,255,.5);
      margin-bottom: 16px;
    }
    .hero-name {
      font-family: 'Neue Machina', 'Montserrat', sans-serif;
      font-size: clamp(32px, 6vw, 56px);
      font-weight: 700;
      color: white;
      letter-spacing: -1px;
      margin-bottom: 12px;
      position: relative;
      z-index: 1;
    }
    .hero-date {
      font-size: 16px;
      color: rgba(255,255,255,.7);
      font-weight: 500;
      position: relative;
      z-index: 1;
    }
    .hero-date strong { color: #FF6233; }

    /* Content card */
    .content {
      max-width: 760px;
      margin: -32px auto 48px;
      padding: 0 16px;
      position: relative;
      z-index: 10;
    }
    .card {
      background: white;
      border-radius: 16px;
      box-shadow: 0 8px 32px rgba(0,0,0,.1);
      overflow: hidden;
    }

    /* Tabs */
    .tabs {
      display: flex;
      border-bottom: 1px solid var(--border);
      background: #FAFAFA;
    }
    .tab {
      flex: 1;
      padding: 14px 20px;
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      cursor: pointer;
      border: none;
      background: none;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      font-family: 'Montserrat', sans-serif;
      transition: all .15s;
    }
    .tab.active {
      color: var(--ember);
      border-bottom-color: var(--ember);
      background: white;
    }
    .tab-panel { display: none; }
    .tab-panel.active { display: block; }

    /* Progress header */
    .progress-header {
      padding: 24px 28px;
      border-bottom: 1px solid var(--border);
    }
    .progress-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
      flex-wrap: wrap;
      gap: 8px;
    }
    .progress-label { font-size: 14px; font-weight: 600; color: #374151; }
    .progress-pct {
      font-family: 'Neue Machina', sans-serif;
      font-size: 20px;
      font-weight: 700;
    }
    .progress-bar-wrap { height: 10px; background: #E5E7EB; border-radius: 999px; overflow: hidden; }
    .progress-bar-fill { height: 100%; border-radius: 999px; transition: width .5s ease; }

    /* Notification toast */
    #toast {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%) translateY(80px);
      background: #1B3C53;
      color: white;
      padding: 12px 24px;
      border-radius: 999px;
      font-size: 14px;
      font-weight: 600;
      box-shadow: 0 4px 20px rgba(0,0,0,.2);
      transition: transform .3s cubic-bezier(.34,1.56,.64,1);
      pointer-events: none;
      z-index: 9999;
      white-space: nowrap;
    }
    #toast.show { transform: translateX(-50%) translateY(0); }

    @media (max-width: 480px) {
      .hero { padding: 40px 16px 60px; }
      .progress-header { padding: 20px; }
    }
  </style>
</head>
<body>

  <!-- Hero banner -->
  <div class="hero">
    <div class="hero-eyebrow">Your Onboarding Portal</div>
    <h1 class="hero-name">Welcome, ${esc(hire.name)}</h1>
    <p class="hero-date">Your first day is <strong>${esc(fmtDateLong(hire.start_date))}</strong></p>
  </div>

  <!-- Main card -->
  <div class="content">
    <div class="card">

      <!-- Progress bar -->
      <div class="progress-header">
        <div class="progress-row">
          <span class="progress-label" id="progress-label">
            ${progress.complete} of ${progress.total} tasks complete
          </span>
          <span class="progress-pct" id="progress-pct" style="color:${progressColor}">${progressPct}%</span>
        </div>
        <div class="progress-bar-wrap">
          <div class="progress-bar-fill" id="progress-bar" style="width:${progressPct}%;background:${progressColor}"></div>
        </div>
      </div>

      <!-- Tabs -->
      <div class="tabs">
        <button class="tab active" onclick="switchTab(this,'tab-yours')">Your Tasks (${hireTasks.length})</button>
        <button class="tab" onclick="switchTab(this,'tab-timeline')">Full Timeline</button>
      </div>

      <!-- Your Tasks tab -->
      <div id="tab-yours" class="tab-panel active">
        ${hireTasks.length === 0
          ? '<div style="padding:48px;text-align:center;color:var(--muted);font-size:14px">No tasks assigned directly to you.</div>'
          : hireTaskItems
        }

        <!-- Other teams' tasks (HR/IT managed — read-only, no checkboxes) -->
        ${otherTasks.length > 0 ? `
          <div style="padding:16px 20px;background:#F8FAFC;border-top:2px solid var(--border)">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
              <span style="font-size:13px">🔒</span>
              <span style="font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:var(--muted)">Managed by HR &amp; IT — no action needed from you</span>
            </div>
            ${otherTasks.map(task => {
              const s = effectiveStatus(task);
              const icons = { IT: '💻', HR: '👥', Manager: '👔' };
              return `
                <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;opacity:0.8">
                  <span style="font-size:15px">${icons[task.assigned_to] || '📋'}</span>
                  <span style="flex:1;color:#374151;font-weight:${s==='complete'?'400':'500'};${s==='complete'?'text-decoration:line-through;color:#9CA3AF;':''}">${esc(task.title)}</span>
                  <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px;background:#E5E7EB;color:#6B7280">${esc(task.assigned_to)}</span>
                  <span style="display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;background:${STATUS_COLOR[s]?.bg||'#F3F4F6'};color:${STATUS_COLOR[s]?.fg||'#4B5563'}">${STATUS_LABEL[s]}</span>
                </div>`;
            }).join('')}
          </div>
        ` : ''}
      </div>

      <!-- Timeline tab -->
      <div id="tab-timeline" class="tab-panel">
        <div style="padding:28px 24px">
          <p style="color:var(--muted);font-size:13px;margin-bottom:24px">All onboarding milestones by due date.</p>
          ${timelineHtml}
        </div>
      </div>

    </div>

    <p style="text-align:center;font-size:12px;color:var(--muted);margin-top:20px">
      Check off your tasks as you complete them. Reach out to <strong>${esc(hire.manager_name)}</strong> with any questions.
    </p>
  </div>

  <!-- Toast notification -->
  <div id="toast"></div>

  <script>
    const TOKEN = '${esc(hire.token)}';
    let totalTasks  = ${progress.total};
    let doneTasks   = ${progress.complete};

    function switchTab(btn, panelId) {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(panelId).classList.add('active');
    }

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      setTimeout(() => el.classList.remove('show'), 2800);
    }

    function updateProgress(newDone) {
      doneTasks = newDone;
      const pct   = Math.round((doneTasks / totalTasks) * 100);
      const color = pct === 100 ? '#22C55E' : '#FF6233';
      document.getElementById('progress-bar').style.width  = pct + '%';
      document.getElementById('progress-bar').style.background = color;
      document.getElementById('progress-pct').textContent  = pct + '%';
      document.getElementById('progress-pct').style.color  = color;
      document.getElementById('progress-label').textContent = doneTasks + ' of ' + totalTasks + ' tasks complete';
    }

    document.querySelectorAll('.task-check').forEach(checkbox => {
      if (checkbox.disabled) return;

      checkbox.addEventListener('change', async function() {
        if (!this.checked) return; // only allow checking, not unchecking

        const taskId = this.dataset.taskId;
        this.disabled = true;

        try {
          const res = await fetch('/onboarding/' + TOKEN + '/complete/' + taskId, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          });
          const data = await res.json();

          if (data.ok) {
            // Style the task item as complete
            const item = this.closest('.task-item');
            if (item) {
              item.style.background = '#F0FDF4';
              item.classList.add('task-done');
              const titleEl = item.querySelector('span[style*="font-weight"]');
              if (titleEl) {
                titleEl.style.textDecoration = 'line-through';
                titleEl.style.color = '#9CA3AF';
                titleEl.style.fontWeight = '500';
              }
              // Update badge
              const badgeEl = item.querySelector('span[style*="border-radius:999px"]');
              if (badgeEl) {
                badgeEl.style.background = '#D1FAE5';
                badgeEl.style.color      = '#065F46';
                badgeEl.textContent      = 'Complete';
              }
            }
            updateProgress(data.complete);
            showToast('✓ Task marked complete!');
          } else {
            this.checked = false;
            this.disabled = false;
            showToast('Error — please try again.');
          }
        } catch (_) {
          this.checked = false;
          this.disabled = false;
          showToast('Network error — please try again.');
        }
      });
    });
  </script>

</body>
</html>`);
});

// ── POST /onboarding/:token/complete/:taskId ──────────────────────────────────

router.post('/:token/complete/:taskId', (req, res) => {
  const hire = db.getHireByToken(req.params.token);
  if (!hire) return res.status(404).json({ ok: false, error: 'Not found' });

  const task = db.getTaskById(req.params.taskId);
  if (!task || task.hire_id !== hire.id) {
    return res.status(403).json({ ok: false, error: 'Task not found' });
  }

  if (task.assigned_to !== 'Hire') {
    return res.status(403).json({ ok: false, error: 'You can only complete tasks assigned to Hire' });
  }

  if (task.status === 'complete') {
    const progress = db.getProgress(hire.id);
    return res.json({ ok: true, already: true, complete: progress.complete });
  }

  db.completeTask(task.id, hire.name);
  const progress = db.getProgress(hire.id);

  res.json({ ok: true, complete: progress.complete, pct: progress.pct });
});

module.exports = router;
