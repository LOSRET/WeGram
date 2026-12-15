---
title: Add or change a protocol field (给 DTO 加字段 / 改映射)
aliases: 加字段, 新字段, dto, schema, protocol, 协议字段, 修改数据契约, zod, mapping, map, 映射字段
---

# Add or change a protocol field

## 何时用

Use when an existing message/chat/user/settings DTO needs a new value, or an existing value
is mapped differently. The contract lives in `packages/protocol/src/`; `packages/protocol/AGENTS.md`
has the domain-module map. For a new IPC request with its own channel, use
[add-ipc-command](add-ipc-command.md) as well.

## 步骤

1. **Start at the protocol schema.** Find the owning module (`dto.ts` for core message DTOs;
   `chat.ts`, `profile.ts`/`user.ts`, `settings.ts`, `bot.ts`, `miniapp.ts`, `poll.ts`,
   `comment.ts`, … for domains). Add the field to the existing zod object (or split a domain
   out if a core file reaches its budget), infer the TypeScript type with `z.infer`, and write
   the field comment in the same vocabulary as the surrounding code. No `z.any()`, no
   hand-written parallel interface. Validate external shapes; use `optional` only when the
   wire/data truly allows absence and consumers handle it.
2. **Map it at the real adapter boundary.** Use `pnpm where "<DtoName>"` to find the owning
   `apps/desktop/src/main/telegram/tdlib/map/*.ts` function (`content.ts`, `message.ts`,
   `chat.ts`, `user.ts`, `poll.ts`, …). TDLib field names are measured facts — read the
   existing map's access patterns / tests; never guess from memory. Map into protocol DTOs
   only; raw TDLib JSON never goes beyond `tdlib/`. If the value only exists on a server read,
   update the matching `tdlib/actions/*.ts` request/read path too.
3. **Implement the mock path in the same batch.** Update `packages/mock-adapter/src/` (its
   chat/message/user/settings model and mapping) and/or `packages/mock-fixtures/src/` so the
   pinned fixtures show the field. If pure fake-session rules live in `packages/mock-session`,
   update them and their tests there. Both adapters must satisfy the same contract.
4. **Propagate through main/store only where needed.** If the field crosses an invoke
   response, the existing channel schema/handler already carries it when the protocol DTO is
   the response; if it is a new channel or a main-side store value, follow
   [add-ipc-command](add-ipc-command.md) / [add-persisted-setting](add-persisted-setting.md).
   Never copy raw TDLib values into `main/store` just to pass them through.
5. **Consume it in the renderer.** Use the typed field from the store/props. Rendering rules
   (labels, fallbacks, ordering, formatting) belong in a pure `renderer/src/lib/*.ts` module
   with a test where practical; update the owning component(s) and mock preview where useful.
   Check for existing DTO fixtures/test builders that require the new required field.
6. **Pin both sides with tests.** Map tests belong next to `tdlib/map/*.test.ts` (real JSON →
   DTO, including missing/optional variants); mock/adapters tests under `packages/mock-*` or
   `apps/desktop`; pure renderer rules in `renderer/src/lib/*.test.ts`. Update the relevant
   feature card if the field changes a flow or invariant, and run `pnpm map:build` if
   declarations/imports changed.

## 验证

```powershell
pnpm vitest run <map-or-pure-test>
pnpm typecheck
pnpm verify
```

If the value comes from a real TDLib answer, verify at least the headless read path
(`pnpm tdlib:smoke` or the relevant test-DC script); do not assume a type-clean map is
correct on the wire. Report which checks were not run.

## 相关

- [Add an IPC command](add-ipc-command.md)
- [Add a send type](add-send-type.md)
