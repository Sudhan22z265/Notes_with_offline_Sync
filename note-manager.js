// Note Manager - handles note operations and integrates with storage
class NoteManager {
    constructor() {
        this.storage = new NotesStorage();
        this.currentNote = null;
        this.notes = [];
        this.autoSaveTimeout = null;
    }

    // Initialize the note manager
    async init() {
        try {
            await this.storage.init();
            await this.loadAllNotes();
            console.log('Note Manager initialized');
        } catch (error) {
            console.error('Failed to initialize Note Manager:', error);
            throw error;
        }
    }

    // Load all notes from storage
    async loadAllNotes() {
        try {
            this.notes = await this.storage.getAllNotes();

            // Validate sync status for loaded notes
            await this.validateSyncStatus();

            return this.notes;
        } catch (error) {
            console.error('Failed to load notes:', error);
            this.notes = [];
            return [];
        }
    }

    // Validate and fix sync status for loaded notes
    async validateSyncStatus() {
        try {
            console.log('🔍 Validating sync status for loaded notes...');

            let fixedCount = 0;
            const statusReport = [];

            for (const note of this.notes) {
                const noteInfo = {
                    id: note.id.slice(-8),
                    status: note.syncStatus,
                    updatedAt: note.updatedAt,
                    syncedAt: note.syncedAt || 'never',
                    needsFix: false
                };

                // If note has syncedAt timestamp but is marked as pending, check if it needs fixing
                if (note.syncedAt && note.syncStatus === 'pending') {
                    const lastModified = new Date(note.updatedAt).getTime();
                    const lastSynced = new Date(note.syncedAt).getTime();

                    // If not modified since last sync, mark as synced
                    if (lastModified <= lastSynced) {
                        console.log(`🔧 CRITICAL FIX: Note ${note.id.slice(-8)} is pending but was already synced!`);
                        console.log(`   Modified: ${note.updatedAt} (${lastModified})`);
                        console.log(`   Synced: ${note.syncedAt} (${lastSynced})`);
                        console.log(`   Time diff: ${lastModified - lastSynced}ms`);
                        console.log(`   Fixing: pending → synced`);

                        await this.updateSyncStatus(note.id, 'synced');
                        noteInfo.needsFix = true;
                        noteInfo.fixedTo = 'synced';
                        fixedCount++;
                    }
                }

                statusReport.push(noteInfo);
            }

            // Log detailed status report
            console.log('📊 Sync Status Validation Report:');
            statusReport.forEach(info => {
                const status = info.needsFix ? `${info.status} → ${info.fixedTo} (FIXED)` : info.status;
                console.log(`   📝 ${info.id}: ${status}`);
            });

            if (fixedCount > 0) {
                console.log(`🔧 FIXED sync status for ${fixedCount} notes that were incorrectly marked as pending`);
                // Reload notes to get updated status
                this.notes = await this.storage.getAllNotes();
            } else {
                console.log('✅ All sync statuses are correct - no fixes needed');
            }
        } catch (error) {
            console.error('Failed to validate sync status:', error);
        }
    }

    // Emergency fix for sync status issues
    async emergencyFixSyncStatus() {
        try {
            console.log('🚨 EMERGENCY SYNC STATUS FIX...');

            const allNotes = await this.storage.getAllNotes();
            let fixedCount = 0;

            for (const note of allNotes) {
                if (note.syncedAt && note.syncStatus === 'pending') {
                    const lastModified = new Date(note.updatedAt).getTime();
                    const lastSynced = new Date(note.syncedAt).getTime();

                    if (lastModified <= lastSynced) {
                        console.log(`🔧 EMERGENCY FIX: ${note.id.slice(-8)} pending → synced`);

                        // Direct storage update to bypass any other logic
                        await this.storage.updateSyncStatus(note.id, 'synced');
                        fixedCount++;
                    }
                }
            }

            console.log(`🔧 Emergency fix completed: ${fixedCount} notes fixed`);

            // Reload everything
            this.notes = await this.storage.getAllNotes();

            return fixedCount;
        } catch (error) {
            console.error('Emergency fix failed:', error);
            return 0;
        }
    }

