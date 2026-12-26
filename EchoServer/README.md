# Optional ECHO backup server

This is an opt-in encrypted archive service. The separate web build exposes Settings → Storage → Encrypted backup → Private backup server. The owner can send or download encrypted backups. A reader in the same vault may download them. A different vault sees none of those copies. Decryption takes place locally with a separate backup passphrase. Only an explicit Send backup action uploads data. The API never receives the backup passphrase. A server login password is a separate credential.

## Run the included checks

From the repository root, run `npm ci` and `npm run bundle` first to generate the shared app and service worker. Then enter `EchoServer`.

Use Node 24.24 or a compatible Node version with the built-in Argon2 API. Install Redis locally for tests. In this directory run the following commands.

    npm ci --ignore-scripts
    node prepare.mjs
    npm test

The tests create a fresh loopback Redis process in a disposable directory. Set REDIS_BIN to an absolute redis-server path when necessary. Test accounts use ephemeral credentials. The tests exercise two API instances, a worker, a local trace collector, cache invalidation, cross-vault checks, logout, worker output, replica recovery, service interruption and an index rebuilt in a separate Redis database. The generated web directory contains the Android project's shared UI with server controls enabled and Brotli sidecar files. The UI uses no external JavaScript.

## Provision a private deployment

Use an organizational Redis instance with TLS, authentication, durable persistence, noeviction and suitable failover. Dedicate this database to ECHO. Provide a password-protected rediss URL using a secret file. Keep Redis and the metrics endpoints private. Two separate writable POSIX volumes named archives and mirror must exist across all target nodes. The archive store must support atomic renames and hard links. Isolate the mirror on independent, versioned storage. Pre-create the volumes for UID 1000 and restrict access. Configure a quota, durable snapshots, lifecycle retention and deletion handling with the storage operator. Archives are retained indefinitely by the app until managed by the operator. Quotas are especially important since idempotency keys and archive indexes are persistent.

For each account, choose a username, vault name, and role. Names consist of 2 to 48 lowercase letters, digits, underscores or hyphens and start with a letter or digit. The vault name inbox is reserved. Use a unique password of 14 to 256 characters. Use the Bash commands below from the EchoServer folder with the real account details in the three shell variables. Keep the resulting file outside the source tree.

    umask 077
    read -r -p "Account name " ACCOUNT
    read -r -p "Vault name " VAULT
    read -r -p "Role (owner or reader) " ROLE
    read -r -s -p "Server password " PASS
    printf '%s' "$PASS" | node identity.mjs "$ACCOUNT" "$VAULT" "$ROLE" >> "$HOME/echo-accounts.jsonl"
    unset PASS

The tool stores a random salt and an Argon2id digest with 64 MiB, three passes and one lane. Do not reuse the backup passphrase. Rotate the account file by deploying an updated Docker secret. Changing credentials or a role invalidates that account's active sessions on updated replicas.

## Deploy

Supply the three environment variables ECHO_DOMAIN, ECHO_IMAGE and ECHO_OTLP. Use a DNS name without a path or scheme, an immutable container tag or digest in a private registry, and an OTLP HTTP collector base URL reachable through a private network. Keep any export credentials in secrets on the host. ECHO has no Gemini API key. Optional summaries run in a compatible browser.

Use a Swarm cluster with a DNS record pointing to one edge node labelled echo_edge=true. Open TCP 80 and 443 at the edge. Provision the shared volumes and Redis first. Build the image from the parent directory so the shared bundled UI is included. STORE_URI_FILE should point to the protected file containing the Redis URL.

    docker build -f EchoServer/Dockerfile -t "$ECHO_IMAGE" .
    docker push "$ECHO_IMAGE"
    docker secret create accounts "$HOME/echo-accounts.jsonl"
    docker secret create redis_uri "$STORE_URI_FILE"
    cd EchoServer
    docker stack config -c stack.yml
    docker stack deploy -c stack.yml --with-registry-auth echo
    docker stack services echo

The initial stack runs one Caddy TLS edge, three API replicas, two background workers and internal Prometheus. A Swarm VIP balances API connections. The API and workers keep durable state outside the containers. Scale with docker service scale echo_api=5 echo_worker=3. The single edge and a single metrics service need extra redundancy for high availability. Use a managed external load balancer in front of redundant TLS endpoints if required. Recheck source IP forwarding when adding proxies. Configure resource limits for the intended traffic. Each API replica allows two concurrent archive uploads of up to 60 MiB and three concurrent password computations.

## Operating limits

- Use a new immutable image digest for each rollout. Swarm checks the API and worker during rolling updates and automatically rolls back a failing update. First deployments have no previous version. Test a deliberately unhealthy image in a staging cluster and inspect docker service ps echo_api before relying on rollback. The health endpoint checks Redis. A successful probe does not establish correctness of every app function.
- Cookies are Secure, HttpOnly and SameSite Strict with an eight-hour absolute lifetime. POST requests require the exact configured HTTPS Origin. Never expose port 8080 directly when TRUST_EDGE=yes. Logins, general requests and uploads use separate limits. Redis command deadlines and a circuit breaker limit outage impact.
- Redis holds sessions, idempotency digests, job records, the backup index and 45-second pages. Stable cursor pagination allows 1–40 entries. Page membership is read in one sorted-set query. Retries of the same upload must use the same Idempotency-Key. Reusing a key with different bytes returns 409. A 202 response acknowledges queueing. Check the list for completion. Investigate job_failed events and orphaned inbox files before deleting anything.
- BullMQ workers copy each submitted archive to independent storage before publication. A second reconciliation runs daily at 02:00 UTC. Use independent immutable storage snapshots to protect against accidental overwrites or infrastructure loss. The service does not auto-upload unsent local edits. Restore a data volume by mounting the mirror read-only with a new, empty DATA path and fresh Redis database. Stop writes, run node recover.mjs --empty-target with REDIS_FILE, DATA and MIRROR configured, verify the rebuilt list and decrypt a sample on the client before switching traffic. Provision account secrets separately.
- Prometheus scrapes internal port 9464. Use echo_api_p95_seconds for the rolling five-minute p95 per route. The supplied example rule fires above one second for ten minutes. Tune thresholds with load data and configure an Alertmanager destination before depending on notifications. OpenTelemetry emits API and worker spans when a collector is configured. Logs go to stdout as JSON. The integration test includes a loopback OTLP receiver. It does not certify a production collector, ingress or rollout.
