const express = require('express');
const path = require('path');
const { withDb, getAllAnimals, getAnimalById, upsertAnimal, deleteAnimalById, deleteAllAnimals, getSettings, saveSettings, replaceAllAnimals } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '50mb' }));

// Serve static files
app.use(express.static(path.join(__dirname)));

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
app.listen(PORT, () => {
  console.log(`Sheep Pedigree Manager server running at http://localhost:${PORT}`);
  console.log(`Open your browser to http://localhost:${PORT}`);
});
