export function getApiUrl() {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== 'undefined') {
    const isLocalhostEnv = !envUrl || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(envUrl);
    if (isLocalhostEnv) {
      return `${window.location.protocol}//${window.location.hostname}:5000`;
    }
  }
  return envUrl || 'http://localhost:5000';
}

export function getSocketUrl() {
  const envUrl = process.env.NEXT_PUBLIC_SOCKET_URL || process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== 'undefined') {
    const isLocalhostEnv = !envUrl || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(envUrl);
    if (isLocalhostEnv) {
      return `${window.location.protocol}//${window.location.hostname}:5000`;
    }
  }
  return envUrl || 'http://localhost:5000';
}
