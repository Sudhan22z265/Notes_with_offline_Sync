# Architecture Diagrams for Offline Notes PWA

## 1. High-Level System Architecture

### Components:
```
┌─────────────────────────────────────────────────────────────┐
│                    USER INTERFACE LAYER                     │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │ Note List   │  │ Note Editor │  │ Conflict Resolution │ │
│  │ View        │  │ View        │  │ View                │ │
│  └─────────────┘  └─────────────┘  └─────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                 APPLICATION CONTROLLER                      │
├─────────────────────────────────────────────────────────────┤
│                     app.js                                  │
│  • Event Handling    • View Management    • Sync Triggers   │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                   BUSINESS LOGIC LAYER                      │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │ Note        │  │ Sync        │  │ Auth                │ │
│  │ Manager     │  │ Engine      │  │ Service             │ │
│  └─────────────┘  └─────────────┘  └─────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                   DATA STORAGE LAYER                        │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐                    ┌─────────────────────┐ │
│  │ IndexedDB   │                    │ Firebase            │ │
│  │ (Local)     │◄──── Sync ────────►│ Firestore           │ │
│  │             │                    │ (Cloud)             │ │
│  └─────────────┘                    └─────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                   PWA INFRASTRUCTURE                        │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │ Service     │  │ Web App     │  │ Cache               │ │
│  │ Worker      │  │ Manifest    │  │ Storage             │ │
│  └─────────────┘  └─────────────┘  └─────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

## 2. Data Flow Architecture

### Offline Mode:
```
User Input
    │
    ▼
┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│ UI Layer    │───►│ Note        │───►│ IndexedDB   │
│             │    │ Manager     │    │ Storage     │
└─────────────┘    └─────────────┘    └─────────────┘
    ▲                                       │
    │                                       │
    └───────── UI Update ◄──────────────────┘
```

### Online Mode with Sync:
```
User Input
    │
    ▼
┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│ UI Layer    │───►│ Note        │───►│ IndexedDB   │
│             │    │ Manager     │    │ Storage     │
└─────────────┘    └─────────────┘    └─────────────┘
    ▲                    │                    │
    │                    ▼                    │
    │              ┌─────────────┐            │
    │              │ Sync        │◄───────────┘
    │              │ Engine      │
    │              └─────────────┘
    │                    │
    │                    ▼
    │              ┌─────────────┐    ┌─────────────┐
    │              │ Firebase    │───►│ Firestore   │
    │              │ Service     │    │ Database    │
    │              └─────────────┘    └─────────────┘
    │                    │
    └──── Status Update ─┘
```

## 3. Component Interaction Diagram

### File Structure with Dependencies:
```
index.html
├── styles.css
├── manifest.json
├── sw.js (Service Worker)
└── JavaScript Modules:
    ├── app.js (Main Controller)
    │   ├── Imports: note-manager.js
    │   ├── Uses: sync-engine.js
    │   └── Manages: UI Views
    │
    ├── note-manager.js
    │   ├── Imports: storage.js
    │   └── Provides: CRUD Operations
    │
    ├── storage.js
    │   └── Manages: IndexedDB
    │
    ├── sync-engine.js
    │   ├── Uses: firebase-service.js
    │   ├── Uses: auth-service.js
    │   └── Handles: Conflict Resolution
    │
    ├── firebase-service.js
    │   ├── Imports: firebase-config.js
    │   └── Manages: Firestore Operations
    │
    ├── auth-service.js
    │   ├── Imports: firebase-config.js
    │   └── Handles: Authentication
    │
    └── firebase-config.js
        └── Initializes: Firebase SDK
```

## 4. Sync Engine Architecture

### Conflict Resolution Flow:
```
┌─────────────────┐
│ Connectivity    │
│ Restored        │
└─────────────────┘
         │
         ▼
┌─────────────────┐
│ Trigger Sync    │
│ Process         │
└─────────────────┘
         │
         ▼
┌─────────────────┐    ┌─────────────────┐
│ Upload Local    │    │ Download Remote │
│ Changes         │    │ Changes         │
└─────────────────┘    └─────────────────┘
         │                       │
         ▼                       ▼
┌─────────────────┐    ┌─────────────────┐
│ Check for       │◄───┤ Compare         │
│ Conflicts       │    │ Timestamps      │
└─────────────────┘    └─────────────────┘
         │
         ▼
┌─────────────────┐
│ Conflict        │
│ Detected?       │
└─────────────────┘
    │           │
    │ No        │ Yes
    ▼           ▼
