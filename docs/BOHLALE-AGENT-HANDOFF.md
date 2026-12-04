# Bohlale agent handoff

Use this repository for Bohlale integration code and reviewable changes. Ask the Bohlale operator for access to the private Notion operating board, approved Obsidian project notes, and the Bohlale Buzz channel. Repository access does not grant access to those systems.

| Surface | Responsibility |
| --- | --- |
| Notion operating board | Task ID, owner, priority, status, approval, evidence link |
| Obsidian project folder | Approved references, working notes, draft and execution checklist |
| Buzz | Intake, questions and progress updates |
| Linux-Studex / Coms | Integration source, staging tests and correlated review receipts |
| Herdr Bridge | Sends one selected Obsidian checklist item to its matching Herdr workspace |
| Hermes / Oh My Hermes | Runs assigned work once its runtime and model are verified |

## First task

**BOH-001** Draft a short catalogue brief using synthetic product data. Return a draft with product positioning, questions about availability and price, and the next decision required. Record the input reference, task ID, output link and any limitation. Put the draft in the approved project folder and request review in the task record.

## How to work

1. Get a task ID, an assigned owner and an approved input scope. Keep one active executor per task.
2. Read the requested branch and repository instructions. Use a scoped change and include the exact verification command and result.
3. Use the states **Ready**, **Running**, **Needs review**, **Verified**, and **Blocked**. A checked Herdr box shows the executor finished. Set **Verified** only after someone reviews the evidence.
4. Keep credentials, client documents, private links, message history and runtime state out of commits and prompts sent to unapproved services. Record approval before sending messages, publishing, changing a store or deploying production.

## Integration status

The staging chat and the Coms synthetic review workflow were tested independently. Coms to Hermes dispatch with a correlated reply, a Herdr Bridge checklist handoff, Oh My Hermes execution, and the Buzz CLI connection still need their own acceptance checks. An open relay connection does not authenticate an agent.

Start with one synthetic item and no external action. Match the task and result IDs on readback. Use the existing staging services and verify the actual target before any deployment command.

- [Herdr Bridge for Obsidian](https://github.com/Daniel-Steinberger/obsidian-herdr)
- [Oh My Hermes](https://github.com/rlaope/oh-my-hermes)
- [Buzz desktop pairing](https://github.com/block/buzz-app/blob/main/docs/buzz-help.md#pair-a-command-line-tool)
