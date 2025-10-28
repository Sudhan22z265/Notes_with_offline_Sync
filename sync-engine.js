// Sync Engine - handles synchronization between local and remote storage
class SyncEngine {
    constructor(noteManager, firebaseService, authService) {
        this.noteManager = noteManager;
        this.firebaseService = firebaseService;
        this.authService = authService;
        this.isOnline = navigator.onLine;
        this.isSyncing = false;
        this.syncQueue = [];
        this.conflictQueue = [];
        this.syncCallbacks = [];

        this.setupConnectivityMonitoring();
    }

    // Set up connectivity monitoring
    setupConnectivityMonitoring() {
        window.addEventListener('online', () => {
            this.isOnline = true;
            console.log('Connection restored - starting sync');
            this.triggerSync();
        });

        window.addEventListener('offline', () => {
            this.isOnline = false;
            console.log('Connection lost');
            this.notifySyncStatus('offline');
        });
    }

    // Check if we can sync
    canSync() {
        return this.isOnline &&
            this.authService.isAuthenticated() &&
            this.firebaseService &&
            !this.isSyncing;
    }

    // Trigger sync process with comprehensive duplicate prevention
    async triggerSync() {
        if (!this.canSync()) {
            console.log('Cannot sync - conditions not met');
            return;
        }

        try {
            this.isSyncing = true;
            this.notifySyncStatus('syncing');

            console.log('🚀 Starting sync process with duplicate prevention...');

            // Step 0: Prevent duplicate uploads before starting
            const preventedCount = await this.noteManager.preventDuplicateUploads();
            if (preventedCount > 0) {
                console.log(`🛡️ Prevented ${preventedCount} duplicate uploads before sync`);
            }

            // Step 1: Upload local changes
            await this.uploadLocalChanges();

            // Step 2: Download remote changes
            await this.downloadRemoteChanges();

            // Step 3: Process any conflicts
            await this.processConflicts();

            this.isSyncing = false;
            this.notifySyncStatus('synced');

            // Verify all sync status updates are complete
            await this.verifySyncStatusUpdates();

            // Small delay to ensure all local updates are processed
            await new Promise(resolve => setTimeout(resolve, 200));

            // Notify that sync is complete so UI can refresh
            this.notifySyncComplete();

            console.log('✅ Sync completed successfully with duplicate prevention');
        } catch (error) {
            this.isSyncing = false;
            this.notifySyncStatus('error');
            console.error('Sync failed:', error);
        }
    }

    // Upload local changes to Firebase
    async uploadLocalChanges() {
        try {
            // First, fix any sync status issues before getting notes to sync
            console.log('🔧 Pre-upload sync status validation...');
            await this.noteManager.validateSyncStatus();

            // Get notes that need syncing after validation
            const pendingNotes = await this.noteManager.getNotesToSync();

            if (pendingNotes.length === 0) {
                console.log('✅ No local changes to upload');
                return;
            }

            console.log(`📤 Found ${pendingNotes.length} notes marked for upload...`);

            // Triple verification to prevent duplicate uploads
            const actuallyNeedSync = [];
            for (const note of pendingNotes) {
                // Check 1: Local logic verification
                const localCheck = this.noteManager.noteNeedsSync(note);

                // Check 2: Firebase verification (if available)
                let firebaseCheck = true;
                try {
                    firebaseCheck = await this.firebaseService.noteNeedsUpload(note);
                } catch (error) {
                    console.log(`⚠️ Firebase check failed for ${note.id.slice(-8)}, proceeding with local check`);
                }

                // Check 3: Timestamp verification
                const timestampCheck = this.verifyTimestampLogic(note);

                const shouldUpload = localCheck && firebaseCheck && timestampCheck;

                if (shouldUpload) {
                    actuallyNeedSync.push(note);
                    console.log(`✅ Note ${note.id.slice(-8)} verified needs sync (Local: ${localCheck}, Firebase: ${firebaseCheck}, Timestamp: ${timestampCheck})`);
                } else {
                    console.log(`🛡️ PREVENTED duplicate upload for ${note.id.slice(-8)} (Local: ${localCheck}, Firebase: ${firebaseCheck}, Timestamp: ${timestampCheck})`);
                    // Fix the sync status immediately
                    await this.noteManager.markNoteAsSynced(note.id);
                    this.notifyNoteSynced(note.id);
                }
            }

            if (actuallyNeedSync.length === 0) {
                console.log('✅ After triple verification, no notes actually need syncing - all duplicates prevented!');
                return;
            }

            console.log(`📤 Uploading ${actuallyNeedSync.length} triple-verified changes...`);

            for (const note of actuallyNeedSync) {
                try {
                    // Mark as syncing BEFORE upload
                    await this.noteManager.markNoteAsSyncing(note.id);
                    this.notifyNoteSyncing(note.id);
                    console.log(`🔄 Starting upload for note: ${note.id.slice(-8)}`);

                    // Upload note to Firebase
                    await this.firebaseService.uploadNote(note);
                    console.log(`✅ Firebase upload successful for note: ${note.id.slice(-8)}`);

                    // Mark as synced using centralized method
                    await this.noteManager.markNoteAsSynced(note.id);
                    console.log(`✅ Local sync status updated for note: ${note.id.slice(-8)}`);

                    // Force immediate UI update
                    await this.forceUIUpdate(note.id);

                    // Notify UI about this specific note sync completion
                    this.notifyNoteSynced(note.id);

                    console.log(`✅ Complete sync process finished for note: ${note.id.slice(-8)}`);
                } catch (error) {
                    console.error(`❌ Failed to upload note ${note.id.slice(-8)}:`, error);
                    // Keep as pending for retry
                    await this.noteManager.markNoteAsModified(note.id);
                }
            }
        } catch (error) {
            console.error('Failed to upload local changes:', error);
            throw error;
        }
    }

