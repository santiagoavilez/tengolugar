# Tengo Lugar Phase 0 audit

Start with [STATUS.md](STATUS.md) for the handoff and [BACKLOG.md](BACKLOG.md) for the only canonical task state. This audit covers the selected repository snapshot, not the live service. A code path or historical check is not proof that a provider setting is enabled today.

| Read | For |
| --- | --- |
| [Inventory](INVENTORY.md) and [current architecture](../architecture/CURRENT.md) | What exists and how it connects |
| [Findings](FINDINGS.md) and [validation](VALIDATION.md) | Evidence, severity, limitations and actual commands |
| [Roadmap](ROADMAP.md) and [open-source gates](OPEN_SOURCE_READINESS.md) | Delivery sequence and publication conditions |
| [Target architecture](../architecture/TARGET.md) and [decision crosswalk](../architecture/decisions/README.md) | Constraints, approved conventions and pending decisions |
| [Vision](../product/VISION.md), [pricing](../product/PRICING.md), [metrics](../product/METRICS.md), [multi-tenancy](../product/MULTI_TENANT.md) and [launch](../product/LAUNCH.md) | Current behavior vs product hypotheses |
| [Phase 0 session](sessions/2026-12-03-01.md) | Snapshot, scope and continuation |

## Resume and close

1. Read repository instructions, [STATUS.md](STATUS.md), [BACKLOG.md](BACKLOG.md), the latest session log and relevant ADRs. Check branch, HEAD and working tree before changing anything.
2. Select the highest-priority unblocked task in scope. If it requires a business decision or irreversible action, record the blocker and obtain approval; continue independent safe work only.
3. At close, update BACKLOG and STATUS even for partial work. Add a dated session entry with task IDs, state changes, files, commands, actual results, omitted checks, risks and the exact next step. Update VALIDATION if commands ran. Use synthetic fixtures and redact credentials and personal data.

[Readiness audit](../production/READINESS_AUDIT.md) and its [backlog](../production/READINESS_BACKLOG.md) remain historical production-readiness evidence; [odd feature records](../../odd/tasks/) remain specifications and delivery history. Do not revise historical outcomes to match this audit. Where an ID collides, use **legacy** when referring to the November document (for example, legacy SEC-001 is the WhatsApp flag; Phase 0 SEC-001 is secret scanning). See the [historical crosswalk](BACKLOG.md#historical-crosswalk).
