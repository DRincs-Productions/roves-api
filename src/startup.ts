/**
 * Startup preparation — talks to the Roves CEF player's same-origin HTTP host
 * API (`<api>core/<command>`, when `window.__ROVES__` is its frozen marker: see
 * `@drincs/roves-api/core`).
 *
 * {@link prepare} runs the game's own startup work (downloading online assets,
 * loading data) while the player keeps its startup screen over the game, so
 * the player sees the game only when it is ready. In the Roves player it runs
 * at every launch; in a browser, on mobile and in older players the work is
 * skipped.
 *
 * The player waits only for games that declare it: `roves bundle` (roves-cli)
 * writes `"prepare": true` in `game/roves-game.json` when the build calls
 * {@link prepare}. The startup screen gives way after at most 10 seconds even
 * if the work never ends, so keep longer work (a large download) running after
 * the preparation, with the game's own progress screen. With a custom startup
 * screen (`@drincs/roves-api/splash`) the preparation holds that screen's
 * `ctx.gameReady` instead of the player's native screen.
 *
 * @example
 * ```ts
 * import { prepare } from "@drincs/roves-api/startup";
 *
 * // Once the main menu is mounted:
 * await prepare(async () => {
 *   await Assets.loadBundle("main-menu");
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
 * Whether this launch should prepare: a Roves player running a game that
 * declares the preparation. `false` everywhere else, never throws.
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
		// A custom startup screen (`@drincs/roves-api/splash`) waits for this.
		window.dispatchEvent(new Event("roves:prepared"));
	}
	return true;
}
