// Default exclusions. Sensitive files are never indexed, never read by tools and never sent to providers.

export const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', 'target', 'bin', 'obj', '.next', '.nuxt',
  '.venv', 'venv', 'env', '__pycache__', '.mypy_cache', '.pytest_cache', '.gradle', '.idea', '.vs',
  'coverage', '.turbo', '.cache', 'vendor', 'Pods', 'DerivedData', '.terraform', 'site-packages', '.tox',
]);

const SENSITIVE_NAME = [
  /^\.env(\..*)?$/i, /^\.envrc$/i, /^\.npmrc$/i, /^\.pypirc$/i, /^\.netrc$/i, /^\.git-credentials$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i, /^known_hosts$/i, /^authorized_keys$/i,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx|asc|gpg|ppk|ovpn)$/i,
  /^credentials(\.json)?$/i, /^secrets?\.(json|ya?ml|toml)$/i, /^service[-_]?account.*\.json$/i,
  /^\.aws$/i, /^\.ssh$/i, /^terraform\.tfstate(\.backup)?$/i, /^.*\.tfvars$/i,
];

const BINARY_EXT = new Set([
  'exe', 'dll', 'so', 'dylib', 'bin', 'o', 'a', 'lib', 'obj', 'class', 'jar', 'war', 'pyc', 'pyo', 'wasm',
  'zip', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'iso', 'dmg', 'msi', 'deb', 'rpm',
  'mp3', 'mp4', 'mov', 'avi', 'mkv', 'wav', 'flac', 'ogg', 'webm', 'ttf', 'otf', 'woff', 'woff2', 'eot',
  'db', 'sqlite', 'sqlite3', 'mdb', 'lock', 'map', 'min.js',
]);

/** Office formats that can carry macros: we extract text only, never execute. */
export const MACRO_EXT = new Set(['docm', 'xlsm', 'pptm', 'dotm', 'xltm']);

export function isSensitiveName(name: string): boolean {
  return SENSITIVE_NAME.some((re) => re.test(name));
}

export function isSensitivePath(relPath: string): boolean {
  return relPath.split(/[\\/]/).some((seg) => isSensitiveName(seg));
}

export function isBinaryExt(ext: string): boolean {
  return BINARY_EXT.has(ext.toLowerCase());
}

/** Detects likely secrets in text that is about to leave the machine. Used to redact, not to guarantee. */
const SECRET_PATTERNS: RegExp[] = [
  /\b(sk|pk|rk)-[A-Za-z0-9_-]{20,}\b/g, // OpenAI-style
  /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g, // Google
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, // GitHub
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, // Slack
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bgsk_[A-Za-z0-9]{20,}\b/g, // Groq
];

export function redactSecrets(text: string): { text: string; redactions: number } {
  let redactions = 0;
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, () => {
      redactions++;
      return '[REDACTED-SECRET]';
    });
  }
  return { text: out, redactions };
}