┌─────────┐   ┌─────────────────┐
│ Mark    │   │ Show Conflict   │
│ Synced  │   │ Resolution UI   │
└─────────┘   └─────────────────┘
              │
              ▼
          ┌─────────────────┐
          │ User Chooses    │
          │ Version         │
          └─────────────────┘
              │
              ▼
          ┌─────────────────┐
          │ Apply Choice &  │
          │ Mark Synced     │
          └─────────────────┘
```

## 5. PWA Infrastructure Diagram

### Service Worker Lifecycle:
```
┌─────────────────┐
│ App First Load  │
└─────────────────┘
         │
         ▼
┌─────────────────┐
│ Register        │
│ Service Worker  │
└─────────────────┘
         │
         ▼
┌─────────────────┐
│ Cache App Shell │
│ & Static Assets │
└─────────────────┘
         │
         ▼
┌─────────────────┐    ┌─────────────────┐
│ Network         │    │ Cache           │
│ Requests        │───►│ Strategy        │
└─────────────────┘    └─────────────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │ Serve from      │
                    │ Cache or        │
                    │ Network         │
                    └─────────────────┘
```

## 6. Database Schema Diagram

### IndexedDB Structure:
```
OfflineNotesDB (Database)
└── notes (Object Store)
    ├── Primary Key: id
    ├── Indexes:
    │   ├── updatedAt
    │   ├── createdAt
    │   └── syncStatus
    └── Note Object:
        ├── id: string
        ├── title: string
        ├── content: string
        ├── createdAt: timestamp
        ├── updatedAt: timestamp
        ├── syncStatus: enum
        ├── deviceId: string
        └── syncedAt: timestamp
```

### Firestore Structure:
```
Firestore Database
└── users (Collection)
    └── {userId} (Document)
        └── notes (Subcollection)
            └── {noteId} (Document)
                ├── id: string
                ├── title: string
                ├── content: string
                ├── createdAt: timestamp
                ├── updatedAt: serverTimestamp
                ├── syncedAt: serverTimestamp
                └── deviceId: string
```

## 7. Network Architecture

### Online/Offline States:
```
┌─────────────────┐
│ Network State   │
│ Monitor         │
└─────────────────┘
    │           │
    ▼           ▼
┌─────────┐   ┌─────────┐
│ Online  │   │ Offline │
└─────────┘   └─────────┘
    │               │
    ▼               ▼
┌─────────────┐   ┌─────────────┐
│ Firebase    │   │ IndexedDB   │
│ Operations  │   │ Only        │
│ + Local     │   │             │
└─────────────┘   └─────────────┘
    │               │
    ▼               │
┌─────────────┐     │
│ Auto Sync   │     │
│ Triggers    │     │
└─────────────┘     │
    │               │
    └───────────────┘
            │
            ▼
    ┌─────────────┐
    │ UI Updates  │
    │ & Status    │
    └─────────────┘
```

## 8. Security Architecture

### Data Flow Security:
```
┌─────────────────┐
│ User Device     │
├─────────────────┤
│ ┌─────────────┐ │    HTTPS     ┌─────────────────┐
│ │ IndexedDB   │ │◄──────────────┤ Firebase        │
│ │ (Encrypted) │ │               │ Firestore       │
│ └─────────────┘ │               │ (Secured)       │
│                 │               └─────────────────┘
│ ┌─────────────┐ │                        │
│ │ Service     │ │               ┌─────────────────┐
│ │ Worker      │ │               │ Security Rules  │
│ │ (Cached)    │ │               │ • User Scoped   │
│ └─────────────┘ │               │ • Anonymous     │
└─────────────────┘               │ • Read/Write    │
                                  └─────────────────┘
```

## Diagram Creation Instructions

### For Draw.io/Lucidchart:
1. Use rectangles for components
2. Use arrows for data flow
3. Use different colors for layers:
   - Blue: UI Layer
   - Green: Business Logic
   - Orange: Data Storage
   - Purple: Infrastructure

### For Mermaid (Code-based):
```mermaid
graph TD
    A[User Interface] --> B[App Controller]
    B --> C[Note Manager]
    B --> D[Sync Engine]
    C --> E[IndexedDB Storage]
    D --> F[Firebase Service]
    F --> G[Firestore Database]
    D --> H[Auth Service]
```

### Color Coding Suggestions:
- **UI Components**: Light Blue (#E3F2FD)
- **Business Logic**: Light Green (#E8F5E8)
- **Data Storage**: Light Orange (#FFF3E0)
- **Network/Cloud**: Light Purple (#F3E5F5)
- **Security**: Light Red (#FFEBEE)

### Icons to Include:
- 📱 Mobile device
- 💾 Database
- ☁️ Cloud storage
- 🔄 Sync arrows
- 🔒 Security locks
- ⚡ Real-time indicators
- 📡 Network connections

This comprehensive set of diagrams will help visualize the complete architecture of your Offline Notes PWA from multiple perspectives.