    // Create a new note
    async createNote(title = '', content = '') {
        try {
            const note = await this.storage.createNote(title, content);
            this.notes.unshift(note); // Add to beginning of array
            this.currentNote = note;
            return note;
        } catch (error) {
            console.error('Failed to create note:', error);
            throw error;
        }
    }

    // Get a note by ID
    async getNote(id) {
        try {
            // First check if it's in memory
            let note = this.notes.find(n => n.id === id);
            if (!note) {
                // If not in memory, load from storage
                note = await this.storage.getNote(id);
                if (note) {
                    // Add to memory cache
                    this.notes.unshift(note);
                }
            }
            return note;
        } catch (error) {
            console.error('Failed to get note:', error);
            return null;
        }
    }

    // Save current note with auto-save functionality
    async saveCurrentNote(title, content, immediate = false) {
        if (!this.currentNote) {
            // Create new note if none exists
            this.currentNote = await this.createNote(title, content);
            return this.currentNote;
        }

        // Check if content actually changed
        const newTitle = title.trim() || 'Untitled Note';
        const contentChanged = this.currentNote.title !== newTitle || this.currentNote.content !== content;

        // Update note data
        this.currentNote.title = newTitle;
        this.currentNote.content = content;

        // Use centralized sync status management
        if (contentChanged) {
            await this.markNoteAsModified(this.currentNote.id);
        }

        if (immediate) {
            // Save immediately
            await this.saveNote(this.currentNote);
        } else {
            // Auto-save with debouncing
            this.scheduleAutoSave();
        }

        return this.currentNote;
    }

    // Save a specific note (preserves sync status)
    async saveNote(note) {
        try {
            // Preserve original sync status and timestamp
            const originalSyncStatus = note.syncStatus;
            const originalSyncedAt = note.syncedAt;

            const savedNote = await this.storage.saveNote(note);

            // Ensure sync status is preserved
            savedNote.syncStatus = originalSyncStatus;
            savedNote.syncedAt = originalSyncedAt;

            // Update in memory cache
            const index = this.notes.findIndex(n => n.id === note.id);
            if (index >= 0) {
                this.notes[index] = savedNote;
            } else {
                this.notes.unshift(savedNote);
            }

            return savedNote;
        } catch (error) {
            console.error('Failed to save note:', error);
            throw error;
        }
    }

    // Save note content only (for content changes)
    async saveNoteContent(note) {
        try {
            console.log(`💾 Saving content for note ${note.id.slice(-8)}`);

            // This is a content change, so update timestamp but preserve sync logic
            const savedNote = await this.storage.saveNote(note);

            // Update in memory cache
            const index = this.notes.findIndex(n => n.id === note.id);
            if (index >= 0) {
                this.notes[index] = savedNote;
            }

            return savedNote;
        } catch (error) {
            console.error('Failed to save note content:', error);
            throw error;
        }
    }

    // Delete a note
    async deleteNote(id) {
        try {
            await this.storage.deleteNote(id);

            // Remove from memory cache
            this.notes = this.notes.filter(n => n.id !== id);

            // Clear current note if it was deleted
            if (this.currentNote && this.currentNote.id === id) {
                this.currentNote = null;
            }

            return true;
        } catch (error) {
            console.error('Failed to delete note:', error);
            return false;
        }
    }

    // Set current note for editing
    setCurrentNote(note) {
        this.currentNote = note;
    }

    // Get current note
    getCurrentNote() {
        return this.currentNote;
    }

    // Get all notes
    getAllNotes() {
        return this.notes;
    }

