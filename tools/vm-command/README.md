# VM command (local first slice)

Requires Python 3 and the standard library. No packages, servers, scheduler, agent runner, repository access, or skill execution are installed or started.

## Inventory

```
python vm_command.py list
python vm_command.py list --tailscale
python vm_command.py list --gcloud
python vm_command.py list --tailscale --gcloud
```

Sources are opt-in. Without flags, list returns an empty sources object. Tailscale runs `tailscale status --json` and reports **peers**, not verified VMs. Gcloud runs `gcloud compute instances list --format=json --quiet`, using the active gcloud project and credentials; it may contact Google APIs. Neither source is needed to enqueue. Each requested source returns `items` or an `error`; any source error makes the exit code nonzero. Gcloud instance IDs are full selfLink URLs; Tailscale IDs are the exact peer IDs. Avoid assuming a peer corresponds to a compute instance.

## Record an assignment

```
python vm_command.py enqueue --db /private/directory/jobs.db \
  --task 'inspect project' --agent 'agent-name' --target 'exact-id-from-inventory' \
  --repo 'http://localhost:3000/owner/repo' --skill 'skill-name'
```

The database path is required; use a private, trusted directory (mode 0700), not a directory writable by others. New database files are mode 0600; existing databases must be owned by the current user, private and regular, and the final path cannot be a symlink. The database is local SQLite; SQLite side files use a restrictive umask. This is not protection against another process with the same user identity or against an attacker able to replace paths in the parent directory. Back up and secure the database as appropriate.

The target is stored exactly as supplied, with no lookup or validation against inventory. Repo and skill values are metadata only; `--skill` is repeatable. Jobs are recorded with `queued` status but there is no worker or dispatch, no access to Gitea, and no actual job execution. Credentials should not be included in repo URLs or other fields.

Run tests: `python -m unittest -v`.
