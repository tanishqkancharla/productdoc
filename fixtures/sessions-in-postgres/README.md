# Sessions in Postgres

Sessions live in the API's memory, so a deploy signs every user out. Store sessions in Postgres so they survive a restart.

| Phase                                  | What it adds                          |
| -------------------------------------- | ------------------------------------- |
| [Sessions table](01-sessions-table.md) | The table that holds sessions.        |
| [Write through](02-write-through.md)   | Writes every new session to Postgres. |

## Goals

- A deploy keeps users signed in.

## Non-goals

- Moving other caches.
