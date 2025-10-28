# Offline Notes - Progressive Web App

An offline-first note-taking application with smart synchronization and conflict resolution.

## Features

### 🔥 Core Features
- **Offline-First**: Create, edit, and manage notes without internet connection
- **Smart Sync**: Automatic synchronization when connectivity is restored
- **Conflict Resolution**: Intelligent handling of simultaneous edits across devices
- **PWA Support**: Install as a native app on any device

### ✨ Additional Features
- Real-time auto-save with visual feedback
- Search functionality across all notes
- Word count tracking
- Keyboard shortcuts for power users
- Responsive design for mobile and desktop
- Manual sync with progress indicators

## Quick Start

### 1. Basic Setup (Offline Only)
1. Clone or download this repository
2. Open `index.html` in a web browser
3. Start creating notes - they'll be stored locally

### 2. Full Setup (With Cloud Sync)
1. Follow the [Firebase Setup Guide](FIREBASE_SETUP.md)
2. Update `firebase-config.js` with your Firebase credentials
3. Open `index.html` in a web browser
4. Notes will sync across all your devices

### 3. Testing
- Open `test-integration.html` to run integration tests
- Verify offline functionality and sync capabilities

## How It Works

### Offline Operation
- All notes are stored locally using IndexedDB
- App works completely offline with full functionality
- Service Worker caches the app for instant loading

### Smart Synchronization
- Automatic sync when internet connection is detected
- Uploads local changes to Firebase Firestore
- Downloads remote changes from other devices
- Handles network interruptions gracefully

### Conflict Resolution
- Detects when the same note is edited on multiple devices
- Shows both versions side-by-side
- Lets you choose which version to keep
- Preserves data integrity across all devices

## Usage Guide

### Creating Notes
- Click "New Note" or press `Ctrl/Cmd + N`
- Start typing - notes auto-save every second
- Use `Tab` key for indentation in content area

### Managing Notes
- Click any note in the list to edit it
- Right-click notes to delete them
- Use the search box to find specific notes
- Word count is displayed while editing

### Sync Operations
- Sync happens automatically when online
- Click the "Sync" button for manual sync
- Status indicator shows current sync state
- Conflicts are resolved through guided UI

### Keyboard Shortcuts
- `Ctrl/Cmd + N`: Create new note
- `Ctrl/Cmd + S`: Save current note
- `Escape`: Return to note list
- `Tab`: Indent in note content

## Technical Architecture

### Frontend
- **Vanilla JavaScript** - No frameworks, fast and lightweight
- **Progressive Web App** - Installable, offline-capable
- **IndexedDB** - Local storage for notes and metadata
- **Service Worker** - Caching and offline functionality

### Backend (Optional)
- **Firebase Firestore** - Cloud database with offline persistence
- **Firebase Auth** - Anonymous authentication for device identification
- **Real-time sync** - Automatic conflict detection and resolution

### Key Components
- `NotesStorage` - IndexedDB wrapper for local storage
- `NoteManager` - Business logic for note operations
- `SyncEngine` - Synchronization and conflict resolution
- `FirebaseService` - Cloud storage operations
- `AuthService` - Authentication management

## File Structure

```
offline-notes/
├── index.html              # Main application
├── styles.css              # Application styles
├── app.js                  # Main application controller
├── storage.js              # Local storage (IndexedDB)
├── note-manager.js         # Note management logic
├── sync-engine.js          # Synchronization engine
├── firebase-config.js      # Firebase configuration
├── firebase-service.js     # Firebase operations
├── auth-service.js         # Authentication service
├── sw.js                   # Service worker
├── manifest.json           # PWA manifest
├── test-integration.html   # Integration tests
├── README.md               # This file
└── FIREBASE_SETUP.md       # Firebase setup guide
```

## Browser Support

- **Chrome/Edge**: Full support including PWA installation
- **Firefox**: Full support, PWA installation varies
- **Safari**: Full support on iOS 11.3+, PWA installation on iOS 14.3+
- **Mobile browsers**: Full support with responsive design

## Development

### Local Development
1. Serve files from a web server (not file://)
2. Use `python -m http.server` or similar
3. Open `http://localhost:8000`

### Firebase Development
1. Install Firebase CLI: `npm install -g firebase-tools`
2. Run emulators: `firebase emulators:start`
3. Update firebase-config.js to use emulators
4. Test with local Firebase services

### Testing
- Open `test-integration.html` for automated tests
- Test offline by disabling network in DevTools
- Test sync by switching between online/offline
- Test conflicts by editing same note on multiple devices

## Troubleshooting

### Common Issues

**App won't load offline**
- Check if Service Worker is registered
- Verify files are cached properly
- Clear browser cache and reload

**Notes not syncing**
- Verify Firebase configuration
- Check authentication status
- Ensure Firestore rules allow access
- Check browser console for errors

**Conflicts not resolving**
- Verify both versions appear in conflict UI
- Check network connectivity
- Ensure Firebase authentication is working

**PWA won't install**
- Serve over HTTPS (required for PWA)
- Check manifest.json is valid
- Verify Service Worker is active

### Debug Mode
Open browser DevTools and check:
- Console for error messages
- Application tab for Service Worker status
- Storage tab for IndexedDB data
- Network tab for Firebase requests

## Contributing

This is a demonstration project showcasing offline-first architecture and conflict resolution. Feel free to:

- Report issues or bugs
- Suggest improvements
- Fork and modify for your needs
- Use as a learning resource

## License

MIT License - feel free to use this code for learning or building your own applications.

## Credits

Built as a demonstration of:
- Progressive Web App capabilities
- Offline-first application architecture
- Firebase integration patterns
- Conflict resolution algorithms
- Modern web development practices