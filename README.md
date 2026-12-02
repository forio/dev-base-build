# Forio Epicenter React Template

A batteries‑included starter for building **participant‑facing** and
**facilitator‑facing** web apps on the [Forio Epicenter](https://forio.com/epicenter/)
simulation platform. It combines Epicenter’s **`epicenter-libs` v3** adapters with a
modern React + Vite stack, disciplined data‑fetching via **TanStack Query**, and an
extensible component system powered by **Radix UI, CSS Modules, and
class‑variance‑authority (`cva`)**.

---

## Table of contents

1. [Quick start](#quick-start)
2. [Deploy with Epicenter Pipeline](#deploy-with-epicenter-pipeline)
3. [.env configuration](#env-configuration)
4. [Project scripts](#project-scripts)
5. [Architecture overview](#architecture-overview) • [Routing & guards](#routing--guards)
   • [Authentication flow](#authentication-flow) •
   [Data‑fetching conventions (`query/`)](#data-fetching-conventions-query) •
   [Extending the UI component system (`components/ui/`)](#extending-the-ui-component-system-componentsui)
6. [Internationalization (i18n)](#internationalization-i18n)

---

## Quick start

```bash
cd interface
nvm install
nvm use
npm ci
```

Set your local Epicenter account and project in `interface/.env.local` using the
[variables below](#env-configuration). Then run this from `interface/`.

```bash
npm run dev             # http://localhost:8888
```

> **Production note** When this bundle is served from
> `https://forio.com/app/<account>/<project>/…`, Epicenter automatically reads the
> **account** and **project** from the URL and injects them into every API call. The
> app reads the `VITE_DEV_*` settings when the Epicenter SDK detects a local URL.

---

## Deploy with Epicenter Pipeline

The Vite app and its npm lockfile live in `interface/`. Put your simulation
files in the sibling `model/` directory and set `MODEL` in
`interface/src/query/run.ts` to the deployed model's filename. The default is
`model.xlsx`. Update `RANGES` in the same file to match the model's variables.

Connect the repository to an Epicenter project with the structured
(`RATIONAL`) layout. In the project's Pipeline settings, add these operations
in order.

| Operation | Settings |
| --- | --- |
| Git Synchronize | Select the branch you want to deploy. |
| NPM | Directory **Interface**, Node **24**, command `npm ci`. |
| NPM | Directory **Interface**, Node **24**, command `npm run build`. |
| Copy | Location **Interface**, From `public`, To left blank for the interface root. |

The build writes `interface/public/index.html` and its assets. The Copy operation
places them at the root of the deployed interface, so Epicenter can serve the
app at `/app/<account>/<project>/`.

Put static files that Vite should copy as-is, such as a favicon, in
`interface/static/`. The `interface/public/` directory is regenerated on build.

If the repository contains your model files, add a Copy item with location
**Model** and leave both From and To blank to publish the contents of `model/`
to the deployed model directory. Save and run the pipeline in Epicenter.

---

## .env configuration

`interface/src/main.tsx` reads the following variables when
`config.isLocal()` is true. Set project-specific values in
**`interface/.env.local`** to override the checked-in defaults.

| Variable                         | Example             | Purpose                                      |
| -------------------------------- | ------------------- | -------------------------------------------- |
| `VITE_DEV_ACCOUNT_SHORT_NAME`    | `acme-simulations`  | Your Epicenter account slug                  |
| `VITE_DEV_PROJECT_SHORT_NAME`    | `supply-chain-game` | The project (simulation) slug                |
| `VITE_DEV_API_HOST` _(optional)_ | `forio.com`         | Override only if you proxy the Epicenter API |

If `VITE_DEV_API_HOST` is omitted it falls back to `forio.com` – the public cloud.

```ts
// interface/src/main.tsx – excerpt
if (config.isLocal()) {
  config.accountShortName = import.meta.env.VITE_DEV_ACCOUNT_SHORT_NAME;
  config.projectShortName = import.meta.env.VITE_DEV_PROJECT_SHORT_NAME;
  config.apiHost = import.meta.env.VITE_DEV_API_HOST; // default: "forio.com"
}
```

---

## Project scripts

Run these scripts from `interface/`.

| Script            | Description                                                           |
| ----------------- | --------------------------------------------------------------------- |
| `npm run dev`     | Launches Vite with React Fast‑refresh on **`localhost:8888`**         |
| `npm run build`   | Type‑checks (`tsc -b`) then writes the bundle to `interface/public/` |
| `npm run typecheck` | Runs TypeScript checks without building the bundle                  |
| `npm run preview` | Serves the **built** bundle locally                                   |
| `npm run lint`    | Runs ESLint using `eslint.config.js`                                  |
| `postinstall`     | Applies any **patch‑package** overrides                               |

---

## Architecture overview

Paths in this section and the localization section are relative to `interface/`.

### Routing & guards

Route components live under **`src/routes/`**. A single HashRouter tree is created in
`main.tsx`:

| URL             | Guard                | Shell              | Purpose                                                |
| --------------- | -------------------- | ------------------ | ------------------------------------------------------ |
| `#/`            | `RequireFocusedAuth` | `PlayerShell`      | Participant view                                       |
| `#/facilitator` | `RequireFocusedAuth` | `FacilitatorShell` | Facilitator dashboard (lazy‑loaded)                    |
| `#/login`       | `RedirectIfAuthed`   | –                  | Public login page                                      |
| `#/logout`      | –                    | –                  | Triggers `authAdapter.logout()` and clears local state |

- **`RequireFocusedAuth`** – redirects to `/login` unless a _session + group_ exist.
- **`RedirectIfAuthed`** – keeps logged‑in users away from `/login`, forwarding them to
  the correct shell.

### Authentication flow

All auth calls use the **`authAdapter`** from `epicenter-libs` v3, wrapped in
TanStack Query **mutations** (`src/query/auth.ts`).

1. **Login** `authAdapter.login({ handle, password, groupKey? })` – if the response has
   `multipleGroups: true` we fetch the list of groups, render a radio table, and re‑submit
   with a chosen `groupKey`.
2. **Session regeneration** Epicenter expires tokens after inactivity. Errors with codes
   `AUTHENTICATION_EXPIRED` or `AUTHENTICATION_INVALIDATED` trigger the
   `regenerateSession()` helper, which calls `authAdapter.regenerate()` and then retries
   the failed query transparently.
3. **Logout (`#/logout`)** The dedicated route calls `authAdapter.logout()`, clears the
   QueryClient, wipes Jotai atoms, and finally navigates to `/login`.

### Data‑fetching conventions (`query/`)

Every _read_ lives in its own module, returning a **`queryOptions`** object. Components
consume them via `useQuery(...)`.

#### Key design rules

1. **Include every variable the `queryFn` depends on in `queryKey`.** This guarantees that
   a change in any dependency results in a _new_ cache entry instead of stale data reuse.
2. **Order key parts from broad → narrow.** Doing so lets you selectively invalidate
   coarse slices (e.g. `['episode']`) without evicting unrelated child caches.

#### Example – `EpisodeQuery.current`

```ts
const current = ({ session }: { session: UserSession }) =>
  queryOptions({
    queryKey: ['episode', 'current', session.groupName, session.groupRole],
    queryFn: async () => {
      const [current] = await episodeAdapter
        .query({
          sort: ['-episode.created'],
          max: 1,
        })
        .then((response) => response.values as Array<EpisodeReadOutView>);
      if (current) return current;
      if (session.groupRole === 'FACILITATOR') {
        const episodeName = 'ep'.concat(Date.now().toString());
        return episodeAdapter
          .create(episodeName, session.groupName!)
          .then((episode) => episode as unknown as EpisodeReadOutView);
      }
      throw new Error('No episode found');
    },
    staleTime: Infinity,
    enabled: Boolean(session.groupName),
  });
```

> When you pass this object to `useQuery(EpisodeQuery.current({ session }))` the key is
> guaranteed to change whenever **`session.groupName`** does, which forces a refetch
> instead of leaking data across groups.

### Extending the UI component system (`components/ui/`)

- **CSS Modules** – local, hashed class names.
- **Radix UI primitives** – accessibility & behaviour (e.g. `@radix-ui/react-dialog`).
- **Design tokens** – all colours, spacing, and radii live in `src/styles/tokens.scss`
  (Radix colour scales mapped to CSS variables).
- **`cva` (class‑variance‑authority)** – declarative styling variants.

#### `cva` primer

```ts
import { cva, type VariantProps } from 'class-variance-authority';
import styles from './tag.module.scss';

// 1 Define once
export const tagVariants = cva(styles.base, {
  variants: {
    intent: {
      info: styles.info,
      success: styles.success,
      danger: styles.danger,
    },
    size: {
      sm: styles.sm,
      lg: styles.lg,
    },
  },
  compoundVariants: [
    {
      intent: 'danger',
      size: 'lg',
      class: styles.dangerLgShadow,
    },
  ],
  defaultVariants: {
    intent: 'info',
    size: 'sm',
  },
});

// 2 Consume in the component
export interface TagProps extends VariantProps<typeof tagVariants> {}

export const Tag: React.FC<React.PropsWithChildren<TagProps>> = ({ intent, size, children }) => (
  <span className={tagVariants({ intent, size })}>{children}</span>
);
```

**Guidelines**

- Keep _layout_ (flex, grid) out of variants – reserve variants for _visual‑state_
  concerns (intent, size, emphasis).
- The first argument (`styles.base`) should contain all structural CSS; variants add or
  override.
- If a component accepts `asChild`, remember to forward the `className` to `Slot`.

---

## Internationalization (i18n)

This template includes built-in support for localization using [react-i18next](https://react.i18next.com/) and the custom `Lang` component.

Translation files live under `src/assets/lang/<language>/<namespace>.json` and are loaded at build time via [vite-plugin-i18next-loader](https://github.com/i18next/vite-plugin-i18next-loader). By default, the app is initialized with:

```ts
// src/main.tsx – excerpt
i18n.use(initReactI18next).init({
  resources,
  lng: 'en',             // default language
  fallbackLng: 'en',     // fallback language
  defaultNS: 'common',   // default namespace
  fallbackNS: 'common',
  interpolation: { escapeValue: false },
});
```

Use the `Lang` component to translate strings in your JSX:

```tsx
import { Lang } from '~/components/lang';

// Default namespace ('common')
<Lang>sim_title</Lang>

// Specify another namespace (e.g. 'error')
<Lang ns="error">not_found</Lang>

// Interpolation via the `d` prop
<Lang ns="password-reset" d={{ handle: username }}>
  no_account
</Lang>
```

`Lang` props:
- `children`: translation key (string)
- `ns?`: optional namespace (defaults to `common`)
- `d?`: optional dictionary for interpolation
- `kp?`: optional keyPrefix for nested keys

For more complex translations with JSX markup, use the `Trans` component from `react-i18next`:

```tsx
import { Trans } from 'react-i18next';

<Trans ns="error" i18nKey="GENERIC_ERROR" components={{ 0: <a href="/logout" /> }} />
```

---

Happy sim-building! 🚀
