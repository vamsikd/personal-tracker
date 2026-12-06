import {
  getIdToken as firebaseGetIdToken,
  GoogleAuthProvider,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  signInWithCredential,
  signOut as firebaseSignOut,
  type User,
} from '@react-native-firebase/auth';
import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';

import { getEnvConfig } from '@/core/config';
import { RepositoryError } from '@/core/domain';
import { getFirebaseAuth } from '@/core/firebase';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  emailVerified: boolean;
}

let isGoogleConfigured = false;

function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user || !user.email) {
    return null;
  }

  const providerDisplayName =
    user.providerData?.find((profile) => Boolean(profile?.displayName))?.displayName ?? null;
  const providerPhotoUrl =
    user.providerData?.find((profile) => Boolean(profile?.photoURL))?.photoURL ?? null;

  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName ?? providerDisplayName,
    photoUrl: user.photoURL ?? providerPhotoUrl,
    emailVerified: user.emailVerified,
  };
}

function ensureGoogleConfigured(): void {
  if (isGoogleConfigured) {
    return;
  }
  const { googleWebClientId } = getEnvConfig();
  GoogleSignin.configure({
    webClientId: googleWebClientId,
  });
  isGoogleConfigured = true;
}

export const authService = {
  onAuthStateChanged(listener: (user: AuthUser | null) => void): () => void {
    const auth = getFirebaseAuth();
    return firebaseOnAuthStateChanged(auth, (firebaseUser) => {
      listener(mapFirebaseUser(firebaseUser));
    });
  },

  async signInWithGoogle(): Promise<AuthUser | null> {
    try {
      ensureGoogleConfigured();
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();

      if (isCancelledResponse(response)) {
        return null;
      }

      if (!isSuccessResponse(response) || !response.data.idToken) {
        throw new RepositoryError('unauthorized', 'Google Sign-In did not return an ID token.');
      }

      const auth = getFirebaseAuth();
      const credential = GoogleAuthProvider.credential(response.data.idToken);
      const userCredential = await signInWithCredential(auth, credential);
      const mapped = mapFirebaseUser(userCredential.user);

      if (!mapped) {
        throw new RepositoryError(
          'unauthorized',
          'Signed-in Google account is missing a verified email address.',
        );
      }

      return mapped;
    } catch (error) {
      if (error instanceof RepositoryError) {
        throw error;
      }
      if (isErrorWithCode(error)) {
        if (error.code === statusCodes.SIGN_IN_CANCELLED) {
          return null;
        }
        if (error.code === statusCodes.IN_PROGRESS) {
          throw new RepositoryError('unknown', 'Sign-in is already in progress.', error);
        }
        if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          throw new RepositoryError(
            'network',
            'Google Play Services are unavailable or outdated on this device.',
            error,
          );
        }
      }
      throw new RepositoryError(
        'unauthorized',
        error instanceof Error ? error.message : 'Unable to complete Google Sign-In.',
        error,
      );
    }
  },

  async signOut(): Promise<void> {
    const auth = getFirebaseAuth();
    try {
      await GoogleSignin.signOut();
    } catch {
      // Proceed with Firebase sign-out even if Google Sign-In was not configured in this session.
    }
    await firebaseSignOut(auth);
  },

  /**
   * Fetches a fresh Firebase ID token on demand (1h TTL). Never persist raw JWTs to storage.
   */
  async getIdToken(forceRefresh = false): Promise<string> {
    const auth = getFirebaseAuth();
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new RepositoryError('unauthorized', 'Cannot fetch ID token while signed out.');
    }
    return firebaseGetIdToken(currentUser, forceRefresh);
  },
};
