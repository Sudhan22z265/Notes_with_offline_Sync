// IndexedDB wrapper for local note storage
class NotesStorage {
    constructor() {
        this.dbName = 'OfflineNotesDB';
        this.dbVersion = 1;
        this.storeName = 'notes';
        this.db = null;
    }

    // Initialize the database
    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);

            request.onerror = () => {
                reject(new Error('Failed to open database'));
            };

            request.onsuccess = (event) => {
                this.db = event.target.result;
                console.log('Database opened successfully');
                resolve();
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                // Create notes object store if it doesn't exist
                if (!db.objectStoreNames.contains(this.storeName)) {
                    const store = db.createObjectStore(this.storeName, { keyPath: 'id' });

                    // Create indexes for efficient querying
                    store.createIndex('updatedAt', 'updatedAt', { unique: false });
                    store.createIndex('createdAt', 'createdAt', { unique: false });
                    store.createIndex('syncStatus', 'syncStatus', { unique: false });

                    console.log('Object store created');
                }
            };
        });
    }

    // Generate unique ID for notes
    generateId() {
        return 'note_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    // Create a new note
    async createNote(title = '', content = '') {
        const note = {
            id: this.generateId(),
            title: title.trim() || 'Untitled Note',
            content: content,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            syncStatus: 'pending', // Always start as pending, sync will update this
            deviceId: this.getDeviceId()
        };

        await this.saveNote(note);
        return note;
    }

    // Save or update a note
    async saveNote(note) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Database not initialized'));
                return;
            }

            // Validate note data
            if (!note.id || typeof note.title !== 'string' || typeof note.content !== 'string') {
                reject(new Error('Invalid note data'));
                return;
            }

            // Update timestamp only if this is a content change, not a sync status update
            if (!note._skipTimestampUpdate) {
                note.updatedAt = new Date().toISOString();
            }

            // Remove the skip flag if it exists
            delete note._skipTimestampUpdate;

            const transaction = this.db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            const request = store.put(note);

            request.onerror = () => {
                reject(new Error('Failed to save note'));
            };

            request.onsuccess = () => {
                console.log('Note saved:', note.id);
                resolve(note);
            };
        });
    }

    // Get a note by ID
    async getNote(id) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Database not initialized'));
                return;
            }

            const transaction = this.db.transaction([this.storeName], 'readonly');
            const store = transaction.objectStore(this.storeName);
            const request = store.get(id);

            request.onerror = () => {
                reject(new Error('Failed to get note'));
            };

            request.onsuccess = () => {
                resolve(request.result);
            };
        });
    }

    // Get all notes, sorted by update time (newest first)
    async getAllNotes() {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Database not initialized'));
                return;
            }

            const transaction = this.db.transaction([this.storeName], 'readonly');
            const store = transaction.objectStore(this.storeName);
            const index = store.index('updatedAt');
            const request = index.openCursor(null, 'prev'); // Newest first

            const notes = [];

            request.onerror = () => {
                reject(new Error('Failed to get notes'));
            };

            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor) {
                    notes.push(cursor.value);
                    cursor.continue();
                } else {
                    resolve(notes);
                }
            };
        });
    }

    // Delete a note
    async deleteNote(id) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Database not initialized'));
                return;
            }

            const transaction = this.db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            const request = store.delete(id);

            request.onerror = () => {
                reject(new Error('Failed to delete note'));
            };

            request.onsuccess = () => {
                console.log('Note deleted:', id);
                resolve();
            };
        });
    }

    // Get notes by sync status
    async getNotesBySyncStatus(status) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Database not initialized'));
                return;
            }

            const transaction = this.db.transaction([this.storeName], 'readonly');
            const store = transaction.objectStore(this.storeName);
            const index = store.index('syncStatus');
            const request = index.getAll(status);

            request.onerror = () => {
                reject(new Error('Failed to get notes by sync status'));
            };

            request.onsuccess = () => {
                resolve(request.result);
            };
        });
    }

    // Update sync status for a note
    async updateSyncStatus(noteId, status) {
        return new Promise(async (resolve, reject) => {
            try {
                console.log(`💾 Storage: Updating sync status for ${noteId.slice(-8)} to ${status}`);

                const note = await this.getNote(noteId);
                if (!note) {
                    reject(new Error(`Note ${noteId} not found`));
                    return;
                }

                // Store original values
                const originalStatus = note.syncStatus;
                const originalUpdatedAt = note.updatedAt;

                // Update sync status
                note.syncStatus = status;

                // If marking as synced, update sync timestamp
                if (status === 'synced') {
                    note.syncedAt = new Date().toISOString();
                    console.log(`📅 Storage: Set syncedAt to ${note.syncedAt}`);
                }

                // Skip timestamp update for sync status changes
                note._skipTimestampUpdate = true;

                // Save the note
                await this.saveNote(note);

                // Verify the save was successful
                const verifiedNote = await this.getNote(noteId);
                if (verifiedNote.syncStatus !== status) {
                    console.error(`❌ Storage verification failed for ${noteId.slice(-8)}`);
                    console.error(`   Expected: ${status}, Got: ${verifiedNote.syncStatus}`);
                    reject(new Error('Sync status update verification failed'));
                } else {
                    console.log(`✅ Storage: Sync status verified for ${noteId.slice(-8)}: ${status}`);
                    resolve();
                }

            } catch (error) {
                console.error(`❌ Storage: Failed to update sync status for ${noteId.slice(-8)}:`, error);
                reject(error);
            }
        });
    }

    // Get device ID (create one if doesn't exist)
    getDeviceId() {
        let deviceId = localStorage.getItem('deviceId');
        if (!deviceId) {
            deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('deviceId', deviceId);
        }
        return deviceId;
    }

    // Clear all notes (for testing/reset)
    async clearAllNotes() {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Database not initialized'));
                return;
            }

            const transaction = this.db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            const request = store.clear();

            request.onerror = () => {
                reject(new Error('Failed to clear notes'));
            };

            request.onsuccess = () => {
                console.log('All notes cleared');
                resolve();
            };
        });
    }
}