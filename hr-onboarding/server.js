const express      = require('express');
const cookieParser = require('cookie-parser');
const { v4: uuidv4 } = require('uuid');

const app  = express();
const PORT = 3003;

const COOKIE_SECRET = process.env.COOKIE_SECRET;
if (!COOKIE_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    console.error('[FATAL] COOKIE_SECRET environment variable is not set. Refusing to start in production without it.');
    process.exit(1);
  }
  console.warn('[WARN] COOKIE_SECRET is not set. Using an insecure default — set this variable before deploying.');
}
const _COOKIE_SECRET = COOKIE_SECRET || 'hr-onboard-demo-s3cr3t-change-in-prod';

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser(_COOKIE_SECRET));

// ── Demo session middleware ────────────────────────────────────────────────────
// Every browser gets a private UUID stored in a signed, httpOnly cookie.
// req.sessionId is available to every route handler below.
app.use((req, res, next) => {
  let sid = req.signedCookies.sid;
  if (!sid) {
    sid = uuidv4();
    res.cookie('sid', sid, {
      signed:   true,
      maxAge:   7 * 24 * 60 * 60 * 1000, // 7 days
      httpOnly: true,
      sameSite: 'lax',
    });
  }
  req.sessionId = sid;
  next();
});

const hrRoutes         = require('./routes/hr');
const onboardingRoutes = require('./routes/onboarding');
const deptRoutes       = require('./routes/dept');

app.use('/hr', hrRoutes);
app.use('/onboarding', onboardingRoutes);
app.use('/dept', deptRoutes);

app.get('/', (req, res) => res.redirect('/hr'));

app.listen(PORT, () => {
  console.log(`\n  ┌──────────────────────────────────────────┐`);
  console.log(`  │  HR Onboarding System                    │`);
  console.log(`  │  http://localhost:${PORT}                   │`);
  console.log(`  ├──────────────────────────────────────────┤`);
  console.log(`  │  HR Portal    → /hr                      │`);
  console.log(`  │  Dashboard    → /hr/dashboard            │`);
  console.log(`  │  Reminders    → /hr/send-reminders       │`);
  console.log(`  └──────────────────────────────────────────┘\n`);
});
