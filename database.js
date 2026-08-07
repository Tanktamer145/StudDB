const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, 'data.db');

const ANIMAL_COLUMNS = [
  'id', 'tagNo', 'name', 'breeder', 'owner', 'sex', 'breed', 'dob',
  'multiple', 'sire', 'dam', 'paternalSire', 'paternalDam',
  'maternalSire', 'maternalDam', 'notes', 'imported', 'weights',
  'gp1_1', 'gp1_2', 'gp1_3', 'gp1_4',
  'gp2_1', 'gp2_2', 'gp2_3', 'gp2_4',
  'gp3_1', 'gp3_2', 'gp3_3', 'gp3_4', 'gp3_5', 'gp3_6', 'gp3_7', 'gp3_8',
  'gp4_1', 'gp4_2', 'gp4_3', 'gp4_4', 'gp4_5', 'gp4_6', 'gp4_7', 'gp4_8',
  'gp4_9', 'gp4_10', 'gp4_11', 'gp4_12', 'gp4_13', 'gp4_14', 'gp4_15', 'gp4_16',
  'gp5_1', 'gp5_2', 'gp5_3', 'gp5_4', 'gp5_5', 'gp5_6', 'gp5_7', 'gp5_8',
  'gp5_9', 'gp5_10', 'gp5_11', 'gp5_12', 'gp5_13', 'gp5_14', 'gp5_15', 'gp5_16',
  'gp6_1', 'gp6_2', 'gp6_3', 'gp6_4', 'gp6_5', 'gp6_6', 'gp6_7', 'gp6_8',
  'gp6_9', 'gp6_10', 'gp6_11', 'gp6_12', 'gp6_13', 'gp6_14', 'gp6_15', 'gp6_16'
];

const SETTINGS_DEFAULTS = {
  itemsPerPage: 24,
  defaultSort: 'tagDesc',
  defaultFilter: 'all',
  defaultBreeder: '',
  defaultBreed: '',
  logoUrl: '',
  logoData: '',
  autoSaveInterval: 5
};

const USER_COLUMNS = ['username', 'passwordHash', 'role', 'createdAt', 'updatedAt'];

function saveDb(db) {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

function createUsersTable(db) {
  const userCols = USER_COLUMNS.map(c => `"${c}" TEXT`).join(', ');
  db.run(`CREATE TABLE IF NOT EXISTS users (${userCols})`);
}

function rowToUser(row) {
  return {
    username: row.username || '',
    passwordHash: row.passwordHash || '',
    role: row.role || 'user',
    createdAt: row.createdAt || '',
    updatedAt: row.updatedAt || ''
  };
}

function userToRow(user) {
  const row = {};
  for (const col of USER_COLUMNS) {
    row[col] = user[col] !== undefined && user[col] !== null ? String(user[col]) : '';
  }
  return row;
}

function getAllUsers(db) {
  const results = db.exec('SELECT * FROM users');
  if (results.length === 0) return [];
  const { columns, values } = results[0];
  return values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return rowToUser(obj);
  });
}

function getUserByUsername(db, username) {
  const escaped = username.replace(/'/g, "''");
  const results = db.exec(`SELECT * FROM users WHERE username = '${escaped}'`);
  if (results.length === 0 || results[0].values.length === 0) return null;
  const { columns, values } = results[0];
  const obj = {};
  columns.forEach((col, i) => {
    obj[col] = values[0][i];
  });
  return rowToUser(obj);
}

function insertUser(db, user) {
  const data = userToRow(user);
  const cols = USER_COLUMNS.map(c => `"${c}"`).join(', ');
  const vals = USER_COLUMNS.map(c => `'${String(data[c] || '').replace(/'/g, "''")}'`).join(', ');
  db.run(`INSERT INTO users (${cols}) VALUES (${vals})`);
}

function updateUserPassword(db, username, passwordHash, role) {
  const escaped = username.replace(/'/g, "''");
  const updatedAt = new Date().toISOString().replace(/'/g, "''");
  const roleUpdate = role ? `, role = '${role.replace(/'/g, "''")}'` : '';
  db.run(`UPDATE users SET passwordHash = '${passwordHash.replace(/'/g, "''")}'${roleUpdate}, updatedAt = '${updatedAt}' WHERE username = '${escaped}'`);
}

function loadOrCreateDb(SQL) {
  let db;
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }
  return db;
}

function createTables(db) {
  const animalCols = ANIMAL_COLUMNS.map(c => `"${c}" TEXT`).join(', ');
  db.run(`CREATE TABLE IF NOT EXISTS animals (${animalCols})`);
  db.run(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);
  createUsersTable(db);
}

let ready = null;

async function initDB() {
  if (ready) return ready;
  ready = (async () => {
    const SQL = await initSqlJs();
    const db = loadOrCreateDb(SQL);
    createTables(db);

    saveDb(db);
    db.close();
    return { SQL, dbPath: DB_PATH };
  })();
  return ready;
}

function getDb(SQL) {
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    return new SQL.Database(buffer);
  }
  return new SQL.Database();
}

function getAllAnimals(db) {
  const results = db.exec('SELECT * FROM animals');
  if (results.length === 0) return [];
  const { columns, values } = results[0];
  return values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return rowToAnimal(obj);
  });
}

