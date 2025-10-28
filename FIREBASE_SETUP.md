# Firebase Setup Guide

To enable cloud sync functionality, you need to set up a Firebase project and configure Firestore.

## Step 1: Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Click "Create a project" or "Add project"
3. Enter a project name (e.g., "offline-notes-app")
4. Choose whether to enable Google Analytics (optional)
5. Click "Create project"

## Step 2: Enable Firestore

1. In your Firebase project console, click "Firestore Database"
2. Click "Create database"
3. Choose "Start in test mode" (for development)
4. Select a location for your database
5. Click "Done"

## Step 3: Enable Authentication

1. In your Firebase project console, click "Authentication"
2. Click "Get started"
3. Go to "Sign-in method" tab
4. Enable "Anonymous" authentication
5. Click "Save"

## Step 4: Get Configuration

1. In your Firebase project console, click the gear icon → "Project settings"
2. Scroll down to "Your apps" section
3. Click the web icon (`</>`) to add a web app
4. Enter an app nickname (e.g., "offline-notes-web")
5. Click "Register app"
6. Copy the configuration object

## Step 5: Update Configuration

1. Open `firebase-config.js` in your project
2. Replace the placeholder configuration with your actual Firebase config:

```javascript
const firebaseConfig = {
    apiKey: "your-actual-api-key",
    authDomain: "your-project.firebaseapp.com",
    projectId: "your-actual-project-id",
    storageBucket: "your-project.appspot.com",
    messagingSenderId: "123456789",
    appId: "your-actual-app-id"
};
```

## Step 6: Set Firestore Security Rules

In the Firestore console, go to "Rules" and use these rules for development:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Allow users to read/write their own notes
    match /users/{userId}/notes/{noteId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

## Step 7: Test the Setup

1. Open your app in a web browser
2. Create a note offline
3. Go online - the note should sync automatically
4. Check the Firestore console to see your synced notes

## Troubleshooting

- **CORS errors**: Make sure you're serving the app from a web server, not opening the HTML file directly
- **Authentication errors**: Ensure anonymous authentication is enabled
- **Permission errors**: Check your Firestore security rules
- **Network errors**: Verify your Firebase configuration is correct

## Production Considerations

For production deployment:

1. Update Firestore security rules to be more restrictive
2. Enable proper authentication methods (email/password, Google, etc.)
3. Set up proper hosting (Firebase Hosting recommended)
4. Configure proper CORS settings
5. Enable offline persistence in production