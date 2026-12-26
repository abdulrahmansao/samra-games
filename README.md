# ألعاب سمرة | Samra Games

منصة عربية لألعاب الجلسات الجماعية. يدير المضيف الجولة، وينضم اللاعبون برمز من جوالاتهم. يمكن عرض اللوحة والنتائج على شاشة مشتركة بينما تبقى الأدوار والإجابات الخاصة على أجهزة اللاعبين.

تضم النسخة تسع ألعاب، منها حروف وألوف وتحدّي سمرة ومافيا ولمحة وولا كلمة ولغز منتصف الليل وخلية+ وبرا السالفة وتحدي الصور.

## What to explore

Samra is an Arabic-first party game platform built with TypeScript, React, TanStack Start and PostgreSQL. This independent source snapshot includes the nine game modes, the RTL interface, room coordination, server handlers, schema migrations and tests.

- [Arabic answer matching](src/lib/letters-answer-match.ts) handles spelling variations, short answers and Arabic numerals. See [examples](src/lib/letters-answer-match.test.ts).
- [The letter board](src/lib/letters-engine.ts) checks connections between cells and determines winning paths.
- [Public screen projections](src/lib/public-screen.ts) separate shared game state from information intended for individual players.
- [The database test harness](src/test/postgres-harness.ts) runs PostgreSQL locally with PGlite.

## Run locally

Use Bun 1.3.11 and Node.js 24. The build and the following example tests run without a production account or a live database.

```sh
bun install --frozen-lockfile
bun run test src/lib/letters-answer-match.test.ts src/lib/guess-interactive.test.ts
bun run build
```

Use `bun run dev` for the development server. The hosted features require your own backend. For a local test database, see the disposable setup in the test harness. The migrations describe an existing service and include preconditions. The all-zero phone is an inert fixture for these tests. Configure an actual owner independently in your own development environment before using the account features.

## Scope of this snapshot

The repository excludes live environment settings, account records, contact details, private question imports and hosted media. The built-in game content remains available. Video guides, voice tracks and custom fonts require separately supplied assets. The local asset manifests point to placeholders under `public/__l5e/assets-v1/local`. The sample domain `samra.example` does not point to the live site. Payments, email and AI integrations are unconfigured.

Only public client settings belong in variables prefixed with `VITE_`. Keep all other credentials in server-side configuration. See [.env.example](.env.example) for names and [server settings](src/server/env.ts) for optional integrations.

## Credits

The room QR library and flag icons retain their [QR](src/vendor/room-qr/LICENSE) and [flag](public/guess/flags/LICENSE.txt) license notices. The photo collections have individual credits and terms in the [original](public/guess/credits.json) and [expanded](public/guess/expanded-v1/credits.json) catalogs. See also the [Ehsan logo source](public/images/ehsan-source.txt). No blanket license is granted for the rest of this snapshot.
