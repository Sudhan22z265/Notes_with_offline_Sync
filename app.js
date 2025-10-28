// Main App Controller
class OfflineNotesApp {
    constructor() {
        this.currentView = 'note-list-view';
        this.currentNoteId = null;
        this.isOnline = navigator.onLine;
        this.noteManager = new NoteManager();
        this.syncEngine = null;
        this.autoSyncTimeout = null;

        this.init();
    }

    async init() {
        try {
            this.registerServiceWorker();
            this.setupEventListeners();
            this.updateConnectionStatus();

            // Wait for Firebase services to be available
            await this.waitForFirebaseServices();

            // Initialize authentication
            await this.initializeAuth();

            // Initialize note manager
            await this.noteManager.init();

            // Initialize sync engine
            await this.initializeSyncEngine();

            // Load and display notes
            await this.loadNotes();

            this.showView('note-list-view');

            // Monitor online/offline status
            window.addEventListener('online', () => {
                this.isOnline = true;
                this.updateConnectionStatus();
            });

            window.addEventListener('offline', () => {
                this.isOnline = false;
                this.updateConnectionStatus();
            });

            console.log('App initialized successfully');
        } catch (error) {
            console.error('Failed to initialize app:', error);
        }
    }

    async registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            try {
                const registration = await navigator.serviceWorker.register('/sw.js');
                console.log('ServiceWorker registration successful:', registration);
            } catch (error) {
                console.log('ServiceWorker registration failed:', error);
            }
        }
    }

    setupEventListeners() {
        // Navigation buttons
        document.getElementById('new-note-btn').addEventListener('click', () => {
            this.createNewNote();
        });

        document.getElementById('back-btn').addEventListener('click', () => {
            this.saveCurrentNote();
            this.showView('note-list-view');
        });

        // Search functionality
        document.getElementById('search-input').addEventListener('input', (e) => {
            this.searchNotes(e.target.value);
        });

        // Note editor auto-save
        document.getElementById('note-title').addEventListener('input', () => {
            this.updateSaveStatus('Saving...');
            this.autoSaveCurrentNote();
        });

        document.getElementById('note-content').addEventListener('input', () => {
            this.updateSaveStatus('Saving...');
            this.updateWordCount();
            this.autoSaveCurrentNote();
        });

        // Delete note button
        document.getElementById('delete-note-btn').addEventListener('click', () => {
            this.deleteCurrentNote();
        });

        // Sync button
        document.getElementById('sync-btn').addEventListener('click', () => {
            this.manualSync();
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            // Ctrl/Cmd + N for new note
            if ((e.ctrlKey || e.metaKey) && e.key === 'n' && this.currentView === 'note-list-view') {
                e.preventDefault();
                this.createNewNote();
            }
            // Escape to go back to list
            if (e.key === 'Escape' && this.currentView === 'note-editor-view') {
                this.saveCurrentNote();
                this.showView('note-list-view');
            }
            // Ctrl/Cmd + S to save (though auto-save is already working)
            if ((e.ctrlKey || e.metaKey) && e.key === 's' && this.currentView === 'note-editor-view') {
                e.preventDefault();
                this.saveCurrentNote();
            }
            // Tab key in textarea for indentation
            if (e.key === 'Tab' && e.target.id === 'note-content') {
                e.preventDefault();
                const textarea = e.target;
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                textarea.value = textarea.value.substring(0, start) + '\t' + textarea.value.substring(end);
                textarea.selectionStart = textarea.selectionEnd = start + 1;
            }
        });
    }

    updateConnectionStatus() {
        // This will be overridden by sync status updates when sync engine is active
        if (!this.syncEngine) {
            const statusElement = document.getElementById('connection-status');
            if (this.isOnline) {
                statusElement.textContent = 'Online';
                statusElement.className = 'status-online';
            } else {
                statusElement.textContent = 'Offline';
                statusElement.className = 'status-offline';
            }
        }
    }

    showView(viewId) {
        // Hide all views
        document.querySelectorAll('.view').forEach(view => {
            view.classList.remove('active');
        });

        // Show selected view
        document.getElementById(viewId).classList.add('active');
        this.currentView = viewId;
    }

    async createNewNote() {
        try {
            // Create new note
            const note = await this.noteManager.createNote();
            this.currentNoteId = note.id;

            // Clear editor and populate with new note
            document.getElementById('note-title').value = note.title;
            document.getElementById('note-content').value = note.content;

            // Hide delete button for new notes
            document.getElementById('delete-note-btn').style.display = 'none';

            // Update word count
            this.updateWordCount();

            // Show editor
            this.showView('note-editor-view');
            document.getElementById('note-title').focus();
            this.updateSaveStatus('Saved');

            // If online, trigger sync immediately for new note, then refresh UI
            if (this.syncEngine && this.syncEngine.shouldAutoSync()) {
                console.log('Triggering auto-sync for new note');
                // Don't refresh notes list yet - wait for sync to complete
                setTimeout(async () => {
                    await this.syncEngine.triggerSync();
                    // UI will refresh automatically via onSyncComplete callback
                }, 500); // Small delay to let the note creation settle
            } else {
                // If offline, just refresh the notes list
                await this.loadNotes();
            }
        } catch (error) {
            console.error('Failed to create new note:', error);
        }
    }

    updateSaveStatus(status) {
        document.getElementById('save-status').textContent = status;
    }

    // Load and display all notes
    async loadNotes() {
        try {
            const notes = await this.noteManager.loadAllNotes();
            this.displayNotes(notes);
        } catch (error) {
            console.error('Failed to load notes:', error);
        }
    }

    // Display notes in the list view
    displayNotes(notes) {
        const container = document.getElementById('notes-container');
        const searchQuery = document.getElementById('search-input').value;

        if (notes.length === 0) {
            const emptyMessage = searchQuery
                ? `<h3>No notes found</h3><p>No notes match "${this.escapeHtml(searchQuery)}"</p>`
                : `<h3>No notes yet</h3><p>Create your first note to get started</p>`;

            container.innerHTML = `<div class="empty-state">${emptyMessage}</div>`;
            return;
        }

        container.innerHTML = notes.map(note => `
            <div class="note-item ${note.syncStatus === 'conflict' ? 'has-conflict' : ''}" 
                 data-note-id="${note.id}"
                 onclick="app.openNote('${note.id}')"
                 oncontextmenu="app.showNoteContextMenu(event, '${note.id}')">
                <div class="note-title">${this.escapeHtml(note.title)}</div>
                <div class="note-preview">${this.escapeHtml(this.noteManager.getPreviewText(note))}</div>
                <div class="note-meta">
                    <span>${this.noteManager.formatDate(note.updatedAt)}</span>
                    <span class="sync-status ${note.syncStatus}">${note.syncStatus}</span>
                </div>
            </div>
        `).join('');
    }

    // Search notes
    async searchNotes(query) {
        try {
            const allNotes = this.noteManager.getAllNotes();
            const filteredNotes = this.noteManager.searchNotes(query);
            this.displayNotes(filteredNotes);
        } catch (error) {
            console.error('Search failed:', error);
        }
    }

    // Show context menu for note (right-click)
    showNoteContextMenu(event, noteId) {
        event.preventDefault();

        // Simple confirmation for delete
        if (confirm('Delete this note?')) {
            this.deleteNote(noteId);
        }
    }

    // Delete a note
    async deleteNote(noteId) {
        try {
            const success = await this.noteManager.deleteNote(noteId);
            if (success) {
                await this.loadNotes(); // Refresh the list
                console.log('Note deleted successfully');
            }
        } catch (error) {
            console.error('Failed to delete note:', error);
        }
    }

    // Open a note for editing
    async openNote(noteId) {
        try {
            const note = await this.noteManager.getNote(noteId);
            if (note) {
                this.currentNoteId = noteId;
                this.noteManager.setCurrentNote(note);

                // Populate editor
                document.getElementById('note-title').value = note.title;
                document.getElementById('note-content').value = note.content;

                // Show delete button for existing notes
                document.getElementById('delete-note-btn').style.display = 'block';

                // Update word count
                this.updateWordCount();

                // Show editor
                this.showView('note-editor-view');
                this.updateSaveStatus('Saved');
            }
        } catch (error) {
            console.error('Failed to open note:', error);
        }
    }

    // Auto-save current note
    async autoSaveCurrentNote() {
        if (!this.currentNoteId) return;

        const title = document.getElementById('note-title').value;
        const content = document.getElementById('note-content').value;

        try {
            await this.noteManager.saveCurrentNote(title, content);

            // If online, trigger sync after auto-save
            if (this.syncEngine && this.syncEngine.shouldAutoSync()) {
                // Debounced sync - only sync if no other sync is in progress
                clearTimeout(this.autoSyncTimeout);
                this.autoSyncTimeout = setTimeout(() => {
                    this.syncEngine.triggerSync();
                }, 2000); // Wait 2 seconds after last edit
            }
        } catch (error) {
            console.error('Auto-save failed:', error);
            this.updateSaveStatus('Save failed');
        }
    }

    // Save current note immediately
    async saveCurrentNote() {
        if (!this.currentNoteId) return;

        const title = document.getElementById('note-title').value;
        const content = document.getElementById('note-content').value;

        try {
            await this.noteManager.saveCurrentNote(title, content, true);
            this.updateSaveStatus('Saved');
            await this.loadNotes(); // Refresh list

            // If online, trigger immediate sync
            if (this.syncEngine && this.syncEngine.shouldAutoSync()) {
                console.log('Triggering auto-sync for saved note');
                setTimeout(() => {
                    this.syncEngine.triggerSync();
                }, 100); // Small delay to let the save complete
            }
        } catch (error) {
            console.error('Save failed:', error);
            this.updateSaveStatus('Save failed');
        }
    }

    // Update word count display
    updateWordCount() {
        const content = document.getElementById('note-content').value;
        const words = content.trim() ? content.trim().split(/\s+/).length : 0;
        document.getElementById('word-count').textContent = `${words} word${words !== 1 ? 's' : ''}`;
    }

    // Delete the currently open note
    async deleteCurrentNote() {
        if (!this.currentNoteId) return;

        if (confirm('Are you sure you want to delete this note?')) {
            try {
                const success = await this.noteManager.deleteNote(this.currentNoteId);
                if (success) {
                    this.currentNoteId = null;
                    this.showView('note-list-view');
                    await this.loadNotes();
                }
            } catch (error) {
                console.error('Failed to delete note:', error);
            }
        }
    }

    // Wait for Firebase services to be initialized
    async waitForFirebaseServices() {
        let attempts = 0;
        const maxAttempts = 50; // 5 seconds max wait

        while (!window.authService && attempts < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 100));
            attempts++;
        }

        if (!window.authService) {
            throw new Error('Firebase services failed to initialize');
        }
    }

    // Initialize authentication
    async initializeAuth() {
        try {
            // Initialize authentication
            await window.authService.initialize();

            // Set up auth state listener
            window.authService.onAuthStateChange((user) => {
                if (user) {
                    console.log('User authenticated:', user.uid);
                    // Set user ID for Firebase service
                    if (window.firebaseService) {
                        window.firebaseService.setUserId(user.uid);
                    }
                } else {
                    console.log('User not authenticated');
                }
            });

            console.log('Authentication initialized');
        } catch (error) {
            console.error('Authentication initialization failed:', error);
            // Continue without authentication for offline-only mode
        }
    }

    // Initialize sync engine
    async initializeSyncEngine() {
        try {
            if (window.firebaseService && window.authService) {
                this.syncEngine = new SyncEngine(
                    this.noteManager,
                    window.firebaseService,
                    window.authService
                );

                // Set up sync status listener
                this.syncEngine.onSyncStatusChange((event) => {
                    this.handleSyncEvent(event);
                });

                // Initialize sync engine
                await this.syncEngine.initialize();

                console.log('Sync engine initialized');
            } else {
                console.log('Firebase services not available - running offline only');
            }
        } catch (error) {
            console.error('Sync engine initialization failed:', error);
        }
    }

    // Handle sync events
    handleSyncEvent(event) {
        switch (event.type) {
            case 'status':
                this.updateSyncStatus(event.status);
                break;
            case 'conflicts':
                this.showConflicts(event.conflicts);
                break;
            case 'conflict_resolved':
                this.hideConflict(event.conflictId);
                break;
            case 'sync_complete':
                this.onSyncComplete();
                break;
            case 'note_synced':
                this.onNoteSynced(event.noteId);
                break;
            case 'note_syncing':
                this.onNoteSyncing(event.noteId);
                break;
            case 'note_updated':
                this.onNoteUpdated(event.noteId, event.note);
                break;
        }
    }

    // Update sync status in UI
    updateSyncStatus(status) {
        const statusElement = document.getElementById('connection-status');
        const syncBtn = document.getElementById('sync-btn');

        switch (status) {
            case 'offline':
                statusElement.textContent = 'Offline';
                statusElement.className = 'status-offline';
                syncBtn.style.display = 'none';
                break;
            case 'syncing':
                statusElement.textContent = 'Syncing...';
                statusElement.className = 'status-syncing';
                syncBtn.style.display = 'block';
                syncBtn.disabled = true;
                syncBtn.textContent = 'Syncing...';
                break;
            case 'synced':
                statusElement.textContent = 'Synced';
                statusElement.className = 'status-online';
                syncBtn.style.display = 'block';
                syncBtn.disabled = false;
                syncBtn.textContent = 'Sync';

                // Also update any pending notes in the UI
                this.refreshPendingNotes();
                break;
            case 'error':
                statusElement.textContent = 'Sync Error';
                statusElement.className = 'status-offline';
                syncBtn.style.display = 'block';
                syncBtn.disabled = false;
                syncBtn.textContent = 'Retry';
                break;
            case 'conflicts':
                statusElement.textContent = 'Conflicts';
                statusElement.className = 'status-syncing';
                syncBtn.style.display = 'block';
                syncBtn.disabled = true;
                syncBtn.textContent = 'Conflicts';
                break;
        }
    }

    // Refresh any notes that might have changed sync status
    async refreshPendingNotes() {
        // Update all note elements that might have changed status
        const noteElements = document.querySelectorAll('.note-item[data-note-id]');
        for (const element of noteElements) {
            const noteId = element.getAttribute('data-note-id');
            if (noteId) {
                const note = await this.noteManager.getNote(noteId);
                if (note) {
                    const syncStatusElement = element.querySelector('.sync-status');
                    if (syncStatusElement && syncStatusElement.textContent !== note.syncStatus) {
                        syncStatusElement.textContent = note.syncStatus;
                        syncStatusElement.className = `sync-status ${note.syncStatus}`;
                    }
                }
            }
        }
    }

    // Show conflicts
    showConflicts(conflicts) {
        console.log('Conflicts detected:', conflicts);

        if (conflicts.length > 0) {
            // Show the first conflict
            this.showConflictResolution(conflicts[0]);
        }
    }

    // Hide conflict (placeholder for now)
    hideConflict(conflictId) {
        console.log('Conflict resolved:', conflictId);

        // Go back to note list
        this.showView('note-list-view');

        // Refresh the notes list
        this.loadNotes();
    }

    // Show conflict resolution interface
    showConflictResolution(conflict) {
        // Populate conflict data
        document.getElementById('local-version').innerHTML = this.formatConflictVersion(conflict.local);
        document.getElementById('remote-version').innerHTML = this.formatConflictVersion(conflict.remote);

        // Set up conflict resolution buttons
        this.setupConflictButtons(conflict.id);

        // Show conflict view
        this.showView('conflict-view');
    }

    // Format conflict version for display
    formatConflictVersion(note) {
        return `
            <div class="conflict-note-title"><strong>${this.escapeHtml(note.title)}</strong></div>
            <div class="conflict-note-meta">Modified: ${this.noteManager.formatDate(note.updatedAt)}</div>
            <div class="conflict-note-content">${this.escapeHtml(note.content).replace(/\n/g, '<br>')}</div>
        `;
    }

    // Set up conflict resolution buttons
    setupConflictButtons(conflictId) {
        // Remove existing listeners
        const keepLocalBtn = document.getElementById('keep-local-btn');
        const keepRemoteBtn = document.getElementById('keep-remote-btn');

        // Clone buttons to remove existing event listeners
        const newKeepLocalBtn = keepLocalBtn.cloneNode(true);
        const newKeepRemoteBtn = keepRemoteBtn.cloneNode(true);

        keepLocalBtn.parentNode.replaceChild(newKeepLocalBtn, keepLocalBtn);
        keepRemoteBtn.parentNode.replaceChild(newKeepRemoteBtn, keepRemoteBtn);

        // Add new event listeners
        newKeepLocalBtn.addEventListener('click', () => {
            this.resolveConflict(conflictId, 'local');
        });

        newKeepRemoteBtn.addEventListener('click', () => {
            this.resolveConflict(conflictId, 'remote');
        });
    }

    // Resolve conflict
    async resolveConflict(conflictId, choice) {
        try {
            if (this.syncEngine) {
                await this.syncEngine.resolveConflict(conflictId, choice);
                console.log(`Conflict resolved: chose ${choice} version`);
            }
        } catch (error) {
            console.error('Failed to resolve conflict:', error);
            alert('Failed to resolve conflict. Please try again.');
        }
    }

    // Manual sync
    async manualSync() {
        if (this.syncEngine) {
            try {
                await this.syncEngine.manualSync();
            } catch (error) {
                console.error('Manual sync failed:', error);
            }
        }
    }

    // Force fix sync status display (debug method)
    async fixSyncStatusDisplay() {
        console.log('🔧 Forcing sync status display fix...');

        try {
            // Get all notes from storage
            const notes = await this.noteManager.getAllNotes();

            // Update each note's display
            for (const note of notes) {
                await this.forceUpdateNoteInDOM(note.id, note);
            }

            console.log('✅ Sync status display fixed');
        } catch (error) {
            console.error('Failed to fix sync status display:', error);
        }
    }

    // Comprehensive fix for sync status issues
    async fixAllSyncIssues() {
        console.log('🔧 Running comprehensive sync status fix...');

        try {
            // Step 1: Emergency fix for critical issues
            const fixedCount = await this.noteManager.emergencyFixSyncStatus();

            // Step 2: Validate and fix sync status in storage
            await this.noteManager.validateSyncStatus();

            // Step 3: Reload notes to get updated status
            await this.loadNotes();

            // Step 4: Fix UI display
            await this.fixSyncStatusDisplay();

            // Step 5: Run analysis to verify fixes
            await this.checkDuplicateUploads();

            console.log(`✅ Comprehensive sync fix completed - ${fixedCount} critical issues fixed`);
        } catch (error) {
            console.error('Failed to fix sync issues:', error);
        }
    }

    // Prevent duplicate uploads by fixing sync status before sync
    async preventDuplicateUploads() {
        console.log('🛡️ Preventing duplicate uploads...');

        try {
            // Fix any sync status issues first
            await this.noteManager.emergencyFixSyncStatus();

            // Check what would be uploaded
            const pendingNotes = await this.noteManager.getNotesToSync();

            console.log(`📊 After fixes, ${pendingNotes.length} notes need syncing`);

            if (pendingNotes.length === 0) {
                console.log('✅ No uploads needed - all notes are properly synced');
            } else {
                console.log('⚠️ These notes will be uploaded:');
                pendingNotes.forEach(note => {
                    const modTime = new Date(note.updatedAt).getTime();
                    const syncTime = note.syncedAt ? new Date(note.syncedAt).getTime() : 0;
                    console.log(`   📝 ${note.id.slice(-8)}: Modified ${note.updatedAt}, Synced ${note.syncedAt || 'never'}`);
                });
            }

        } catch (error) {
            console.error('Failed to prevent duplicate uploads:', error);
        }
    }

    // Test sync status persistence after page reload
    async testSyncPersistence() {
        console.log('🧪 Testing sync status persistence...');

        try {
            // Get all notes
            const notes = await this.noteManager.getAllNotes();

            console.log('📊 Current sync status of all notes:');
            notes.forEach(note => {
                const modTime = new Date(note.updatedAt).getTime();
                const syncTime = note.syncedAt ? new Date(note.syncedAt).getTime() : 0;
                const shouldBeSync = syncTime >= modTime;

                console.log(`📝 ${note.id.slice(-8)}:`);
                console.log(`   Current status: ${note.syncStatus}`);
                console.log(`   Should be synced: ${shouldBeSync}`);
                console.log(`   Modified: ${note.updatedAt}`);
                console.log(`   Synced: ${note.syncedAt || 'never'}`);

                if (note.syncStatus === 'pending' && shouldBeSync) {
                    console.log(`   🚨 PROBLEM: Should be synced but marked as pending!`);
                }
            });

            // Check what would be uploaded
            const wouldUpload = await this.noteManager.getNotesToSync();
            console.log(`\n📤 Notes that would be uploaded: ${wouldUpload.length}`);

            if (wouldUpload.length === 0) {
                console.log('✅ Perfect! No unnecessary uploads will happen');
            } else {
                console.log('⚠️ These notes would be unnecessarily uploaded:');
                wouldUpload.forEach(note => {
                    const modTime = new Date(note.updatedAt).getTime();
                    const syncTime = note.syncedAt ? new Date(note.syncedAt).getTime() : 0;
                    const unnecessary = syncTime >= modTime;

                    if (unnecessary) {
                        console.log(`   🚨 ${note.id.slice(-8)}: UNNECESSARY UPLOAD`);
                    } else {
                        console.log(`   ✅ ${note.id.slice(-8)}: Legitimate upload needed`);
                    }
                });
            }

        } catch (error) {
            console.error('Failed to test sync persistence:', error);
        }
    }

    // Debug method to trace sync status issues
    async traceSyncIssue() {
        console.log('🔍 TRACING SYNC STATUS ISSUE...');
        console.log('=====================================');

        try {
            // Step 1: Check raw storage data
            console.log('📦 STEP 1: Raw Storage Data');
            const rawNotes = await this.noteManager.storage.getAllNotes();
            rawNotes.forEach(note => {
                console.log(`📝 ${note.id.slice(-8)}: ${note.syncStatus} | Modified: ${note.updatedAt} | Synced: ${note.syncedAt || 'never'}`);
            });

            console.log('\n🧠 STEP 2: Memory Cache Data');
            const memoryNotes = this.noteManager.getAllNotes();
            memoryNotes.forEach(note => {
                console.log(`📝 ${note.id.slice(-8)}: ${note.syncStatus} | Modified: ${note.updatedAt} | Synced: ${note.syncedAt || 'never'}`);
            });

            console.log('\n🔍 STEP 3: Sync Logic Analysis');
            const pendingNotes = await this.noteManager.getNotesToSync();
            console.log(`Found ${pendingNotes.length} notes marked as needing sync:`);

            pendingNotes.forEach(note => {
                const modTime = new Date(note.updatedAt).getTime();
                const syncTime = note.syncedAt ? new Date(note.syncedAt).getTime() : 0;
                const shouldSync = this.noteManager.noteNeedsSync(note);

                console.log(`📝 ${note.id.slice(-8)}:`);
                console.log(`   Status in DB: ${note.syncStatus}`);
                console.log(`   Modified: ${note.updatedAt} (${modTime})`);
                console.log(`   Synced: ${note.syncedAt || 'never'} (${syncTime})`);
                console.log(`   Time diff: ${modTime - syncTime}ms`);
                console.log(`   Should sync: ${shouldSync}`);
                console.log(`   Problem: ${modTime <= syncTime ? 'YES - Already synced!' : 'No'}`);
                console.log('');
            });

            console.log('\n🚨 STEP 4: Problem Detection');
            const problems = [];
            rawNotes.forEach(note => {
                if (note.syncedAt && note.syncStatus === 'pending') {
                    const modTime = new Date(note.updatedAt).getTime();
                    const syncTime = new Date(note.syncedAt).getTime();
                    if (modTime <= syncTime) {
                        problems.push({
                            id: note.id.slice(-8),
                            issue: 'Marked as pending but already synced',
                            modified: note.updatedAt,
                            synced: note.syncedAt,
                            timeDiff: modTime - syncTime
                        });
                    }
                }
            });

            if (problems.length > 0) {
                console.log('🚨 CRITICAL ISSUES FOUND:');
                problems.forEach(problem => {
                    console.log(`   ${problem.id}: ${problem.issue}`);
                    console.log(`      Modified: ${problem.modified}`);
                    console.log(`      Synced: ${problem.synced}`);
                    console.log(`      Time diff: ${problem.timeDiff}ms`);
                });
            } else {
                console.log('✅ No critical issues detected');
            }

        } catch (error) {
            console.error('Failed to trace sync issue:', error);
        }
    }

    // Debug method to check for duplicate uploads
    async checkDuplicateUploads() {
        console.log('🔍 Comprehensive Duplicate Upload Check...');

        try {
            const allNotes = await this.noteManager.getAllNotes();
            const pendingNotes = await this.noteManager.getNotesToSync();

            console.log(`📊 Total notes: ${allNotes.length}`);
            console.log(`⏳ Notes marked as needing sync: ${pendingNotes.length}`);

            // Check for potential duplicates
            let duplicateCount = 0;
            const duplicates = [];

            for (const note of allNotes) {
                if (note.syncStatus === 'pending' && note.syncedAt) {
                    const modTime = new Date(note.updatedAt).getTime();
                    const syncTime = new Date(note.syncedAt).getTime();

                    if (modTime <= syncTime) {
                        duplicateCount++;
                        duplicates.push({
                            id: note.id.slice(-8),
                            status: note.syncStatus,
                            modified: note.updatedAt,
                            synced: note.syncedAt,
                            timeDiff: modTime - syncTime
                        });
                    }
                }
            }

            if (duplicateCount > 0) {
                console.log(`🚨 FOUND ${duplicateCount} POTENTIAL DUPLICATE UPLOADS:`);
                duplicates.forEach(dup => {
                    console.log(`   📝 ${dup.id}: ${dup.status} | Modified: ${dup.modified} | Synced: ${dup.synced} | Diff: ${dup.timeDiff}ms`);
                });

                console.log('\n🔧 Running automatic fix...');
                const fixedCount = await this.noteManager.preventDuplicateUploads();
                console.log(`✅ Fixed ${fixedCount} duplicate upload issues`);

                // Refresh UI after fixes
                await this.loadNotes();
            } else {
                console.log('✅ No duplicate upload issues found');
            }

            if (pendingNotes.length > 0) {
                console.log('\n📤 Legitimate uploads needed:');
                pendingNotes.forEach(note => {
                    const modTime = new Date(note.updatedAt).getTime();
                    const syncTime = note.syncedAt ? new Date(note.syncedAt).getTime() : 0;
                    const reason = !note.syncedAt ? 'Never synced' : 'Modified after sync';

                    console.log(`📝 ${note.id.slice(-8)}: ${reason} | Modified: ${note.updatedAt} | Synced: ${note.syncedAt || 'never'}`);
                });
            }

        } catch (error) {
            console.error('Failed to check duplicate uploads:', error);
        }
    }

    // Debug method to test sync status updates
    async debugSyncStatus() {
        console.log('=== 🔍 Debug Sync Status ===');
        const notes = await this.noteManager.getAllNotes();
        notes.forEach(note => {
            const lastModified = note.updatedAt;
            const lastSynced = note.syncedAt || 'never';
            console.log(`📝 Note ${note.id.slice(-8)}: ${note.syncStatus} | Modified: ${lastModified} | Synced: ${lastSynced}`);
        });

        const pendingNotes = await this.noteManager.getNotesToSync();
        console.log(`⏳ Notes needing sync: ${pendingNotes.length}`);

        // Check DOM sync status display
        const noteElements = document.querySelectorAll('.note-item[data-note-id]');
        console.log(`🎯 DOM elements found: ${noteElements.length}`);

        noteElements.forEach(element => {
            const noteId = element.getAttribute('data-note-id');
            const syncStatusElement = element.querySelector('.sync-status');
            const domStatus = syncStatusElement ? syncStatusElement.textContent : 'not found';
            console.log(`🎨 DOM Note ${noteId.slice(-8)}: ${domStatus}`);
        });

        // Force UI refresh
        await this.loadNotes();
        console.log('✅ UI refreshed');
    }

    // Handle sync completion
    async onSyncComplete() {
        console.log('Sync completed - refreshing UI');

        // Refresh the notes list to show updated sync status
        await this.loadNotes();

        // If we're in the editor, update the current note's sync status
        if (this.currentView === 'note-editor-view' && this.currentNoteId) {
            const currentNote = await this.noteManager.getNote(this.currentNoteId);
            if (currentNote && currentNote.syncStatus === 'synced') {
                // Update save status to show it's synced
                this.updateSaveStatus('Synced');
                console.log('Current note is now synced');
            }
        }
    }

    // Handle individual note sync start
    async onNoteSyncing(noteId) {
        console.log('Note syncing:', noteId);

        // Update UI to show syncing status
        const noteElement = document.querySelector(`[data-note-id="${noteId}"]`);
        if (noteElement) {
            const syncStatusElement = noteElement.querySelector('.sync-status');
            if (syncStatusElement) {
                syncStatusElement.textContent = 'syncing';
                syncStatusElement.className = 'sync-status syncing';
            }
        }

        // If this is the currently open note, update the save status
        if (this.currentView === 'note-editor-view' && this.currentNoteId === noteId) {
            this.updateSaveStatus('Syncing...');
        }
    }

    // Handle individual note sync completion
    async onNoteSynced(noteId) {
        console.log('✅ Note synced UI handler:', noteId);

        // Update the specific note in the UI immediately
        await this.updateNoteInUI(noteId);

        // If this is the currently open note, update the save status
        if (this.currentView === 'note-editor-view' && this.currentNoteId === noteId) {
            this.updateSaveStatus('Synced');
        }
    }

    // Handle complete note update with full data
    async onNoteUpdated(noteId, updatedNote) {
        console.log('🔄 Note updated with full data:', noteId, updatedNote.syncStatus);

        // Update the note in memory cache first
        const noteIndex = this.noteManager.notes.findIndex(n => n.id === noteId);
        if (noteIndex >= 0) {
            this.noteManager.notes[noteIndex] = updatedNote;
        }

        // Force immediate DOM update
        await this.forceUpdateNoteInDOM(noteId, updatedNote);

        // If this is the currently open note, update the save status
        if (this.currentView === 'note-editor-view' && this.currentNoteId === noteId) {
            this.updateSaveStatus(updatedNote.syncStatus === 'synced' ? 'Synced' : 'Saving...');
        }

        console.log('✅ UI update completed for note:', noteId);
    }

    // Update a specific note in the UI without full refresh
    async updateNoteInUI(noteId) {
        try {
            // Get the updated note
            const updatedNote = await this.noteManager.getNote(noteId);
            if (!updatedNote) return;

            await this.forceUpdateNoteInDOM(noteId, updatedNote);
        } catch (error) {
            console.error('Failed to update note in UI:', error);
            // Fallback to full refresh
            await this.loadNotes();
        }
    }

    // Force immediate DOM update for a specific note
    async forceUpdateNoteInDOM(noteId, updatedNote) {
        try {
            console.log(`🎯 Force updating DOM for note ${noteId} with status: ${updatedNote.syncStatus}`);

            // Find the note element in the DOM
            const noteElement = document.querySelector(`[data-note-id="${noteId}"]`);
            if (noteElement) {
                // Update the sync status in the existing element
                const syncStatusElement = noteElement.querySelector('.sync-status');
                if (syncStatusElement) {
                    // Remove old classes and add new ones
                    syncStatusElement.className = `sync-status ${updatedNote.syncStatus}`;
                    syncStatusElement.textContent = updatedNote.syncStatus;

                    // Force a visual update by triggering reflow
                    syncStatusElement.offsetHeight;

                    console.log(`✅ DOM updated for note ${noteId}: ${updatedNote.syncStatus}`);
                } else {
                    console.warn(`⚠️ Sync status element not found for note ${noteId}`);
                }
            } else {
                console.warn(`⚠️ Note element not found for ${noteId}, doing full refresh`);
                // If note element not found, do a partial refresh
                await this.loadNotes();
            }
        } catch (error) {
            console.error('Failed to force update note in DOM:', error);
            // Fallback to full refresh
            await this.loadNotes();
        }
    }

    // Test duplicate prevention system
    async testDuplicatePrevention() {
        console.log('🧪 Testing Duplicate Prevention System...');
        console.log('=====================================');

        try {
            // Step 1: Check current state
            console.log('📊 STEP 1: Current State Analysis');
            await this.checkDuplicateUploads();

            // Step 2: Run comprehensive fixes
            console.log('\n🔧 STEP 2: Running Comprehensive Fixes');
            await this.fixAllSyncIssues();

            // Step 3: Verify fixes
            console.log('\n✅ STEP 3: Verification');
            await this.checkDuplicateUploads();

            // Step 4: Test sync behavior
            console.log('\n🚀 STEP 4: Testing Sync Behavior');
            if (this.syncEngine && this.syncEngine.shouldAutoSync()) {
                const beforeNotes = await this.noteManager.getNotesToSync();
                console.log(`Before sync: ${beforeNotes.length} notes need syncing`);

                await this.syncEngine.triggerSync();

                const afterNotes = await this.noteManager.getNotesToSync();
                console.log(`After sync: ${afterNotes.length} notes need syncing`);
            } else {
                console.log('Sync not available (offline or not authenticated)');
            }

            console.log('\n🎉 Duplicate Prevention Test Complete!');
        } catch (error) {
            console.error('Duplicate prevention test failed:', error);
        }
    }

    // Utility function to escape HTML
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.app = new OfflineNotesApp();
});