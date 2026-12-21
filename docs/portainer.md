# Portainer repository deployment (initial web and filesystem support)

Select Repository, use https://github.com/ruma-lk/humanoit, ref refs/heads/portainer-deployment and compose path docker-compose.yml. Build directly from source. The default host binding is 127.0.0.1:8095 for a host reverse proxy. For a container proxy use a shared network or explicitly configure an appropriate private bind address.

Mount an authorized version-1 release manifest at /opt/humanoit/character/manifest.json and its approved hash-addressed objects directly in that directory (one file per SHA-256). Ensure UID 1000 can read them. Do not publish assets without redistribution permission. The existing characterHost validates the manifest and checks GET object sizes and hashes. Missing manifest leaves the interface available but character routes unavailable.

This is an initial deployment only: remote MCP, native Companion replacements and library hosting are not implemented. The health check verifies HTTP availability, not character readiness. No approved runtime is included. No bucket is needed for this filesystem character provider. Docker build and browser acceptance tests must be run before production use.
