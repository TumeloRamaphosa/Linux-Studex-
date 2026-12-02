# Studex fleet roster and work tools

Status: proposed architecture with an initial local CLI, not an integrated or deployed system.

## Objective
Keep a roster of machines, agents, assignments, evidence and blockers, so a chief-of-staff agent can prepare briefings and assist human operators without disturbing existing workloads.

## Existing first slice
`tools/vm-command` lists explicitly requested Tailscale peers and Google Compute Engine instances, and stores local SQLite assignment records. Tailscale peers are not automatically VMs. The gcloud source uses the configured project; alternatively set `CLOUDSDK_CORE_PROJECT` for that command. Inventory from Orgo, local hypervisors and other clouds is not implemented. Job targets are not validated. Assignments are records only: there is no agent runner, dispatcher, repo access or skill execution.

## Proposed roles
- Tailscale: private connectivity and peer discovery; access policies and SSH authorization still apply.
- Herdr: possible agent terminal sessions and observation. Test with existing workloads before adoption.
- OpenRig: possible multi-agent team coordination; select one canonical owner for job status before integrating multiple queues.
- Linear: candidate canonical work tracker, pending design and authorization.
- Gitea: code and review history; an actual repository connection is still required.
- Obsidian: reviewed decisions, summaries and runbooks; Notion: business context. No automatic synchronization is implemented.
- LiteLLM and Ollama: potential model gateway and model inference, respectively. Never change an agent's model without permission.
- Hermes/Cypher Trace: operator-facing coordinator. Report source, time and freshness; do not infer job completion from an online VM.

## Delivery stages
1. Read-only inventory and authorized per-machine inspection; don't interrupt agents or start duplicates.
2. Register machine ownership and explicit mappings to agents and repositories; identify stale/offline machines.
3. Add authenticated heartbeat and verifiable job events, with identity, access limits and audit logging.
4. Test one bounded assignment on one chosen VM, with reviewable outputs and explicit approval for external changes.
5. Integrate additional work tools only after permissions, privacy, costs, state ownership and failure behavior are agreed.

## Safety
Do not expose the existing Studex backend publicly: its current routes include unauthenticated command execution. No secrets in job metadata, URLs or git. Apply least privilege, protect credentials, and require human approval for deployment, spending, public messaging and destructive operations. Treat any proposed integration as unverified until an actual end-to-end test passes.
