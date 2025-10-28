// Authentication Service - handles Firebase anonymous authentication
import {
    signInAnonymously,
    onAuthStateChanged,
    signOut
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

export default class AuthService {
    constructor() {
        this.auth = window.firebase.auth;
        this.currentUser = null;
        this.authStateCallbacks = [];

        // Listen for authentication state changes
        this.setupAuthListener();
    }

    // Set up authentication state listener
    setupAuthListener() {
        onAuthStateChanged(this.auth, (user) => {
            this.currentUser = user;
            console.log('Auth state changed:', user ? `User ${user.uid}` : 'No user');

            // Notify all callbacks about auth state change
            this.authStateCallbacks.forEach(callback => {
                try {
                    callback(user);
                } catch (error) {
                    console.error('Auth state callback error:', error);
                }
            });
        });
    }

    // Sign in anonymously
    async signInAnonymously() {
        try {
            const userCredential = await signInAnonymously(this.auth);
            const user = userCredential.user;

            console.log('Anonymous sign-in successful:', user.uid);

            // Store user info in localStorage for persistence
            localStorage.setItem('firebaseUserId', user.uid);
            localStorage.setItem('authMethod', 'anonymous');

            return user;
        } catch (error) {
            console.error('Anonymous sign-in failed:', error);
            throw error;
        }
    }

    // Sign out
    async signOut() {
        try {
            await signOut(this.auth);

            // Clear stored user info
            localStorage.removeItem('firebaseUserId');
            localStorage.removeItem('authMethod');

            console.log('Sign-out successful');
        } catch (error) {
            console.error('Sign-out failed:', error);
            throw error;
        }
    }

    // Get current user
    getCurrentUser() {
        return this.currentUser;
    }

    // Get current user ID
    getCurrentUserId() {
        return this.currentUser?.uid || null;
    }

    // Check if user is authenticated
    isAuthenticated() {
        return this.currentUser !== null;
    }

    // Add callback for auth state changes
    onAuthStateChange(callback) {
        this.authStateCallbacks.push(callback);

        // Call immediately with current state
        if (this.currentUser !== undefined) {
            callback(this.currentUser);
        }

        // Return unsubscribe function
        return () => {
            const index = this.authStateCallbacks.indexOf(callback);
            if (index > -1) {
                this.authStateCallbacks.splice(index, 1);
            }
        };
    }

    // Initialize authentication (sign in if not already signed in)
    async initialize() {
        try {
            // Check if we have a stored user ID
            const storedUserId = localStorage.getItem('firebaseUserId');

            if (storedUserId && this.currentUser?.uid === storedUserId) {
                console.log('User already authenticated:', storedUserId);
                return this.currentUser;
            }

            // If no current user, sign in anonymously
            if (!this.currentUser) {
                console.log('No authenticated user, signing in anonymously...');
                return await this.signInAnonymously();
            }

            return this.currentUser;
        } catch (error) {
            console.error('Authentication initialization failed:', error);
            throw error;
        }
    }

    // Get a persistent device-specific user ID
    getDeviceUserId() {
        // Try to get Firebase user ID first
        if (this.currentUser) {
            return this.currentUser.uid;
        }

        // Fall back to stored user ID
        const storedUserId = localStorage.getItem('firebaseUserId');
        if (storedUserId) {
            return storedUserId;
        }

        // Fall back to device ID from storage
        return localStorage.getItem('deviceId') || 'anonymous-user';
    }

    // Check if we can sync (user is authenticated and online)
    canSync() {
        return this.isAuthenticated() && navigator.onLine;
    }

    // Get user display info
    getUserInfo() {
        if (!this.currentUser) {
            return {
                id: 'anonymous',
                displayName: 'Anonymous User',
                isAnonymous: true
            };
        }

        return {
            id: this.currentUser.uid,
            displayName: this.currentUser.displayName || 'Anonymous User',
            email: this.currentUser.email || null,
            isAnonymous: this.currentUser.isAnonymous
        };
    }
}