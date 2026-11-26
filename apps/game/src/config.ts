// The one place the game's name lives (working title).
export const GAME_NAME = 'FIGHT';

// Public Firebase web config: safe in client code; security rules guard the data.
// Spark plan, no Cloud Storage, so no storageBucket.
export const FIREBASE = {
  apiKey: 'AIzaSyAz-NXlsqONPnJBCAILs8mHE1fzPSw7PvA',
  authDomain: 'plodroid-fight.firebaseapp.com',
  databaseURL: 'https://plodroid-fight-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'plodroid-fight',
  messagingSenderId: '1089216764772',
  appId: '1:1089216764772:web:ae9e8704eb9ed3c3e8b871',
};