    // Verify timestamp logic to prevent duplicate uploads
    verifyTimestampLogic(note) {
        if (!note.syncedAt) {
            return true; // Never synced, needs upload
        }

        const lastModified = new Date(note.updatedAt).getTime();
        const lastSynced = new Date(note.syncedAt).getTime();

        // Only upload if modified AFTER last sync
        const needsUpload = lastModified > lastSynced;

        if (!needsUpload) {
            console.log(`🛡️ Timestamp check prevented duplicate upload for ${note.id.slice(-8)}`);
            console.log(`   Modified: ${note.updatedAt} (${lastModified})`);
            console.log(`   Synced: ${note.syncedAt} (${lastSynced})`);
            console.log(`   Difference: ${lastModified - lastSynced}ms`);
        }

        return needsUpload;
    }

    // Download remote changes from Firebase
    async downloadRemoteChanges() {
        try {
            console.log('Downloading remote changes...');

            // Get all remote notes
            const remoteNotes = await this.firebaseService.downloadNotes();

            if (remoteNotes.length === 0) {
                console.log('No remote changes to download');
                return;
            }

            console.log(`Processing ${remoteNotes.length} remote notes...`);

            for (const remoteNote of remoteNotes) {
                await this.processRemoteNote(remoteNote);
            }
        } catch (error) {
            console.error('Failed to download remote changes:', error);
            throw error;
        }
    }

    // Process a single remote note
    async processRemoteNote(remoteNote) {
        try {
            // Get local version of the note
            const localNote = await this.noteManager.getNote(remoteNote.id);

            if (!localNote) {
                // New note from remote - add it locally
                await this.noteManager.saveNote({
                    ...remoteNote,
                    syncStatus: 'synced'
                });
                console.log(`Downloaded new note: ${remoteNote.id}`);
                return;
            }

            // Check for conflicts
            if (this.hasConflict(localNote, remoteNote)) {
                // Add to conflict queue
                this.conflictQueue.push({
                    local: localNote,
                    remote: remoteNote,
                    id: remoteNote.id
                });

                // Mark as conflict
                await this.noteManager.updateSyncStatus(remoteNote.id, 'conflict');
                console.log(`Conflict detected for note: ${remoteNote.id}`);
                return;
            }

            // Check if remote is newer
            const localTime = new Date(localNote.updatedAt).getTime();
            const remoteTime = new Date(remoteNote.updatedAt).getTime();

            if (remoteTime > localTime) {
                // Remote is newer - update local
                await this.noteManager.saveNote({
                    ...remoteNote,
                    syncStatus: 'synced'
                });
                console.log(`Updated note from remote: ${remoteNote.id}`);
            } else {
                // Local is same or newer - just mark as synced
                await this.noteManager.updateSyncStatus(remoteNote.id, 'synced');
            }
        } catch (error) {
            console.error(`Failed to process remote note ${remoteNote.id}:`, error);
        }
    }

