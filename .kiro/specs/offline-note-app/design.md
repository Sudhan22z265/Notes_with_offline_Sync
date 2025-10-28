# Design Document

## Overview

The Offline-First Note App is a Progressive Web App built with vanilla JavaScript and Firebase that prioritizes offline functionality. The app uses a local-first architecture where all operations work offline by default, with Firebase Firestore providing cloud synchronization when connectivity is available.

## Architecture

### High-Level Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   User Interface │◄──►│   App Controller │◄──►│  Storage Layer  │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │   Sync Engine    │◄──►│ Firebase/Local  │
                       └──────────────────┘    └─────────────────┘
                                │
                                ▼
                       ┌──────────────────┐
                       │ Conflict Resolver│
                       └──────────────────┘
```

### PWA Architecture

- **Service Worker**: Handles caching, offline detection, and background sync
- **App Shell**: Minimal HTML/CSS/JS cached for instant loading
- **Local Storage**: IndexedDB for structured note data storage
- **Manifest**: PWA configuration for installation and app-like behavior

## Components and Interfaces

### Core Components

**1. Note Manager**
- Handles CRUD operations for notes
- Manages local storage operations
- Provides unified interface for online/offline operations

**2. Sync Engine**
- Monitors connectivity status
- Orchestrates data synchronization
- Handles upload/download of note changes
- Triggers conflict resolution when needed

**3. Conflict Resolver**
- Detects conflicting note versions
- Presents conflict resolution UI
- Applies user-selected resolution strategy

**4. Storage Adapter**
- Abstracts local (IndexedDB) and remote (Firestore) storage
- Provides consistent API regardless of storage backend
- Handles data serialization/deserialization

### Data Models

**Note Object:**
```javascript
{
  id: string,           // UUID for note
  title: string,        // Note title
  content: string,      // Note content (markdown/plain text)
  createdAt: timestamp, // Creation time
  updatedAt: timestamp, // Last modification time
  syncStatus: enum,     // 'synced', 'pending', 'conflict'
  deviceId: string      // Device that last modified
}
```

**Sync Metadata:**
```javascript
{
  lastSyncTime: timestamp,
  pendingChanges: array,
  conflictQueue: array
}
```

## Error Handling

### Offline Scenarios
- **No Internet**: All operations continue normally using local storage
- **Intermittent Connection**: Queue operations for retry when stable connection returns
- **Sync Failures**: Store failed operations for manual retry with user notification

### Conflict Resolution Strategies
1. **Timestamp-based**: Show both versions with timestamps
2. **User Choice**: Allow user to select preferred version
3. **Manual Merge**: Provide interface to combine content from both versions

### Error Recovery
- Automatic retry with exponential backoff for network errors
- Local backup of all data before sync operations
- Graceful degradation when storage quota exceeded

## Testing Strategy

### Unit Testing
- Note CRUD operations (local and remote)
- Sync engine logic and conflict detection
- Storage adapter functionality
- Service worker caching behavior

### Integration Testing
- End-to-end offline/online workflows
- Cross-device synchronization scenarios
- Conflict resolution user flows
- PWA installation and functionality

### Performance Testing
- Large note collections (1000+ notes)
- Sync performance with multiple devices
- Storage quota management
- Service worker cache efficiency

## Implementation Phases

### Phase 1: Core Offline Functionality
- Basic note CRUD with local storage
- Service worker setup and caching
- PWA manifest and installation

### Phase 2: Firebase Integration
- Firestore setup and authentication
- Basic online sync without conflicts
- Connection status monitoring

### Phase 3: Conflict Resolution
- Conflict detection algorithm
- Resolution UI and user workflows
- Advanced sync strategies

### Phase 4: Polish and Optimization
- Performance improvements
- Enhanced UI/UX
- Comprehensive error handling