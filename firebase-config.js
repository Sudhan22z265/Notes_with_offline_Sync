// Firebase Configuration and Setup
// Note: Replace these with your actual Firebase project credentials

const firebaseConfig = {
    apiKey: "AIzaSyB-hiRt4P-Q2JVKfLer5d7n7gWbeFv56jA",
    authDomain: "notes-app-a04a1.firebaseapp.com",
    projectId: "notes-app-a04a1",
    storageBucket: "notes-app-a04a1.firebasestorage.app",
    messagingSenderId: "407776654470",
    appId: "1:407776654470:web:f6dc8d17a9044a6ea38d07",
    measurementId: "G-J3VE1DWRZM"
};

// Initialize Firebase
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getFirestore, connectFirestoreEmulator, enableNetwork, disableNetwork } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { getAuth, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Initialize Firestore with offline persistence
const db = getFirestore(app);

// Initialize Auth
const auth = getAuth(app);

// For development: Connect to emulators if running locally
// Uncomment these lines if you're using Firebase emulators
/*
if (location.hostname === 'localhost') {
    connectFirestoreEmulator(db, 'localhost', 8080);
    connectAuthEmulator(auth, 'http://localhost:9099');
}
*/

// Export for use in other modules
window.firebase = {
    app,
    db,
    auth,
    enableNetwork: () => enableNetwork(db),
    disableNetwork: () => disableNetwork(db)
};

// Initialize services after Firebase is ready
window.addEventListener('DOMContentLoaded', async () => {
    // Import and initialize services
    const { default: FirebaseService } = await import('./firebase-service.js');
    const { default: AuthService } = await import('./auth-service.js');

    window.firebaseService = new FirebaseService();
    window.authService = new AuthService();

    console.log('Firebase services initialized');
});

console.log('Firebase initialized successfully');