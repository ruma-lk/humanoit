# Portainer repository deployment (initial web and filesystem support)

Select Repository, use https://github.com/ruma-lk/humanoit, ref refs/heads/main and compose path docker-compose.yml. Build directly from source. The default host binding is 127.0.0.1:8095 for a host reverse proxy. For a container proxy use a shared network or explicitly configure an appropriate private bind address.

Set HUMANOIT_CHARACTER_SOURCE in Portainer to an authorized HTTPS character directory ending in /character/. Startup downloads manifest.json and hash-addressed objects, validates size and SHA-256, and saves them in the persistent character-runtime named volume. Existing verified objects are reused. Without a source the empty volume starts in interface-only mode. Do not configure a third-party source without permission. Existing host bind mounts are not migrated automatically.

This is an initial deployment only: remote MCP and native Companion replacements are not implemented. The health check verifies HTTP availability, not character readiness. No approved runtime is included; the installer requires an authorized source. No bucket is needed for this filesystem character provider. Docker build and browser acceptance tests must be run before production use.

Set HUMANOIT_LIBRARY_SOURCE to an authorized HTTPS library directory. Catalogued objects are fetched on demand, verified by size and SHA-256, and cached in the library-runtime volume. Unknown objects are rejected. No library source is enabled by default.
