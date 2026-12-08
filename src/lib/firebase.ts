import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyAkwDoOKb8rcgDUdHN2xYDswHl77JDNJmc',
  authDomain: 'podcatalago.firebaseapp.com',
  projectId: 'podcatalago',
  storageBucket: 'podcatalago.firebasestorage.app',
  messagingSenderId: '1095148943738',
  appId: '1:1095148943738:web:70abe3c6656c7b98ff7ec3',
};

export const ADMIN_EMAIL = 'walef20111@hotmail.com';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
  });
} catch {
  firestoreInstance = getFirestore(app);
}

export const db = firestoreInstance;
