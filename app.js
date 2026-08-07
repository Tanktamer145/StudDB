        // ============================================================================
        // GLOBAL STATE & CONFIGURATION
        // Main data store and UI state variables
        // ============================================================================

        const DEFAULT_API_BASE = window.location.origin;
        const configuredApiBase = window.API_BASE || document.querySelector('meta[name="api-base"]')?.content?.trim();
        const API_BASE = configuredApiBase || DEFAULT_API_BASE;
        console.info('Using API_BASE:', API_BASE);

        async function apiFetch(path, options = {}) {
            const url = path.startsWith('http://') || path.startsWith('https://') ? path : new URL(path, API_BASE).toString();
            return fetch(url, {
                credentials: 'include',
                ...options
            });
        }

        // Main data array - stores all animal records from server
        let animals = [];
        
        // Current view mode: 'list' or 'detail'
        let currentView = 'list';
        
        // Filtered/sorted animal list for current page display
        let filteredAnimals = [];
        
        // Current page number in pagination
        let currentPage = 1;
        
        // User preferences and display settings
        let settings = {
            itemsPerPage: 24,
            defaultSort: 'tagDesc',
            defaultFilter: 'all',
            defaultBreeder: '',
            defaultBreed: '',
            logoUrl: '',
            logoData: '',
            autoSaveInterval: 5
        };
        
        // Auto-save interval timer
        let autoSaveTimer = null;
        let currentUser = null;
        
        function showAuthPage(panelId = 'loginPanel') {
            document.getElementById('authPage').classList.remove('hidden');
            document.getElementById('mainContent').classList.add('hidden');
            ['loginPanel', 'registerPanel', 'adminPanel'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.classList.add('hidden');
            });
            document.getElementById(panelId).classList.remove('hidden');
            clearAuthErrors();
        }

        function closeAuthPage() {
            document.getElementById('authPage').classList.add('hidden');
            document.getElementById('mainContent').classList.remove('hidden');
        }

        function setLoginError(message) {
            const el = document.getElementById('authError');
            if (el) el.textContent = message;
        }

        function setRegisterError(message) {
            const el = document.getElementById('registerError');
            if (el) el.textContent = message;
        }

        function setAdminError(message) {
            const el = document.getElementById('adminError');
            if (el) el.textContent = message;
        }

        function clearAuthErrors() {
            setLoginError('');
            setRegisterError('');
            setAdminError('');
        }

        function showLogin() {
            showAuthPage('loginPanel');
        }

        function showRegistration() {
            showAuthPage('registerPanel');
        }

        function showAdminPage() {
            if (!currentUser || currentUser.role !== 'admin') {
                showToast('Admin access required', 'error');
                return;
            }
            showAuthPage('adminPanel');
            loadUsers();
        }

        async function checkAuth() {
            try {
                const res = await apiFetch('/api/auth/me');
                if (!res.ok) return false;
                currentUser = await res.json();
                return true;
            } catch (err) {
                console.error('Auth check failed:', err);
                return false;
            }
        }

        function updateAuthButtons() {
            const adminBtn = document.getElementById('adminUsersBtn');
            const logoutBtn = document.getElementById('logoutBtn');
            if (adminBtn) {
                adminBtn.style.display = currentUser && currentUser.role === 'admin' ? 'inline-flex' : 'none';
            }
            if (logoutBtn) {
                logoutBtn.style.display = currentUser ? 'inline-flex' : 'none';
            }
        }

        async function initializeApp() {
            showAuthPage('loginPanel');
            const authenticated = await checkAuth();
            updateAuthButtons();
            if (authenticated) {
                closeAuthPage();
                await initializeData();
                loadSettings();
                renderAnimalList();
                startAutoSave();
            } else {
                showLogin();
            }
        }

        async function login() {
            clearAuthErrors();
            const username = document.getElementById('authUsername').value.trim();
            const password = document.getElementById('authPassword').value.trim();
            if (!username || !password) {
                setLoginError('Username and password are required');
                return;
            }

            try {
                const res = await apiFetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });

                if (!res.ok) {
                    const error = await res.json().catch(() => ({}));
                    setLoginError(error.error || 'Login failed');
                    return;
                }

                currentUser = await res.json();
                updateAuthButtons();
                closeAuthPage();
                await initializeData();
                loadSettings();
                renderAnimalList();
                startAutoSave();
            } catch (err) {
                console.error('Login failed:', err);
                setLoginError('Login failed');
            }
        }

        async function registerUser() {
            clearAuthErrors();
            const username = document.getElementById('registerUsername').value.trim();
            const password = document.getElementById('registerPassword').value.trim();
            const role = document.getElementById('registerRole').value;
            if (!username || !password) {
                setRegisterError('Username and password are required');
                return;
            }

            try {
                const res = await apiFetch('/api/auth/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password, role })
                });

                const data = await res.json();
                if (!res.ok) {
                    setRegisterError(data.error || 'Registration failed');
                    return;
                }

                if (!currentUser) {
                    const loginRes = await apiFetch('/api/auth/login', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ username, password })
                    });
                    if (!loginRes.ok) {
                        const loginData = await loginRes.json().catch(() => ({}));
                        setRegisterError(loginData.error || 'Registration succeeded but login failed');
                        return;
                    }
                    currentUser = await loginRes.json();
                    updateAuthButtons();
                    closeAuthPage();
                    await initializeData();
                    loadSettings();
                    renderAnimalList();
                    startAutoSave();
                    showToast('Admin user created and logged in', 'success');
                    return;
                }

                showToast('User registered successfully', 'success');
                showAdminPage();
            } catch (err) {
                console.error('Registration failed:', err);
                setRegisterError('Registration failed');
            }
        }

        async function loadUsers() {
            setAdminError('');
            try {
                const res = await apiFetch('/api/auth/users');
                if (!res.ok) {
                    if (res.status === 401) {
                        showLogin();
                        return;
                    }
                    setAdminError('Failed to load users');
                    return;
                }
                const users = await res.json();
                const listHtml = users.map(user => `
                    <div class="auth-user-row">
                        <div class="auth-user-info">
                            <strong>${user.username}</strong> <span>(${user.role})</span>
                            <div class="auth-user-meta">Created: ${new Date(user.createdAt).toLocaleString()} | Updated: ${new Date(user.updatedAt).toLocaleString()}</div>
                        </div>
                        <div class="auth-user-actions">
                            <button class="btn btn-secondary btn-small" onclick="resetUserPassword('${user.username}')">Reset Password</button>
                        </div>
                    </div>
                `).join('');
                document.getElementById('userList').innerHTML = listHtml || '<p style="color:#b0b0b0;">No users found</p>';
            } catch (err) {
                console.error('Load users failed:', err);
                setAdminError('Failed to load users');
            }
        }

        async function resetUserPassword(username) {
            const newPassword = prompt(`Enter new password for ${username}:`);
            if (!newPassword) return;
            try {
                const res = await apiFetch('/api/auth/reset-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, newPassword })
                });
                if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    setAdminError(data.error || 'Password reset failed');
                    return;
                }
                showToast(`Password reset for ${username}`, 'success');
            } catch (err) {
                console.error('Password reset failed:', err);
                setAdminError('Password reset failed');
            }
        }

        async function logout() {
            try {
                await apiFetch('/api/auth/logout', { method: 'POST' });
            } catch (err) {
                console.error('Logout failed:', err);
            }
            currentUser = null;
            updateAuthButtons();
            showLogin();
        }

        // Google Sheets CSV export URL for data import
        const GOOGLE_SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/11DIZEbJ9bTTW5y9HF_cXX8JOtCY8NWAsvQN4Oi_ggig/export?format=csv&gid=758460766';

        // Google Sheets CSV export URL for weight tracking data
        const WEIGHT_SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/17LkZQsCp_NybXvZRcS7li5k63OwE4V7k3H6yrhp1BgI/export?format=csv&gid=0';

        // ============================================================================
        // STORAGE FUNCTIONS
        // Persist data to server-side SQLite database
        // ============================================================================

        async function saveToStorage() {
            try {
                const res = await apiFetch('/api/animals', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(animals)
                });
                if (!res.ok) throw new Error('Failed to save animals');
            } catch (err) {
                console.error('Error saving animals:', err);
                showToast('Failed to save to server', 'error');
            }
        }

        async function saveSettings() {
            try {
                const res = await apiFetch('/api/settings', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(settings)
                });
                if (!res.ok) throw new Error('Failed to save settings');
            } catch (err) {
                console.error('Error saving settings:', err);
                showToast('Failed to save settings to server', 'error');
            }
        }

        async function loadAnimalsFromServer() {
            try {
                const res = await apiFetch('/api/animals');
                if (res.ok) {
                    animals = await res.json();
                }
            } catch (err) {
                console.error('Error loading animals:', err);
            }
        }

        async function loadSettingsFromServer() {
            try {
                const res = await apiFetch('/api/settings');
                if (res.ok) {
                    const serverSettings = await res.json();
                    settings = { ...settings, ...serverSettings };
                }
            } catch (err) {
                console.error('Error loading settings:', err);
            }
        }

        // ============================================================================
        // AUTO-SAVE FUNCTIONS
        // Automatically save to server at configured intervals
        // ============================================================================

        function startAutoSave() {
            if (autoSaveTimer) {
                clearInterval(autoSaveTimer);
                autoSaveTimer = null;
            }

            const intervalMinutes = settings.autoSaveInterval || 0;
            if (intervalMinutes === 0) return;

            const intervalMs = intervalMinutes * 60 * 1000;

            autoSaveTimer = setInterval(() => {
                saveToStorage();
                showAutoSaveNotification();
            }, intervalMs);
        }

        function showAutoSaveNotification() {
            const now = new Date();
            const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            const existing = document.querySelector('.auto-save-notification');
            if (existing) existing.remove();

            const notification = document.createElement('div');
            notification.className = 'auto-save-notification';
            notification.textContent = `✓ Auto-saved at ${timeStr}`;
            document.body.appendChild(notification);

            setTimeout(() => {
                if (notification.parentNode) {
                    notification.remove();
                }
            }, 3000);
        }

        function updateLastSavedDisplay() {
            const lastSavedEl = document.getElementById('statsLastSaved');
            if (!lastSavedEl) return;
            lastSavedEl.textContent = 'Saved to server';
        }

        setInterval(updateLastSavedDisplay, 60000);

        async function exportBackup() {
            try {
                const res = await apiFetch('/api/export');
                const data = await res.json();
                
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'sheep-pedigree-backup-' + new Date().toISOString().split('T')[0] + '.json';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                
                showToast('Backup exported successfully!', 'success');
            } catch (err) {
                console.error('Error exporting backup:', err);
                showToast('Error exporting backup', 'error');
            }
        }

        async function importBackup(event) {
            const file = event.target.files[0];
            if (!file) return;
            
            try {
                const text = await file.text();
                const data = JSON.parse(text);
                
                const res = await apiFetch('/api/import', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                if (!res.ok) throw new Error('Import failed');
                
                if (data.animals) animals = data.animals;
                if (data.settings) settings = { ...settings, ...data.settings };
                
                applyFiltersAndSort();
                showToast('Backup imported successfully!', 'success');
            } catch (error) {
                console.error('Error importing backup:', error);
                showToast('Error importing backup. Make sure it is a valid JSON file.', 'error');
            }
            
            event.target.value = '';
        }

        function updateStorageStatus() {
            const statusEl = document.getElementById('storageLocationStatus');
            if (statusEl) statusEl.textContent = 'Server Database (SQLite)';
        }

        function updateSettings() {
            settings.itemsPerPage = parseInt(document.getElementById('itemsPerPage').value);
            settings.defaultSort = document.getElementById('defaultSort').value;
            settings.defaultFilter = document.getElementById('defaultFilter').value;
            settings.defaultBreeder = document.getElementById('defaultBreeder').value;
            settings.defaultBreed = document.getElementById('defaultBreed').value;
            settings.logoUrl = document.getElementById('logoUrl').value;
            settings.autoSaveInterval = parseInt(document.getElementById('autoSaveInterval').value);
            saveSettings();
            applyFiltersAndSort();
            startAutoSave();
            showToast('Settings saved!', 'success');
        }

        function handleLogoUpload(input) {
            const file = input.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = function(e) {
                    settings.logoData = e.target.result;
                    settings.logoUrl = '';
                    document.getElementById('logoUrl').value = '';
                    saveSettings();
                    loadSettings();
                    showToast('Logo uploaded!', 'success');
                };
                reader.readAsDataURL(file);
            }
        }

        function clearLogo() {
            settings.logoData = '';
            settings.logoUrl = '';
            document.getElementById('logoUrl').value = '';
            document.getElementById('logoUpload').value = '';
            saveSettings();
            loadSettings();
            showToast('Logo cleared!', 'success');
        }

        function loadSettings() {
            document.getElementById('itemsPerPage').value = settings.itemsPerPage;
            document.getElementById('defaultSort').value = settings.defaultSort;
            document.getElementById('defaultFilter').value = settings.defaultFilter;
            document.getElementById('defaultBreeder').value = settings.defaultBreeder || '';
            document.getElementById('defaultBreed').value = settings.defaultBreed || '';
            document.getElementById('logoUrl').value = settings.logoUrl || '';
            document.getElementById('autoSaveInterval').value = settings.autoSaveInterval || 5;
            
            const preview = document.getElementById('logoPreview');
            if (settings.logoData) {
                preview.innerHTML = '<img src="' + settings.logoData + '" style="max-height: 50px; border: 1px solid #444;">';
            } else {
                preview.innerHTML = '';
            }
        }

        async function importFromGoogleSheets() {
            try {
                const response = await fetch(GOOGLE_SHEET_CSV_URL);
                if (!response.ok) throw new Error('Failed to fetch data');
                
                const csvText = await response.text();
                const lines = csvText.split('\n');
                const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
                
                const importedAnimals = [];
                
                for (let i = 1; i < lines.length; i++) {
                    if (!lines[i].trim()) continue;
                    
                    const values = parseCSVLine(lines[i]);
                    const row = {};
                    headers.forEach((header, index) => {
                        row[header] = values[index] ? values[index].trim().replace(/^"|"$/g, '') : '';
                    });
                    
                    const tagNo = row['Tag Number'];
                    if (!tagNo || tagNo === 'Tag Number') continue;
                    
                    const sexMap = { 'Male': 'Male', 'Female': 'Female', 'male': 'Male', 'female': 'Female' };
                    const sex = sexMap[row['SEX']] || 'Male';
                    
                    let dob = '';
                    if (row['Birth Date']) {
                        const dateParts = row['Birth Date'].split('/');
                        if (dateParts.length === 3) {
                            dob = `${dateParts[2]}-${dateParts[1].padStart(2, '0')}-${dateParts[0].padStart(2, '0')}`;
                        }
                    }
                    
                    let dam = row['Mother Tag Number'] || '';
                    let sire = row['Father Tag Number'] || '';
                    if (dam === 'Lost Tag') dam = '';
                    if (sire === 'Lost Tag') sire = '';
                    
                    importedAnimals.push({
                        id: tagNo,
                        tagNo: tagNo,
                        name: row['Name'] || '',
                        breeder: row['Breeder'] || '',
                        sex: sex,
                        breed: row['Breed'] || settings.defaultBreed || '',
                        dob: dob,
                        multiple: row['Multiple'] || 'Single',
                        sire: sire,
                        dam: dam,
                        paternalSire: '',
                        paternalDam: '',
                        maternalSire: '',
                        maternalDam: '',
                        notes: row['Notes'] || '',
                        imported: true
                    });
                }
                
                return importedAnimals;
            } catch (error) {
                console.error('Import error:', error);
                return [];
            }
        }

        let pendingWeightData = [];

        async function importWeightFromFile(event) {
            const file = event.target.files[0];
            if (!file) return;
            
            try {
                const csvText = await file.text();
                parseWeightCSVForMapping(csvText);
                event.target.value = '';
            } catch (error) {
                console.error('Weight import error:', error);
                showToast('Failed to read weight data', 'error');
            }
        }

        function parseWeightCSVForMapping(csvText) {
            let cleanText = csvText.replace(/^\uFEFF/, '');
            const lines = cleanText.split('\n');
            const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
            
            console.log('Headers found:', headers);
            
            const weightData = [];
            const referenceNumbers = new Set();
            
            for (let i = 1; i < lines.length; i++) {
                if (!lines[i].trim()) continue;
                
                const values = parseCSVLine(lines[i]);
                const row = {};
                headers.forEach((header, index) => {
                    row[header] = values[index] ? values[index].trim().replace(/^"|"$/g, '') : '';
                });
                
                const refNo = row['Referance number'] || row['Reference number'] || row['Referance Number'] || row['Reference Number'] || row['REFERENCE NUMBER'];
                let dateStr = row['Date'] || row['date'] || row['DATE'];
                const weight = parseFloat(row['Weight'] || row['weight'] || row['WEIGHT']);
                const comment = row['Comments'] || row['comments'] || row['COMMENT'] || row['Note'] || row['note'] || '';
                
                if (!refNo || refNo === 'Referance number' || isNaN(weight)) continue;
                
                let date = '';
                if (dateStr) {
                    const dateParts = dateStr.split('/');
                    if (dateParts.length === 3) {
                        let year = dateParts[2].trim();
                        if (year.length === 2) {
                            year = '20' + year;
                        }
                        date = `${year}-${dateParts[1].padStart(2, '0')}-${dateParts[0].padStart(2, '0')}`;
                    } else if (dateStr.includes('-')) {
                        date = dateStr;
                    }
                }
                
                if (!date) continue;
                
                referenceNumbers.add(refNo);
                weightData.push({ refNo, date, weight, comment });
            }
            
            const uniqueRefs = Array.from(referenceNumbers).sort();
            
            if (uniqueRefs.length === 0) {
                showToast('No valid weight data found. Headers: ' + headers.join(', '), 'error');
                return;
            }
            
            pendingWeightData = weightData;
            showWeightMappingModal(uniqueRefs);
        }

        function showWeightMappingModal(referenceNumbers) {
            const container = document.getElementById('weightMappingInputs');
            container.innerHTML = referenceNumbers.map(ref => `
                <div class="weight-mapping-row">
                    <label>Referance ${ref}:</label>
                    <input type="text" 
                           id="map_ref_${ref}" 
                           data-ref="${ref}"
                           placeholder="Enter Tag Number"
                           oninput="validateTagMapping(this)">
                    <span id="map_status_${ref}" class="tag-error"></span>
                </div>
            `).join('');
            
            document.getElementById('weightMappingModal').classList.add('active');
        }

        function closeWeightMappingModal() {
            document.getElementById('weightMappingModal').classList.remove('active');
            pendingWeightData = [];
        }

        function validateTagMapping(input) {
            const ref = input.dataset.ref;
            const tagNo = input.value.trim();
            const statusSpan = document.getElementById(`map_status_${ref}`);
            
            if (!tagNo) {
                statusSpan.textContent = '';
                statusSpan.className = 'tag-error';
                return;
            }
            
            const animal = animals.find(a => a.tagNo === tagNo);
            if (animal) {
                statusSpan.textContent = `✓ ${animal.tagNo}`;
                statusSpan.className = 'tag-valid';
            } else {
                statusSpan.textContent = 'Tag not found';
                statusSpan.className = 'tag-error';
            }
        }

        async function importWeightsWithMapping() {
            const mappingInputs = document.querySelectorAll('#weightMappingInputs input');
            const refToTagMap = {};
            
            for (const input of mappingInputs) {
                const ref = input.dataset.ref;
                const tagNo = input.value.trim();
                
                if (tagNo) {
                    const animal = animals.find(a => a.tagNo === tagNo);
                    if (animal) {
                        refToTagMap[ref] = tagNo;
                    }
                }
            }
            
            if (Object.keys(refToTagMap).length === 0) {
                showToast('Please map at least one reference number', 'error');
                return;
            }
            
            let importedCount = 0;
            let skippedCount = 0;
            
            for (const record of pendingWeightData) {
                const tagNo = refToTagMap[record.refNo];
                if (!tagNo) {
                    skippedCount++;
                    continue;
                }
                
                const animal = animals.find(a => a.tagNo === tagNo);
                if (!animal) {
                    skippedCount++;
                    continue;
                }
                
                if (!animal.weights) {
                    animal.weights = [];
                }
                
                const exists = animal.weights.some(w => w.date === record.date);
                if (exists) {
                    skippedCount++;
                    continue;
                }
                
                animal.weights.push({ date: record.date, weight: record.weight, comment: record.comment || '' });
                animal.weights.sort((a, b) => new Date(a.date) - new Date(b.date));
                importedCount++;
            }
            
            await saveToStorage();
            closeWeightMappingModal();

            if (importedCount > 0) {
                showToast(`Imported ${importedCount} weight records! (${skippedCount} skipped)`, 'success');
            } else {
                showToast('No new weight records to import', 'info');
            }
            
            pendingWeightData = [];
        }

        async function processWeightCSV(csvText) {
            const lines = csvText.split('\n');
            const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
            
            let importedCount = 0;
            let skippedCount = 0;
            
            for (let i = 1; i < lines.length; i++) {
                if (!lines[i].trim()) continue;
                
                const values = parseCSVLine(lines[i]);
                const row = {};
                headers.forEach((header, index) => {
                    row[header] = values[index] ? values[index].trim().replace(/^"|"$/g, '') : '';
                });
                
                const tagNo = row['Tag Number'] || row['tag number'] || row['TAG NUMBER'];
                let dateStr = row['Date'] || row['date'] || row['DATE'] || row['Weight Date'] || row['weight date'];
                const weight = parseFloat(row['Weight'] || row['weight'] || row['WEIGHT']);
                
                if (!tagNo || tagNo === 'Tag Number' || isNaN(weight)) {
                    skippedCount++;
                    continue;
                }
                
                const animal = animals.find(a => a.tagNo === tagNo);
                if (!animal) {
                    skippedCount++;
                    continue;
                }
                
                if (!animal.weights) {
                    animal.weights = [];
                }
                
                let date = '';
                if (dateStr) {
                    const dateParts = dateStr.split('/');
                    if (dateParts.length === 3) {
                        date = `${dateParts[2]}-${dateParts[1].padStart(2, '0')}-${dateParts[0].padStart(2, '0')}`;
                    } else if (dateStr.includes('-')) {
                        date = dateStr;
                    }
                }
                
                if (!date) {
                    skippedCount++;
                    continue;
                }
                
                const exists = animal.weights.some(w => w.date === date);
                if (exists) {
                    skippedCount++;
                    continue;
                }
                
                animal.weights.push({ date, weight });
                animal.weights.sort((a, b) => new Date(a.date) - new Date(b.date));
                importedCount++;
            }
            
            await saveToStorage();
            
            if (importedCount > 0) {
                showToast(`Imported ${importedCount} weight records! (${skippedCount} skipped)`, 'success');
            } else {
                showToast('No weight records imported', 'info');
            }
        }

        async function importWeightData() {
            try {
                const response = await fetch(WEIGHT_SHEET_CSV_URL);
                if (!response.ok) throw new Error('Failed to fetch weight data');
                
                const csvText = await response.text();
                parseWeightCSVForMapping(csvText);
            } catch (error) {
                console.error('Weight import error:', error);
                showToast('Failed to fetch weight data from Google Sheets', 'error');
            }
        }

        // ============================================================================
        // CSV PARSING UTILITY
        // Handles CSV lines with quoted fields containing commas
        // ============================================================================
        
        function parseCSVLine(line) {
            const result = [];
            let current = '';
            let inQuotes = false;
            
            for (let i = 0; i < line.length; i++) {
                const char = line[i];
                
                if (char === '"') {
                    inQuotes = !inQuotes;
                } else if (char === ',' && !inQuotes) {
                    result.push(current);
                    current = '';
                } else {
                    current += char;
                }
            }
            result.push(current);
            return result;
        }

        function toggleSidebar() {
            const sidebar = document.getElementById('sidebar');
            const mainContent = document.getElementById('mainContent');
            const backdrop = document.getElementById('sidebarBackdrop');
            const isOpen = sidebar.classList.contains('mobile-open');
            sidebar.classList.toggle('mobile-open');
            mainContent.classList.toggle('expanded');
            if (backdrop) {
                backdrop.classList.toggle('show');
            }
            if (!isOpen) {
                sidebar.focus();
            }
        }

        function closeSidebar() {
            const sidebar = document.getElementById('sidebar');
            const mainContent = document.getElementById('mainContent');
            const backdrop = document.getElementById('sidebarBackdrop');
            sidebar.classList.remove('mobile-open');
            mainContent.classList.remove('expanded');
            if (backdrop) backdrop.classList.remove('show');
        }

        function updateBottomNav(page) {
            const bottomNavItems = document.querySelectorAll('.bottom-nav-item');
            if (!bottomNavItems.length) return;
            bottomNavItems.forEach(item => item.classList.remove('active'));
            const target = document.querySelector(`.bottom-nav-item[data-page="${page}"]`);
            if (target) target.classList.add('active');
        }

        function navigateTo(page) {
            const sidebar = document.getElementById('sidebar');
            const navItems = document.querySelectorAll('.nav-item');
            navItems.forEach(item => item.classList.remove('active'));
            
            if (page === 'home') {
                showListView();
                navItems[0].classList.add('active');
                closeSidebar();
                updateBottomNav('home');
            } else if (page === 'search') {
                showListView();
                navItems[2].classList.add('active');
                document.getElementById('searchInput').focus();
                closeSidebar();
                updateBottomNav('search');
            } else if (page === 'weight') {
                openWeightTrackingModal();
                navItems[4].classList.add('active');
                closeSidebar();
                updateBottomNav('weight');
            } else if (page === 'breeding') {
                openBreedingCompareModal();
                navItems[5].classList.add('active');
                closeSidebar();
                updateBottomNav('breeding');
            } else if (page === 'settings') {
                openSettingsModal();
                navItems[6].classList.add('active');
                closeSidebar();
                updateBottomNav('settings');
            }
        }

        function openSettingsModal() {
            loadSettings();
            updateStats();
            updateStorageStatus();
            updateLastSavedDisplay();
            document.getElementById('settingsModal').classList.add('active');
        }

        function closeSettingsModal() {
            document.getElementById('settingsModal').classList.remove('active');
        }

        let weightChart = null;

        function openWeightTrackingModal() {
            loadBreedFilter();
            loadAnimalCheckboxes();
            document.getElementById('weightModal').classList.add('active');
            document.getElementById('weightDate').valueAsDate = new Date();
            if (weightChart) {
                weightChart.destroy();
                weightChart = null;
            }
            displayWeightRecords();
        }

        function closeWeightModal() {
            document.getElementById('weightModal').classList.remove('active');
        }

        function openBreedingCompareModal() {
            loadBreedingSelectOptions();
            document.getElementById('breedingCompareModal').classList.add('active');
            document.getElementById('breedingResults').innerHTML = '';
        }

        function closeBreedingCompareModal() {
            document.getElementById('breedingCompareModal').classList.remove('active');
        }

        function loadBreedingSelectOptions() {
            document.getElementById('breedingSheep1').value = '';
            document.getElementById('breedingSheep2').value = '';
            document.getElementById('breedingSheep1Info').innerHTML = '';
            document.getElementById('breedingSheep2Info').innerHTML = '';
        }

        function showSuggestions(inputId, suggestionsId, isSheep1 = true) {
            const input = document.getElementById(inputId);
            const suggestions = document.getElementById(suggestionsId);
            const searchTerm = input.value.toLowerCase().trim();
            
            if (searchTerm.length < 1) {
                suggestions.classList.remove('show');
                return;
            }
            
            const matches = animals.filter(a => 
                a.tagNo && a.tagNo.toLowerCase().includes(searchTerm)
            ).slice(0, 8);
            
            if (matches.length === 0) {
                suggestions.classList.remove('show');
                return;
            }
            
            suggestions.innerHTML = matches.map(a => `
                <div class="autocomplete-suggestion" onclick="selectBreedingAnimal('${inputId}', '${suggestionsId}', '${a.id}', ${isSheep1})">
                    <span class="tag-no">${a.tagNo}</span>
                    <span class="tag-name">${a.name ? a.name : ''}</span>
                </div>
            `).join('');
            
            suggestions.classList.add('show');
        }

        function selectBreedingAnimal(inputId, suggestionsId, animalId, isSheep1) {
            const animal = animals.find(a => a.id === animalId);
            if (!animal) return;
            
            const input = document.getElementById(inputId);
            input.value = animal.tagNo;
            
            document.getElementById(suggestionsId).classList.remove('show');
            
            if (isSheep1) {
                displayBreedingSheepInfo('breedingSheep1Info', animal);
            } else {
                displayBreedingSheepInfo('breedingSheep2Info', animal);
            }
        }

        function displayBreedingSheepInfo(infoDivId, animal) {
            const infoDiv = document.getElementById(infoDivId);
            infoDiv.innerHTML = `
                <p class="found"><strong>Tag:</strong> ${animal.tagNo}</p>
                <p><strong>Name:</strong> ${animal.name || '-'}</p>
                <p><strong>Breed:</strong> ${animal.breed || '-'}</p>
                <p><strong>DOB:</strong> ${animal.dob ? formatDate(animal.dob) : '-'}</p>
                <p><strong>Sex:</strong> ${animal.sex || '-'}</p>
            `;
        }

        function breedingSheep1Changed() {
            const tagNo = document.getElementById('breedingSheep1').value.trim();
            const infoDiv = document.getElementById('breedingSheep1Info');
            const suggestions = document.getElementById('breedingSheep1Suggestions');
            
            showSuggestions('breedingSheep1', 'breedingSheep1Suggestions', true);
            
            if (!tagNo) {
                infoDiv.innerHTML = '';
                return;
            }
            
            const animal = animals.find(a => a.tagNo === tagNo);
            if (animal) {
                displayBreedingSheepInfo('breedingSheep1Info', animal);
            } else {
                infoDiv.innerHTML = '<p class="not-found">Tag not found - type to search</p>';
            }
        }

        function breedingSheep2Changed() {
            const tagNo = document.getElementById('breedingSheep2').value.trim();
            const infoDiv = document.getElementById('breedingSheep2Info');
            
            showSuggestions('breedingSheep2', 'breedingSheep2Suggestions', false);
            
            if (!tagNo) {
                infoDiv.innerHTML = '';
                return;
            }
            
            const animal = animals.find(a => a.tagNo === tagNo);
            if (animal) {
                displayBreedingSheepInfo('breedingSheep2Info', animal);
            } else {
                infoDiv.innerHTML = '<p class="not-found">Tag not found - type to search</p>';
            }
        }

        function getAncestors(animal, generations = 6) {
            if (!animal) return {};
            
            const ancestors = {};
            const animalMap = {};
            animals.forEach(a => {
                animalMap[a.id] = a;
                if (a.tagNo) animalMap[a.tagNo] = a;
            });
            
            function addAncestor(id, gen) {
                if (!id || gen > generations) return;
                if (!ancestors[gen]) ancestors[gen] = {};
                
                const ancestor = animalMap[id];
                if (ancestor) {
                    ancestors[gen][ancestor.tagNo] = {
                        tagNo: ancestor.tagNo,
                        name: ancestor.name,
                        sex: ancestor.sex,
                        sire: ancestor.sire,
                        dam: ancestor.dam,
                        id: ancestor.id
                    };
                    
                    if (ancestor.sire) addAncestor(ancestor.sire, gen + 1);
                    if (ancestor.dam) addAncestor(ancestor.dam, gen + 1);
                }
            }
            
            if (animal.sire) addAncestor(animal.sire, 1);
            if (animal.dam) addAncestor(animal.dam, 1);
            
            return ancestors;
        }

        function comparePedigrees() {
            const sheep1Tag = document.getElementById('breedingSheep1').value.trim();
            const sheep2Tag = document.getElementById('breedingSheep2').value.trim();
            
            if (!sheep1Tag || !sheep2Tag) {
                showToast('Please enter two sheep tag numbers', 'error');
                return;
            }
            
            if (sheep1Tag === sheep2Tag) {
                showToast('Please enter two different sheep', 'error');
                return;
            }
            
            const sheep1 = animals.find(a => a.tagNo === sheep1Tag);
            const sheep2 = animals.find(a => a.tagNo === sheep2Tag);
            
            if (!sheep1 || !sheep2) {
                showToast('One or both sheep not found. Please check the tag numbers.', 'error');
                return;
            }
            
            const ancestors1 = getAncestors(sheep1, 6);
            const ancestors2 = getAncestors(sheep2, 6);
            
            const commonAncestors = [];
            
            for (let gen = 1; gen <= 6; gen++) {
                if (ancestors1[gen] && ancestors2[gen]) {
                    for (const [id, ancestor] of Object.entries(ancestors1[gen])) {
                        if (ancestors2[gen][id]) {
                            let relationship = '';
                            if (gen === 1) {
                                relationship = ancestor.sex === 'Male' ? 'Sire' : 'Dam';
                            } else {
                                relationship = `Gen ${gen} Ancestor`;
                            }
                            commonAncestors.push({
                                tagNo: ancestor.tagNo,
                                name: ancestor.name,
                                generation: gen,
                                relationship: relationship
                            });
                        }
                    }
                }
            }
            
            const inbreedingCoeff = calculateInbreedingCoefficient(commonAncestors);
            
            renderBreedingResults(sheep1, sheep2, ancestors1, ancestors2, commonAncestors, inbreedingCoeff);
        }

        function calculateInbreedingCoefficient(commonAncestors) {
            if (commonAncestors.length === 0) return 0;
            
            let totalCoeff = 0;
            const pathCount = {};
            
            for (const ancestor of commonAncestors) {
                const gen = ancestor.generation;
                if (!pathCount[gen]) pathCount[gen] = 0;
                pathCount[gen]++;
            }
            
            for (const ancestor of commonAncestors) {
                const n = ancestor.generation;
                totalCoeff += Math.pow(0.5, n + 1);
            }
            
            return totalCoeff * 100;
        }

        function renderBreedingResults(sheep1, sheep2, ancestors1, ancestors2, commonAncestors, inbreedingCoeff) {
            const resultsDiv = document.getElementById('breedingResults');
            
            let resultsHTML = '<div class="breeding-summary">';
            
            if (inbreedingCoeff > 0) {
                resultsHTML += `
                    <div class="coefficient">Inbreeding Coefficient: ${inbreedingCoeff.toFixed(2)}%</div>
                    <div class="inbreeding-explanation">
                        <strong>ℹ️ About Inbreeding Coefficient:</strong>
                        <p>The inbreeding coefficient (F) measures the probability that two alleles are identical by descent. Higher values indicate more genetic similarity between the parents.</p>
                        <ul>
                            <li>< 6.25% - Low risk (diverse genetics)</li>
                            <li>6.25-12.5% - Moderate (acceptable for breeding)</li>
                            <li>> 12.5% - High (increased health risks)</li>
                        </ul>
                    </div>
                `;
            }
            
            if (commonAncestors.length > 0) {
                resultsHTML += `
                    <h3>⚠️ ${commonAncestors.length} Common Ancestor${commonAncestors.length > 1 ? 's' : ''} Found!</h3>
                    <div class="breeding-ancestor-list">
                        ${commonAncestors.map(ca => `
                            <div class="breeding-ancestor-item">
                                <span class="ancestor-tag">${ca.tagNo}</span>
                                <span class="ancestor-name">${ca.name ? ca.name : ''}</span>
                                <span class="ancestor-gen">Generation ${ca.generation}</span>
                            </div>
                        `).join('')}
                    </div>
                `;
            } else {
                resultsHTML += '<h3>✅ No Common Ancestors - Genetic Diversity!</h3>';
            }
            
            resultsHTML += '</div>';
            
            resultsDiv.innerHTML = resultsHTML;
        }

        function loadBreedFilter() {
            const breeds = [...new Set(animals.map(a => a.breed).filter(Boolean))];
            const select = document.getElementById('weightBreedFilter');
            select.innerHTML = '<option value="all">All Breeds</option>' + 
                breeds.map(breed => `<option value="${breed}">${breed}</option>`).join('');
        }

        function getFilteredAnimalsForWeight() {
            const searchText = (document.getElementById('weightSearchInput')?.value || '').toLowerCase();
            const sexFilter = document.getElementById('weightSexFilter')?.value || 'all';
            const breedFilter = document.getElementById('weightBreedFilter')?.value || 'all';

            return animals.filter(animal => {
                const matchesSearch = !searchText || 
                    (animal.tagNo && animal.tagNo.toLowerCase().includes(searchText)) ||
                    (animal.name && animal.name.toLowerCase().includes(searchText)) ||
                    (animal.breeder && animal.breeder.toLowerCase().includes(searchText));
                
                const matchesSex = sexFilter === 'all' || 
                    (sexFilter === 'male' && animal.sex === 'Male') ||
                    (sexFilter === 'female' && animal.sex === 'Female');
                
                const matchesBreed = breedFilter === 'all' || animal.breed === breedFilter;

                return matchesSearch && matchesSex && matchesBreed;
            });
        }

        function applyWeightFilters() {
            loadAnimalCheckboxes();
        }

        function loadAnimalCheckboxes() {
            let filteredAnimals = getFilteredAnimalsForWeight();
            filteredAnimals = filteredAnimals.filter(a => a.weights && a.weights.length > 0);
            const container = document.getElementById('animalCheckboxList');
            if (filteredAnimals.length === 0) {
                container.innerHTML = '<p style="color: #999;">No animals with weight records yet</p>';
                return;
            }
            container.innerHTML = filteredAnimals.map(animal => `
                <div class="animal-checkbox-item">
                    <input type="checkbox" id="weight_${animal.id}" value="${animal.id}">
                    <label for="weight_${animal.id}">${animal.tagNo} ${animal.name ? '- ' + animal.name : ''} ${animal.breed ? '(' + animal.breed + ')' : ''}</label>
                </div>
            `).join('');
        }

        async function addWeightRecord() {
            const tagInput = document.getElementById('weightTagInput').value.trim();
            const date = document.getElementById('weightDate').value;
            const weight = parseFloat(document.getElementById('weightValue').value);
            const comment = document.getElementById('weightComment').value.trim();
            
            if (!tagInput || !date || isNaN(weight)) {
                showToast('Please fill all fields correctly', 'error');
                return;
            }
            
            const animal = animals.find(a => a.tagNo === tagInput);
            if (!animal) {
                showToast('Animal with this tag number not found', 'error');
                return;
            }
            
            if (!animal.weights) {
                animal.weights = [];
            }
            
            animal.weights.push({ date, weight, comment: comment || '' });
            animal.weights.sort((a, b) => new Date(a.date) - new Date(b.date));
            
            await saveToStorage();
            showToast('Weight record added!', 'success');
            
            document.getElementById('weightTagInput').value = '';
            document.getElementById('weightValue').value = '';
            document.getElementById('weightComment').value = '';
            updateWeightChart();
            displayWeightRecords();
            loadAnimalCheckboxes();
            applyWeightFilters();
        }

        function calculateAgeInWeeks(weightDate, dob) {
            if (!dob) return null;
            const birth = new Date(dob);
            const weighDate = new Date(weightDate);
            const diffTime = weighDate - birth;
            const diffWeeks = Math.floor(diffTime / (1000 * 60 * 60 * 24 * 7));
            return diffWeeks;
        }

        function updateWeightChart() {
            const selectedIds = Array.from(document.querySelectorAll('#animalCheckboxList input:checked')).map(cb => cb.value);
            
            if (selectedIds.length === 0) {
                showToast('Please select at least one animal', 'error');
                return;
            }

            const colors = ['#4ecdc4', '#e74c3c', '#3498db', '#f39c12', '#9b59b6', '#1abc9c', '#e91e63', '#00bcd4'];
            let validCount = 0;
            let skippedCount = 0;

            const datasets = selectedIds.map((id, index) => {
                const animal = animals.find(a => a.id === id);
                const weights = animal.weights || [];
                
                if (!animal.dob) {
                    skippedCount++;
                    return null;
                }

                const validWeights = weights.filter(w => {
                    const age = calculateAgeInWeeks(w.date, animal.dob);
                    return age !== null && age >= 0;
                });

                if (validWeights.length === 0) {
                    skippedCount++;
                    return null;
                }

                validCount++;

                return {
                    label: animal.tagNo,
                    data: validWeights.map(w => ({ 
                        x: calculateAgeInWeeks(w.date, animal.dob), 
                        y: w.weight,
                        comment: w.comment || ''
                    })),
                    borderColor: colors[index % colors.length],
                    backgroundColor: colors[index % colors.length] + '20',
                    tension: 0,
                    fill: false
                };
            }).filter(ds => ds !== null);

            if (datasets.length === 0) {
                showToast('Selected animals have no birth date recorded', 'error');
                return;
            }

            if (skippedCount > 0) {
                showToast(`Showing ${validCount} animals (${skippedCount} skipped - no birth date)`, 'info');
            }

            const ctx = document.getElementById('weightChart').getContext('2d');
            
            if (weightChart) {
                weightChart.destroy();
            }

            weightChart = new Chart(ctx, {
                type: 'line',
                data: { datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: {
                            type: 'linear',
                            title: {
                                display: true,
                                text: 'Age (weeks)',
                                color: '#e0e0e0'
                            },
                            ticks: { 
                                color: '#e0e0e0',
                                callback: function(value) {
                                    return value + ' wk';
                                }
                            },
                            grid: { color: 'rgba(255,255,255,0.1)' }
                        },
                        y: {
                            title: {
                                display: true,
                                text: 'Weight (kg)',
                                color: '#e0e0e0'
                            },
                            ticks: { color: '#e0e0e0' },
                            grid: { color: 'rgba(255,255,255,0.1)' }
                        }
                    },
                    plugins: {
                        legend: {
                            labels: { color: '#e0e0e0' }
                        },
                        tooltip: {
                            callbacks: {
                                afterLabel: function(context) {
                                    const dataPoint = context.raw;
                                    if (dataPoint.comment) {
                                        return 'Note: ' + dataPoint.comment;
                                    }
                                    return '';
                                }
                            }
                        }
                    }
                }
            });
        }

        function displayWeightRecords() {
            const container = document.getElementById('weightRecordsTable');
            let allWeights = [];

            animals.forEach(animal => {
                if (animal.weights && animal.weights.length > 0) {
                    animal.weights.forEach(w => {
                        allWeights.push({
                            tagNo: animal.tagNo,
                            date: w.date,
                            weight: w.weight,
                            comment: w.comment || '',
                            animalId: animal.id
                        });
                    });
                }
            });

            allWeights.sort((a, b) => new Date(b.date) - new Date(a.date));

            if (allWeights.length === 0) {
                container.innerHTML = '<p style="color: #999;">No weight records yet</p>';
                return;
            }

            container.innerHTML = `
                <table class="weight-table">
                    <thead>
                        <tr>
                            <th>Tag No</th>
                            <th>Date</th>
                            <th>Weight (kg)</th>
                            <th>Notes</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${allWeights.map(w => `
                            <tr>
                                <td>${w.tagNo}</td>
                                <td>${formatDate(w.date)}</td>
                                <td>${w.weight.toFixed(1)}</td>
                                <td>${w.comment || '-'}</td>
                                <td><button class="btn btn-danger btn-small" onclick="deleteWeightRecord('${w.animalId}', '${w.date}')">Delete</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        }

        async function deleteWeightRecord(animalId, date) {
            const animal = animals.find(a => a.id === animalId);
            if (animal && animal.weights) {
                animal.weights = animal.weights.filter(w => w.date !== date);
                await saveToStorage();
                updateWeightChart();
                displayWeightRecords();
                loadAnimalCheckboxes();
                showToast('Weight record deleted', 'success');
            }
        }

        function updateStats() {
            document.getElementById('statsTotal').textContent = animals.length;
            document.getElementById('statsMales').textContent = animals.filter(a => a.sex === 'Male').length;
            document.getElementById('statsFemales').textContent = animals.filter(a => a.sex === 'Female').length;
            const lastImportEl = document.getElementById('statsLastImport');
            if (lastImportEl) lastImportEl.textContent = 'N/A';
        }

        function reimportData() {
            showToast('To import from Google Sheets: File → Download → CSV, then use "Import File"', 'info');
        }

        // ============================================================================
        // EXPORT FUNCTIONS
        // Download data as JSON or CSV files
        // ============================================================================
        
        function exportToJSON() {
            const dataStr = JSON.stringify(animals, null, 2);
            downloadFile(dataStr, 'sheep_pedigree_backup.json', 'application/json');
            showToast('JSON file downloaded!', 'success');
        }

        function exportToCSV() {
            const headers = ['Tag Number', 'Name', 'Breeder', 'Sex', 'Breed', 'Date of Birth', 'Multiple', 'Sire', 'Dam', 'Paternal Sire', 'Paternal Dam', 'Maternal Sire', 'Maternal Dam', 'Notes'];
            const rows = animals.map(a => [
                a.tagNo,
                a.name || '',
                a.breeder || '',
                a.sex,
                a.breed || '',
                a.dob || '',
                a.multiple || 'Single',
                a.sire || '',
                a.dam || '',
                a.paternalSire || '',
                a.paternalDam || '',
                a.maternalSire || '',
                a.maternalDam || '',
                a.notes || ''
            ]);
            
            const csvContent = [headers, ...rows].map(row => 
                row.map(cell => `"${(cell || '').toString().replace(/"/g, '""')}"`).join(',')
            ).join('\n');
            
            downloadFile(csvContent, 'sheep_pedigree_export.csv', 'text/csv');
            showToast('CSV file downloaded!', 'success');
        }

        function downloadFile(content, filename, type) {
            const blob = new Blob([content], { type });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }

        // ============================================================================
        // FILE IMPORT FUNCTIONS
        // Handle file upload and parse JSON/CSV data
        // ============================================================================
        
        function importFromFile(event) {
            const file = event.target.files[0];
            if (!file) return;
            
            const fileName = file.name.toLowerCase();
            const reader = new FileReader();
            
            reader.onload = async function(e) {
                try {
                    const content = e.target.result;
                    
                    if (fileName.endsWith('.json')) {
                        await importJSONData(content);
                    } else if (fileName.endsWith('.csv')) {
                        await importCSVData(content);
                    } else {
                        showToast('Unsupported file type. Please use CSV or JSON.', 'error');
                    }
                } catch (err) {
                    console.error('Import error:', err);
                    showToast('Failed to parse file: ' + err.message, 'error');
                }
            };
            
            reader.readAsText(file);
            event.target.value = '';
        }

        async function importJSONData(content) {
            const imported = JSON.parse(content);
            if (Array.isArray(imported)) {
                animals = imported;
                await buildFullPedigree();
                await saveToStorage();
                applyFiltersAndSort();
                updateStats();
                showToast(`Successfully imported ${animals.length} animals from JSON!`, 'success');
            } else {
                throw new Error('Invalid JSON format');
            }
        }

        async function importCSVData(content) {
            const lines = content.split('\n').filter(line => line.trim());
            if (lines.length < 2) {
                throw new Error('CSV file is empty or has no data rows');
            }
            
            const headers = parseCSVLine(lines[0]).map(h => h.trim().replace(/^"|"$/g, '').toLowerCase());
            
            const columnMap = {};
            headers.forEach((header, index) => {
                const h = header.toLowerCase();
                if (h.includes('mother')) columnMap.dam = index;
                else if (h.includes('father')) columnMap.sire = index;
                else if (h.includes('tag') && h.includes('number')) columnMap.tagNo = index;
                else if (h.includes('birth') || h.includes('date')) columnMap.dob = index;
                else if (h === 'name') columnMap.name = index;
                else if (h === 'notes') columnMap.notes = index;
                else if (h === 'sex') columnMap.sex = index;
                else if (h.includes('multiple')) columnMap.multiple = index;
                else if (h.includes('breeder')) columnMap.breeder = index;
            });
            
            const importedAnimals = [];
            
            for (let i = 1; i < lines.length; i++) {
                const values = parseCSVLine(lines[i]);
                
                const tagNo = columnMap.tagNo !== undefined ? values[columnMap.tagNo] : values[0];
                if (!tagNo || tagNo.trim() === '') continue;
                
                let dob = '';
                if (columnMap.dob !== undefined && values[columnMap.dob]) {
                    const dateStr = values[columnMap.dob].trim();
                    const dateParts = dateStr.split('/');
                    if (dateParts.length === 3) {
                        dob = `${dateParts[2].padStart(4, '20')}-${dateParts[1].padStart(2, '0')}-${dateParts[0].padStart(2, '0')}`;
                    } else if (dateParts.length === 1 && dateStr.includes('-')) {
                        dob = dateStr;
                    }
                }
                
                let dam = columnMap.dam !== undefined ? values[columnMap.dam] : '';
                let sire = columnMap.sire !== undefined ? values[columnMap.sire] : '';
                if (dam === 'Lost Tag') dam = '';
                if (sire === 'Lost Tag') sire = '';
                
                let sex = 'Male';
                if (columnMap.sex !== undefined) {
                    const sexVal = values[columnMap.sex]?.toLowerCase().trim() || '';
                    if (sexVal === 'female') sex = 'Female';
                }
                
                let multiple = 'Single';
                if (columnMap.multiple !== undefined) {
                    const multVal = values[columnMap.multiple]?.toLowerCase().trim() || '';
                    if (multVal.includes('twin')) multiple = 'Twin';
                    else if (multVal.includes('triplet')) multiple = 'Triplet';
                }
                
                importedAnimals.push({
                    id: tagNo.trim(),
                    tagNo: tagNo.trim(),
                    name: columnMap.name !== undefined ? values[columnMap.name]?.trim() || '' : '',
                    breeder: columnMap.breeder !== undefined ? values[columnMap.breeder]?.trim() || '' : '',
                    sex: sex,
                    breed: settings.defaultBreed || '',
                    dob: dob,
                    multiple: multiple,
                    sire: sire?.trim() || '',
                    dam: dam?.trim() || '',
                    paternalSire: '',
                    paternalDam: '',
                    maternalSire: '',
                    maternalDam: '',
                    notes: columnMap.notes !== undefined ? values[columnMap.notes]?.trim() || '' : '',
                    imported: true
                });
            }
            
            if (importedAnimals.length === 0) {
                throw new Error('No valid animals found in CSV');
            }
            
            animals = importedAnimals;
            await saveToStorage();
            showProgressModal('Building 6-Generation Pedigrees...', animals.length, async (updateProgress) => {
                await buildFullPedigree(updateProgress);
                await saveToStorage();
                applyFiltersAndSort();
                updateStats();
            });
        }

        function showProgressModal(message, total, callback) {
            const overlay = document.createElement('div');
            overlay.className = 'progress-overlay';
            overlay.id = 'progressOverlay';
            overlay.innerHTML = `
                <div class="progress-box">
                    <h3>${message}</h3>
                    <div class="progress-bar-container">
                        <div class="progress-bar" id="progressBar" style="width: 0%"></div>
                    </div>
                    <div class="progress-text" id="progressText">0 / ${total} (0%)</div>
                </div>
            `;
            document.body.appendChild(overlay);
            
            return callback((current, total) => {
                const percent = Math.round((current / total) * 100);
                document.getElementById('progressBar').style.width = percent + '%';
                document.getElementById('progressText').textContent = `${current} / ${total} (${percent}%)`;
                
                if (current >= total) {
                    setTimeout(() => {
                        overlay.remove();
                        showToast(`Successfully imported ${total} animals with full pedigree!`, 'success');
                    }, 500);
                }
            }).then(() => {
                if (document.getElementById('progressOverlay')) {
                    overlay.remove();
                }
            });
        }

        // ============================================================================
        // DATA PROCESSING FUNCTIONS
        // Calculate and populate great-grandparent ancestry fields
        // Includes circular reference detection to prevent infinite loops
        // ============================================================================
        
        async function buildFullPedigree(updateProgress) {
            return new Promise((resolve) => {
                const lookup = new Map();
                animals.forEach(a => lookup.set(a.tagNo, a));
                
                const gen2Fields = ['gp1_1', 'gp1_2', 'gp2_1', 'gp2_2'];
                const gen3Fields = ['gp3_1', 'gp3_2', 'gp3_3', 'gp3_4', 'gp4_1', 'gp4_2', 'gp4_3', 'gp4_4'];
                const gen4Fields = ['gp5_1', 'gp5_2', 'gp5_3', 'gp5_4', 'gp5_5', 'gp5_6', 'gp5_7', 'gp5_8',
                                   'gp6_1', 'gp6_2', 'gp6_3', 'gp6_4', 'gp6_5', 'gp6_6', 'gp6_7', 'gp6_8'];
                const gen5Fields = ['gp7_1', 'gp7_2', 'gp7_3', 'gp7_4', 'gp7_5', 'gp7_6', 'gp7_7', 'gp7_8',
                                   'gp7_9', 'gp7_10', 'gp7_11', 'gp7_12', 'gp7_13', 'gp7_14', 'gp7_15', 'gp7_16',
                                   'gp8_1', 'gp8_2', 'gp8_3', 'gp8_4', 'gp8_5', 'gp8_6', 'gp8_7', 'gp8_8',
                                   'gp8_9', 'gp8_10', 'gp8_11', 'gp8_12', 'gp8_13', 'gp8_14', 'gp8_15', 'gp8_16'];
                const gen6Fields = [];
                for (let i = 9; i <= 20; i++) {
                    for (let j = 1; j <= 16; j++) {
                        gen6Fields.push(`gp${i}_${j}`);
                    }
                }
                
                let processed = 0;
                
                // Recursively process animal's ancestry, tracking ancestor path to detect circular references
                function processAnimal(animal, ancestorPath = new Set()) {
                    if (animal._pedigreeBuilt) return;
                    
                    // Detect circular reference - animal appears in its own ancestry path
                    if (ancestorPath.has(animal.tagNo)) {
                        gen2Fields.forEach(f => animal[f] = 'Circular Ref');
                        gen3Fields.forEach(f => animal[f] = 'Circular Ref');
                        gen4Fields.forEach(f => animal[f] = 'Circular Ref');
                        gen5Fields.forEach(f => animal[f] = 'Circular Ref');
                        gen6Fields.forEach(f => animal[f] = 'Circular Ref');
                        animal._pedigreeBuilt = true;
                        return;
                    }
                    
                    ancestorPath.add(animal.tagNo);
                    
                    // Generation 2 (grandparents) field mapping: sire/dam -> paternal/maternal grandparents
                    const gen2Map = { sire: { sire: 'gp1_1', dam: 'gp1_2' }, dam: { sire: 'gp2_1', dam: 'gp2_2' } };
                    
                    // Generation 3 field mapping: grandparents -> great-grandparents
                    const gen3Map = {
                        'gp1_1': { sire: 'gp3_1', dam: 'gp3_2' }, 'gp1_2': { sire: 'gp3_3', dam: 'gp3_4' },
                        'gp2_1': { sire: 'gp4_1', dam: 'gp4_2' }, 'gp2_2': { sire: 'gp4_3', dam: 'gp4_4' }
                    };
                    
                    // Build dynamic mappings for generations 4-6 using array index math
                    const gen4Map = {};
                    gen3Fields.forEach((f, i) => {
                        gen4Map[f] = { sire: gen4Fields[i * 2], dam: gen4Fields[i * 2 + 1] };
                    });
                    
                    const gen5Map = {};
                    gen4Fields.forEach((f, i) => {
                        gen5Map[f] = { sire: gen5Fields[i * 2], dam: gen5Fields[i * 2 + 1] };
                    });
                    
                    const gen6Map = {};
                    gen5Fields.forEach((f, i) => {
                        gen6Map[f] = { sire: gen6Fields[i * 2], dam: gen6Fields[i * 2 + 1] };
                    });
                    
                    // Helper function to populate ancestor fields from lookup table
                    function setAncestor(sourceField, targetField) {
                        const ancestorTag = animal[sourceField];
                        if (ancestorTag && ancestorTag !== 'Circular Ref' && ancestorTag !== 'Unknown') {
                            const ancestor = lookup.get(ancestorTag);
                            if (ancestor) {
                                animal[targetField] = ancestor.tagNo;
                                if (gen5Map[targetField]) {
                                    animal[gen5Map[targetField].sire] = ancestor.sire || '';
                                    animal[gen5Map[targetField].dam] = ancestor.dam || '';
                                }
                            } else {
                                animal[targetField] = '';
                            }
                        }
                    }
                    
                    if (animal.sire && animal.sire !== animal.tagNo) {
                        const sire = lookup.get(animal.sire);
                        if (sire && sire.tagNo !== animal.tagNo) {
                            animal.gp1_1 = sire.tagNo !== animal.tagNo ? (sire.sire || '') : '';
                            animal.gp1_2 = sire.tagNo !== animal.tagNo ? (sire.dam || '') : '';
                            
                            if (animal.gp1_1 && animal.gp1_1 !== animal.tagNo) {
                                const gps = lookup.get(animal.gp1_1);
                                if (gps && gps.tagNo !== animal.tagNo) {
                                    animal.gp3_1 = gps.sire || '';
                                    animal.gp3_2 = gps.dam || '';
                                }
                            }
                            if (animal.gp1_2 && animal.gp1_2 !== animal.tagNo) {
                                const gpd = lookup.get(animal.gp1_2);
                                if (gpd && gpd.tagNo !== animal.tagNo) {
                                    animal.gp3_3 = gpd.sire || '';
                                    animal.gp3_4 = gpd.dam || '';
                                }
                            }
                        }
                    }
                    
                    if (animal.dam && animal.dam !== animal.tagNo) {
                        const dam = lookup.get(animal.dam);
                        if (dam && dam.tagNo !== animal.tagNo) {
                            animal.gp2_1 = dam.tagNo !== animal.tagNo ? (dam.sire || '') : '';
                            animal.gp2_2 = dam.tagNo !== animal.tagNo ? (dam.dam || '') : '';
                            
                            if (animal.gp2_1 && animal.gp2_1 !== animal.tagNo) {
                                const gms = lookup.get(animal.gp2_1);
                                if (gms && gms.tagNo !== animal.tagNo) {
                                    animal.gp4_1 = gms.sire || '';
                                    animal.gp4_2 = gms.dam || '';
                                }
                            }
                            if (animal.gp2_2 && animal.gp2_2 !== animal.tagNo) {
                                const gmd = lookup.get(animal.gp2_2);
                                if (gmd && gmd.tagNo !== animal.tagNo) {
                                    animal.gp4_3 = gmd.sire || '';
                                    animal.gp4_4 = gmd.dam || '';
                                }
                            }
                        }
                    }
                    
                    if (animal.gp1_2 && animal.gp1_2 !== animal.tagNo) {
                        const paternalDam = lookup.get(animal.gp1_2);
                        if (paternalDam && paternalDam.tagNo !== animal.tagNo) {
                            animal.gp1_3 = paternalDam.sire || '';
                            animal.gp1_4 = paternalDam.dam || '';
                        }
                    }
                    
                    if (animal.gp2_2 && animal.gp2_2 !== animal.tagNo) {
                        const maternalDam = lookup.get(animal.gp2_2);
                        if (maternalDam && maternalDam.tagNo !== animal.tagNo) {
                            animal.gp2_3 = maternalDam.sire || '';
                            animal.gp2_4 = maternalDam.dam || '';
                        }
                    }
                    
                    gen3Fields.forEach(f => {
                        if (animal[f] && animal[f] !== animal.tagNo && animal[f] !== 'Circular Ref') {
                            const gp = lookup.get(animal[f]);
                            if (gp && gp.tagNo !== animal.tagNo) {
                                const idx = gen3Fields.indexOf(f);
                                animal[gen4Fields[idx * 2]] = gp.sire || '';
                                animal[gen4Fields[idx * 2 + 1]] = gp.dam || '';
                            }
                        }
                    });
                    
                    gen4Fields.forEach(f => {
                        if (animal[f] && animal[f] !== animal.tagNo && animal[f] !== 'Circular Ref') {
                            const gg = lookup.get(animal[f]);
                            if (gg && gg.tagNo !== animal.tagNo) {
                                const idx = gen4Fields.indexOf(f);
                                animal[gen5Fields[idx * 2]] = gg.sire || '';
                                animal[gen5Fields[idx * 2 + 1]] = gg.dam || '';
                            }
                        }
                    });
                    
                    gen5Fields.forEach(f => {
                        if (animal[f] && animal[f] !== animal.tagNo && animal[f] !== 'Circular Ref') {
                            const ggg = lookup.get(animal[f]);
                            if (ggg && ggg.tagNo !== animal.tagNo) {
                                const idx = gen5Fields.indexOf(f);
                                animal[gen6Fields[idx * 2]] = ggg.sire || '';
                                animal[gen6Fields[idx * 2 + 1]] = ggg.dam || '';
                            }
                        }
                    });
                    
                    animal.paternalSire = animal.gp1_1 || '';
                    animal.paternalDam = animal.gp1_2 || '';
                    animal.maternalSire = animal.gp2_1 || '';
                    animal.maternalDam = animal.gp2_2 || '';
                    
                    animal._pedigreeBuilt = true;
                }
                
                // Process animals in batches to avoid blocking the UI
                // Uses setTimeout to yield control back to browser between batches
                function processBatch(startIdx) {
                    const batchSize = 50;
                    const endIdx = Math.min(startIdx + batchSize, animals.length);
                    
                    for (let i = startIdx; i < endIdx; i++) {
                        processAnimal(animals[i]);
                        processed++;
                    }
                    
                    if (typeof updateProgress === 'function') {
                        updateProgress(processed, animals.length);
                    }
                    
                    if (endIdx < animals.length) {
                        setTimeout(() => processBatch(endIdx), 0);
                    } else {
                        resolve();
                    }
                }
                
                processBatch(0);
            });
        }

        // ============================================================================
        // DATA MANAGEMENT FUNCTIONS
        // Clear all data, reset to defaults, and notification toasts
        // ============================================================================
        
        async function clearAllData() {
            if (!confirm('Are you sure you want to delete ALL animals? This cannot be undone!')) return;
            if (!confirm(' REALLY - All data will be permanently deleted!')) return;
            
            try {
                await apiFetch('/api/animals', { method: 'DELETE' });
                animals = [];
                filteredAnimals = [];
                renderAnimalList();
                closeSettingsModal();
                showToast('All data has been cleared', 'success');
            } catch (err) {
                console.error('Error clearing data:', err);
                showToast('Failed to clear data', 'error');
            }
        }

        function rebuildPedigrees() {
            if (!confirm('Rebuild all pedigrees from parent/child data? This will update all animals.')) return;
            
            animals.forEach(a => delete a._pedigreeBuilt);
            
            showProgressModal('Rebuilding Pedigrees...', animals.length, async (updateProgress) => {
                await buildFullPedigree(updateProgress);
                await saveToStorage();
                applyFiltersAndSort();
                updateStats();
                showToast('All pedigrees have been rebuilt!', 'success');
                closeSettingsModal();
            });
        }

        function analyzePedigrees() {
            const lookup = new Map();
            animals.forEach(a => lookup.set(a.tagNo, a));
            
            const issues = [];
            
            function checkCircular(animal, path = new Set()) {
                if (path.has(animal.tagNo)) return true;
                
                path.add(animal.tagNo);
                
                if (animal.sire && lookup.has(animal.sire)) {
                    const sire = lookup.get(animal.sire);
                    if (checkCircular(sire, new Set(path))) return true;
                }
                if (animal.dam && lookup.has(animal.dam)) {
                    const dam = lookup.get(animal.dam);
                    if (checkCircular(dam, new Set(path))) return true;
                }
                
                return false;
            }
            
            animals.forEach(animal => {
                if (animal.sire && animal.sire !== animal.tagNo) {
                    const sire = lookup.get(animal.sire);
                    if (sire && sire.sex && sire.sex.toLowerCase() === 'female') {
                        issues.push({ tagNo: animal.tagNo, issue: 'Sire is female', current: animal.sire + ' (Female)', field: 'sire' });
                    }
                }
                
                if (animal.dam && animal.dam !== animal.tagNo) {
                    const dam = lookup.get(animal.dam);
                    if (dam && dam.sex && dam.sex.toLowerCase() === 'male') {
                        issues.push({ tagNo: animal.tagNo, issue: 'Dam is male', current: animal.dam + ' (Male)', field: 'dam' });
                    }
                }
                
                if (checkCircular(animal)) {
                    issues.push({ tagNo: animal.tagNo, issue: 'Circular reference', current: 'Animal appears in own ancestry', field: 'circular' });
                }
            });
            
            const resultsDiv = document.getElementById('analysisResults');
            
            if (issues.length === 0) {
                resultsDiv.innerHTML = `
                    <div style="text-align: center; padding: 40px; color: #4ecdc4;">
                        <div style="font-size: 48px; margin-bottom: 15px;">✓</div>
                        <div style="font-size: 1.2rem;">No pedigree issues found!</div>
                        <div style="color: #888; margin-top: 10px;">All animals have valid parent relationships.</div>
                    </div>
                `;
            } else {
                let html = `
                    <div style="margin-bottom: 15px; color: #b0b0b0;">
                        Found ${issues.length} issue${issues.length !== 1 ? 's' : ''}:
                    </div>
                `;
                
                issues.forEach((issue, idx) => {
                    html += `
                        <div style="background: #1a1a2e; border-radius: 8px; padding: 15px; margin-bottom: 10px; border-left: 4px solid #ff6b6b;">
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <div>
                                    <div style="font-weight: bold; color: #fff;">${idx + 1}. ${issue.tagNo}</div>
                                    <div style="color: #ff6b6b; margin-top: 5px;">${issue.issue}</div>
                                    <div style="color: #888; font-size: 0.9rem;">Current: ${issue.current || '(empty)'}</div>
                                </div>
                                <button class="btn btn-secondary btn-small" onclick="editAnimal('${issue.tagNo}', '${issue.field}', '${issue.issue.replace(/'/g, "\\'")}')">Fix</button>
                            </div>
                        </div>
                    `;
                });
                
                resultsDiv.innerHTML = html;
            }
            
            document.getElementById('analysisModal').classList.add('active');
        }

        function closeAnalysisModal() {
            document.getElementById('analysisModal').classList.remove('active');
        }

        async function resetToDefaults() {
            if (!confirm('This will delete ALL data and reset ALL settings. Continue?')) return;
            if (!confirm(' FINAL WARNING: Everything will be lost!')) return;
            
            try {
                await apiFetch('/api/animals', { method: 'DELETE' });
                animals = [];
                filteredAnimals = [];
                settings = {
                    itemsPerPage: 24,
                    defaultSort: 'tagDesc',
                    defaultFilter: 'all',
                    autoSaveInterval: 5
                };
                await saveSettings();
                loadSettings();
                renderAnimalList();
                closeSettingsModal();
                showToast('App reset to defaults', 'success');
            } catch (err) {
                console.error('Error resetting:', err);
                showToast('Failed to reset', 'error');
            }
        }

        function showToast(message, type = 'info') {
            const existing = document.querySelector('.toast');
            if (existing) existing.remove();
            
            const toast = document.createElement('div');
            toast.className = `toast ${type}`;
            toast.textContent = message;
            document.body.appendChild(toast);
            
            setTimeout(() => toast.remove(), 3000);
        }

        // ============================================================================
        // INITIALIZATION FUNCTIONS
        // App startup, data loading, and filter/sort logic
        
        async function initializeData() {
            updateStorageStatus();
            
            await loadAnimalsFromServer();
            await loadSettingsFromServer();
            
            if (animals.length === 0) {
                const imported = await importFromGoogleSheets();
                if (imported.length > 0) {
                    animals = imported;
                    await buildFullPedigree();
                    await saveToStorage();
                }
            }
            applyFiltersAndSort();
            startAutoSave();
        }

        function applyFiltersAndSort() {
            let result = [...animals];
            
            const filter = document.getElementById('filterSelect') ? document.getElementById('filterSelect').value : settings.defaultFilter;
            const sort = document.getElementById('sortSelect') ? document.getElementById('sortSelect').value : settings.defaultSort;
            const search = document.getElementById('searchInput') ? document.getElementById('searchInput').value.toLowerCase() : '';
            
            if (filter !== 'all') {
                result = result.filter(a => a.sex.toLowerCase() === filter);
            }
            
            if (search) {
                result = result.filter(a => 
                    a.tagNo.toLowerCase().includes(search) ||
                    (a.name && a.name.toLowerCase().includes(search)) ||
                    (a.breeder && a.breeder.toLowerCase().includes(search))
                );
            }
            
            result.sort((a, b) => {
                switch(sort) {
                    case 'tagDesc': return b.tagNo.localeCompare(a.tagNo, undefined, {numeric: true});
                    case 'tagAsc': return a.tagNo.localeCompare(b.tagNo, undefined, {numeric: true});
                    case 'dobDesc': return new Date(b.dob || 0) - new Date(a.dob || 0);
                    case 'dobAsc': return new Date(a.dob || 0) - new Date(b.dob || 0);
                    case 'breeder': return (a.breeder || '').localeCompare(b.breeder || '');
                    case 'name': return (a.name || '').localeCompare(b.name || '');
                    default: return 0;
                }
            });
            
            filteredAnimals = result;
            currentPage = 1;
            renderAnimalList();
        }

        // ============================================================================
        // UI RENDERING FUNCTIONS
        // Display animal cards, pagination, and list view
        // ============================================================================
        
        function renderAnimalList() {
            const listEl = document.getElementById('animalList');
            const emptyEl = document.getElementById('emptyState');
            const statsEl = document.getElementById('statsBar');
            const paginationEl = document.getElementById('pagination');
            
            if (filteredAnimals.length === 0) {
                listEl.innerHTML = '';
                emptyEl.style.display = 'block';
                emptyEl.innerHTML = '<h3>No animals found</h3><p>Try adjusting your search or filters</p>';
                if (paginationEl) paginationEl.style.display = 'none';
                return;
            }
            
            emptyEl.style.display = 'none';
            
            let pageAnimals = filteredAnimals;
            let totalPages = 1;
            
            if (settings.itemsPerPage > 0) {
                totalPages = Math.ceil(filteredAnimals.length / settings.itemsPerPage);
                const start = (currentPage - 1) * settings.itemsPerPage;
                pageAnimals = filteredAnimals.slice(start, start + settings.itemsPerPage);
            }
            
            listEl.innerHTML = pageAnimals.map(animal => `
                <div class="animal-card" onclick="viewAnimal('${animal.id}')">
                    <span class="tag-number">${animal.tagNo}</span>
                    <span class="sex-badge sex-${animal.sex.toLowerCase()}">${animal.sex}</span>
                    ${animal.name ? `<div class="animal-name">"${animal.name}"</div>` : ''}
                    <h3>${animal.breed || 'Unknown Breed'}</h3>
                    <p><strong>Breeder:</strong> ${animal.breeder || 'N/A'}</p>
                    <p><strong>DOB:</strong> ${animal.dob ? formatDate(animal.dob) : 'N/A'}</p>
                    <p><strong>Multiple:</strong> ${animal.multiple || 'Single'}</p>
                    <div class="action-buttons">
                        <button class="btn btn-secondary btn-small" onclick="event.stopPropagation(); editAnimal('${animal.id}')">Edit</button>
                    </div>
                </div>
            `).join('');
            
            if (statsEl) {
                const males = animals.filter(a => a.sex === 'Male').length;
                const females = animals.filter(a => a.sex === 'Female').length;
                statsEl.innerHTML = `
                    <div class="stat-item"><div class="value">${animals.length}</div><div class="label">Total</div></div>
                    <div class="stat-item"><div class="value">${males}</div><div class="label">Males</div></div>
                    <div class="stat-item"><div class="value">${females}</div><div class="label">Females</div></div>
                    <div class="stat-item"><div class="value">${filteredAnimals.length}</div><div class="label">Showing</div></div>
                `;
            }
            
            if (paginationEl) {
                if (settings.itemsPerPage > 0 && totalPages > 1) {
                    paginationEl.style.display = 'flex';
                    paginationEl.innerHTML = `
                        <button onclick="changePage(${currentPage - 1})" ${currentPage === 1 ? 'disabled' : ''}>← Prev</button>
                        <span class="page-info">Page ${currentPage} of ${totalPages}</span>
                        <button onclick="changePage(${currentPage + 1})" ${currentPage === totalPages ? 'disabled' : ''}>Next →</button>
                    `;
                } else {
                    paginationEl.style.display = 'none';
                }
            }
        }

        function changePage(page) {
            const totalPages = Math.ceil(filteredAnimals.length / settings.itemsPerPage);
            if (page >= 1 && page <= totalPages) {
                currentPage = page;
                renderAnimalList();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        }

        function formatDate(dateStr) {
            if (!dateStr) return 'N/A';
            const date = new Date(dateStr);
            return date.toLocaleDateString('en-AU');
        }

        // ============================================================================
        // ANIMAL CRUD OPERATIONS
        // Create, read, update, and delete animal records
        // ============================================================================
        
        function showAddModal() {
            document.getElementById('modalTitle').textContent = 'Add New Animal';
            document.getElementById('animalForm').reset();
            document.getElementById('editId').value = '';
            document.getElementById('deleteBtn').style.display = 'none';
            
            // Pre-fill default breeder and breed from settings
            if (settings.defaultBreeder) {
                document.getElementById('breeder').value = settings.defaultBreeder;
            }
            if (settings.defaultBreed) {
                document.getElementById('breed').value = settings.defaultBreed;
            }
            
            document.getElementById('addModal').classList.add('active');
        }

        function editAnimal(id, highlightField, issueDescription) {
            const animal = animals.find(a => a.id === id || a.tagNo === id);
            if (!animal) return;
            
            document.querySelectorAll('input, select').forEach(el => {
                el.classList.remove('field-error');
            });
            
            document.getElementById('editErrorMessage').style.display = 'none';
            
            if (issueDescription) {
                const errorDiv = document.getElementById('editErrorMessage');
                document.getElementById('editErrorTitle').textContent = '⚠️ ' + issueDescription;
                errorDiv.style.display = 'block';
                errorDiv.style.backgroundColor = 'rgba(255, 107, 107, 0.3)';
                errorDiv.style.border = '2px solid #ff6b6b';
                errorDiv.style.padding = '15px';
                errorDiv.style.marginBottom = '15px';
                errorDiv.style.borderRadius = '8px';
                errorDiv.style.color = '#ff6b6b';
                errorDiv.style.fontWeight = 'bold';
            }
            
            document.getElementById('modalTitle').textContent = 'Edit Animal';
            document.getElementById('editId').value = animal.id;
            document.getElementById('tagNo').value = animal.tagNo || '';
            document.getElementById('name').value = animal.name || '';
            document.getElementById('breeder').value = animal.breeder || '';
            document.getElementById('owner').value = animal.owner || '';
            document.getElementById('sex').value = animal.sex || '';
            document.getElementById('breed').value = animal.breed || '';
            document.getElementById('dob').value = animal.dob || '';
            document.getElementById('multiple').value = animal.multiple || 'Single';
            document.getElementById('sire').value = animal.sire || '';
            document.getElementById('dam').value = animal.dam || '';
            document.getElementById('paternalSire').value = animal.paternalSire || '';
            document.getElementById('paternalDam').value = animal.paternalDam || '';
            document.getElementById('maternalSire').value = animal.maternalSire || '';
            document.getElementById('maternalDam').value = animal.maternalDam || '';
            document.getElementById('gp1_1').value = animal.gp1_1 || '';
            document.getElementById('gp1_2').value = animal.gp1_2 || '';
            document.getElementById('gp1_3').value = animal.gp1_3 || '';
            document.getElementById('gp1_4').value = animal.gp1_4 || '';
            document.getElementById('gp2_1').value = animal.gp2_1 || '';
            document.getElementById('gp2_2').value = animal.gp2_2 || '';
            document.getElementById('gp2_3').value = animal.gp2_3 || '';
            document.getElementById('gp2_4').value = animal.gp2_4 || '';
            document.getElementById('notes').value = animal.notes || '';
            document.getElementById('deleteBtn').style.display = 'block';
            
            document.getElementById('addModal').classList.add('active');
        }

        function closeModal() {
            document.getElementById('addModal').classList.remove('active');
        }

        function autoFillAncestry() {
            const sireTag = document.getElementById('sire').value;
            const damTag = document.getElementById('dam').value;
            
            if (sireTag) {
                const sire = animals.find(a => a.tagNo === sireTag);
                if (sire) {
                    document.getElementById('paternalSire').value = sire.sire || '';
                    document.getElementById('paternalDam').value = sire.dam || '';
                    
                    if (sire.gp1_1) document.getElementById('gp1_1').value = sire.gp1_1;
                    if (sire.gp1_2) document.getElementById('gp1_2').value = sire.gp1_2;
                    if (sire.gp1_3) document.getElementById('gp1_3').value = sire.gp1_3;
                    if (sire.gp1_4) document.getElementById('gp1_4').value = sire.gp1_4;
                }
            }
            
            if (damTag) {
                const dam = animals.find(a => a.tagNo === damTag);
                if (dam) {
                    document.getElementById('maternalSire').value = dam.sire || '';
                    document.getElementById('maternalDam').value = dam.dam || '';
                    
                    if (dam.gp2_1) document.getElementById('gp2_1').value = dam.gp2_1;
                    if (dam.gp2_2) document.getElementById('gp2_2').value = dam.gp2_2;
                    if (dam.gp2_3) document.getElementById('gp2_3').value = dam.gp2_3;
                    if (dam.gp2_4) document.getElementById('gp2_4').value = dam.gp2_4;
                }
            }
        }

        async function saveAnimal(event) {
            event.preventDefault();
            
            const id = document.getElementById('editId').value;
            const tagNo = document.getElementById('tagNo').value;
            const existingAnimal = id ? animals.find(a => a.id === id) : null;
            
            const gen3Fields = ['gp3_1', 'gp3_2', 'gp3_3', 'gp3_4', 'gp4_1', 'gp4_2', 'gp4_3', 'gp4_4'];
            const gen4Fields = ['gp5_1', 'gp5_2', 'gp5_3', 'gp5_4', 'gp5_5', 'gp5_6', 'gp5_7', 'gp5_8',
                              'gp6_1', 'gp6_2', 'gp6_3', 'gp6_4', 'gp6_5', 'gp6_6', 'gp6_7', 'gp6_8'];
            const gen5Fields = ['gp7_1', 'gp7_2', 'gp7_3', 'gp7_4', 'gp7_5', 'gp7_6', 'gp7_7', 'gp7_8',
                              'gp7_9', 'gp7_10', 'gp7_11', 'gp7_12', 'gp7_13', 'gp7_14', 'gp7_15', 'gp7_16',
                              'gp8_1', 'gp8_2', 'gp8_3', 'gp8_4', 'gp8_5', 'gp8_6', 'gp8_7', 'gp8_8',
                              'gp8_9', 'gp8_10', 'gp8_11', 'gp8_12', 'gp8_13', 'gp8_14', 'gp8_15', 'gp8_16'];
            const gen6Fields = [];
            for (let i = 9; i <= 20; i++) {
                for (let j = 1; j <= 16; j++) {
                    gen6Fields.push(`gp${i}_${j}`);
                }
            }
            
            const animalData = {
                id: id || tagNo,
                tagNo: tagNo,
                name: document.getElementById('name').value,
                breeder: document.getElementById('breeder').value,
                owner: document.getElementById('owner') ? document.getElementById('owner').value : '',
                sex: document.getElementById('sex').value,
                breed: document.getElementById('breed').value,
                dob: document.getElementById('dob').value,
                multiple: document.getElementById('multiple').value,
                sire: document.getElementById('sire').value,
                dam: document.getElementById('dam').value,
                paternalSire: document.getElementById('paternalSire').value,
                paternalDam: document.getElementById('paternalDam').value,
                maternalSire: document.getElementById('maternalSire').value,
                maternalDam: document.getElementById('maternalDam').value,
                notes: document.getElementById('notes').value,
                gp1_1: document.getElementById('gp1_1').value || (existingAnimal ? existingAnimal.gp1_1 : '') || '',
                gp1_2: document.getElementById('gp1_2').value || (existingAnimal ? existingAnimal.gp1_2 : '') || '',
                gp1_3: document.getElementById('gp1_3').value || (existingAnimal ? existingAnimal.gp1_3 : '') || '',
                gp1_4: document.getElementById('gp1_4').value || (existingAnimal ? existingAnimal.gp1_4 : '') || '',
                gp2_1: document.getElementById('gp2_1').value || (existingAnimal ? existingAnimal.gp2_1 : '') || '',
                gp2_2: document.getElementById('gp2_2').value || (existingAnimal ? existingAnimal.gp2_2 : '') || '',
                gp2_3: document.getElementById('gp2_3').value || (existingAnimal ? existingAnimal.gp2_3 : '') || '',
                gp2_4: document.getElementById('gp2_4').value || (existingAnimal ? existingAnimal.gp2_4 : '') || ''
            };
            
            gen3Fields.forEach(f => {
                animalData[f] = existingAnimal ? (existingAnimal[f] || '') : '';
            });
            gen4Fields.forEach(f => {
                animalData[f] = existingAnimal ? (existingAnimal[f] || '') : '';
            });
            gen5Fields.forEach(f => {
                animalData[f] = existingAnimal ? (existingAnimal[f] || '') : '';
            });
            gen6Fields.forEach(f => {
                animalData[f] = existingAnimal ? (existingAnimal[f] || '') : '';
            });
            
            if (id) {
                const index = animals.findIndex(a => a.id === id);
                animals[index] = animalData;
            } else {
                animals.push(animalData);
            }
            
            await saveToStorage();
            
            showToast('Sheep details saved successfully!', 'success');
            closeModal();
            renderAnimalList();
            
            if (currentView === 'detail') {
                viewAnimal(animalData.id);
            }
        }

        async function deleteAnimal() {
            const id = document.getElementById('editId').value;
            if (confirm('Are you sure you want to delete this animal?')) {
                animals = animals.filter(a => a.id !== id);
                await saveToStorage();
                closeModal();
                showListView();
                renderAnimalList();
            }
        }

        // ============================================================================
        // PEDIGREE TREE DISPLAY FUNCTIONS
        // Build and render the visual pedigree tree diagram
        // Includes helper functions for sex icons and animal box generation
        // ============================================================================
        
        function viewAnimal(id) {
            const animal = animals.find(a => a.id === id);
            if (!animal) return;
            
            currentView = 'detail';
            document.getElementById('listView').classList.add('hidden');
            document.getElementById('detailView').classList.add('active');
            
            const nameDisplay = animal.name ? `<div style="color: #888; font-style: italic; margin-bottom: 5px;">"${animal.name}"</div>` : '';
            
            function getSexIcon(sex) {
                return sex === 'Male' ? '♂' : '♀';
            }
            
            // Look up animal's sex by tag number or ID for display icon
            function getAnimalSex(tagNo) {
                const found = animals.find(a => a.tagNo === tagNo || a.id === tagNo);
                return found ? found.sex : '';
            }
            
            // Build HTML for an animal box in the pedigree tree
            // Returns empty placeholder if no tag number, otherwise renders clickable animal box
            function buildAnimalBox(tagNo, className, label) {
                if (!tagNo || tagNo === '?' || tagNo === '') {
                    return `<div class="animal-box ${className} empty">
                        <span class="gen-label">${label}</span>
                        <span class="tag-number">-</span>
                    </div>`;
                }
                const sex = getAnimalSex(tagNo);
                const sexIcon = getSexIcon(sex);
                return `<div class="animal-box ${className}" onclick="viewAnimal('${tagNo}')" title="Click to view">
                    <span class="sex-icon">${sexIcon}</span>
                    <span class="gen-label">${label}</span>
                    <span class="tag-number">${tagNo}</span>
                </div>`;
            }
            
            const sire = animal.sire || '';
            const dam = animal.dam || '';
            const paternalSire = animal.paternalSire || '';
            const paternalDam = animal.paternalDam || '';
            const maternalSire = animal.maternalSire || '';
            const maternalDam = animal.maternalDam || '';
            
            const gp1_1 = animal.gp1_1 || '';
            const gp1_2 = animal.gp1_2 || '';
            const gp1_3 = animal.gp1_3 || '';
            const gp1_4 = animal.gp1_4 || '';
            const gp2_1 = animal.gp2_1 || '';
            const gp2_2 = animal.gp2_2 || '';
            const gp2_3 = animal.gp2_3 || '';
            const gp2_4 = animal.gp2_4 || '';
            const gp3_1 = animal.gp3_1 || '';
            const gp3_2 = animal.gp3_2 || '';
            const gp3_3 = animal.gp3_3 || '';
            const gp3_4 = animal.gp3_4 || '';
            const gp4_1 = animal.gp4_1 || '';
            const gp4_2 = animal.gp4_2 || '';
            const gp4_3 = animal.gp4_3 || '';
            const gp4_4 = animal.gp4_4 || '';
            
            const sexIcon = getSexIcon(animal.sex);
            
            const pedigreeTree = `
                <div class="pedigree-tree-container">
                    <svg class="tree-lines" id="treeLines"></svg>
                    <div class="pedigree-tree" id="pedigreeTree">
                        <div class="tree-column">
                            <div class="animal-box subject">
                                <span class="sex-icon">${sexIcon}</span>
                                <span class="gen-label">Subject</span>
                                <span class="tag-number">${animal.tagNo}</span>
                            </div>
                        </div>
                        <div class="tree-column">
                            ${buildAnimalBox(sire, 'sire', 'Sire')}
                            ${buildAnimalBox(dam, 'dam', 'Dam')}
                        </div>
                        <div class="tree-column">
                            ${buildAnimalBox(paternalSire, 'paternal-sire', 'P.Sire')}
                            ${buildAnimalBox(paternalDam, 'paternal-dam', 'P.Dam')}
                            ${buildAnimalBox(maternalSire, 'maternal-sire', 'M.Sire')}
                            ${buildAnimalBox(maternalDam, 'maternal-dam', 'M.Dam')}
                        </div>
                        <div class="tree-column">
                            ${buildAnimalBox(animal.gp3_1 || '', 'great-gp sire-line', 'P.P.Sire')}
                            ${buildAnimalBox(animal.gp3_2 || '', 'great-gp dam-line', 'P.P.Dam')}
                            ${buildAnimalBox(animal.gp4_1 || '', 'great-gp sire-line', 'M.P.Sire')}
                            ${buildAnimalBox(animal.gp4_2 || '', 'great-gp dam-line', 'M.P.Dam')}
                            ${buildAnimalBox(animal.gp3_3 || '', 'great-gp sire-line', 'P.M.Sire')}
                            ${buildAnimalBox(animal.gp3_4 || '', 'great-gp dam-line', 'P.M.Dam')}
                            ${buildAnimalBox(animal.gp4_3 || '', 'great-gp sire-line', 'M.M.Sire')}
                            ${buildAnimalBox(animal.gp4_4 || '', 'great-gp dam-line', 'M.M.Dam')}
                        </div>
                    </div>
                </div>
            `;
            
            document.getElementById('animalDetail').innerHTML = `
                <div class="animal-detail-header">
                    <h2>${animal.tagNo} <span class="sex-badge sex-${animal.sex.toLowerCase()}">${animal.sex}</span></h2>
                    ${nameDisplay}
                    <p style="color: #4ecdc4; font-size: 1.1rem;">${animal.breed || 'Unknown Breed'}</p>
                    <div class="detail-grid">
                        <div class="detail-item">
                            <div class="label">Breeder</div>
                            <div class="value">${animal.breeder || 'N/A'}</div>
                        </div>
                        <div class="detail-item">
                            <div class="label">Date of Birth</div>
                            <div class="value">${formatDate(animal.dob)}</div>
                        </div>
                        <div class="detail-item">
                            <div class="label">Multiple</div>
                            <div class="value">${animal.multiple || 'Single'}</div>
                        </div>
                    </div>
                    ${animal.notes ? `<div style="margin-top: 15px; padding: 10px; background: rgba(255,255,255,0.05); border-radius: 8px;"><strong>Notes:</strong> ${animal.notes}</div>` : ''}
                </div>
                
                <button class="btn btn-secondary" onclick="editAnimal('${animal.id}')" style="margin-bottom: 20px; margin-right: 10px;">Edit Animal</button>
                <button class="btn" onclick="printPedigree('${animal.id}')" style="margin-bottom: 20px;">Print Pedigree</button>
                
                <div class="pedigree-section">
                    <h3>Pedigree</h3>
                    ${pedigreeTree}
                </div>
            `;
            
            setTimeout(drawTreeLines, 100);
        }

        // Print pedigree certificate
        function printPedigree(id) {
            const animal = animals.find(a => a.id === id);
            if (!animal) return;

            const getAnimal = (tagNo) => animals.find(a => a.id === tagNo);

            const sire = getAnimal(animal.sire);
            const dam = getAnimal(animal.dam);
            const paternalSire = getAnimal(animal.paternalSire);
            const paternalDam = getAnimal(animal.paternalDam);
            const maternalSire = getAnimal(animal.maternalSire);
            const maternalDam = getAnimal(animal.maternalDam);

            const gp1_1 = getAnimal(animal.gp3_1);
            const gp1_2 = getAnimal(animal.gp3_2);
            const gp1_3 = getAnimal(animal.gp3_3);
            const gp1_4 = getAnimal(animal.gp3_4);
            const gp2_1 = getAnimal(animal.gp4_1);
            const gp2_2 = getAnimal(animal.gp4_2);
            const gp2_3 = getAnimal(animal.gp4_3);
            const gp2_4 = getAnimal(animal.gp4_4);

            const formatDate = (dateStr) => {
                if (!dateStr) return '';
                const parts = dateStr.split('-');
                if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
                return dateStr;
            };

            const renderAnimalBox = (a, label) => {
                if (!a) return `<div class="animal-box empty">Unknown</div>`;
                return `<div class="animal-box"><span class="tag">${a.tagNo}</span>${a.name ? `<span class="name">${a.name}</span>` : ''}</div>`;
            };

            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>Pedigree Certificate - ${animal.tagNo}</title>
                    <style>
                        * { margin: 0; padding: 0; box-sizing: border-box; }
                        @page {
                            size: A4 landscape;
                            margin: 8mm;
                        }
                        body { font-family: Arial, sans-serif; padding: 5px; background: #f5f5f5; }
                        .certificate {
                            width: 100%;
                            max-width: 100%;
                            margin: 0 auto;
                            background: #fff;
                            border: 2px solid #333;
                            padding: 15px;
                            padding-top: 100px;
                            min-height: 100vh;
                        }
                        .title {
                            text-align: center;
                            font-size: 20px;
                            font-weight: bold;
                            margin-bottom: 5px;
                            color: #333;
                            text-transform: uppercase;
                            letter-spacing: 2px;
                        }
                        .logo-container {
                            position: absolute;
                            top: 15px;
                            left: 15px;
                        }
                        .logo-container img {
                            max-height: 80px;
                            max-width: 250px;
                        }
                        .certificate {
                            position: relative;
                            width: 100%;
                            max-width: 100%;
                            margin: 0 auto;
                            background: #fff;
                            border: 2px solid #333;
                            padding: 15px;
                            padding-top: 70px;
                        }
                        .animal-name {
                            text-align: center;
                            font-size: 16px;
                            font-weight: bold;
                            margin-bottom: 10px;
                            color: #222;
                            font-style: italic;
                        }
                        .info-grid {
                            display: grid;
                            grid-template-columns: repeat(5, 1fr);
                            gap: 10px;
                            margin-bottom: 15px;
                            padding: 8px;
                            background: #fafafa;
                            border: 1px solid #ddd;
                        }
                        .info-item {
                            display: flex;
                            flex-direction: column;
                            text-align: center;
                        }
                        .info-label {
                            font-size: 8px;
                            color: #666;
                            text-transform: uppercase;
                            margin-bottom: 1px;
                        }
                        .info-value {
                            font-size: 11px;
                            font-weight: bold;
                            color: #333;
                        }
                        .pedigree-table {
                            margin-top: 20px;
                            border-collapse: collapse;
                            width: 100%;
                        }
                        .pedigree-table th {
                            background: #333;
                            color: #fff;
                            padding: 10px 5px;
                            font-size: 11px;
                            text-transform: uppercase;
                            border: 1px solid #333;
                        }
                        .pedigree-table td {
                            border: 1px solid #333;
                            padding: 8px 5px;
                            text-align: center;
                            font-size: 11px;
                            vertical-align: middle;
                            min-height: 30px;
                            width: 25%;
                        }
                        .pedigree-table td.sire-line {
                            background: #e8f4fc;
                        }
                        .pedigree-table td.dam-line {
                            background: #fce8e8;
                        }
                        .pedigree-table td.subject {
                            background: #e8e8e8;
                            border-color: #333;
                            font-weight: bold;
                            vertical-align: middle;
                            text-align: center;
                        }
                        .pedigree-table td[rowspan="8"],
                        .pedigree-table td[rowspan="4"],
                        .pedigree-table td[rowspan="2"] {
                            vertical-align: middle;
                            text-align: center;
                        }
                        .pedigree-table td .label {
                            font-size: 7px;
                            color: #666;
                            text-transform: uppercase;
                            display: block;
                            margin-bottom: 2px;
                        }
                        .pedigree-table td .tag { font-weight: bold; display: block; font-size: 12px; }
                        .pedigree-table td .name { font-size: 9px; color: #666; font-style: italic; }
                        .pedigree-table td.empty {
                            background: #f5f5f5;
                            color: #999;
                            font-style: italic;
                        }
                        @media print {
                            body { background: #fff; padding: 0; }
                            .certificate { box-shadow: none; border-width: 1px; }
                            .pedigree-table { page-break-inside: avoid; }
                        }
                    </style>
                </head>
                <body>
                    <div class="certificate">
                        ${(settings.logoUrl || settings.logoData) ? `<div class="logo-container"><img src="${settings.logoData || settings.logoUrl}" alt="Logo"></div>` : ''}
                        <div class="title">Pedigree Certificate</div>
                        <div class="animal-name">${animal.tagNo}</div>
                        
                        <div class="info-grid">
                            <div class="info-item">
                                <span class="info-label">Breed</span>
                                <span class="info-value">${animal.breed || '-'}</span>
                            </div>
                            <div class="info-item">
                                <span class="info-label">Sex</span>
                                <span class="info-value">${animal.sex || '-'}</span>
                            </div>
                            <div class="info-item">
                                <span class="info-label">Birth Date</span>
                                <span class="info-value">${formatDate(animal.dob)}</span>
                            </div>
                            <div class="info-item">
                                <span class="info-label">Breeder</span>
                                <span class="info-value">${animal.breeder || '-'}</span>
                            </div>
                            <div class="info-item">
                                <span class="info-label">Multiple</span>
                                <span class="info-value">${animal.multiple || 'Single'}</span>
                            </div>
                        </div>

                        <table class="pedigree-table">
                            <tr>
                                <th>Generation 0</th>
                                <th>Generation 1</th>
                                <th>Generation 2</th>
                                <th>Generation 3</th>
                            </tr>
                            <tr>
                                <td class="subject" rowspan="8">
                                    <span class="tag">${animal.tagNo}</span>
                                    ${animal.name ? `<span class="name">${animal.name}</span>` : ''}
                                </td>
                                <td class="sire-line" rowspan="4">
                                    <span class="label">Sire</span>
                                    <span class="tag">${sire ? sire.tagNo : '-'}</span>
                                </td>
                                <td class="sire-line" rowspan="2">
                                    <span class="label">P.Sire</span>
                                    <span class="tag">${paternalSire ? paternalSire.tagNo : '-'}</span>
                                </td>
                                <td class="sire-line">
                                    <span class="label">P.P.Sire</span>
                                    <span class="tag">${gp1_1 ? gp1_1.tagNo : '-'}</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="dam-line">
                                    <span class="label">P.P.Dam</span>
                                    <span class="tag">${gp1_2 ? gp1_2.tagNo : '-'}</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="dam-line" rowspan="2">
                                    <span class="label">P.Dam</span>
                                    <span class="tag">${paternalDam ? paternalDam.tagNo : '-'}</span>
                                </td>
                                <td class="sire-line">
                                    <span class="label">P.M.Sire</span>
                                    <span class="tag">${gp1_3 ? gp1_3.tagNo : '-'}</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="dam-line">
                                    <span class="label">P.M.Dam</span>
                                    <span class="tag">${gp1_4 ? gp1_4.tagNo : '-'}</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="dam-line" rowspan="4">
                                    <span class="label">Dam</span>
                                    <span class="tag">${dam ? dam.tagNo : '-'}</span>
                                </td>
                                <td class="sire-line" rowspan="2">
                                    <span class="label">M.Sire</span>
                                    <span class="tag">${maternalSire ? maternalSire.tagNo : '-'}</span>
                                </td>
                                <td class="sire-line">
                                    <span class="label">M.P.Sire</span>
                                    <span class="tag">${gp2_1 ? gp2_1.tagNo : '-'}</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="dam-line">
                                    <span class="label">M.P.Dam</span>
                                    <span class="tag">${gp2_2 ? gp2_2.tagNo : '-'}</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="dam-line" rowspan="2">
                                    <span class="label">M.Dam</span>
                                    <span class="tag">${maternalDam ? maternalDam.tagNo : '-'}</span>
                                </td>
                                <td class="sire-line">
                                    <span class="label">M.M.Sire</span>
                                    <span class="tag">${gp2_3 ? gp2_3.tagNo : '-'}</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="dam-line">
                                    <span class="label">M.M.Dam</span>
                                    <span class="tag">${gp2_4 ? gp2_4.tagNo : '-'}</span>
                                </td>
                            </tr>
                        </table>
                    </div>
                </body>
                </html>
            `);
            printWindow.document.close();
        }

        // Draw SVG lines connecting animal boxes in the pedigree tree
        // Uses L-shaped paths (horizontal then vertical) for clean connections
        function drawTreeLines() {
            const svg = document.getElementById('treeLines');
            const tree = document.getElementById('pedigreeTree');
            const container = document.querySelector('.pedigree-tree-container');
            if (!svg || !tree || !container) return;
            
            // Size SVG to match container
            const containerRect = container.getBoundingClientRect();
            svg.setAttribute('width', containerRect.width);
            svg.setAttribute('height', containerRect.height);
            svg.innerHTML = '';
            
            const columns = tree.querySelectorAll('.tree-column');
            if (columns.length < 4) return;
            
            // Calculate center point of an element relative to container
            function getCenter(element) {
                if (!element) return null;
                const rect = element.getBoundingClientRect();
                return {
                    x: rect.left - containerRect.left + rect.width / 2,
                    y: rect.top - containerRect.top + rect.height / 2
                };
            }
            
            // Draw L-shaped SVG path connecting two points
            // className determines line style (sire line = solid, dam line = dashed)
            function drawLine(from, to, className) {
                if (!from || !to) return '';
                const midX = (from.x + to.x) / 2;
                return `<path d="M ${from.x} ${from.y} L ${midX} ${from.y} L ${midX} ${to.y} L ${to.x} ${to.y}" class="${className}"/>`;
            }
            
            const subject = columns[0].querySelector('.animal-box.subject');
            const sire = columns[1].querySelector('.animal-box.sire');
            const dam = columns[1].querySelector('.animal-box.dam');
            const paternalSire = columns[2].querySelector('.animal-box.paternal-sire:not(.empty)');
            const paternalDam = columns[2].querySelector('.animal-box.paternal-dam:not(.empty)');
            const maternalSire = columns[2].querySelector('.animal-box.maternal-sire:not(.empty)');
            const maternalDam = columns[2].querySelector('.animal-box.maternal-dam:not(.empty)');
            const gps = columns[3].querySelectorAll('.animal-box.great-gp:not(.empty)');
            
            let lines = '';
            
            if (subject && sire) lines += drawLine(getCenter(subject), getCenter(sire), 'line-sire');
            if (subject && dam) lines += drawLine(getCenter(subject), getCenter(dam), 'line-dam');
            
            if (sire && paternalSire) lines += drawLine(getCenter(sire), getCenter(paternalSire), 'line-sire');
            if (sire && paternalDam) lines += drawLine(getCenter(sire), getCenter(paternalDam), 'line-dam');
            
            if (dam && maternalSire) lines += drawLine(getCenter(dam), getCenter(maternalSire), 'line-sire');
            if (dam && maternalDam) lines += drawLine(getCenter(dam), getCenter(maternalDam), 'line-dam');
            
            if (paternalSire && gps[0]) lines += drawLine(getCenter(paternalSire), getCenter(gps[0]), 'line-sire');
            if (paternalSire && gps[1]) lines += drawLine(getCenter(paternalSire), getCenter(gps[1]), 'line-dam');
            
            if (paternalDam && gps[2]) lines += drawLine(getCenter(paternalDam), getCenter(gps[2]), 'line-sire');
            if (paternalDam && gps[3]) lines += drawLine(getCenter(paternalDam), getCenter(gps[3]), 'line-dam');
            
            if (maternalSire && gps[4]) lines += drawLine(getCenter(maternalSire), getCenter(gps[4]), 'line-sire');
            if (maternalSire && gps[5]) lines += drawLine(getCenter(maternalSire), getCenter(gps[5]), 'line-dam');
            
            if (maternalDam && gps[6]) lines += drawLine(getCenter(maternalDam), getCenter(gps[6]), 'line-sire');
            if (maternalDam && gps[7]) lines += drawLine(getCenter(maternalDam), getCenter(gps[7]), 'line-dam');
            
            svg.innerHTML = lines;
        }

        // ============================================================================
        // VIEW MANAGEMENT & INITIALIZATION
        // Toggle between list/detail views, event listeners, and app startup
        // ============================================================================
        
        function showListView() {
            currentView = 'list';
            document.getElementById('listView').classList.remove('hidden');
            document.getElementById('detailView').classList.remove('active');
        }

        document.getElementById('addModal').addEventListener('click', function(e) {
            if (e.target === this) closeModal();
        });

        document.getElementById('settingsModal').addEventListener('click', function(e) {
            if (e.target === this) closeSettingsModal();
        });

        document.addEventListener('click', function(e) {
            const backdrop = document.getElementById('sidebarBackdrop');
            if (backdrop && backdrop.classList.contains('show') && e.target === backdrop) {
                closeSidebar();
            }
        });

        let treeLinesResizeTimer = null;
        window.addEventListener('resize', function() {
            clearTimeout(treeLinesResizeTimer);
            treeLinesResizeTimer = setTimeout(function() {
                drawTreeLines();
            }, 250);
        });

        // ============================================================================
        // APP STARTUP
        // Initialize settings, load data, and render initial view
        // ============================================================================

        window.showLogin = showLogin;
        window.showRegistration = showRegistration;
        window.showAdminPage = showAdminPage;
        window.login = login;
        window.registerUser = registerUser;
        window.logout = logout;
        window.loadUsers = loadUsers;
        window.resetUserPassword = resetUserPassword;

        initializeApp();

        document.getElementById('searchInput').value = '';
        document.getElementById('filterSelect').value = settings.defaultFilter;
        document.getElementById('sortSelect').value = settings.defaultSort;
