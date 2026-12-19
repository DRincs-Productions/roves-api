/**
 * Custom startup screen ("splash") of a Roves desktop game.
 *
 * The developer writes one module and selects it with `roves bundle --splash
 * ./splash.ts` (roves-cli, roves-action `splash` input, Packmaster "Loading
 * screen"). roves-cli bundles it with everything it imports (images, fonts,
 * video are copied into the package) and the Roves CEF player runs it at the
 * very start of the game document, in a full-window overlay above the game.
 *
 * Two layers make up the startup:
 * - the **native screen**, drawn by the player before Chromium painted
 *   anything (the first fraction of a second). {@link SplashDefinition.native}
 *   chooses it: the Roves loading screen (default), a solid colour or the
 *   developer's own PNG. It is static configuration, read at packaging time.
 * - the **overlay**, the `show(ctx)` function: any HTML/CSS/canvas inside
 *   `ctx.root`. It appears as soon as the module runs and stays until `show`
 *   resolves (or {@link SplashContext.finish}); the game below gets no input
 *   meanwhile.
 *
 * `ctx.native` drives the native (Rust) components: keep the Roves loading
 * screen up (`holdNative`), release it, or show it again later. `ctx.state`,
 * `ctx.gameLoaded` and `ctx.gameReady` report the loading.
 *
 * Top-level code of the module must not touch the DOM: roves-cli evaluates the
 * bundle in Node to read `native` and `holdNative`. Do everything visual inside
 * `show`.
 *
 * @example
 * ```ts
 * import { defineSplash } from "@drincs/roves-api/splash";
 * import studio from "./assets/studio.png";
 *
 * export default defineSplash({
 *   native: { mode: "roves" },
 *   holdNative: true,
 *   async show(ctx) {
 *     await ctx.gameLoaded; // the Roves loading screen covers the loading
 *     ctx.root.innerHTML = `<style>
 *       :host { background: #000; display: grid; place-items: center; }
 *       img { width: 40vmin; animation: in 600ms ease-out both; }
 *       @keyframes in { from { opacity: 0; transform: scale(.96); } }
 *     </style><img src="${studio}" alt="">`;
 *     await ctx.native.release();
 *     await Promise.all([ctx.gameReady, ctx.wait(2000)]);
 *     await ctx.finish({ fadeMs: 400 });
 *   },
 * });
 * ```
 */

/** The native screen of the first instants, before Chromium painted anything. */
export type NativeScreen =
	/** The Roves logo, wordmark and loading bar (the default). */
	| { mode: "roves" }
	/** A solid `#rrggbb` colour, with the Roves loading bar when `bar` is true. */
	| { mode: "background"; background?: string; bar?: boolean }
	/**
	 * The developer's PNG (path relative to the splash module, copied by
	 * roves-cli), centred and scaled down to fit, on `background`, with the
	 * Roves loading bar under it when `bar` is true.
	 */
	| { mode: "image"; image: string; background?: string; bar?: boolean };

export interface SplashDefinition {
	/** Native screen of the first instants. Default `{ mode: "roves" }`. */
	native?: NativeScreen;
	/**
	 * Keep the native screen above the overlay until `ctx.native.release()`
	 * (for example to show the Roves loading screen during the whole loading,
	 * then your own logo). Default `false`: the overlay replaces the native
	 * screen as soon as it rendered its first frame.
	 */
	holdNative?: boolean;
	/** Draws the overlay; resolving it ends the startup screen. */
	show(ctx: SplashContext): void | Promise<void>;
}

/** Loading phase of the game document. */
export type SplashPhase = "loading" | "loaded" | "preparing" | "ready";

export interface SplashState {
	/**
	 * `loading`: the game document is still loading; `loaded`: its `load`
	 * event fired; `preparing`: the game runs `prepare()` of
	 * `@drincs/roves-api/startup`; `ready`: loaded and prepared.
	 */
	readonly phase: SplashPhase;
	/** `document.readyState`. */
	readonly readyState: DocumentReadyState;
	/** Milliseconds since the overlay started. */
	readonly elapsedMs: number;
	/** Resources (scripts, images, audio, ...) the document finished loading so far. */
	readonly resources: { readonly loaded: number; readonly bytes: number };
	/** Whether the native screen is still requested above the overlay. */
	readonly native: "shown" | "released";
}

export interface SplashInfo {
	/** `name`/`version` of the game (`package.json` of the build). */
	readonly game: { readonly name: string; readonly version: string };
	/** The player's `core/system_info` (`os_type`, `architecture`, ...), or `null`. */
	readonly system: Readonly<Record<string, unknown>> | null;
	/** The native screen mode the player shows. */
	readonly nativeMode: NativeScreen["mode"];
	/** `navigator.language`. */
	readonly locale: string;
	/** `false` outside the Roves player (a browser preview): `native` does nothing. */
	readonly inRoves: boolean;
}