    // Check if there's a conflict between local and remote notes
    hasConflict(localNote, remoteNote) {
        // No conflict if one doesn't exist
        if (!localNote || !remoteNote) {
            return false;
        }

        // Get timestamps
        const localTime = new Date(localNote.updatedAt).getTime();
        const remoteTime = new Date(remoteNote.updatedAt).getTime();

        // Get last sync time (when this note was last synced)
        const lastSyncTime = localNote.syncedAt ?
            new Date(localNote.syncedAt).getTime() : 0;

        // Conflict if both were modified after last sync and content differs
        const localModifiedAfterSync = localTime > lastSyncTime;
        const remoteModifiedAfterSync = remoteTime > lastSyncTime;
        const contentDiffers = localNote.content !== remoteNote.content ||
            localNote.title !== remoteNote.title;

        return localModifiedAfterSync &&
            remoteModifiedAfterSync &&
            contentDiffers;
    }

    // Process conflicts in the queue
    async processConflicts() {
        if (this.conflictQueue.length === 0) {
            return;
        }

        console.log(`Processing ${this.conflictQueue.length} conflicts...`);

        // Notify UI about conflicts
        this.notifyConflicts(this.conflictQueue);
    }

    // Resolve a conflict by choosing local or remote version
    async resolveConflict(conflictId, choice) {
        try {
            const conflictIndex = this.conflictQueue.findIndex(c => c.id === conflictId);
            if (conflictIndex === -1) {
                throw new Error('Conflict not found');
            }

            const conflict = this.conflictQueue[conflictIndex];
            let resolvedNote;

            if (choice === 'local') {
                // Keep local version, upload to remote
                resolvedNote = conflict.local;
                await this.firebaseService.uploadNote(resolvedNote);
            } else if (choice === 'remote') {
                // Keep remote version, update local
                resolvedNote = conflict.remote;
            } else {
                throw new Error('Invalid conflict resolution choice');
            }

            // Update local storage with resolved note
            await this.noteManager.saveNote({
                ...resolvedNote,
                syncStatus: 'synced',
                syncedAt: new Date().toISOString()
            });

            // Remove from conflict queue
            this.conflictQueue.splice(conflictIndex, 1);

            console.log(`Conflict resolved for note ${conflictId}: chose ${choice}`);

            // Notify UI about resolution
            this.notifyConflictResolved(conflictId);

            return resolvedNote;
        } catch (error) {
            console.error('Failed to resolve conflict:', error);
            throw error;
        }
    }

    // Get pending conflicts
    getConflicts() {
        return this.conflictQueue;
    }

    // Add sync status callback
    onSyncStatusChange(callback) {
        this.syncCallbacks.push(callback);
    }

    // Notify sync status change
    notifySyncStatus(status) {
        this.syncCallbacks.forEach(callback => {
            try {
                callback({ type: 'status', status });
            } catch (error) {
                console.error('Sync callback error:', error);
            }
        });
    }

    // Notify about conflicts
    notifyConflicts(conflicts) {
        this.syncCallbacks.forEach(callback => {
            try {
                callback({ type: 'conflicts', conflicts });
            } catch (error) {
                console.error('Sync callback error:', error);
            }
        });
    }

    // Notify about conflict resolution
    notifyConflictResolved(conflictId) {
        this.syncCallbacks.forEach(callback => {
            try {
                callback({ type: 'conflict_resolved', conflictId });
            } catch (error) {
                console.error('Sync callback error:', error);
            }
        });
    }

    // Notify that sync is complete
    notifySyncComplete() {
        this.syncCallbacks.forEach(callback => {
            try {
                callback({ type: 'sync_complete' });
            } catch (error) {
                console.error('Sync callback error:', error);
            }
        });
    }

    // Notify that a specific note has been synced
    notifyNoteSynced(noteId) {
        this.syncCallbacks.forEach(callback => {
            try {
                callback({ type: 'note_synced', noteId });
            } catch (error) {
                console.error('Sync callback error:', error);
            }
        });
    }

    // Notify that a specific note is being synced
    notifyNoteSyncing(noteId) {
        this.syncCallbacks.forEach(callback => {
            try {
                callback({ type: 'note_syncing', noteId });
            } catch (error) {
                console.error('Sync callback error:', error);
            }
        });
    }