    // Schedule auto-save with debouncing
    scheduleAutoSave() {
        // Clear existing timeout
        if (this.autoSaveTimeout) {
            clearTimeout(this.autoSaveTimeout);
        }

        // Schedule new save after 1 second of inactivity
        this.autoSaveTimeout = setTimeout(async () => {
            if (this.currentNote) {
                try {
                    await this.saveNote(this.currentNote);
                    console.log('Auto-saved note:', this.currentNote.id);

                    // Notify UI that note was saved
                    if (window.app) {
                        window.app.updateSaveStatus('Saved');
                    }
                } catch (error) {
                    console.error('Auto-save failed:', error);
                    if (window.app) {
                        window.app.updateSaveStatus('Save failed');
                    }
                }
            }
        }, 1000);
    }

    // Get notes that need syncing with comprehensive validation
    async getNotesToSync() {
        try {
            const pendingNotes = await this.storage.getNotesBySyncStatus('pending');

            // Comprehensive filtering to prevent duplicate uploads
            const actuallyNeedSync = [];

            for (const note of pendingNotes) {
                const needsSync = this.noteNeedsSync(note);

                if (needsSync) {
                    actuallyNeedSync.push(note);
                } else {
                    // Fix the sync status for notes that don't actually need syncing
                    console.log(`🔧 Auto-fixing sync status for note ${note.id.slice(-8)} (pending → synced)`);
                    await this.markNoteAsSynced(note.id);
                }
            }

            return actuallyNeedSync;
        } catch (error) {
            console.error('Failed to get notes to sync:', error);
            return [];
        }
    }

    // Check if a note actually needs syncing with comprehensive validation
    noteNeedsSync(note) {
        // Always sync if no syncedAt timestamp
        if (!note.syncedAt) {
            console.log(`📤 Note ${note.id.slice(-8)} needs sync - never synced`);
            return true;
        }

        // Check if note was modified after last sync
        const lastModified = new Date(note.updatedAt).getTime();
        const lastSynced = new Date(note.syncedAt).getTime();

        const needsSync = lastModified > lastSynced;

        if (needsSync) {
            console.log(`📤 Note ${note.id.slice(-8)} needs sync - modified after last sync`);
            console.log(`   Modified: ${note.updatedAt} (${lastModified})`);
            console.log(`   Synced: ${note.syncedAt} (${lastSynced})`);
            console.log(`   Time difference: ${lastModified - lastSynced}ms`);
        } else {
            console.log(`🛡️ Note ${note.id.slice(-8)} already synced - preventing duplicate upload`);
            console.log(`   Modified: ${note.updatedAt} (${lastModified})`);
            console.log(`   Synced: ${note.syncedAt} (${lastSynced})`);
            console.log(`   Time difference: ${lastModified - lastSynced}ms (≤ 0 = already synced)`);
        }

        return needsSync;
    }

    // Comprehensive duplicate upload prevention
    async preventDuplicateUploads() {
        try {
            console.log('🛡️ Running comprehensive duplicate upload prevention...');

            // Get all notes marked as pending
            const pendingNotes = await this.storage.getNotesBySyncStatus('pending');
            let fixedCount = 0;

            for (const note of pendingNotes) {
                if (note.syncedAt) {
                    const lastModified = new Date(note.updatedAt).getTime();
                    const lastSynced = new Date(note.syncedAt).getTime();

                    // If not modified since last sync, fix the status
                    if (lastModified <= lastSynced) {
                        console.log(`🔧 PREVENTING duplicate upload: ${note.id.slice(-8)} (pending → synced)`);
                        console.log(`   Modified: ${note.updatedAt} (${lastModified})`);
                        console.log(`   Synced: ${note.syncedAt} (${lastSynced})`);
                        console.log(`   Difference: ${lastModified - lastSynced}ms`);

                        await this.markNoteAsSynced(note.id);
                        fixedCount++;
                    }
                }
            }

            console.log(`🛡️ Duplicate upload prevention completed: ${fixedCount} notes fixed`);
            return fixedCount;
        } catch (error) {
            console.error('Failed to prevent duplicate uploads:', error);
            return 0;
        }
    }