export interface NativeControls {
	/**
	 * Lets the overlay replace the native screen (the next game frame).
	 * Resolves once that frame was produced, so an animation started after
	 * `await release()` is seen from its start (at most 250 ms more when the
	 * window does not draw, for example minimized).
	 */
	release(): Promise<void>;
	/**
	 * Shows a native screen again above everything: the one configured in
	 * {@link SplashDefinition.native} (`"configured"`, default) or the Roves
	 * loading screen (`"roves"`), with or without the loading bar.
	 */
	show(options?: {
		screen?: "configured" | "roves";
		bar?: boolean;
	}): Promise<void>;
	/** Same as {@link release}. */
	hide(): Promise<void>;
}

export interface SplashContext {
	/** Shadow root of the full-window overlay: the game's CSS does not apply in it. */
	readonly root: ShadowRoot;
	/** The overlay element itself (`position: fixed; inset: 0`). */
	readonly host: HTMLElement;
	/** Current state (a fresh snapshot at each read). */
	readonly state: SplashState;
	/** Calls `listener` at each state change; returns the unsubscribe function. */
	on(event: "state", listener: (state: SplashState) => void): () => void;
	/** Resolves at the game document's `load` event. */
	readonly gameLoaded: Promise<void>;
	/** Resolves once loaded and, when the game calls `prepare()`, prepared. */
	readonly gameReady: Promise<void>;
	readonly info: SplashInfo;
	/** The native (Rust) startup screen of the player. */
	readonly native: NativeControls;
	/** Resolves after `ms` milliseconds. */
	wait(ms: number): Promise<void>;
	/** Removes the overlay (after a fade of `fadeMs`) and shows the game. */
	finish(options?: { fadeMs?: number }): Promise<void>;
	/** Aborted when the overlay is removed (finished, failed or capped). */
	readonly signal: AbortSignal;
}

/** Identity helper giving the module its types. */
export function defineSplash(definition: SplashDefinition): SplashDefinition {
	return definition;
}

/** Longest time the overlay stays once the game is ready (a `show` that never ends). */
export const SPLASH_READY_CAP_MS = 30_000;
/** Longest wait for `prepare()` after the `load` event (the player's own cap). */
const PREPARE_CAP_MS = 10_000;

/** Page hook defined by the player before any page script (input guard). */
interface PageHook {
	attach(host: HTMLElement): void;
	end(): void;
}

declare global {
	interface Window {
		/** Set by the Roves player when the game declares a splash. Internal. */
		__ROVES_SPLASH__?: PageHook;
	}
}

interface PlayerState {
	game?: { name?: string; version?: string };
	mode?: NativeScreen["mode"];
	hold?: boolean;
	prepare?: boolean;
}

function hostApi(): string | null {
	const marker: unknown =
		typeof window !== "undefined" ? window.__ROVES__ : undefined;
	if (typeof marker !== "object" || marker === null) return null;
	const { transport, api } = marker as { transport?: unknown; api?: unknown };
	return transport === "http" && typeof api === "string" ? api : null;
}

async function core(
	command: string,
	options: { post?: boolean; args?: Record<string, string> } = {},
): Promise<unknown> {
	const api = hostApi();
	if (api === null) return null;
	const query = new URLSearchParams(options.args).toString();
	const response = await fetch(
		`${api}core/${command}${query ? `?${query}` : ""}`,
		{
			method: options.post ? "POST" : "GET",
			headers: { "X-Roves-Api": "1" },
		},
	);
	if (!response.ok) throw new Error(`splash: '${command}' failed`);
	return response.json();
}

function quietly(promise: Promise<unknown>): Promise<void> {
	return promise.then(
		() => undefined,
		() => undefined,
	);
}

const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Runs a splash definition: called by the loader roves-cli generates, and
 * usable in a browser to preview a splash (there the native calls do
 * nothing). Resolves when the overlay is gone.
 */
