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

### Repository layout

```text
interface/
  src/               React app
  static/            Optional files Vite copies as-is, such as a favicon
  public/            Generated build output, ignored by Git
  package.json
  package-lock.json
model/               Simulation model files and any supporting files
```

Epicenter's **Developer** directory layout (`RATIONAL`) keeps the Git checkout
under `src/` and the deployed files under `target/`. Pipeline runs npm in
`src/interface/` and Vite writes the build to `src/interface/public/`.

When you add your model to `model/`, set `MODEL` in `interface/src/query/run.ts`
to the deployed filename. The starter defaults to `model.xlsx`. Update
`RANGES` in the same file to match your model's variables.

### Configure the Epicenter project

1. Open the project in the Epicenter dashboard. In **Settings**, set
   **Directory Layout** to **Developer**.
2. Open **Settings → Git Integration**. Enter your repository's SSH URL, such
   as `ssh://git@github.com/org/repo.git`, and select **Generate Keys**. Add the
   public key under **Settings → Deploy keys** in the GitHub repository.
   Read access is sufficient for Pipeline to pull the branch.
3. Back in Epicenter, select **Initialize Repository** if prompted. Review the
   files listed in the confirmation before proceeding. The initial pull can
   replace files already in the project's source directory.
4. Open **Pipeline → New Pipeline**, give it a name, and use **Add Operation**
   to add these operations in order.

   | Operation | Settings |
   | --- | --- |
   | **Git Synchronize** | Choose the remote branch to deploy. |
   | **NPM** | Directory **Interface**, Node **24**, command `npm ci`. |
   | **NPM** | Directory **Interface**, Node **24**, command `npm run build`. |
   | **Copy** | Location **Interface**, From `public`, To blank. |

   Copy paths are relative to the selected location. The Interface copy places
   `index.html` and its assets directly in `target/interface/`. If you have
   model files, add a second item to the same **Copy** operation. Select
   **Model** and leave **From** and **To** blank to copy `src/model/` to
   `target/model/`.

5. Select **Save**, then **Execute**. Check **History** for a successful run,
   then open `/app/<account>/<project>/` on your Epicenter host to verify that
   the app loads.

For later deployments, push your changes to the configured branch and execute
the saved pipeline again.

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
   `multipleGroups: true` we fetch the available groups and let the user confirm a
   `groupKey`. A single available group is preselected.
2. **Session regeneration** Epicenter expires tokens after inactivity. Errors with codes
   `AUTHENTICATION_EXPIRED` or `AUTHENTICATION_INVALIDATED` trigger the
   `regenerateSession()` helper, which calls `authAdapter.regenerate()` and then retries
   the failed query. If regeneration fails, signing in again restores automatic
   regeneration for the new session.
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
      return null;
    },
    staleTime: Infinity,
    retry(failureCount, error) {
      if (error instanceof Fault && error.status === 404) return false;
      return failureCount < 3;
    },
  });
```

The query key includes the group name and role. For participants, an empty episode
list returns `null` and the player home offers a retry before loading a run.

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
