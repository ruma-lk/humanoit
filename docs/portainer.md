# Portainer repository deployment

Select Repository, use https://github.com/ruma-lk/humanoit, ref refs/heads/main and compose path docker-compose.yml. Build directly from source. The default host binding is 127.0.0.1:8095 for a host reverse proxy. For a container proxy use a shared network or explicitly configure an appropriate private bind address.

Set HUMANOIT_CHARACTER_SOURCE in Portainer to an authorized HTTPS character directory ending in /character/. Startup downloads manifest.json and hash-addressed objects, validates size and SHA-256, and saves them in the persistent character-runtime named volume. Existing verified objects are reused. Without a source the empty volume starts in interface-only mode. Do not configure a third-party source without permission. Existing host bind mounts are not migrated automatically.

The health check verifies HTTP availability, not character readiness. No approved runtime is included; the installer requires an authorized source. No bucket is needed for this filesystem character provider. Docker build and browser acceptance tests must be run before production use.

Set HUMANOIT_LIBRARY_SOURCE to an authorized HTTPS library directory. Catalogued objects are fetched on demand, verified by size and SHA-256, and cached in the library-runtime volume. Unknown objects are rejected. No library source is enabled by default.


## Private hosted Companion and HTTP MCP (optional)

This mode is for **one trusted editor/operator**. It runs Companion in the
same container and keeps the actual Companion HTTP service on loopback.
Do not deploy it as a multi-user public application. Set these stack variables
in Portainer (see `deploy/portainer.env.example`):

- `HUMANOIT_HOSTED=1`
- `HUMANOIT_EDITOR_ORIGIN=https://test.rusoft.work` (exact HTTPS origin, no slash)
- `HUMANOIT_WEB_PASSWORD`: unique randomly generated secret, 32+ characters.
- `HUMANOIT_MCP_TOKEN`: a different randomly generated secret, 32+ characters.

Keep existing authorized character/library sources. Generate each secret
separately, e.g. `openssl rand -hex 32`. Never commit secrets. Rebuild the
stack from the latest branch; restarting an old image is insufficient.

The SSL reverse proxy must forward the original Host header, allow WebSocket
upgrades on `/humanoit/v1`, and forward all methods on `/mcp` with HTTP
streaming (disable response buffering, use a long read timeout). Disable
caching for the private site. Only publish HTTPS; keep the container's
HTTP port private. No additional public port is needed. The standard port
mapping remains 8095:8080. Browser Basic login uses username `humanoit`
and the configured web password. Log in again if prompted after a restart.

Open the editor, connect Companion in Settings, approve the popup and select
Remember. Enable MCP with the desired editor permissions. Configure your
trusted MCP client for Streamable HTTP at
`https://test.rusoft.work/mcp` with header
`Authorization: Bearer YOUR_MCP_TOKEN`. For Claude Code CLI:

```bash
claude mcp add --transport http humanoit https://test.rusoft.work/mcp --header "Authorization: Bearer YOUR_MCP_TOKEN"
```

Copy the pairing instructions from the editor, then call `humanoit_pair`
and `humanoit_inspect`. The initial code still expires in five minutes by
design. A successful proof is persisted; normally no renewal is needed
after reloads. If switching from a local connection, renew once. Disable
MCP to revoke the editor link. Keep the editor open for tool calls. The
Companion home volume stores grants, provider settings, installed packages
and the rotating MCP proof across container rebuilds. Rotate secrets and
remove the old grants if access is compromised.

The Node service and all existing MCP schemas/guides are available remotely;
tools still require the editor's approval and the relevant models or
provider credentials. CPU/GPU solvers, SAFE-Hair and speech are not installed
or licensed by this deployment. Install only authorized server-compatible
runtimes; capability checks intentionally report missing features. Project
files remain owned by the browser. No local Companion install is required in
hosted mode. Local/standalone mode remains the default when not opted in.
