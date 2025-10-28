// Firebase Service - handles all Firestore operations
import {
    collection,
    doc,
    getDocs,
    getDoc,
    addDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    query,
    orderBy,
    where,
    onSnapshot,
    enableNetwork,
    disableNetwork,
    serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

export default class FirebaseService {
    constructor() {
        this.db = window.firebase.db;
        this.auth = window.firebase.auth;
        this.userId = null;
        this.isOnline = navigator.onLine;
        this.notesCollection = 'notes';

        // Monitor connection status
        window.addEventListener('online', () => {
            this.isOnline = true;
            this.enableNetwork();
        });

        window.addEventListener('offline', () => {
            this.isOnline = false;
        });
    }

    // Set user ID for scoped operations
    setUserId(userId) {
        this.userId = userId;
    }

    // Enable Firestore network
    async enableNetwork() {
        try {
            await enableNetwork(this.db);
            console.log('Firestore network enabled');
        } catch (error) {
            console.error('Failed to enable network:', error);
        }
    }

    // Disable Firestore network
    async disableNetwork() {
        try {
            await disableNetwork(this.db);
            console.log('Firestore network disabled');
        } catch (error) {
            console.error('Failed to disable network:', error);
        }
    }

    // Get collection reference for user's notes
    getNotesCollection() {
        if (!this.userId) {
            throw new Error('User ID not set');
        }
        return collection(this.db, 'users', this.userId, this.notesCollection);
    }

    // Check if note needs uploading by comparing with remote version
    async noteNeedsUpload(note) {
        try {
            const remoteNote = await this.downloadNote(note.id);

            if (!remoteNote) {
                console.log(`📤 Note ${note.id.slice(-8)} doesn't exist remotely - needs upload`);
                return true;
            }

            // Compare timestamps
            const localTime = new Date(note.updatedAt).getTime();
            const remoteTime = new Date(remoteNote.updatedAt).getTime();

            const needsUpload = localTime > remoteTime;
            console.log(`🔍 Note ${note.id.slice(-8)} - Local: ${note.updatedAt}, Remote: ${remoteNote.updatedAt}, Needs upload: ${needsUpload}`);

            return needsUpload;
        } catch (error) {
            console.error('Failed to check if note needs upload:', error);
            // If we can't check, assume it needs upload to be safe
            return true;
        }
    }

    // Upload a note to Firestore
    async uploadNote(note) {
        try {
            // First check if this note actually needs uploading
            const needsUpload = await this.noteNeedsUpload(note);

            if (!needsUpload) {
                console.log(`⏭️ Skipping upload for note ${note.id.slice(-8)} - already up to date`);
                return { ...note, syncStatus: 'synced' };
            }

            const notesRef = this.getNotesCollection();
            const noteData = {
                ...note,
                updatedAt: serverTimestamp(),
                syncedAt: serverTimestamp()
            };

            // Use setDoc to create or update the document
            const docRef = doc(notesRef, note.id);
            await setDoc(docRef, noteData);
            console.log('✅ Note uploaded to Firestore:', note.id.slice(-8));

            return { ...note, syncStatus: 'synced' };
        } catch (error) {
            console.error('Failed to upload note:', error);
            throw error;
        }
    }

    // Download all notes from Firestore
    async downloadNotes() {
        try {
            const notesRef = this.getNotesCollection();
            const q = query(notesRef, orderBy('updatedAt', 'desc'));
            const querySnapshot = await getDocs(q);

            const notes = [];
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                notes.push({
                    ...data,
                    id: doc.id,
                    // Convert Firestore timestamps to ISO strings
                    createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt,
                    updatedAt: data.updatedAt?.toDate?.()?.toISOString() || data.updatedAt,
                    syncedAt: data.syncedAt?.toDate?.()?.toISOString() || data.syncedAt,
                    syncStatus: 'synced'
                });
            });

            console.log(`Downloaded ${notes.length} notes from Firestore`);
            return notes;
        } catch (error) {
            console.error('Failed to download notes:', error);
            throw error;
        }
    }

    // Download a specific note
    async downloadNote(noteId) {
        try {
            const notesRef = this.getNotesCollection();
            const docRef = doc(notesRef, noteId);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                const data = docSnap.data();
                return {
                    ...data,
                    id: docSnap.id,
                    createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt,
                    updatedAt: data.updatedAt?.toDate?.()?.toISOString() || data.updatedAt,
                    syncedAt: data.syncedAt?.toDate?.()?.toISOString() || data.syncedAt,
                    syncStatus: 'synced'
                };
            }
            return null;
        } catch (error) {
            console.error('Failed to download note:', error);
            throw error;
        }
    }

    // Delete a note from Firestore
    async deleteNote(noteId) {
        try {
            const notesRef = this.getNotesCollection();
            const docRef = doc(notesRef, noteId);
            await deleteDoc(docRef);
            console.log('Note deleted from Firestore:', noteId);
        } catch (error) {
            console.error('Failed to delete note from Firestore:', error);
            throw error;
        }
    }

    // Check if we're online and can sync
    canSync() {
        return this.isOnline && this.userId;
    }

    // Detect conflicts between local and remote notes
    detectConflict(localNote, remoteNote) {
        if (!localNote || !remoteNote) {
            return false;
        }

        // Convert dates to timestamps for comparison
        const localTime = new Date(localNote.updatedAt).getTime();
        const remoteTime = new Date(remoteNote.updatedAt).getTime();

        // If both notes were modified after the last sync, it's a conflict
        const lastSyncTime = localNote.syncedAt ? new Date(localNote.syncedAt).getTime() : 0;

        return (
            localTime > lastSyncTime &&
            remoteTime > lastSyncTime &&
            localNote.content !== remoteNote.content
        );
    }

    // Listen to real-time changes (for future enhancement)
    listenToNotes(callback) {
        try {
            const notesRef = this.getNotesCollection();
            const q = query(notesRef, orderBy('updatedAt', 'desc'));

            return onSnapshot(q, (querySnapshot) => {
                const notes = [];
                querySnapshot.forEach((doc) => {
                    const data = doc.data();
                    notes.push({
                        ...data,
                        id: doc.id,
                        createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt,
                        updatedAt: data.updatedAt?.toDate?.()?.toISOString() || data.updatedAt,
                        syncedAt: data.syncedAt?.toDate?.()?.toISOString() || data.syncedAt,
                        syncStatus: 'synced'
                    });
                });
                callback(notes);
            });
        } catch (error) {
            console.error('Failed to listen to notes:', error);
            return null;
        }
    }
}