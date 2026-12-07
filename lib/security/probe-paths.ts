/**
 * Paths that only a vulnerability scanner asks this app for.
 *
 * Sebenza has no PHP, no WordPress, no dotfiles in its web root and no
 * database admin console, so a request for any of these is a bot
 * walking a list of known-weak software. Answering with a bare 404 (and
 * not the 70 KB branded not-found page) is cheaper, and logging the
 * source gives /admin/security something concrete to show.
 *
 * Dependency-free: proxy.ts imports it.
 */

const PROBE_EXTENSIONS =
  /\.(?:php\d?|phtml|asp|aspx|jsp|jspx|cgi|env|sql|bak|old|orig|swp|ini|pem|key|tar|tgz|gz|zip|rar|7z)$/i;

const PROBE_PREFIXES = [
  "/.env",
  "/.git",
  "/.svn",
  "/.hg",
  "/.aws",
  "/.ssh",
  "/.docker",
  "/.vscode",
  "/.ds_store",
  "/.htaccess",
  "/.htpasswd",
  "/wp-admin",
  "/wp-content",
  "/wp-includes",
  "/wp-login",
  "/wp-json",
  "/wordpress",
  "/xmlrpc",
  "/phpmyadmin",
  "/pma",
  "/adminer",
  "/mysql",
  "/cgi-bin",
  "/vendor/phpunit",
  "/actuator",
  "/server-status",
  "/server-info",
  "/solr",
  "/jenkins",
  "/boaform",
  "/hnap1",
  "/owa",
  "/autodiscover",
  "/telescope",
  "/_ignition",
  "/.well-known/acme-challenge/../",
  "/config.json",
  "/credentials",
  "/backup",
  "/dump",
  "/shell",
  "/console",
  "/etc/passwd",
];

export function isProbePath(pathname: string): boolean {
  // Strip an optional locale prefix so "/en/wp-login.php" counts too.
  const path = pathname
    .toLowerCase()
    .replace(/^\/(?:en|zu|xh|af)(?=\/|$)/, "");
  if (path === "" || path === "/") return false;
  if (PROBE_EXTENSIONS.test(path)) return true;
  if (path.includes("/../") || path.includes("/etc/passwd")) return true;
  return PROBE_PREFIXES.some(
    (prefix) =>
      path === prefix ||
      path.startsWith(`${prefix}/`) ||
      path.startsWith(`${prefix}.`) ||
      (prefix.startsWith("/.") && path.startsWith(prefix)),
  );
}

/** Request header the proxy uses to hand the original path to the logger. */
export const PROBE_PATH_HEADER = "x-sebenza-probe-path";
