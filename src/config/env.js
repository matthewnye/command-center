// ── Environment Configuration ──
// Single source of truth for all OAuth, API, and deployment settings.
// Change these when moving to a new domain or swapping credentials.
// Server-side secrets (client_secret) are in Vercel Environment Variables, not here.

const ENV = {
  // Deployment
  BASE_URL: 'https://command-center-matthew-nyes-projects.vercel.app',

  // Spotify OAuth (public client ID — safe in frontend)
  SPOTIFY_CLIENT_ID: '70b2166f84e848da990042db762796bf',
  SPOTIFY_SCOPES: 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative user-top-read',
};

// Computed URLs
ENV.SPOTIFY_AUTH_URL = `https://accounts.spotify.com/authorize?client_id=${ENV.SPOTIFY_CLIENT_ID}&response_type=code&redirect_uri=${encodeURIComponent(ENV.BASE_URL + '/api/spotify-callback')}&scope=${encodeURIComponent(ENV.SPOTIFY_SCOPES)}`;

ENV.SPOTIFY_REDIRECT_URI = `${ENV.BASE_URL}/api/spotify-callback`;

export default ENV;
