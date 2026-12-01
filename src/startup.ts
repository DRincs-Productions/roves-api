/**
 * First-launch preparation — talks to the Roves CEF player's same-origin HTTP
 * host API (`<api>core/<command>`, when `window.__ROVES__` is its frozen
 * marker: see `@drincs/roves-api/core`).
 *
 * The first time a game draws a new combination of effects (a blurred,
 * shadowed, animated dialog), the GPU compiles the shaders it needs, which can
 * freeze one frame for a fraction of a second: an opening animation is lost.
 * The compiled shaders are kept in the player's profile, so this only happens
 * on a launch with a cold GPU cache (first launch, after a player update, after
 * the cache was cleared).
 *
 * {@link prepare} lets the game draw its heavy screens once on such a launch,
 * while the player keeps its startup screen over the game: the screens are
 * drawn for real, so every shader they need is compiled, but the player sees
 * the startup screen until the work is done. On every other launch (and in a
 * browser, on mobile, in older players) the work is skipped.
 *
 * The player waits only for games that declare it: `roves bundle` (roves-cli)
 * writes `"prepare": true` in `game/roves-game.json` when the build calls
 * {@link prepare}. The startup screen gives way after at most 10 seconds even
 * if the work never ends.
 *
 * @example
 * ```ts
 * import { prepare } from "@drincs/roves-api/startup";
 *
 * // Once the main menu is mounted:
 * await prepare(async () => {
 *   await openSettings();
 *   await nextFrames(2);
 *   closeSettings();
 * });
 * ```
 */

/** The CEF player's host API prefix, or `null` (browsers, mobile, older shells). */
function hostApi(): string | null {
	const marker: unknown =
		typeof window !== "undefined" ? window.__ROVES__ : undefined;
	if (typeof marker !== "object" || marker === null) return null;
	const { transport, api } = marker as { transport?: unknown; api?: unknown };
	return transport === "http" && typeof api === "string" ? api : null;
}

async function callCore(api: string, command: string): Promise<unknown> {
	const response = await fetch(`${api}core/${command}`, {
		method: "POST",
		headers: { "X-Roves-Api": "1" },
	});
	if (!response.ok) throw new Error(`startup: '${command}' failed`);
	return response.json();
}

/**
 * Whether this launch should prepare: a Roves player with a cold GPU cache,
 * for a game that declares the preparation. `false` everywhere else, never
 * throws.
 */
export async function isPrepareNeeded(): Promise<boolean> {
	const api = hostApi();
	if (api === null) return false;
	try {
		return (await callCore(api, "prepare_needed")) === true;
	} catch {
		return false;
	}
}

/**
 * Runs `work` under the player's startup screen when {@link isPrepareNeeded},
 * then tells the player to show the game. Resolves to whether `work` ran. An
 * error thrown by `work` is rethrown after the player was told, so the startup
 * screen never waits for a failed preparation.
 */
export async function prepare(
	work: () => void | Promise<void>,
): Promise<boolean> {
	if (!(await isPrepareNeeded())) return false;
	try {
		await work();
	} finally {
		try {
			await callCore(hostApi() ?? "", "prepared");
		} catch {
			// The player ends the startup screen on its own after its time limit.
		}
	}
	return true;
}
