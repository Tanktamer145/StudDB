const express = require('express');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { withDb, getAllAnimals, getAnimalById, upsertAnimal, deleteAnimalById, deleteAllAnimals, getSettings, saveSettings, replaceAllAnimals, getUserByUsername, insertUser, updateUserPassword, getAllUsers, replaceAllUsers } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'replace-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000
  }
}));

// Enable CORS for browser clients accessing this API from other origins
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Serve static files without browser caching so updated frontend files are always loaded
app.use(express.static(path.join(__dirname), {
  etag: false,
  maxAge: 0,
  setHeaders: (res, filePath) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  }
}));

// Initialize database (async)
let dbReady = false;
(async () => {
  const { initDB } = require('./database');
  await initDB();
  dbReady = true;
  console.log('Database initialized');
})().catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});

// Middleware to wait for DB
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') && !dbReady) {
    return res.status(503).json({ error: 'Database not ready yet' });
  }
  next();
});

function ensureAuthenticated(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }
  res.status(401).json({ error: 'Unauthorized' });
}

function ensureAdmin(req, res, next) {
  if (req.session && req.session.user && req.session.user.role === 'admin') {
    return next();
  }
  res.status(403).json({ error: 'Admin access required' });
}

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    const user = await withDb(db => getUserByUsername(db, username));
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const valid = bcrypt.compareSync(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
    req.session.user = { username: user.username, role: user.role };
    res.json({ username: user.username, role: user.role });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  if (req.session) {
    req.session.destroy(() => {
      res.json({ success: true });
    });
  } else {
    res.json({ success: true });
  }
});

app.get('/api/auth/me', (req, res) => {
  if (req.session && req.session.user) {
    return res.json(req.session.user);
  }
  res.status(401).json({ error: 'Unauthorized' });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, password, role } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    const users = await withDb(db => getAllUsers(db));
    const activeUsers = users.filter(u => u.passwordHash && u.passwordHash.trim() !== '');
    const isFirstUser = activeUsers.length === 0;
    if (!isFirstUser) {
      if (!req.session || !req.session.user || req.session.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
      }
    }
    const existing = await withDb(db => getUserByUsername(db, username));
    const hash = bcrypt.hashSync(password, 10);
    const assignedRole = isFirstUser ? 'admin' : (role === 'admin' ? 'admin' : 'user');

    if (existing) {
      if (existing.passwordHash && existing.passwordHash.trim() !== '') {
        return res.status(409).json({ error: 'Username already exists' });
      }
      await withDb(db => updateUserPassword(db, username, hash, assignedRole));
      return res.json({ success: true, firstUser: isFirstUser });
    }

    await withDb(db => insertUser(db, {
      username,
      passwordHash: hash,
      role: assignedRole,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }));
    res.json({ success: true, firstUser: isFirstUser });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/reset-password', ensureAuthenticated, ensureAdmin, async (req, res) => {
  try {
    const { username, newPassword } = req.body;
    if (!username || !newPassword) {
      return res.status(400).json({ error: 'Username and new password are required' });
    }
    const user = await withDb(db => getUserByUsername(db, username));
    if (!user) return res.status(404).json({ error: 'User not found' });
    const hash = bcrypt.hashSync(newPassword, 10);
    await withDb(db => updateUserPassword(db, username, hash));
    res.json({ success: true });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Password reset failed' });
  }
});

app.get('/api/auth/users', ensureAuthenticated, ensureAdmin, async (req, res) => {
  try {
    const users = await withDb(db => getAllUsers(db));
    res.json(users.map(u => ({ username: u.username, role: u.role, createdAt: u.createdAt, updatedAt: u.updatedAt })));
  } catch (err) {
    console.error('Error getting users:', err);
    res.status(500).json({ error: 'Failed to get users' });
  }
});

app.use('/api', ensureAuthenticated);

// ===== ANIMALS API =====

app.get('/api/animals', async (req, res) => {
  try {
    const animals = await withDb(db => getAllAnimals(db));
    res.json(animals);
  } catch (err) {
    console.error('Error getting animals:', err);
    res.status(500).json({ error: 'Failed to get animals' });
  }
});

