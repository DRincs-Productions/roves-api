// Startup preparation over the CEF player's HTTP host API (Node >= 22.6: `npm test`).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { isPrepareNeeded, prepare } from "../src/startup.ts";

const scope = globalThis as {
	window?: Record<string, unknown>;
	fetch: typeof fetch;
};
const realFetch = scope.fetch;
const MARKER = Object.freeze({ transport: "http", api: "/__roves/" });

/** A `window` inside Roves that records the events `prepare()` dispatches. */
function rovesWindow(): string[] {
	const events: string[] = [];
	scope.window = {
		__ROVES__: MARKER,
		dispatchEvent: (event: Event) => events.push(event.type),
	};
	return events;
}

function record(needed: boolean | "404"): string[] {
	const calls: string[] = [];
	scope.fetch = (async (url: string) => {
		calls.push(url);
		if (needed === "404")
			return new Response("unknown command", { status: 404 });
		const body = url.endsWith("prepare_needed") ? needed : true;
		return new Response(JSON.stringify(body), { status: 200 });
	}) as typeof fetch;
	return calls;
}

afterEach(() => {
	delete scope.window;
	scope.fetch = realFetch;
});

test("outside Roves the work never runs and nothing is fetched", async () => {
	const calls = record(true);
	let ran = false;
	assert.equal(
		await prepare(() => {
			ran = true;
		}),
		false,
	);
	assert.equal(ran, false);
	assert.deepEqual(calls, []);
});

test("a warm launch or an older player skips the work", async () => {
	rovesWindow();
	for (const needed of [false, "404"] as const) {
		const calls = record(needed);
		let ran = false;
		assert.equal(
			await prepare(() => {
				ran = true;
			}),
			false,
		);
		assert.equal(ran, false);
		assert.deepEqual(calls, ["/__roves/core/prepare_needed"]);
	}
});

test("a preparing launch runs the work, then releases the startup screen", async () => {
	const events = rovesWindow();
	const calls = record(true);
	assert.equal(await isPrepareNeeded(), true);
	const order: string[] = [];
	assert.equal(
		await prepare(async () => {
			order.push(`work after ${calls.length} calls`);
		}),
		true,
	);
	assert.deepEqual(order, ["work after 2 calls"]);
	assert.deepEqual(calls.slice(1), [
		"/__roves/core/prepare_needed",
		"/__roves/core/prepared",
	]);
	assert.deepEqual(events, ["roves:prepared"]);
});

test("a failing preparation still releases the startup screen", async () => {
	const events = rovesWindow();
	const calls = record(true);
	await assert.rejects(
		prepare(() => {
			throw new Error("boom");
		}),
		/boom/,
	);
	assert.equal(calls.at(-1), "/__roves/core/prepared");
	assert.deepEqual(events, ["roves:prepared"]);
});