    // Manual sync trigger
    async manualSync() {
        if (this.isSyncing) {
            console.log('Sync already in progress');
            return;
        }

        console.log('Manual sync triggered');
        await this.triggerSync();
    }

    // Get sync status
    getSyncStatus() {
        if (!this.isOnline) return 'offline';
        if (this.isSyncing) return 'syncing';
        if (this.conflictQueue.length > 0) return 'conflicts';
        return 'synced';
    }

    // Initialize sync engine
    async initialize() {
        console.log('Sync engine initialized');

        // Only trigger initial sync if there are actually notes that need syncing
        if (this.isOnline && this.authService.isAuthenticated()) {
            // Check if there are any notes that actually need syncing
            setTimeout(async () => {
                await this.smartInitialSync();
            }, 1000);
        }
    }

    // Smart initial sync - only sync notes that actually need it
    async smartInitialSync() {
        try {
            console.log('🔍 Smart Initial Sync: Comprehensive duplicate prevention...');

            // Step 1: Prevent duplicate uploads
            const fixedCount = await this.noteManager.preventDuplicateUploads();

            // Step 2: Validate and fix any remaining sync status issues
            await this.noteManager.validateSyncStatus();

            // Step 3: Get notes that actually need syncing after all fixes
            const notesToSync = await this.noteManager.getNotesToSync();

            if (notesToSync.length === 0) {
                console.log(`✅ Smart Initial Sync: No notes need syncing after fixing ${fixedCount} duplicates - skipping sync`);
                this.notifySyncStatus('synced');
                return;
            }

            console.log(`📤 Smart Initial Sync: Found ${notesToSync.length} notes that genuinely need syncing (after fixing ${fixedCount} duplicates)`);

            // Log each note that will be synced
            for (const note of notesToSync) {
                const modTime = new Date(note.updatedAt).getTime();
                const syncTime = note.syncedAt ? new Date(note.syncedAt).getTime() : 0;
                const timeDiff = modTime - syncTime;

                console.log(`📝 Will sync ${note.id.slice(-8)}:`);
                console.log(`   Status: ${note.syncStatus}`);
                console.log(`   Modified: ${note.updatedAt}`);
                console.log(`   Last synced: ${note.syncedAt || 'never'}`);
                console.log(`   Time diff: ${timeDiff}ms`);
                console.log(`   Reason: ${!note.syncedAt ? 'Never synced' : 'Modified after sync'}`);
            }

            // Only trigger sync if there are notes that genuinely need it
            await this.triggerSync();
        } catch (error) {
            console.error('Smart initial sync failed:', error);
        }
    }

    // Check if auto-sync should be enabled (for real-time sync while online)
    shouldAutoSync() {
        return this.isOnline && this.authService.isAuthenticated() && !this.isSyncing;
    }

    // Force immediate UI update for a specific note
    async forceUIUpdate(noteId) {
        try {
            // Get the updated note from storage
            const updatedNote = await this.noteManager.getNote(noteId);
            if (updatedNote) {
                console.log(`🔄 Forcing UI update for note ${noteId}: ${updatedNote.syncStatus}`);

                // Notify UI with the complete updated note data
                this.syncCallbacks.forEach(callback => {
                    try {
                        callback({
                            type: 'note_updated',
                            noteId: noteId,
                            note: updatedNote
                        });
                    } catch (error) {
                        console.error('UI update callback error:', error);
                    }
                });
            }
        } catch (error) {
            console.error('Failed to force UI update:', error);
        }
    }

    // Verify that all sync status updates are properly saved
    async verifySyncStatusUpdates() {
        try {
            console.log('🔍 Verifying sync status updates...');

            // Get all notes and check their sync status
            const allNotes = await this.noteManager.getAllNotes();
            const pendingNotes = await this.noteManager.getNotesToSync();

            console.log(`📊 Total notes: ${allNotes.length}, Pending: ${pendingNotes.length}`);

            // Log sync status for debugging
            allNotes.forEach(note => {
                const status = note.syncStatus || 'unknown';
                const synced = note.syncedAt || 'never';
                console.log(`📝 Note ${note.id.slice(-8)}: ${status} (synced: ${synced})`);
            });

        } catch (error) {
            console.error('Failed to verify sync status:', error);
        }
    }
}