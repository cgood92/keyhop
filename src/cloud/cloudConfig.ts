export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export function getFirebaseConfig(
  env: Record<string, string | undefined> = import.meta.env
): FirebaseWebConfig | null {
  const apiKey = env.VITE_FIREBASE_API_KEY?.trim() ?? '';
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ?? '';
  const projectId = env.VITE_FIREBASE_PROJECT_ID?.trim() ?? '';
  const appId = env.VITE_FIREBASE_APP_ID?.trim() ?? '';

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  const storageBucket = env.VITE_FIREBASE_STORAGE_BUCKET?.trim();
  const messagingSenderId = env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim();

  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
  };
}
