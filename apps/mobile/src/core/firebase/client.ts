import { type Auth, getAuth } from '@react-native-firebase/auth';
import { type Firestore, getFirestore } from '@react-native-firebase/firestore';

/**
 * Native Firebase singletons (ADR-0002 §2 & §4):
 * `@react-native-firebase/firestore` enables on-disk offline persistence by default on Android/iOS.
 */
export function getFirebaseAuth(): Auth {
  return getAuth();
}

export function getFirebaseFirestore(): Firestore {
  return getFirestore();
}
