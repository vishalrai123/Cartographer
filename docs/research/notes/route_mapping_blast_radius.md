# Route mapping and static blast radius for JS/TS frontends (research notes, as of Dec 2026)

Scope: which tools map a component file to the routes that render it, and how to compute a static blast radius. Search and fetch were done in one session with about 17 tool calls. Where a claim was not checked against a source this session, it is marked **[unverified, prior knowledge]**. Where sources conflicted or were thin, that is noted.

---

## Key question 1: Import-graph tools (madge, dependency-cruiser, ts-morph, es-module-lexer, tsc, Vite, esbuild, bundler stats)

### Takeaway
dependency-cruiser is the most complete option for JS/TS import graphs (tsconfig paths, reachability, caching, rules). madge is simpler but its documented TS and alias support is thinner. es-module-lexer is the fastest and smallest parser, but it only extracts import specifiers. It does no resolution, so a tool built on it must implement alias and barrel resolution itself. For a zero-dependency blast radius, a custom reverse graph on es-module-lexer plus a small tsconfig-paths resolver is the cheapest reliable route. Confidence is moderate, because the benchmark evidence is thin.

### Cited Findings
- dependency-cruiser options (v17.x types, per the unpkg mirror of the package types): `tsConfig` (compilerOptions such as `paths`/`baseDir`), `tsPreCompilationDeps`, `webpackConfig` (uses its `resolve` key), `enhancedResolveOptions` (`aliasFields`, `cacheDuration`), `combinedDependencies` (monorepo), `exoticRequireStrings`. — [options reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/options-reference.md)
- dependency-cruiser performance and scope options: `cache` (folder, strategy, compress), `doNotFollow`, `exclude`/`includeOnly`, `skipAnalysisNotInRules: true` (skips reachability, cycle, dependents, orphan analysis when no rule needs them), `maxDepth` (the docs say it is for visualization and can miss dependencies, so do not use it for validation). — [options reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/options-reference.md)
- dependency-cruiser reachability: the `reaches` filter shows matching modules plus all direct and indirect dependents. Rules that use `reachable` may use only `path`/`pathNot` in `from`, while `to` can combine `path`, `pathNot` and `reachable`. — [search result summary, rules reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md) (the reachability rule wording came from a search snippet, not a full fetch; verify before relying on it)
- dependency-cruiser alias resolution: tsconfig `paths` is resolved through tsconfig-paths-webpack-plugin, which uses the tsconfig-paths library. A past bug with alias names that start with `/` was reported fixed in dependency-cruiser 11.13.1. — [GitHub issue #398 mirror and related issue](https://github-redirect.dependabot.com/sverweij/dependency-cruiser/issues/398); the 11.13.1 claim comes from a search snippet of a lightrun answer, so treat it as secondary
- madge: documented languages are JavaScript (AMD, CommonJS, ES6) and CSS preprocessors. TypeScript is supported through `ts`/`tsx` detective settings and `--extensions`. Vue and Svelte are not mentioned. — [madge README](https://github.com/pahen/madge)
- madge alias resolution: `tsConfig` (path or inline object), `webpackConfig`, `requireConfig`. The FAQ says to supply both `webpackConfig` and `tsConfig` for mixed JS/TS projects. — [madge README](https://github.com/pahen/madge)
- madge detective options: `ts.skipTypeImports`, `ts.skipAsyncImports` (dynamic imports can be skipped), `es6.mixedImports`. — [madge README](https://github.com/pahen/madge)
- madge API: `madge(path, config)` resolves to an instance with `obj()`, `circular()`, `depends()`, `orphans()`, `leaves()`, `dot()`, `image()`, `svg()`. There is no `dependents/` API. The nearest reverse-dependency feature is `depends(file)` / `--depends`. Whether that is transitive is not stated. — [madge README](https://github.com/pahen/madge)
- madge stated dependencies: dependency-tree, filing-cabinet (resolution), precinct (detective). Node_modules are excluded by default. Mixed import styles are slower. — [madge README](https://github.com/pahen/madge)
- es-module-lexer self-reported speed: about 5 ms per MB of JS cold and 3 ms warm for the Wasm build. The CSP-safe asm.js build (`es-module-lexer/js`) is about 3x slower (14.9 ms/MB cold). — [package README mirror](https://unpkg.com/es-module-lexer@3.0.5/README.md) (figures came from a search snippet; treat as self-reported)
- es-module-lexer alternatives: a port author reports rs-module-lexer 24.7 ms vs es-module-lexer 171.6 ms on TypeScript input. The gap narrows on JS input. The oxc_module_lexer README says it is about 2x slower than es-module-lexer but faster on TypeScript. These are maintainer benchmarks run on different machines, so they are not comparable. — [rs-module-lexer](https://www.github.com/fz6m/rs-module-lexer), [oxc_module_lexer](https://docs.rs/crate/oxc_module_lexer/0.13.1)
- Vite module graph (Vite 6+): the real graph is per environment, `server.environments.client.moduleGraph`. The top-level `server.moduleGraph` is a legacy mixed client+SSR graph kept for back-compat and scheduled for removal. `ModuleNode.importers` exists. `getModulesByFile(file)` returns `Set<ModuleNode> | undefined`. — [Vite per-environment APIs](https://vite.dev/changes/per-environment-apis.html), [Vite Environment API](https://vite.dev/guide/api-environment-instances.html). The ModuleNode field list came from a Tessl mirror, which is not official, so check it against Vite's type definitions. The Vite graph only exists while the dev server is running, so it suits runtime use and not offline static analysis.

### Inferences
- A tool that must run offline, without a dev server or a build, should use a static parser plus its own resolver, or dependency-cruiser. The Vite graph needs a running server.
- Barrel files (index.ts re-exports) create extra edges in reverse traversal. Any file that imports the barrel becomes a dependent of every module the barrel re-exports. This over-approximates the blast radius. dependency-cruiser and madge resolve barrels as ordinary modules, so the over-approximation comes from graph semantics, not from a bug. Count it as a known precision cost.
- Dynamic imports (`import()`) are edges in the graph. Both es-module-lexer and dependency-cruiser report them. madge can skip them through `ts.skipAsyncImports`, which should be off for blast radius. A route file that lazy-loads a component must still count as a dependent.
- tsconfig `paths` support is the main reason to pick dependency-cruiser over madge for a TS-heavy app. Both need a resolver config to handle aliases. Neither is a full drop-in for every bundler alias scheme.

### Gaps
- **No head-to-head madge vs dependency-cruiser speed benchmark was found.** The search returned feature docs and download counts only. A ~2k-file benchmark has to be run locally.
- **Not checked this session [unverified, prior knowledge]:**
  - `tsc --listFiles` lists every file in the program. It does not give import edges, so it is not a blast-radius tool by itself.
  - ts-morph can traverse references (`getReferencingSourceFiles()` and similar). It is precise with the TS checker, but heavier than a lexer.
  - esbuild's `metafile` records `inputs` with their `imports` and `outputs`. It is a cheap, accurate graph for a bundled app, but it reflects only the bundle's entry points.
  - webpack `stats` (`--json`) and Turbopack output can expose module reasons. Their formats change between versions, so pin versions before relying on them.
- Vue and Svelte: no source was checked. Vue SFCs and Svelte components need their own parser to extract imports from `<script>`, so a generic JS lexer is not enough. [unverified]
- Speed on a ~2k-file repo: no reliable numbers for any tool. The only numbers are the es-module-lexer self-reports above.

---

## Key question 2: Reverse dependencies (finding importers transitively up to the route entry)

### Takeaway
The cheapest reliable method is to build a forward import graph once, invert it, and run a BFS from the target file. Stop when you reach files that match a route convention. dependency-cruiser's `reaches` filter does the same thing with rules. madge's `depends()` answers only a one-hop question, as far as the README shows.

### Cited Findings
- dependency-cruiser `reaches` shows matching modules plus all direct and indirect dependents. — [options reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/options-reference.md)
- madge has `depends(file)` / `--depends`, with no documented transitive mode. — [madge README](https://github.com/pahen/madge)

### Inferences
- Build the reverse map in one pass over the forward graph. Re-parsing per query wastes tokens and time.
- Use a visited set to handle cycles. Cycles are common in UI code (context providers, barrel files).
- Cap depth at the route boundary (the page or route file). Walking past the route file reaches the whole app and inflates the blast radius.

### Gaps
- No source was found on how Next.js, React Router or other frameworks expose route-to-component graphs as data. The route tools below cover that partly.

---

## Key question 3: Route discovery by framework

### Takeaway
Convention-based frameworks (Next.js App Router, React Router fs-routes) can be mapped from file paths alone, with no runtime. Config-based routers (React Router `createBrowserRouter`, TanStack code-based routes, Vue Router, Angular) need an AST pass over the route config. Ask each framework's own resolver whenever one is available.

### Cited Findings: Next.js App Router
- Route groups: `(folderName)` is for organization only and is **not included in the URL**. Routes in different groups must not resolve to the same URL, or the build errors. Multiple root layouts cause a full page reload when navigating between them. — [Next.js route groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups) (lastUpdated 2025-06-16 per the page)
- Dynamic segments: `[slug]` gives `params = { slug: string }`. Catch-all `[...slug]` gives `string[]` and must have at least one segment. Optional catch-all `[[...slug]]` also matches the bare parent route (`params.slug` is undefined there). — [Next.js dynamic routes](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes) (lastUpdated 2026-06-09)
- Sample params: `generateStaticParams()` returns the sample values to prerender. These are the best source for concrete URLs. The build runs the route with each sample. Without it, params are runtime data. — [Next.js dynamic routes](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes)
- Parallel routes (`@slot`) and intercepting routes (`(.)`): **not verified this session.** Prior knowledge says `@slot` folders do not add a URL segment, but the fetch did not cover that page. [unverified, prior knowledge]

### Cited Findings: React Router (file-based, `@react-router/fs-routes`)
- Setup: `export default flatRoutes() satisfies RouteConfig;` in `app/routes.ts`. The examples call it without `await`, so it appears synchronous. Options are `rootDirectory` (default `app/routes`) and `ignoredRouteFiles` (minimatch globs relative to `app`). — [React Router file route conventions, 8.5.4 mirror](https://unpkg.com/react-router@8.5.4/docs/how-to/file-route-conventions.md)
- Naming: `_index` is the root index. Dots become `/`. `$name` is a dynamic param. A bare `$` is a splat, read as `params["*"]`. `($lang)` is an optional segment. `_auth.login.tsx` is a pathless layout that adds no URL segment. A trailing `_` on a parent (`concerts_.mine.tsx`) opts out of layout nesting. `folder/route.tsx` defines a folder route. `[.]` escapes a literal character. — same source
- **Conflict:** the official API reference page (api.reactrouter.com v7) gave only the function name and not the signature. One Mintlify mirror shows `...await flatRoutes()` (async), while the other examples are synchronous. A second mirror passes a directory and ignore-patterns positionally, while the others use an options object. Check the `flatRoutes` function page on reactrouter.com before pinning a signature. — [API reference](https://api.reactrouter.com/v7/modules/_react-router_fs-routes.html), [Mintlify mirror](https://www.mintlify.com/remix-run/react-router/routing/file-conventions)
- Parallel-routes and other framework versions: not checked.

### Inferences
- A page file is turned into a URL with these rules: strip route groups (Next) or handle the dot and `_` rules (React Router), then replace each `[param]` or `$param` with a sample value. Choose sample values in this order: `generateStaticParams` output (Next), then a fixture or a seed value from the test suite, then a placeholder like `sample`. For optional and catch-all segments, test both the bare route and one segment deep.
- Next.js `generateStaticParams` also covers `route.ts` handlers, which means API routes can be mapped the same way.

### Gaps
- Not checked this session [unverified, prior knowledge]: Pages Router (`pages/**`, `[id].tsx`, `_app`), TanStack Router file-based routes (`routeTree.gen.ts`), Remix (v2 is now React Router; Remix-era flat routes are a separate convention), SvelteKit (`src/routes/+page.svelte`, `[param]`, `(group)`, `+layout`), Nuxt (`pages/`, `[id].vue`), Vue Router (config object), Angular (`Routes` array with lazy `loadChildren`), Astro (`src/pages/`). Each needs its own verification before a v0.2 auto-route feature is built on it.
- `createBrowserRouter` config parsing (React Router code-based routes): not checked. Prior knowledge says route objects have `path`, `element`, `children`, `lazy` and that `lazy` can hide the component import behind a dynamic import. [unverified, prior knowledge]

---

## Key question 4: Runtime alternatives (DOM to component file)

### Takeaway
The best option for a regression tool is to add a build-time attribute in dev mode, then read it from the DOM in Playwright. This avoids React internals and needs no runtime hook. Pick a plugin that emits file path plus a name. Several exist, so pick one and pin it. `@locator/babel-jsx` was not found in search, so its existence and attribute name are **unconfirmed**.

### Cited Findings
- `babel-plugin-debug-file-path`: adds a `file-path` attribute to the root element of each component. — [unpkg README mirror](https://app.unpkg.com/babel-plugin-debug-file-path@1.0.7/files/README.md)
- `babel-plugin-transform-react-jsx-location`: adds a data-source attribute with file and line on JSX tags. — [npm](https://npmjs.com/package/babel-plugin-transform-react-jsx-location)
- `@builder.io/webpack-plugin-jsx-loc`: webpack plugin that adds `data-loc` (file path and line). — [npm](https://www.npmjs.com/package/@builder.io/webpack-plugin-jsx-loc)
- `@fullstory/annotate-react`: adds `data-component`, `data-element` and `data-source-file` on web. — [GitHub README](https://github.com/fullstorydev/fullstory-babel-plugin-annotate-react/blob/master/README.md)
- `@babel/plugin-transform-react-jsx-source`: Babel's own option, which adds `__source` with file and line. It is a dev-only transform in React's own toolchain. — [Babel docs](https://babeljs.io/docs/babel-plugin-transform-react-jsx.html)
- Searching for `@locator/babel-jsx` returned no results. Check its npm and GitHub pages before relying on it. [unconfirmed]

### Inferences
- Attribute plugins are the cheapest and most stable choice. They cost nothing at runtime in production builds if the plugin is restricted to dev. Use a plugin whose attribute name you can grep, and whose output is a plain string.
- The runtime alternatives (React DevTools global hook, `__REACT_DEVTOOLS_GLOBAL_HOOK__`, Fiber `_debugSource`, sourcemaps) depend on React internals or on how React was built. They are fragile across React versions. Not verified this session. [unverified, prior knowledge]
- Sourcemaps alone cannot map a DOM node to a file. They map stack frames only.

### Gaps
- Not searched: `react-dev-inspector`, `vite-plugin-react-click-to-component`, LocatorJS, React DevTools hook details. Any of them could be the right choice, but none has been checked this session. [unverified]
- Confirm that the attribute plugins also work with SWC and Turbopack, since many current projects use SWC rather than Babel. [unverified]

---

## Key question 5: Dev server URL and port detection; Playwright webServer

### Takeaway
Playwright's `webServer` config covers startup, readiness and reuse, so the tool does not have to. For detection, read the `dev` or `start` script in package.json, then the framework config for its port. Fall back to Playwright's `url` if nothing is found.

### Cited Findings
- Playwright `webServer`: `command` starts the server. `url` is polled for readiness, and 2xx, 3xx, 400, 401, 402 or 403 counts as ready. `port` is deprecated in favor of `url`. `reuseExistingServer` reuses a running server, and `!process.env.CI` is a common setting. `timeout` defaults to 60000 ms. `cwd`, `stdout` (`"pipe"` or `"ignore"`, default ignore), and `env` are available. An array of `webServer` entries starts several servers. A `webServer` entry inside a project starts only when that project runs. — [Playwright webServer docs](https://playwright.dev/docs/test-webserver)

### Inferences
- Pass `reuseExistingServer: true` in a local run, so the tool can attach to a dev server the user already has open.
- Parsing package.json scripts is a heuristic. A port flag such as `--port 3000` is easy to read, but a port set in a framework config file (`vite.config`, `next.config`) needs that config to be evaluated or parsed. [unverified details of each framework's config keys]

### Gaps
- Framework-specific default ports (Vite 5173, Next 3000, React Router dev, SvelteKit 5173, Nuxt 3000, Angular 4200) are from prior knowledge and were not verified this session. [unverified, prior knowledge]

---

## Key question 6: Non-JS server-rendered views (JSP, Thymeleaf, Django)

### Takeaway
The analogous approach is a template include graph plus a controller-to-view map. Thymeleaf has explicit fragment references that are easy to grep. No ready-made Thymeleaf dependency tool was found.

### Cited Findings
- Thymeleaf fragments are referenced as `template :: selector`, and the `~{}` wrapper is optional. `th:insert` keeps the host tag and inserts the fragment. `th:replace` replaces the host tag. A selector can be a fragment name or a markup selector. — [Thymeleaf layouts article](https://thymeleaf.org/doc/articles/layouts.html), [Macchinetta guide summary](https://macchinetta.github.io/server-guideline-thymeleaf/current/ja/ArchitectureInDetail/WebApplicationDetail/TemplateLayout.html)
- A parameterized layout is called with `th:replace="fragments/layout :: template('Title',~{::content})"`. — [leoniedermeier guide](https://leoniedermeier.github.io/docs/java/springboot/910_ThymeleafPageLayouts.html) (secondary)
- Thymeleaf Layout Dialect (`layout:decorate`, `layout:fragment`) is a separate, hierarchical syntax. — secondary search snippets only
- JSP includes whole pages rather than fragments, per the Thymeleaf layouts article's comparison. — [Thymeleaf layouts article](https://thymeleaf.org/doc/articles/layouts.html)

### Inferences
- Include graph: grep for `th:insert`, `th:replace`, `th:include`, `layout:decorate` and `layout:fragment`. Resolve each `template :: selector` to a template path. This is a regex-level parse and is cheap.
- Controller to view: in Spring MVC, a controller returns a view name string, which maps to `templates/<name>.html`. Map each `@GetMapping`/`@RequestMapping` path to the returned view name. Use `@Controller` methods only, since `@RestController` returns data, not views. [unverified, prior knowledge]
- The page-to-URL step is simpler than in JS. The URL comes from the mapping annotation, with path variables as the sample params.

### Gaps
- No tool for Thymeleaf or JSP dependency analysis was found in search. Django templates (`{% include %}`, `{% extends %}`) and JSP (`<jsp:include>`, `<%@ include %>`, Tiles definitions) were not searched. [unverified]

---

## Cross-cutting recommendation (inference, not a sourced finding)

1. **Blast radius:** build one forward import graph with a lexer (es-module-lexer, roughly 3 to 5 ms per MB cold per self-report) plus a small tsconfig `paths` and relative-path resolver. Invert it and run a BFS to route files. This avoids a dependency and is fast. If the resolver gets complicated, switch to dependency-cruiser, which handles tsconfig paths and caching, and pin its version.
2. **Route mapping:** parse file conventions for Next.js and React Router fs-routes. Parse `createBrowserRouter` for config-based routes. Use `generateStaticParams` or fixtures for sample params.
3. **Runtime DOM mapping:** use a dev-only attribute plugin, then read the attribute in Playwright. Do not depend on React internals.
4. **Dev server:** use Playwright `webServer` with `reuseExistingServer`.
5. **Priority gaps to close before building v0.2:** confirm the React Router `flatRoutes` signature on reactrouter.com, the Pages Router and SvelteKit/Nuxt conventions, and the existence and attribute name of `@locator/babel-jsx`. Run a local speed benchmark on a ~2k-file repo.

## Sources used
- [dependency-cruiser options reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/options-reference.md)
- [dependency-cruiser alias issue #398 mirror](https://github-redirect.dependabot.com/sverweij/dependency-cruiser/issues/398)
- [madge README](https://github.com/pahen/madge)
- [es-module-lexer README mirror](https://unpkg.com/es-module-lexer@3.0.5/README.md)
- [rs-module-lexer](https://www.github.com/fz6m/rs-module-lexer)
- [oxc_module_lexer](https://docs.rs/crate/oxc_module_lexer/0.13.1)
- [Vite per-environment APIs](https://vite.dev/changes/per-environment-apis.html)
- [Vite Environment API](https://vite.dev/guide/api-environment-instances.html)
- [Next.js route groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups)
- [Next.js dynamic routes](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes)
- [React Router file route conventions, 8.5.4 mirror](https://unpkg.com/react-router@8.5.4/docs/how-to/file-route-conventions.md)
- [React Router fs-routes API reference](https://api.reactrouter.com/v7/modules/_react-router_fs-routes.html)
- [babel-plugin-debug-file-path README mirror](https://app.unpkg.com/babel-plugin-debug-file-path@1.0.7/files/README.md)
- [babel-plugin-transform-react-jsx-location](https://npmjs.com/package/babel-plugin-transform-react-jsx-location)
- [@builder.io/webpack-plugin-jsx-loc](https://www.npmjs.com/package/@builder.io/webpack-plugin-jsx-loc)
- [fullstory annotate-react README](https://github.com/fullstorydev/fullstory-babel-plugin-annotate-react/blob/master/README.md)
- [Babel react-jsx docs](https://babeljs.io/docs/babel-plugin-transform-react-jsx.html)
- [Playwright webServer docs](https://playwright.dev/docs/test-webserver)
- [Thymeleaf layouts article](https://thymeleaf.org/doc/articles/layouts.html)
- [Macchinetta Thymeleaf layout guide](https://macchinetta.github.io/server-guideline-thymeleaf/current/ja/ArchitectureInDetail/WebApplicationDetail/TemplateLayout.html)
- [leoniedermeier Thymeleaf layouts](https://leoniedermeier.github.io/docs/java/springboot/910_ThymeleafPageLayouts.html)