function getAnimalById(db, id) {
  const results = db.exec(`SELECT * FROM animals WHERE id = '${id.replace(/'/g, "''")}'`);
  if (results.length === 0 || results[0].values.length === 0) return null;
  const { columns, values } = results[0];
  const obj = {};
  columns.forEach((col, i) => {
    obj[col] = values[0][i];
  });
  return rowToAnimal(obj);
}

function upsertAnimal(db, animal) {
  const data = animalToRow(animal);
  const exists = db.exec(`SELECT id FROM animals WHERE id = '${data.id.replace(/'/g, "''")}'`);
  if (exists.length > 0 && exists[0].values.length > 0) {
    const sets = ANIMAL_COLUMNS.map(c => `"${c}" = '${String(data[c] || '').replace(/'/g, "''")}'`).join(', ');
    db.run(`UPDATE animals SET ${sets} WHERE id = '${data.id.replace(/'/g, "''")}'`);
  } else {
    const cols = ANIMAL_COLUMNS.map(c => `"${c}"`).join(', ');
    const vals = ANIMAL_COLUMNS.map(c => `'${String(data[c] || '').replace(/'/g, "''")}'`).join(', ');
    db.run(`INSERT INTO animals (${cols}) VALUES (${vals})`);
  }
}

function deleteAnimalById(db, id) {
  db.run(`DELETE FROM animals WHERE id = '${id.replace(/'/g, "''")}'`);
}

function deleteAllAnimals(db) {
  db.run('DELETE FROM animals');
}

function getSettings(db) {
  const settings = { ...SETTINGS_DEFAULTS };
  const results = db.exec('SELECT key, value FROM settings');
  if (results.length > 0) {
    results[0].values.forEach(([key, value]) => {
      try {
        settings[key] = JSON.parse(value);
      } catch {
        settings[key] = value;
      }
    });
  }
  return settings;
}

function saveSettings(db, newSettings) {
  for (const [key, value] of Object.entries(newSettings)) {
    const escapedKey = key.replace(/'/g, "''");
    const escapedValue = JSON.stringify(value).replace(/'/g, "''");
    db.run(`INSERT OR REPLACE INTO settings (key, value) VALUES ('${escapedKey}', '${escapedValue}')`);
  }
}

function replaceAllAnimals(db, animals) {
  db.run('DELETE FROM animals');
  const cols = ANIMAL_COLUMNS.map(c => `"${c}"`).join(', ');
  for (const a of animals) {
    const data = animalToRow(a);
    const vals = ANIMAL_COLUMNS.map(c => `'${String(data[c] || '').replace(/'/g, "''")}'`).join(', ');
    db.run(`INSERT INTO animals (${cols}) VALUES (${vals})`);
  }
}

function replaceAllUsers(db, users) {
  db.run('DELETE FROM users');
  const cols = USER_COLUMNS.map(c => `"${c}"`).join(', ');
  for (const u of users) {
    const data = userToRow(u);
    const vals = USER_COLUMNS.map(c => `'${String(data[c] || '').replace(/'/g, "''")}'`).join(', ');
    db.run(`INSERT INTO users (${cols}) VALUES (${vals})`);
  }
}

function rowToAnimal(row) {
  const animal = {};
  for (const col of ANIMAL_COLUMNS) {
    if (col === 'weights') {
      animal.weights = row.weights ? JSON.parse(row.weights) : [];
    } else if (col === 'imported') {
      animal.imported = row.imported === 'true' || row.imported === true;
    } else {
      animal[col] = row[col] || '';
    }
  }
  return animal;
}

function animalToRow(animal) {
  const row = {};
  for (const col of ANIMAL_COLUMNS) {
    if (col === 'weights') {
      row[col] = JSON.stringify(animal.weights || []);
    } else if (col === 'imported') {
      row[col] = animal.imported ? 'true' : '';
    } else {
      row[col] = animal[col] !== undefined && animal[col] !== null ? String(animal[col]) : '';
    }
  }
  return row;
}

// High-level API for server.js — wraps open/close
async function withDb(fn) {
  const { SQL } = await initDB();
  const db = getDb(SQL);
  try {
    const result = await fn(db);
    saveDb(db);
    return result;
  } finally {
    db.close();
  }
}

module.exports = {
  initDB,
  withDb,
  getAllAnimals,
  getAnimalById,
  upsertAnimal,
  deleteAnimalById,
  deleteAllAnimals,
  getSettings,
  saveSettings,
  replaceAllAnimals,
  getAllUsers,
  getUserByUsername,
  insertUser,
  updateUserPassword,
  replaceAllUsers
};