    // Centralized sync status management
    async markNoteAsModified(noteId) {
        try {
            const note = this.notes.find(n => n.id === noteId);
            if (!note) return;

            // Only mark as pending if it was previously synced
            if (note.syncStatus === 'synced') {
                console.log(`📝 Marking note ${noteId.slice(-8)} as modified (synced → pending)`);
                await this.updateSyncStatus(noteId, 'pending');
            } else {
                console.log(`📝 Note ${noteId.slice(-8)} already pending, keeping status: ${note.syncStatus}`);
            }
        } catch (error) {
            console.error('Failed to mark note as modified:', error);
        }
    }

    async markNoteAsSynced(noteId) {
        try {
            console.log(`✅ Marking note ${noteId.slice(-8)} as synced`);

            // Update sync status with timestamp
            await this.updateSyncStatus(noteId, 'synced');

            // Verify the update was successful
            const updatedNote = await this.getNote(noteId);
            if (updatedNote && updatedNote.syncStatus === 'synced' && updatedNote.syncedAt) {
                console.log(`✅ Verified: Note ${noteId.slice(-8)} is now synced (${updatedNote.syncedAt})`);
            } else {
                console.error(`❌ Failed to verify sync status for note ${noteId.slice(-8)}`);
                console.error(`   Status: ${updatedNote?.syncStatus}, SyncedAt: ${updatedNote?.syncedAt}`);
            }
        } catch (error) {
            console.error('Failed to mark note as synced:', error);
        }
    }

    async markNoteAsSyncing(noteId) {
        try {
            console.log(`🔄 Marking note ${noteId.slice(-8)} as syncing`);
            await this.updateSyncStatus(noteId, 'syncing');
        } catch (error) {
            console.error('Failed to mark note as syncing:', error);
        }
    }

    // Update sync status (internal method)
    async updateSyncStatus(noteId, status) {
        try {
            console.log(`🔄 Updating sync status for ${noteId.slice(-8)}: ${status}`);

            // Update in storage first
            await this.storage.updateSyncStatus(noteId, status);

            // Update in memory cache
            const note = this.notes.find(n => n.id === noteId);
            if (note) {
                note.syncStatus = status;

                // If marking as synced, update sync timestamp
                if (status === 'synced') {
                    note.syncedAt = new Date().toISOString();
                    console.log(`📅 Set syncedAt timestamp: ${note.syncedAt}`);
                }
            }

            // Double-check by reading from storage
            const verifyNote = await this.storage.getNote(noteId);
            if (verifyNote && verifyNote.syncStatus !== status) {
                console.error(`❌ Storage update failed! Expected: ${status}, Got: ${verifyNote.syncStatus}`);
                // Try again
                await this.storage.updateSyncStatus(noteId, status);
            } else {
                console.log(`✅ Storage update verified: ${status}`);
            }

        } catch (error) {
            console.error('Failed to update sync status:', error);
        }
    }

    // Search notes by title or content
    searchNotes(query) {
        if (!query.trim()) {
            return this.notes;
        }

        const searchTerm = query.toLowerCase();
        return this.notes.filter(note =>
            note.title.toLowerCase().includes(searchTerm) ||
            note.content.toLowerCase().includes(searchTerm)
        );
    }

    // Get note preview text (first few lines of content)
    getPreviewText(note, maxLength = 100) {
        if (!note.content) {
            return 'No content';
        }

        const preview = note.content.replace(/\n/g, ' ').trim();
        return preview.length > maxLength
            ? preview.substring(0, maxLength) + '...'
            : preview;
    }

    // Format date for display
    formatDate(dateString) {
        const date = new Date(dateString);
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) {
            return 'Just now';
        } else if (diffMins < 60) {
            return `${diffMins} min ago`;
        } else if (diffHours < 24) {
            return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
        } else if (diffDays < 7) {
            return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
        } else {
            return date.toLocaleDateString();
        }
    }

    // Clear all notes (for testing)
    async clearAllNotes() {
        try {
            await this.storage.clearAllNotes();
            this.notes = [];
            this.currentNote = null;
        } catch (error) {
            console.error('Failed to clear notes:', error);
        }
    }
}