app.get('/api/animals/:id', async (req, res) => {
  try {
    const animal = await withDb(db => getAnimalById(db, req.params.id));
    if (!animal) return res.status(404).json({ error: 'Animal not found' });
    res.json(animal);
  } catch (err) {
    console.error('Error getting animal:', err);
    res.status(500).json({ error: 'Failed to get animal' });
  }
});

app.post('/api/animals', async (req, res) => {
  try {
    const animal = req.body;
    if (!animal.id && !animal.tagNo) {
      return res.status(400).json({ error: 'Animal must have an id or tagNo' });
    }
    if (!animal.id) animal.id = animal.tagNo;
    await withDb(db => { upsertAnimal(db, animal); });
    const saved = await withDb(db => getAnimalById(db, animal.id));
    res.json(saved);
  } catch (err) {
    console.error('Error saving animal:', err);
    res.status(500).json({ error: 'Failed to save animal' });
  }
});

app.delete('/api/animals/:id', async (req, res) => {
  try {
    await withDb(db => deleteAnimalById(db, req.params.id));
    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting animal:', err);
    res.status(500).json({ error: 'Failed to delete animal' });
  }
});

app.delete('/api/animals', async (req, res) => {
  try {
    await withDb(db => deleteAllAnimals(db));
    res.json({ success: true });
  } catch (err) {
    console.error('Error clearing animals:', err);
    res.status(500).json({ error: 'Failed to clear animals' });
  }
});

app.put('/api/animals', async (req, res) => {
  try {
    const animals = req.body;
    if (!Array.isArray(animals)) {
      return res.status(400).json({ error: 'Body must be an array of animals' });
    }
    await withDb(db => replaceAllAnimals(db, animals));
    res.json({ success: true, count: animals.length });
  } catch (err) {
    console.error('Error replacing animals:', err);
    res.status(500).json({ error: 'Failed to replace animals' });
  }
});

// ===== SETTINGS API =====

app.get('/api/settings', async (req, res) => {
  try {
    const settings = await withDb(db => getSettings(db));
    res.json(settings);
  } catch (err) {
    console.error('Error getting settings:', err);
    res.status(500).json({ error: 'Failed to get settings' });
  }
});

app.put('/api/settings', async (req, res) => {
  try {
    await withDb(db => saveSettings(db, req.body));
    res.json({ success: true });
  } catch (err) {
    console.error('Error saving settings:', err);
    res.status(500).json({ error: 'Failed to save settings' });
  }
});

// ===== EXPORT / IMPORT =====

app.get('/api/export', async (req, res) => {
  try {
    const animals = await withDb(db => getAllAnimals(db));
    const settings = await withDb(db => getSettings(db));
    res.json({
      animals,
      settings,
      lastSaved: new Date().toISOString(),
      version: '2.0'
    });
  } catch (err) {
    console.error('Error exporting data:', err);
    res.status(500).json({ error: 'Failed to export data' });
  }
});

app.post('/api/import', async (req, res) => {
  try {
    const data = req.body;
    if (data.animals && Array.isArray(data.animals)) {
      await withDb(db => replaceAllAnimals(db, data.animals));
    }
    if (data.settings) {
      await withDb(db => saveSettings(db, data.settings));
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Error importing data:', err);
    res.status(500).json({ error: 'Failed to import data' });
  }
});

// ===== STATS =====

app.get('/api/stats', async (req, res) => {
  try {
    const animals = await withDb(db => getAllAnimals(db));
    const total = animals.length;
    const males = animals.filter(a => a.sex === 'Male').length;
    const females = animals.filter(a => a.sex === 'Female').length;
    const withWeights = animals.filter(a => a.weights && a.weights.length > 0).length;
    res.json({ total, males, females, withWeights });
  } catch (err) {
    console.error('Error getting stats:', err);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Sheep Pedigree Manager server running at http://localhost:${PORT}`);
  console.log(`Accessible on the LAN at http://<your-ip>:${PORT}`);
  console.log(`Open your browser to http://localhost:${PORT}`);
});
