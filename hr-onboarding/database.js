const { Database } = require('node-sqlite3-wasm');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const db = new Database(path.join(__dirname, 'onboarding.db'));

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// ── Schema ────────────────────────────────────────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS hires (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL,
    role          TEXT NOT NULL,
    department    TEXT NOT NULL,
    start_date    TEXT NOT NULL,
    manager_name  TEXT NOT NULL,
    manager_email TEXT NOT NULL,
    token         TEXT UNIQUE NOT NULL,
    session_id    TEXT NOT NULL DEFAULT 'legacy',
    created_at    TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    hire_id      INTEGER NOT NULL,
    title        TEXT NOT NULL,
    assigned_to  TEXT NOT NULL,
    due_date     TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'not-started',
    completed_by TEXT,
    completed_at TEXT,
    FOREIGN KEY (hire_id) REFERENCES hires(id)
  );

  CREATE TABLE IF NOT EXISTS dept_portals (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    token   TEXT UNIQUE NOT NULL,
    hire_id INTEGER NOT NULL,
    dept    TEXT NOT NULL,
    FOREIGN KEY (hire_id) REFERENCES hires(id)
  );
`);

// ── Migration-safe column additions ──────────────────────────────────────────
try { db.exec("ALTER TABLE hires ADD COLUMN session_id TEXT NOT NULL DEFAULT 'legacy'"); } catch (_) {}

// ── Onboarding checklist template ─────────────────────────────────────────────

const TASK_TEMPLATES = [
  { day: 0,  title: 'IT setup request',               assigned_to: 'IT' },
  { day: 0,  title: 'System access provisioned',      assigned_to: 'IT' },
  { day: 1,  title: 'Welcome email sent',             assigned_to: 'HR' },
  { day: 1,  title: 'Handbook sign-off',              assigned_to: 'Hire' },
  { day: 1,  title: '1:1 with manager scheduled',    assigned_to: 'Manager' },
  { day: 3,  title: 'Benefits enrollment',            assigned_to: 'Hire' },
  { day: 5,  title: 'Security training completed',   assigned_to: 'Hire' },
  { day: 14, title: '30-day goal document submitted', assigned_to: 'Hire' },
];

// Dept portals are created dynamically based on actual assigned_to values in the task list

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

// ── Prepared statements ───────────────────────────────────────────────────────

const stmtInsertHire = db.prepare(`
  INSERT INTO hires (name, email, role, department, start_date, manager_name, manager_email, token, session_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const stmtInsertTask = db.prepare(`
  INSERT INTO tasks (hire_id, title, assigned_to, due_date)
  VALUES (?, ?, ?, ?)
`);

const stmtInsertDeptPortal = db.prepare(`
  INSERT INTO dept_portals (token, hire_id, dept) VALUES (?, ?, ?)
`);

// ── Public API ────────────────────────────────────────────────────────────────

// taskAssignments: optional array of { assigned_to } indexed same as TASK_TEMPLATES
// Allows HR to override the default team for any non-Hire task at onboarding creation time.
function createOnboarding({ name, email, role, department, start_date, manager_name, manager_email, token, session_id, taskAssignments, includedIndices }) {
  db.exec('BEGIN');
  try {
    stmtInsertHire.run([name, email, role, department, start_date, manager_name, manager_email, token, session_id]);
    const hireId = db.prepare('SELECT last_insert_rowid() AS id').get().id;

    // Build resolved task list — apply per-task overrides and inclusion filter
    const resolvedTasks = TASK_TEMPLATES
      .map((t, i) => ({
        ...t,
        assigned_to: (taskAssignments?.[i]?.assigned_to?.trim()) || t.assigned_to,
        included: !includedIndices || includedIndices.includes(i),
      }))
      .filter(t => t.included);

    for (const t of resolvedTasks) {
      stmtInsertTask.run([hireId, t.title, t.assigned_to, addDays(start_date, t.day)]);
    }

    // Auto-create dept portals for every unique non-Hire assignee
    const depts = [...new Set(resolvedTasks.filter(t => t.assigned_to !== 'Hire').map(t => t.assigned_to))];
    for (const dept of depts) {
      stmtInsertDeptPortal.run([uuidv4(), hireId, dept]);
    }

    db.exec('COMMIT');
    return hireId;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = {
  TASK_TEMPLATES,
  createOnboarding,

  // ── Session-scoped reads (HR portal) ─────────────────────────────────────

  getAllHires(sessionId) {
    return db.prepare('SELECT * FROM hires WHERE session_id = ? ORDER BY start_date ASC').all([sessionId]);
  },

  getHireById(id, sessionId) {
    return db.prepare('SELECT * FROM hires WHERE id = ? AND session_id = ?').get([id, sessionId]);
  },

  // ── Token-based reads (hire + dept portals) ───────────────────────────────

  getHireByToken(token) {
    return db.prepare('SELECT * FROM hires WHERE token = ?').get([token]);
  },

  getDeptPortalByToken(token) {
    return db.prepare(`
      SELECT dp.*, h.name AS hire_name, h.role AS hire_role, h.department AS hire_dept,
             h.start_date, h.manager_name, h.manager_email
      FROM   dept_portals dp
      JOIN   hires h ON dp.hire_id = h.id
      WHERE  dp.token = ?
    `).get([token]);
  },

  getDeptPortalsByHireId(hireId) {
    return db.prepare('SELECT * FROM dept_portals WHERE hire_id = ? ORDER BY dept ASC').all([hireId]);
  },

  // ── Tasks ─────────────────────────────────────────────────────────────────

  getTasksByHireId(hireId) {
    return db.prepare('SELECT * FROM tasks WHERE hire_id = ? ORDER BY due_date ASC, id ASC').all([hireId]);
  },

  getTasksByHireAndDept(hireId, dept) {
    return db.prepare('SELECT * FROM tasks WHERE hire_id = ? AND assigned_to = ? ORDER BY due_date ASC, id ASC').all([hireId, dept]);
  },

  getTaskById(taskId) {
    return db.prepare('SELECT * FROM tasks WHERE id = ?').get([taskId]);
  },

  getOverdueTasks(sessionId) {
    return db.prepare(`
      SELECT t.*, h.name AS hire_name, h.email AS hire_email, h.manager_email
      FROM   tasks t
      JOIN   hires h ON t.hire_id = h.id
      WHERE  h.session_id = ?
        AND  t.due_date < date('now')
        AND  t.status != 'complete'
      ORDER  BY t.hire_id, t.due_date
    `).all([sessionId]);
  },

  // ── Writes ────────────────────────────────────────────────────────────────

  completeTask(taskId, completedBy) {
    return db.prepare(`
      UPDATE tasks SET status = 'complete', completed_by = ?, completed_at = datetime('now')
      WHERE id = ?
    `).run([completedBy, taskId]);
  },

  updateHire(id, sessionId, { name, email, role, department, start_date, manager_name, manager_email }) {
    return db.prepare(`
      UPDATE hires SET name=?, email=?, role=?, department=?, start_date=?, manager_name=?, manager_email=?
      WHERE id=? AND session_id=?
    `).run([name, email, role, department, start_date, manager_name, manager_email, id, sessionId]);
  },

  deleteHire(id, sessionId) {
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM tasks WHERE hire_id=?').run([id]);
      db.prepare('DELETE FROM dept_portals WHERE hire_id=?').run([id]);
      db.prepare('DELETE FROM hires WHERE id=? AND session_id=?').run([id, sessionId]);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  },

  getProgress(hireId) {
    const tasks = db.prepare('SELECT status FROM tasks WHERE hire_id = ?').all([hireId]);
    const total    = tasks.length;
    const complete = tasks.filter(t => t.status === 'complete').length;
    return { total, complete, pct: total ? Math.round((complete / total) * 100) : 0 };
  },

  purgeOldRecords() {
    db.exec(`DELETE FROM tasks       WHERE hire_id IN (SELECT id FROM hires WHERE created_at < datetime('now', '-24 hours'))`);
    db.exec(`DELETE FROM dept_portals WHERE hire_id IN (SELECT id FROM hires WHERE created_at < datetime('now', '-24 hours'))`);
    db.exec(`DELETE FROM hires WHERE created_at < datetime('now', '-24 hours')`);
  },
};
