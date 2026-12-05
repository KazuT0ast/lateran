import { fetchLbPayload, mapListen, LbError, type Listen } from "../lib";

export async function GET() {
    try {
        // no-store: stale-while-revalidate made the badge lag a refresh behind
        const payload = await fetchLbPayload("playing-now", { noStore: true });
        const listens: Listen[] = payload.listens ?? [];

        return Response.json({
            // playing-now returns the current listen without listened_at
            playingNow: listens.length > 0,
            track: listens[0] ? mapListen(listens[0]) : null,
        });
    } catch (e) {
        const status = e instanceof LbError ? e.status : 500;
        return Response.json(
            { error: e instanceof Error ? e.message : "Failed to fetch now playing" },
            { status }
        );
    }
}