export async function runSplash(definition: SplashDefinition): Promise<void> {
	const hook = window.__ROVES_SPLASH__;
	const started = performance.now();
	const inRoves = hostApi() !== null;
	const player = ((await core("splash_state").catch(() => null)) ??
		{}) as PlayerState;
	const holdNative = inRoves && (player.hold ?? definition.holdNative ?? false);

	const host = document.createElement("roves-splash");
	host.style.cssText = "position:fixed;inset:0;z-index:2147483647;";
	host.tabIndex = -1;
	const root = host.attachShadow({ mode: "open" });
	document.documentElement.append(host);
	hook?.attach(host);
	host.focus({ preventScroll: true });
	const setInert = () => {
		if (document.body) document.body.inert = true;
	};
	setInert();
	document.addEventListener("DOMContentLoaded", setInert, { once: true });

	const listeners = new Set<(state: SplashState) => void>();
	let phase: SplashPhase = "loading";
	let native: SplashState["native"] = inRoves ? "shown" : "released";
	const resources = { loaded: 0, bytes: 0 };
	const snapshot = (): SplashState => ({
		phase,
		readyState: document.readyState,
		elapsedMs: performance.now() - started,
		resources: { ...resources },
		native,
	});
	const emit = () => {
		const state = snapshot();
		for (const listener of listeners) {
			try {
				listener(state);
			} catch (error) {
				console.error("roves splash: state listener failed", error);
			}
		}
	};
	const observer =
		typeof PerformanceObserver !== "undefined"
			? new PerformanceObserver((list) => {
					for (const entry of list.getEntries()) {
						resources.loaded += 1;
						resources.bytes +=
							(entry as PerformanceResourceTiming).encodedBodySize ?? 0;
					}
					emit();
				})
			: null;
	observer?.observe({ type: "resource", buffered: true });
	document.addEventListener("readystatechange", emit);

	const gameLoaded = new Promise<void>((resolve) => {
		if (document.readyState === "complete") resolve();
		else window.addEventListener("load", () => resolve(), { once: true });
	}).then(() => {
		phase = player.prepare ? "preparing" : "ready";
		emit();
	});
	const gameReady = gameLoaded.then(async () => {
		if (player.prepare) {
			const pending = await core("prepare_needed").catch(() => false);
			if (pending === true) {
				await new Promise<void>((resolve) => {
					window.addEventListener("roves:prepared", () => resolve(), {
						once: true,
					});
					setTimeout(resolve, PREPARE_CAP_MS);
				});
			}
		}
		phase = "ready";
		emit();
	});

	const controller = new AbortController();
	let finishing: Promise<void> | null = null;
	let ended: () => void = () => {};
	const done = new Promise<void>((resolve) => {
		ended = resolve;
	});

	const nativeCall = async (args: Record<string, string>) => {
		if (!inRoves) return;
		await quietly(core("splash_native", { post: true, args }));
		native = args.action === "show" ? "shown" : "released";
		emit();
		// The player swaps its native screen at the next game frame: wait for it.
		await Promise.race([
			nextFrame().then(nextFrame),
			new Promise<void>((resolve) => setTimeout(resolve, 250)),
		]);
	};
	const controls: NativeControls = {
		release: () => nativeCall({ action: "release" }),
		hide: () => nativeCall({ action: "release" }),
		show: (options = {}) =>
			nativeCall({
				action: "show",
				screen: options.screen ?? "configured",
				bar: String(options.bar ?? true),
			}),
	};

	const finish = (reason: string, fadeMs = 0): Promise<void> => {
		finishing ??= (async () => {
			if (fadeMs > 0) {
				const animation = host.animate([{ opacity: 1 }, { opacity: 0 }], {
					duration: fadeMs,
					easing: "ease-out",
					fill: "forwards",
				});
				if (native === "shown") await controls.release();
				await animation.finished.catch(() => undefined);
			}
			controller.abort();
			observer?.disconnect();
			document.removeEventListener("readystatechange", emit);
			listeners.clear();
			host.remove();
			if (document.body) document.body.inert = false;
			hook?.end();
			await quietly(
				core("splash_finished", {
					post: true,
					args: {
						reason,
						elapsed_ms: String(Math.round(performance.now() - started)),
					},
				}),
			);
			ended();
		})();
		return finishing;
	};

	const system = (await core("system_info").catch(() => null)) as Record<
		string,
		unknown
	> | null;
	const ctx: SplashContext = {
		root,
		host,
		get state() {
			return snapshot();
		},
		on(_event, listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		gameLoaded,
		gameReady,
		info: Object.freeze({
			game: Object.freeze({
				name: player.game?.name ?? "",
				version: player.game?.version ?? "",
			}),
			system,
			nativeMode: player.mode ?? definition.native?.mode ?? "roves",
			locale: navigator.language,
			inRoves,
		}),
		native: controls,
		wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
		finish: (options = {}) => finish("done", options.fadeMs ?? 0),
		signal: controller.signal,
	};

	let shown: Promise<void>;
	try {
		shown = Promise.resolve(definition.show(ctx));
	} catch (error) {
		shown = Promise.reject(error);
	}
	shown.then(
		() => finish("done"),
		(error: unknown) => {
			console.error("roves splash: show() failed", error);
			void finish("error");
		},
	);
	gameReady.then(() => {
		setTimeout(() => {
			if (finishing === null) {
				console.warn(
					`roves splash: still shown ${SPLASH_READY_CAP_MS} ms after the game was ready; removed`,
				);
				void finish("cap");
			}
		}, SPLASH_READY_CAP_MS);
	});

	// The overlay painted its first content: let the player drop the native
	// screen, unless the splash holds it.
	await nextFrame();
	await nextFrame();
	if (finishing === null) {
		await quietly(core("splash_attached", { post: true }));
		if (!holdNative && native === "shown") {
			native = "released";
			emit();
		}
	}
	await done;
}
